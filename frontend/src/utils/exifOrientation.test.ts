import { describe, expect, it } from 'vitest'
import { orientBbox, readFileOrientation, readJpegOrientation, type ExifOrientation } from './exifOrientation'

/** Tạo phần đầu JPEG tối thiểu: SOI + (APP0) + APP1 Exif có 1 tag Orientation */
function jpegWithOrientation(value: number, little = false, withApp0 = true): Uint8Array<ArrayBuffer> {
  const u16 = (n: number) => (little ? [n & 0xff, n >> 8] : [n >> 8, n & 0xff])
  const u32 = (n: number) => (little ? [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, n >>> 24] : [n >>> 24, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff])
  const tiff = [
    ...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8), // header, IFD0 ở offset 8
    ...u16(2), // 2 entry: một tag khác rồi mới tới Orientation
    ...u16(0x010f), ...u16(2), ...u32(1), ...u32(0),
    ...u16(0x0112), ...u16(3), ...u32(1), ...u16(value), 0, 0,
    ...u32(0),
  ]
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]
  const app1 = [0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 0xff, ...exif]
  const app0 = withApp0 ? [0xff, 0xe0, 0, 4, 0x4a, 0x46] : []
  return new Uint8Array([0xff, 0xd8, ...app0, ...app1, 0xff, 0xda, 0, 2])
}

describe('readJpegOrientation', () => {
  it.each([1, 3, 6, 8])('đọc được orientation %s (big-endian, có APP0 trước)', (v) => {
    expect(readJpegOrientation(jpegWithOrientation(v).buffer)).toBe(v)
  })

  it('đọc được dạng little-endian (Intel), không có APP0', () => {
    expect(readJpegOrientation(jpegWithOrientation(6, true, false).buffer)).toBe(6)
  })

  it.each([
    ['không phải JPEG', new Uint8Array([0x89, 0x50, 0x4e, 0x47])],
    ['JPEG không có EXIF', new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2])],
    ['giá trị ngoài 1..8', jpegWithOrientation(9)],
    ['dữ liệu bị cắt cụt', jpegWithOrientation(6).slice(0, 30)],
    ['buffer rỗng', new Uint8Array([])],
  ])('%s -> 1', (_, bytes) => {
    expect(readJpegOrientation(bytes.buffer as ArrayBuffer)).toBe(1)
  })

  it('readFileOrientation: chỉ đọc JPEG, PNG luôn là 1', async () => {
    const bytes = jpegWithOrientation(6)
    expect(await readFileOrientation(new Blob([bytes], { type: 'image/jpeg' }))).toBe(6)
    expect(await readFileOrientation(new Blob([bytes], { type: 'image/png' }))).toBe(1)
  })
})

describe('orientBbox: hệ pixel thô (backend) -> hệ ảnh đang hiển thị', () => {
  // Ảnh thô 200x100, khung ở góc trên-trái [10, 20, 50, 40]
  const raw = [10, 20, 50, 40]
  it.each<[ExifOrientation, number, number, number[]]>([
    [1, 200, 100, [10, 20, 50, 40]],
    [2, 200, 100, [150, 20, 190, 40]], // lật ngang
    [3, 200, 100, [150, 60, 190, 80]], // xoay 180°
    [4, 200, 100, [10, 60, 50, 80]], // lật dọc
    [5, 100, 200, [20, 10, 40, 50]], // chuyển vị
    [6, 100, 200, [60, 10, 80, 50]], // xoay 90° CW: góc trên-trái -> góc trên-phải
    [7, 100, 200, [60, 150, 80, 190]],
    [8, 100, 200, [20, 150, 40, 190]], // xoay 90° CCW: góc trên-trái -> góc dưới-trái
  ])('orientation %s', (o, w, h, expected) => {
    expect(orientBbox(raw, w, h, o)).toEqual(expected)
  })

  it('bbox sai dạng trả nguyên', () => {
    expect(orientBbox(undefined, 10, 10, 6)).toBeUndefined()
  })
})
