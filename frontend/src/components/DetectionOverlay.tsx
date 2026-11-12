import { useEffect, useState, type CSSProperties, type SyntheticEvent } from 'react'
import type { Sign } from '../api/types'
import { bboxToPercent, toLevel } from '../utils/detection'
import { orientBbox, readFileOrientation, type ExifOrientation } from '../utils/exifOrientation'

interface Props {
  /** Ảnh đã gửi đi nhận diện (cùng file với request /predict) */
  file: File
  signs: readonly Sign[]
}

interface NaturalSize {
  width: number
  height: number
}

/**
 * T7: ảnh kết quả có vẽ bounding box.
 * bbox của backend là pixel trên ảnh gốc -> đổi sang % theo naturalWidth/naturalHeight,
 * nên khung luôn khớp ảnh khi màn hình resize, với cả ảnh dọc lẫn ảnh ngang.
 * Ảnh JPEG có cờ xoay EXIF (ảnh dọc từ điện thoại) được đổi toạ độ cho khớp ảnh đang hiển thị.
 */
export function DetectionOverlay({ file, signs }: Props) {
  const [url, setUrl] = useState<string | null>(null)
  const [size, setSize] = useState<NaturalSize | null>(null)
  const [orientation, setOrientation] = useState<ExifOrientation | null>(null)

  // Object URL riêng cho ảnh kết quả, giải phóng khi đổi ảnh / rời trang (an toàn với StrictMode).
  // Đồng thời đọc cờ xoay EXIF; chưa đọc xong thì chưa vẽ khung để không bị nháy khung sai chỗ.
  useEffect(() => {
    let alive = true
    const next = URL.createObjectURL(file)
    // oxlint-disable-next-line react/set-state-in-effect
    setUrl(next)
    setSize(null)
    setOrientation(null)
    void readFileOrientation(file).then((value) => {
      if (alive) setOrientation(value)
    })
    return () => {
      alive = false
      URL.revokeObjectURL(next)
      setUrl(null)
    }
  }, [file])

  const onLoad = (e: SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: width, naturalHeight: height } = e.currentTarget
    setSize(width > 0 && height > 0 ? { width, height } : null)
  }

  if (!url) return null

  // Khung ảnh có đúng tỉ lệ ảnh gốc: ảnh lấp đầy khung (không letterbox) nên % của khung = % của ảnh.
  const stageStyle: CSSProperties | undefined = size
    ? {
        aspectRatio: `${size.width} / ${size.height}`,
        width: `min(100%, calc(var(--overlay-max-h) * ${size.width / size.height}))`,
      }
    : undefined

  const boxes = size && orientation
    ? signs.flatMap((sign) => {
        const bbox = orientBbox(sign.bbox, size.width, size.height, orientation)
        const box = bboxToPercent(bbox, size.width, size.height)
        return box ? [{ sign, box }] : []
      })
    : []

  return (
    <figure className="overlay" data-testid="detection-overlay">
      <div className="overlay-stage" data-ready={size ? 'true' : undefined} style={stageStyle}>
        <img
          src={url}
          alt={`Ảnh kết quả nhận diện: ${signs.length} biển báo được đánh dấu`}
          onLoad={onLoad}
        />
        {boxes.map(({ sign, box }) => (
          <div
            key={sign.sign_id}
            className={`bbox bbox-${toLevel(sign.level)}`}
            data-testid="bbox"
            data-sign-id={sign.sign_id}
            aria-hidden="true"
            style={{
              left: `${box.left}%`,
              top: `${box.top}%`,
              width: `${box.width}%`,
              height: `${box.height}%`,
            }}
          >
            {/* Nhãn đặt cạnh khung (không đè lên biển xếp chồng phía trên); sát mép phải thì đặt bên trái */}
            <span className={`bbox-tag${box.left + box.width > 75 ? ' left' : ''}`}>
              #{sign.sign_id} {sign.code}
            </span>
          </div>
        ))}
      </div>
    </figure>
  )
}
