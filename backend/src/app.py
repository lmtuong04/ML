"""Backend API nhận diện biển báo giao thông Việt Nam.

Chạy:
  cd src
  uvicorn app:app --reload --host 0.0.0.0 --port 8000

API docs: http://localhost:8000/docs
"""

import io
import os
import time
import threading
import wave
from dataclasses import asdict
from functools import lru_cache
from typing import Annotated

import cv2
import numpy as np
from fastapi import FastAPI, File, UploadFile, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, StreamingResponse
from PIL import Image, ImageDraw, ImageFont
from starlette.concurrency import run_in_threadpool

from models import TrafficSignPipeline
from sign_info_vn import LEVEL_COLORS

# === Cấu hình ===
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DETECTOR_PATH = os.path.join(BASE_DIR, "models", "detector", "best.pt")
CLASSIFIER_PATH = os.path.join(BASE_DIR, "models", "classifier", "best.pt")
CLASS_NAMES_PATH = os.path.join(BASE_DIR, "models", "classifier", "class_names.json")
VN_NAMES_CSV = os.path.join(BASE_DIR, "data", "Vietnam Traffic Signs QCVN41", "thong_ke_lop.csv")
# Giọng đọc tiếng Việt offline (Piper). Tải về backend/models/tts/:
#   https://huggingface.co/rhasspy/piper-voices/tree/main/vi/vi_VN/vais1000/medium
TTS_MODEL_PATH = os.path.join(BASE_DIR, "models", "tts", "vi_VN-vais1000-medium.onnx")

# === Khởi tạo app ===
app = FastAPI(
    title="Traffic Sign Recognition API",
    description="API nhận diện và cảnh báo biển báo giao thông Việt Nam (QCVN 41)",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# === Load pipeline khi khởi động ===
pipeline: TrafficSignPipeline = None
_inference_lock = threading.Lock()
tts_voice = None  # None nếu chưa cài piper-tts hoặc thiếu model giọng


def run_prediction(img, augment: bool = False):
    """Keep shared YOLO models serial, reject overload instead of queuing stale frames."""
    if pipeline is None:
        raise HTTPException(503, "Model chưa sẵn sàng")
    if not _inference_lock.acquire(blocking=False):
        raise HTTPException(503, "Model đang bận. Vui lòng thử lại.")
    try:
        return pipeline.predict(img, augment=augment)
    finally:
        _inference_lock.release()


@app.on_event("startup")
def load_models():
    global pipeline, tts_voice
    pipeline = TrafficSignPipeline(
        detector_path=DETECTOR_PATH,
        classifier_path=CLASSIFIER_PATH,
        class_names_path=CLASS_NAMES_PATH,
        vn_names_csv=VN_NAMES_CSV,
    )
    try:
        from piper import PiperVoice
        tts_voice = PiperVoice.load(TTS_MODEL_PATH)
        print(f"Loaded TTS voice: {TTS_MODEL_PATH}")
    except Exception as e:  # TTS là tuỳ chọn: thiếu thì frontend chỉ phát tiếng báo
        print(f"TTS không khả dụng: {e}")


@lru_cache(maxsize=256)
def synthesize_wav(text: str) -> bytes:
    """Đọc câu tiếng Việt thành WAV. Cache vì các câu cảnh báo lặp lại nhiều."""
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        tts_voice.synthesize_wav(text, w)
    return buf.getvalue()


# === Font cho vẽ ảnh ===
FONT_PATHS = [
    "C:/Windows/Fonts/arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
]
_font_cache = {}


def get_font(size):
    if size not in _font_cache:
        for p in FONT_PATHS:
            if os.path.exists(p):
                _font_cache[size] = ImageFont.truetype(p, size)
                break
        else:
            _font_cache[size] = ImageFont.load_default()
    return _font_cache[size]


# === API Endpoints ===

@app.get("/")
def root():
    return {
        "service": "Traffic Sign Recognition API",
        "version": "1.0.0",
        "endpoints": {
            "/predict": "POST - Upload ảnh, trả JSON kết quả nhận diện",
            "/predict/image": "POST - Upload ảnh, trả ảnh có vẽ bounding box",
            "/health": "GET - Kiểm tra trạng thái server",
            "/tts": "GET ?text=... - Đọc câu tiếng Việt, trả audio/wav",
            "/docs": "GET - API documentation",
        }
    }


@app.get("/health")
def health():
    return {
        "status": "ok",
        "model_loaded": pipeline is not None,
        "tts_loaded": tts_voice is not None,
        "detector": DETECTOR_PATH,
        "classifier": CLASSIFIER_PATH,
    }


@app.get("/tts")
def tts(text: str = Query(..., min_length=1, max_length=300)):
    """Đọc câu cảnh báo bằng giọng tiếng Việt offline → audio/wav.

    Dùng khi trình duyệt không có giọng tiếng Việt (vd Chrome trên Windows chưa cài giọng).
    """
    if tts_voice is None:
        raise HTTPException(503, "Server chưa có giọng đọc tiếng Việt (cần cài piper-tts và tải model giọng).")
    audio = synthesize_wav(" ".join(text.split()))
    return Response(audio, media_type="audio/wav", headers={"Cache-Control": "public, max-age=86400"})


@app.post("/predict")
async def predict(
    file: UploadFile = File(...),
    augment: Annotated[bool, Query(description="Bật TTA: chính xác hơn nhưng chậm hơn (dùng cho ảnh tĩnh)")] = False,
):
    """Upload ảnh → trả JSON kết quả nhận diện biển báo.

    Response gồm:
    - signs: danh sách biển báo (mã, tên, cảnh báo, confidence, bbox)
    - total_signs: tổng số biển phát hiện
    - has_warning: có biển cảnh báo/nguy hiểm không
    - highest_level: mức cảnh báo cao nhất (0=thông tin, 1=chú ý, 2=nguy hiểm)
    """
    if not file.content_type.startswith("image/"):
        raise HTTPException(400, "File phải là ảnh (jpg, png, ...)")

    contents = await file.read()
    img = Image.open(io.BytesIO(contents)).convert("RGB")

    t0 = time.time()
    result = await run_in_threadpool(run_prediction, img, augment)
    elapsed = time.time() - t0

    return {
        "filename": file.filename,
        "inference_time_ms": round(elapsed * 1000, 1),
        "total_signs": result.total_signs,
        "has_warning": result.has_warning,
        "highest_level": result.highest_level,
        "highest_level_name": result.highest_level_name,
        "signs": [asdict(s) for s in result.signs],
    }


@app.post("/predict/image")
async def predict_image(
    file: UploadFile = File(...),
    augment: Annotated[bool, Query(description="Bật TTA (mặc định bật vì đây là ảnh tĩnh)")] = True,
):
    """Upload ảnh → trả ảnh JPEG có vẽ bounding box + label biển báo."""
    if not file.content_type.startswith("image/"):
        raise HTTPException(400, "File phải là ảnh (jpg, png, ...)")

    contents = await file.read()
    img = Image.open(io.BytesIO(contents)).convert("RGB")

    result = await run_in_threadpool(run_prediction, img, augment)

    # Vẽ kết quả lên ảnh
    draw = ImageDraw.Draw(img)
    font = get_font(18)
    font_big = get_font(24)

    for sign in result.signs:
        x1, y1, x2, y2 = sign.bbox
        color = LEVEL_COLORS.get(sign.level, (128, 128, 128))

        # Vẽ bounding box
        draw.rectangle([x1, y1, x2, y2], outline=color, width=3)

        # Label
        label = f"#{sign.sign_id}: {sign.code} - {sign.name} ({sign.confidence:.0%})"
        tbbox = draw.textbbox((x1, y1 - 22), label, font=font)
        draw.rectangle([tbbox[0] - 1, tbbox[1] - 1, tbbox[2] + 1, tbbox[3] + 1], fill=color)
        draw.text((x1, y1 - 22), label, fill="white", font=font)

    # Banner cảnh báo
    if result.has_warning:
        worst = max(result.signs, key=lambda s: s.level)
        color = LEVEL_COLORS.get(worst.level, (128, 128, 128))
        w, h = img.size
        draw.rectangle([0, 0, w, 40], fill=color)
        draw.text((10, 6), f"CẢNH BÁO: {worst.warning}", fill="white", font=font_big)

    # Trả ảnh JPEG
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=90)
    buf.seek(0)
    return StreamingResponse(buf, media_type="image/jpeg")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app:app", host="0.0.0.0", port=8000, reload=True)
