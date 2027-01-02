/**
 * Pure upload and drag-and-drop validation. Kept free of DOM and browser code
 * so the accepted formats, size limit and messages can be unit tested directly.
 */
export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const ALLOWED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'] as const
export const MAX_UPLOAD_BYTES = 40 * 1024 * 1024

export type UploadRejection = 'empty' | 'unsupported' | 'too-large'

export interface UploadFileLike {
  name: string
  type: string
  size: number
}

export interface UploadValidation {
  valid: boolean
  reason?: UploadRejection
  message?: string
}

export function hasAllowedImageExtension(name: string): boolean {
  if (typeof name !== 'string') return false
  const lower = name.trim().toLowerCase()
  return ALLOWED_IMAGE_EXTENSIONS.some((extension) => lower.endsWith(extension))
}

function isGenericMime(type: string): boolean {
  return type === '' || type === 'application/octet-stream'
}

/** JPEG, PNG and WebP are accepted by MIME type, or by extension when the browser omits it. */
export function isAllowedImageFile(file: UploadFileLike): boolean {
  const mime = (file.type || '').trim().toLowerCase()
  if ((ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime)) return true
  return isGenericMime(mime) && hasAllowedImageExtension(file.name)
}

export function formatLimitMb(maxBytes: number = MAX_UPLOAD_BYTES): number {
  return Math.round(maxBytes / 1024 / 1024)
}

export function validateUploadFile(
  file: UploadFileLike,
  maxBytes: number = MAX_UPLOAD_BYTES,
): UploadValidation {
  if (!file || typeof file.name !== 'string') {
    return {
      valid: false,
      reason: 'unsupported',
      message: 'UNSUPPORTED FORMAT · JPEG / PNG / WEBP ONLY',
    }
  }
  if (!isAllowedImageFile(file)) {
    return {
      valid: false,
      reason: 'unsupported',
      message: 'UNSUPPORTED FORMAT · JPEG / PNG / WEBP ONLY',
    }
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      reason: 'empty',
      message: 'EMPTY FILE · CHOOSE AN IMAGE WITH PIXELS',
    }
  }
  if (file.size > maxBytes) {
    return {
      valid: false,
      reason: 'too-large',
      message: `FILE REJECTED · ${formatLimitMb(maxBytes)} MB LIMIT`,
    }
  }
  return { valid: true }
}

export interface BatchUploadSummaryInput {
  added: number
  /** Files rejected by the validator or unreadable at decode time. */
  skippedInvalid?: number
  /** Valid files that did not fit within the upload tray limit. */
  skippedOverLimit?: number
}

function safeCount(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0
  return Math.trunc(value)
}

/**
 * Concise status line for a multi-file upload, for example
 * `Added 2 images, skipped 1 invalid file`.
 */
export function formatBatchUploadSummary(input: BatchUploadSummaryInput): string {
  const added = safeCount(input.added)
  const skippedInvalid = safeCount(input.skippedInvalid)
  const skippedOverLimit = safeCount(input.skippedOverLimit)
  const parts = [`Added ${added} ${added === 1 ? 'image' : 'images'}`]
  if (skippedInvalid > 0) {
    parts.push(`skipped ${skippedInvalid} invalid ${skippedInvalid === 1 ? 'file' : 'files'}`)
  }
  if (skippedOverLimit > 0) {
    parts.push(`skipped ${skippedOverLimit} over the upload limit`)
  }
  return parts.join(', ')
}
