"""Pipeline nhận diện biển báo giao thông Việt Nam.

Gồm 2 giai đoạn:
  1. Detector (YOLOv8 detect): phát hiện vùng biển báo trong ảnh
  2. Classifier (YOLOv8 cls): phân loại từng biển báo đã crop

Sử dụng:
  pipeline = TrafficSignPipeline(detector_path, classifier_path, class_names_path)
  results = pipeline.predict(image)
"""

import csv
import json
import os
from dataclasses import dataclass, field

import cv2
import numpy as np
from PIL import Image
from ultralytics import YOLO

from sign_advice_vn import get_advice
from sign_info_vn import SIGN_INFO_VN, LEVEL_NAMES


@dataclass
class SignDetection:
    """Kết quả nhận diện 1 biển báo."""
    sign_id: int
    code: str
    name: str
    warning: str
    level: int
    level_name: str
    confidence: float
    det_confidence: float
    bbox: list
    top5: list = field(default_factory=list)
    advice: str = ""  # lời khuyên cho người lái, "" với biển chỉ mang tính thông tin


@dataclass
class PredictionResult:
    """Kết quả nhận diện toàn bộ ảnh."""
    signs: list
    total_signs: int
    has_warning: bool
    highest_level: int
    highest_level_name: str


class TrafficSignPipeline:
    """Pipeline: Detect → Crop → Classify biển báo giao thông VN."""

    def __init__(
        self,
        detector_path: str,
        classifier_path: str,
        class_names_path: str,
        vn_names_csv: str = None,
        det_conf: float = 0.25,
        det_imgsz: int = 960,  # bằng imgsz lúc train detector
        cls_conf: float = 0.10,
    ):
        # Load models
        print(f"Loading detector: {detector_path}")
        self.detector = YOLO(detector_path)
        print(f"Loading classifier: {classifier_path}")
        self.classifier = YOLO(classifier_path)

        # Load class names (id → code)
        with open(class_names_path, "r", encoding="utf-8") as f:
            self.class_names = json.load(f)
        print(f"Loaded {len(self.class_names)} class names")

        # Load tên tiếng Việt từ CSV (fallback nếu không có trong SIGN_INFO_VN)
        self.vn_names = {}
        if vn_names_csv and os.path.exists(vn_names_csv):
            with open(vn_names_csv, "r", encoding="utf-8-sig") as f:
                reader = csv.DictReader(f)
                for row in reader:
                    self.vn_names[row["ma_bien"].strip()] = row["ten_bien"].strip()
            print(f"Loaded {len(self.vn_names)} Vietnamese names from CSV")

        self.det_conf = det_conf
        self.det_imgsz = det_imgsz
        self.cls_conf = cls_conf
        print("Pipeline ready!")

    def _get_sign_info(self, code: str):
        """Lấy thông tin biển báo từ code."""
        if code in SIGN_INFO_VN:
            name, warning, level = SIGN_INFO_VN[code]
        else:
            name = self.vn_names.get(code, code)
            warning = name
            level = 0
        level_name = LEVEL_NAMES.get(level, "Không xác định")
        return name, warning, level, level_name

    def predict(self, image, augment: bool = False) -> PredictionResult:
        """Nhận diện biển báo trong ảnh.

        Args:
            image: đường dẫn ảnh, numpy array (BGR), hoặc PIL Image
            augment: bật TTA (lật + đa tỉ lệ) cho bước dò — bắt được biển khó hơn
                nhưng chậm ~2-3 lần, nên chỉ dùng cho ảnh tĩnh, không dùng cho webcam.

        Returns:
            PredictionResult với danh sách biển báo
        """
        # Chuyển đổi input
        if isinstance(image, str):
            img_pil = Image.open(image).convert("RGB")
            img_for_det = image
        elif isinstance(image, np.ndarray):
            img_pil = Image.fromarray(cv2.cvtColor(image, cv2.COLOR_BGR2RGB))
            img_for_det = image
        elif isinstance(image, Image.Image):
            img_pil = image.convert("RGB")
            img_for_det = np.array(img_pil)[:, :, ::-1]  # RGB → BGR
        else:
            raise ValueError(f"Unsupported image type: {type(image)}")

        # Bước 1: Detect
        # Detector có 2 lớp (bien_bao, bien_phu) và cả hai đều đưa qua classifier
        # (classifier có các mã S.5xx của biển phụ). Lớp detector thường lẫn giữa hai
        # loại với biển tròn đỏ như P.102, nên dùng NMS không phân lớp để mỗi biển
        # chỉ còn một box với điểm cao nhất.
        det_results = self.detector(
            img_for_det,
            imgsz=self.det_imgsz,
            conf=self.det_conf,
            agnostic_nms=True,
            augment=augment,
            verbose=False,
        )

        signs = []
        sign_id = 0

        for r in det_results:
            if len(r.boxes) == 0:
                continue

            for box in r.boxes:
                det_conf = float(box.conf[0])
                x1, y1, x2, y2 = [int(v) for v in box.xyxy[0].tolist()]

                # Bước 2: Crop
                crop = img_pil.crop((x1, y1, x2, y2))

                # Bước 3: Classify
                cls_results = self.classifier(crop, verbose=False)

                for cr in cls_results:
                    probs = cr.probs
                    top5_indices = probs.top5
                    top5_confs = probs.top5conf.tolist()

                    # Top 1
                    top1_idx = top5_indices[0]
                    top1_conf = top5_confs[0]
                    code = self.class_names.get(str(top1_idx), f"class_{top1_idx}")
                    name, warning, level, level_name = self._get_sign_info(code)

                    # Top 5
                    top5 = []
                    for idx, conf in zip(top5_indices, top5_confs):
                        c = self.class_names.get(str(idx), f"class_{idx}")
                        n, _, _, _ = self._get_sign_info(c)
                        top5.append({"code": c, "name": n, "confidence": round(conf, 4)})

                    sign_id += 1
                    signs.append(SignDetection(
                        sign_id=sign_id,
                        code=code,
                        name=name,
                        warning=warning,
                        level=level,
                        level_name=level_name,
                        confidence=round(top1_conf, 4),
                        det_confidence=round(det_conf, 4),
                        bbox=[x1, y1, x2, y2],
                        top5=top5,
                        advice=get_advice(code),
                    ))

        highest_level = max((s.level for s in signs), default=0)
        return PredictionResult(
            signs=signs,
            total_signs=len(signs),
            has_warning=any(s.level >= 1 for s in signs),
            highest_level=highest_level,
            highest_level_name=LEVEL_NAMES.get(highest_level, "Không xác định"),
        )
