/**
 * Backend mở ảnh bằng PIL và KHÔNG xoay theo EXIF, nên bbox nằm trong hệ pixel THÔ của file.
 * Trình duyệt thì hiển thị ảnh đã xoay theo EXIF (ảnh dọc chụp từ điện thoại thường là pixel ngang + cờ xoay).
 * File này đọc cờ Orientation của JPEG và đổi bbox sang hệ toạ độ ảnh đang hiển thị.
 */

/** Giá trị tag EXIF Orientation (0x0112): 1 = bình thường, 2..8 = lật/xoay */
export type ExifOrientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

const SCAN_BYTES = 128 * 1024 // EXIF luôn nằm ở đầu file JPEG

/** Đọc Orientation từ buffer JPEG. Không phải JPEG / không có EXIF / dữ liệu hỏng -> 1 */
export function readJpegOrientation(buffer: ArrayBuffer): ExifOrientation {
  const view = new DataView(buffer)
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return 1 // thiếu SOI
  let offset = 2
  while (offset + 4 <= view.byteLength) {
    const marker = view.getUint16(offset)
    if ((marker & 0xff00) !== 0xff00 || marker === 0xffda || marker === 0xffd9) return 1 // hết header
    const length = view.getUint16(offset + 2)
    if (length < 2) return 1
    const isExif = marker === 0xffe1 && offset + 10 <= view.byteLength
      && view.getUint32(offset + 4) === 0x45786966 // "Exif"
      && view.getUint16(offset + 8) === 0
    if (isExif) return readTiffOrientation(view, offset + 10, Math.min(offset + 2 + length, view.byteLength))
    offset += 2 + length
  }
  return 1
}

function readTiffOrientation(view: DataView, start: number, end: number): ExifOrientation {
  if (start + 8 > end) return 1
  const order = view.getUint16(start)
  const little = order === 0x4949 // "II"
  if (!little && order !== 0x4d4d) return 1 // "MM"
  if (view.getUint16(start + 2, little) !== 42) return 1
  const ifd = start + view.getUint32(start + 4, little)
  if (ifd + 2 > end) return 1
  const count = view.getUint16(ifd, little)
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12
    if (entry + 12 > end) return 1
    if (view.getUint16(entry, little) === 0x0112) {
      const value = view.getUint16(entry + 8, little)
      return value >= 1 && value <= 8 ? (value as ExifOrientation) : 1
    }
  }
  return 1
}

/** Đọc Orientation của file ảnh người dùng chọn (chỉ JPEG có EXIF xoay; PNG -> 1) */
export async function readFileOrientation(file: Blob): Promise<ExifOrientation> {
  if (file.type !== 'image/jpeg') return 1
  try {
    return readJpegOrientation(await file.slice(0, SCAN_BYTES).arrayBuffer())
  } catch {
    return 1
  }
}

/**
 * Đổi bbox [x1, y1, x2, y2] từ hệ pixel thô (backend) sang hệ ảnh đang hiển thị (đã xoay theo EXIF).
 * displayWidth/displayHeight là naturalWidth/naturalHeight của <img> (trình duyệt đã áp EXIF).
 * bbox không đúng dạng thì trả nguyên để bboxToPercent loại bỏ.
 */
export function orientBbox(
  bbox: unknown,
  displayWidth: number,
  displayHeight: number,
  orientation: ExifOrientation,
): unknown {
  if (orientation === 1 || !Array.isArray(bbox) || bbox.length !== 4) return bbox
  const [x1, y1, x2, y2] = bbox.map(Number)
  const swapped = orientation >= 5
  const W = swapped ? displayHeight : displayWidth // kích thước pixel thô
  const H = swapped ? displayWidth : displayHeight
  const map = (x: number, y: number): [number, number] => {
    switch (orientation) {
      case 2: return [W - x, y] // lật ngang
      case 3: return [W - x, H - y] // xoay 180°
      case 4: return [x, H - y] // lật dọc
      case 5: return [y, x] // chuyển vị
      case 6: return [H - y, x] // xoay 90° chiều kim đồng hồ
      case 7: return [H - y, W - x] // chuyển vị chéo phụ
      case 8: return [y, W - x] // xoay 90° ngược chiều kim đồng hồ
      default: return [x, y]
    }
  }
  const [ax, ay] = map(x1, y1)
  const [bx, by] = map(x2, y2)
  return [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)]
}
