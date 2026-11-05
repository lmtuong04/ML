import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ImageUpload } from './ImageUpload'

// jsdom chưa có URL.createObjectURL
beforeEach(() => {
  let n = 0
  URL.createObjectURL = vi.fn(() => `blob:preview-${++n}`)
  URL.revokeObjectURL = vi.fn()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Bọc ImageUpload giống DetectPage: giữ file trong state của trang cha */
function Harness({ onFileChange }: { onFileChange: (f: File | null) => void }) {
  const [file, setFile] = useState<File | null>(null)
  return (
    <ImageUpload
      file={file}
      onFileChange={(f) => {
        onFileChange(f)
        setFile(f)
      }}
    />
  )
}

const setup = () => {
  const onFileChange = vi.fn()
  const fetchSpy = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', fetchSpy)
  // applyAccept: false -> mô phỏng người dùng chọn "All files" trong hộp thoại và cố chọn file sai
  const user = userEvent.setup({ applyAccept: false })
  render(<Harness onFileChange={onFileChange} />)
  const input = screen.getByTestId('file-input') as HTMLInputElement
  return { user, input, onFileChange, fetchSpy }
}

describe('<ImageUpload />', () => {
  it('input chỉ chấp nhận jpg/jpeg/png', () => {
    const { input } = setup()
    expect(input.accept).toBe('.jpg,.jpeg,.png,image/jpeg,image/png')
  })

  it('chọn ảnh hợp lệ -> hiện preview ngay', async () => {
    const { user, input, onFileChange } = setup()
    const file = new File(['img'], 'bien-bao.png', { type: 'image/png' })

    await user.upload(input, file)

    const img = await screen.findByRole('img', { name: /bien-bao\.png/ })
    expect(img.getAttribute('src')).toMatch(/^blob:preview-/)
    expect(onFileChange).toHaveBeenCalledExactlyOnceWith(file)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['baocao.pdf', 'application/pdf'],
    ['vanban.doc', 'application/msword'],
    ['ghichu.txt', 'text/plain'],
  ])('file sai (%s) -> báo lỗi, không preview, không gọi API', async (name, type) => {
    const { user, input, onFileChange, fetchSpy } = setup()

    await user.upload(input, new File(['x'], name, { type }))

    expect(screen.getByRole('alert').textContent).toContain('Chỉ chấp nhận ảnh JPG, JPEG hoặc PNG')
    expect(screen.queryByRole('img')).toBeNull()
    expect(onFileChange).not.toHaveBeenCalled()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('file quá 10 MB -> báo lỗi dung lượng', async () => {
    const { user, input, onFileChange } = setup()
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'to.jpg', { type: 'image/jpeg' })

    await user.upload(input, big)

    expect(screen.getByRole('alert').textContent).toContain('quá lớn')
    expect(onFileChange).not.toHaveBeenCalled()
  })

  it('đang có ảnh mà chọn tiếp file sai -> giữ ảnh cũ, hiện lỗi', async () => {
    const { user, input, onFileChange } = setup()
    await user.upload(input, new File(['img'], 'a.jpg', { type: 'image/jpeg' }))
    await user.upload(input, new File(['x'], 'b.pdf', { type: 'application/pdf' }))

    expect(screen.getByRole('img', { name: /a\.jpg/ })).toBeTruthy()
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(onFileChange).toHaveBeenCalledTimes(1)
  })

  it('kéo thả ảnh hợp lệ -> hiện preview', async () => {
    const { onFileChange } = setup()
    const file = new File(['img'], 'keo-tha.jpeg', { type: 'image/jpeg' })

    fireEvent.drop(screen.getByText('Kéo thả ảnh vào đây').parentElement!, {
      dataTransfer: { files: [file] },
    })

    expect(await screen.findByRole('img', { name: /keo-tha\.jpeg/ })).toBeTruthy()
    expect(onFileChange).toHaveBeenCalledWith(file)
  })

  it('bấm "Bỏ ảnh" -> quay về khung chọn ảnh và giải phóng URL preview', async () => {
    const { user, input } = setup()
    await user.upload(input, new File(['img'], 'a.png', { type: 'image/png' }))

    await user.click(screen.getByRole('button', { name: 'Bỏ ảnh' }))

    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.getByText('Kéo thả ảnh vào đây')).toBeTruthy()
    expect(URL.revokeObjectURL).toHaveBeenCalled()
  })
})
