export interface Thumbnail {
  blob: Blob
  width: number
  height: number
  /** Kích thước ảnh gốc sau khi trình duyệt áp EXIF (naturalWidth/naturalHeight) */
  sourceWidth: number
  sourceHeight: number
}

/** Kích thước ảnh thu nhỏ: giữ tỉ lệ, cạnh dài ≤ maxSide, không phóng to ảnh nhỏ */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

const LOAD_TIMEOUT_MS = 10_000

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const timer = setTimeout(() => reject(new Error('Đọc ảnh quá thời gian chờ')), LOAD_TIMEOUT_MS)
    img.onload = () => { clearTimeout(timer); resolve(img) }
    img.onerror = () => { clearTimeout(timer); reject(new Error('Không đọc được ảnh')) }
    img.src = url
  })
}

/**
 * Tạo ảnh JPEG thu nhỏ để lưu lịch sử. Trình duyệt vẽ ảnh lên canvas theo đúng chiều EXIF,
 * nên ảnh thu nhỏ đã đứng đúng chiều và không còn cờ xoay.
 */
export async function makeThumbnail(file: Blob, maxSide = 960, quality = 0.85): Promise<Thumbnail> {
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url)
    const sourceWidth = img.naturalWidth
    const sourceHeight = img.naturalHeight
    if (!(sourceWidth > 0) || !(sourceHeight > 0)) throw new Error('Ảnh không có kích thước')
    const { width, height } = fitWithin(sourceWidth, sourceHeight, maxSide)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ canvas')
    ctx.fillStyle = '#ffffff' // PNG trong suốt -> nền trắng thay vì đen khi đổi sang JPEG
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (!blob) throw new Error('Không tạo được ảnh thu nhỏ')
    return { blob, width, height, sourceWidth, sourceHeight }
  } finally {
    URL.revokeObjectURL(url)
  }
}
