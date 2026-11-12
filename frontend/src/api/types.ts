/** Mức cảnh báo: 0 = Thông tin, 1 = Chú ý, 2 = Nguy hiểm (khớp backend sign_info_vn.py) */
export type WarningLevel = 0 | 1 | 2

export interface Top5Item {
  code: string
  name: string
  confidence: number
}

/** Một biển báo được nhận diện (khớp dataclass SignDetection ở backend/src/models.py) */
export interface Sign {
  sign_id: number
  code: string
  name: string
  warning: string
  level: WarningLevel
  level_name: string
  confidence: number // độ tin cậy của classifier, 0..1
  det_confidence: number // độ tin cậy của detector, 0..1
  bbox: [number, number, number, number] // [x1, y1, x2, y2], pixel trên ảnh gốc
  top5: Top5Item[]
  /** Lời khuyên cho người lái (sign_advice_vn.py); "" với biển chỉ mang tính thông tin */
  advice?: string
}

/** Response của POST /predict (khớp app.py) */
export interface PredictResponse {
  filename: string
  inference_time_ms: number
  total_signs: number
  has_warning: boolean
  highest_level: WarningLevel
  highest_level_name: string
  signs: Sign[]
}

/** Response của GET /health */
export interface HealthResponse {
  status: string
  model_loaded: boolean
  /** Server có giọng đọc tiếng Việt (GET /tts) */
  tts_loaded?: boolean
  detector: string
  classifier: string
}
