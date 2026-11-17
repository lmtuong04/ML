import { useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { ACCEPT_ATTR, formatBytes, validateImageFile } from '../utils/validateImage'
import { UploadIcon } from './icons'

interface Props {
  /** Ảnh hợp lệ đang được chọn (null = chưa chọn) */
  file: File | null
  /** Chỉ được gọi với file ĐÃ qua kiểm tra, hoặc null khi người dùng bỏ ảnh */
  onFileChange: (file: File | null) => void
}

/** Khu vực chọn / kéo thả ảnh, kiểm tra định dạng + dung lượng và hiện ảnh xem trước */
export function ImageUpload({ file, onFileChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const inputId = useId()
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  // Tạo object URL xem trước cho ảnh và giải phóng khi đổi ảnh / rời trang.
  // Object URL là tài nguyên ngoài React nên tạo + revoke trong effect (an toàn với StrictMode).
  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    // oxlint-disable-next-line react/set-state-in-effect
    setPreviewUrl(url)
    return () => {
      URL.revokeObjectURL(url)
      setPreviewUrl(null)
    }
  }, [file])

  const handleFiles = (files: FileList | null | undefined) => {
    const picked = files?.[0]
    if (!picked) return
    if (files.length > 1) {
      setError('Chỉ chọn một ảnh mỗi lần.')
      return
    }
    const result = validateImageFile(picked)
    if (!result.ok) {
      // File sai: báo lỗi, KHÔNG báo lên trang cha -> không có gì được gửi tới API
      setError(result.error)
      return
    }
    setError(null)
    onFileChange(picked)
  }

  const onInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    handleFiles(e.target.files)
    e.target.value = '' // cho phép chọn lại đúng file vừa chọn
  }

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(false)
    handleFiles(e.dataTransfer.files)
  }

  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    if (!dragging) setDragging(true)
  }

  const openPicker = () => inputRef.current?.click()

  const clear = () => {
    setError(null)
    onFileChange(null)
  }

  return (
    <div className="upload">
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={ACCEPT_ATTR}
        className="visually-hidden"
        tabIndex={-1} // T11: ô ẩn, mở bằng nút "Chọn ảnh" nên không để làm điểm dừng Tab vô hình
        aria-label="Chọn ảnh biển báo"
        data-testid="file-input"
        onChange={onInputChange}
      />

      {file && previewUrl ? (
        <figure className="preview" onDragOver={onDragOver} onDrop={onDrop}>
          <img src={previewUrl} alt={`Ảnh xem trước: ${file.name}`} />
          <figcaption>
            <span className="preview-name" title={file.name}>
              {file.name}
            </span>
            <span className="preview-size">{formatBytes(file.size)}</span>
          </figcaption>
          <div className="preview-actions">
            <button type="button" className="btn-outline" onClick={openPicker}>
              Chọn ảnh khác
            </button>
            <button type="button" className="btn-ghost" onClick={clear}>
              Bỏ ảnh
            </button>
          </div>
        </figure>
      ) : (
        <div
          className={`drop${dragging ? ' dragging' : ''}`}
          onDragOver={onDragOver}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <span className="icon-circle">
            <UploadIcon size={26} />
          </span>
          <div className="drop-title">Kéo thả ảnh vào đây</div>
          <div className="drop-sub">JPG, JPEG hoặc PNG · tối đa 10 MB</div>
          <button type="button" className="btn-primary" onClick={openPicker}>
            Chọn ảnh
          </button>
        </div>
      )}

      {error && (
        <p className="upload-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
