/** Đuôi file được chấp nhận (viết thường, có dấu chấm) */
export const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png'] as const
/** MIME type tương ứng. Một số trình duyệt để trống type, khi đó chỉ dựa vào đuôi file. */
export const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png'] as const
/** Dung lượng tối đa: 10 MB */
export const MAX_FILE_SIZE = 10 * 1024 * 1024

/** Chuỗi cho thuộc tính accept của <input type="file"> */
export const ACCEPT_ATTR = [...ALLOWED_EXTENSIONS, ...ALLOWED_MIME_TYPES].join(',')

export type ValidationResult = { ok: true } | { ok: false; error: string }

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot).toLowerCase()
}

/**
 * Kiểm tra file người dùng chọn TRƯỚC khi gửi lên backend.
 * Cả đuôi file lẫn MIME type (nếu có) đều phải hợp lệ, để chặn trường hợp
 * đổi tên "baocao.pdf" thành "baocao.jpg".
 */
export function validateImageFile(file: File): ValidationResult {
  const ext = extensionOf(file.name)
  const extOk = (ALLOWED_EXTENSIONS as readonly string[]).includes(ext)
  const mimeOk = file.type === '' || (ALLOWED_MIME_TYPES as readonly string[]).includes(file.type)

  if (!extOk || !mimeOk) {
    const shown = ext ? `"${ext}"` : 'không có đuôi'
    return {
      ok: false,
      error: `File "${file.name}" không hợp lệ (${shown}). Chỉ chấp nhận ảnh JPG, JPEG hoặc PNG.`,
    }
  }
  if (file.size === 0) {
    return { ok: false, error: `File "${file.name}" rỗng (0 byte).` }
  }
  if (file.size > MAX_FILE_SIZE) {
    return {
      ok: false,
      error: `File "${file.name}" quá lớn (${formatBytes(file.size)}). Dung lượng tối đa là ${formatBytes(MAX_FILE_SIZE)}.`,
    }
  }
  return { ok: true }
}
