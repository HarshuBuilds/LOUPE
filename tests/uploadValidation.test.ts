import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  formatLimitMb,
  hasAllowedImageExtension,
  isAllowedImageFile,
  validateUploadFile,
} from '../src/lib/uploadValidation.ts'

test('upload validation constants list the supported image formats', () => {
  assert.deepEqual([...ALLOWED_IMAGE_MIME_TYPES], ['image/jpeg', 'image/png', 'image/webp'])
  assert.deepEqual([...ALLOWED_IMAGE_EXTENSIONS], ['.jpg', '.jpeg', '.png', '.webp'])
  assert.equal(MAX_UPLOAD_BYTES, 40 * 1024 * 1024)
  assert.equal(formatLimitMb(), 40)
})

test('hasAllowedImageExtension matches case-insensitively', () => {
  assert.equal(hasAllowedImageExtension('photo.JPG'), true)
  assert.equal(hasAllowedImageExtension('photo.jpeg'), true)
  assert.equal(hasAllowedImageExtension('photo.PnG'), true)
  assert.equal(hasAllowedImageExtension('photo.webp'), true)
  assert.equal(hasAllowedImageExtension('photo.gif'), false)
  assert.equal(hasAllowedImageExtension('photo.png.exe'), false)
  assert.equal(hasAllowedImageExtension(''), false)
})

test('isAllowedImageFile accepts allowed MIME types and extension-only drops', () => {
  assert.equal(isAllowedImageFile({ name: 'a.bin', type: 'image/jpeg', size: 10 }), true)
  assert.equal(isAllowedImageFile({ name: 'a', type: 'image/png', size: 10 }), true)
  assert.equal(isAllowedImageFile({ name: 'a', type: 'image/webp', size: 10 }), true)
  assert.equal(isAllowedImageFile({ name: 'photo.JPG', type: '', size: 10 }), true)
  assert.equal(isAllowedImageFile({ name: 'photo.png', type: 'application/octet-stream', size: 10 }), true)
})

test('isAllowedImageFile rejects disallowed MIME types and extensions', () => {
  assert.equal(isAllowedImageFile({ name: 'photo.png', type: 'application/pdf', size: 10 }), false)
  assert.equal(isAllowedImageFile({ name: 'photo.gif', type: 'image/gif', size: 10 }), false)
  assert.equal(isAllowedImageFile({ name: 'notes.txt', type: '', size: 10 }), false)
  assert.equal(isAllowedImageFile({ name: 'photo.svg', type: 'image/svg+xml', size: 10 }), false)
})

test('validateUploadFile accepts a valid image at the size limit', () => {
  assert.deepEqual(validateUploadFile({ name: 'photo.jpg', type: 'image/jpeg', size: 1 }), {
    valid: true,
  })
  assert.deepEqual(
    validateUploadFile({ name: 'photo.jpg', type: 'image/jpeg', size: MAX_UPLOAD_BYTES }),
    { valid: true },
  )
})

test('validateUploadFile rejects unsupported formats with a clear message', () => {
  assert.deepEqual(validateUploadFile({ name: 'notes.txt', type: 'text/plain', size: 10 }), {
    valid: false,
    reason: 'unsupported',
    message: 'UNSUPPORTED FORMAT · JPEG / PNG / WEBP ONLY',
  })
})

test('validateUploadFile rejects empty files', () => {
  assert.equal(validateUploadFile({ name: 'photo.png', type: 'image/png', size: 0 }).reason, 'empty')
  assert.equal(
    validateUploadFile({ name: 'photo.png', type: 'image/png', size: Number.NaN }).reason,
    'empty',
  )
  assert.match(
    validateUploadFile({ name: 'photo.png', type: 'image/png', size: 0 }).message ?? '',
    /EMPTY FILE/,
  )
})

test('validateUploadFile rejects oversized files against the default and custom limit', () => {
  const over = validateUploadFile({
    name: 'photo.webp',
    type: 'image/webp',
    size: MAX_UPLOAD_BYTES + 1,
  })
  assert.equal(over.valid, false)
  assert.equal(over.reason, 'too-large')
  assert.equal(over.message, 'FILE REJECTED · 40 MB LIMIT')

  const custom = validateUploadFile(
    { name: 'photo.webp', type: 'image/webp', size: 2 * 1024 * 1024 },
    1024 * 1024,
  )
  assert.equal(custom.valid, false)
  assert.equal(custom.reason, 'too-large')
  assert.equal(custom.message, 'FILE REJECTED · 1 MB LIMIT')
})
