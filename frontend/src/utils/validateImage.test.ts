import { describe, expect, it } from 'vitest'
import { MAX_FILE_SIZE, validateImageFile } from './validateImage'

const make = (name: string, type: string, size = 100) =>
  new File([new Uint8Array(size)], name, { type })

describe('validateImageFile()', () => {
  it.each([
    ['anh.jpg', 'image/jpeg'],
    ['anh.JPEG', 'image/jpeg'],
    ['bien-bao.png', 'image/png'],
    ['khong-co-mime.jpg', ''], // một số trình duyệt để trống type
  ])('chấp nhận %s', (name, type) => {
    expect(validateImageFile(make(name, type))).toEqual({ ok: true })
  })

  it.each([
    ['baocao.pdf', 'application/pdf'],
    ['ghichu.txt', 'text/plain'],
    ['vanban.doc', 'application/msword'],
    ['anh.gif', 'image/gif'],
    ['anh.webp', 'image/webp'],
    ['khongduoi', ''],
  ])('từ chối %s', (name, type) => {
    const r = validateImageFile(make(name, type))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('Chỉ chấp nhận ảnh JPG, JPEG hoặc PNG')
  })

  it('từ chối file đổi đuôi: tên .jpg nhưng nội dung là PDF', () => {
    expect(validateImageFile(make('gia.jpg', 'application/pdf')).ok).toBe(false)
  })

  it('từ chối file quá 10 MB', () => {
    const r = validateImageFile(make('to.png', 'image/png', MAX_FILE_SIZE + 1))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('quá lớn')
  })

  it('chấp nhận file đúng 10 MB', () => {
    expect(validateImageFile(make('vua.png', 'image/png', MAX_FILE_SIZE)).ok).toBe(true)
  })

  it('từ chối file rỗng', () => {
    expect(validateImageFile(make('rong.jpg', 'image/jpeg', 0)).ok).toBe(false)
  })
})
