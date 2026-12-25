import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createUploadStorage,
  deleteUploadedSlide,
  getUploadStorage,
  loadUploadedSlides,
  MAX_STORED_UPLOADS,
  parseStoredUpload,
  saveUploadedSlide,
} from '../src/lib/uploadStore.ts'
import type { UploadedSlideRecord, UploadStorage } from '../src/lib/uploadStore.ts'

class MemoryUploadStorage implements UploadStorage {
  records = new Map<string, unknown>()
  failPut = false
  failList = false
  failRemove = false

  async list(): Promise<unknown[]> {
    if (this.failList) throw new Error('list failed')
    return [...this.records.values()]
  }

  async put(record: UploadedSlideRecord): Promise<void> {
    if (this.failPut) throw new Error('QuotaExceededError')
    this.records.set(record.id, record)
  }

  async remove(id: string): Promise<void> {
    if (this.failRemove) throw new Error('delete failed')
    this.records.delete(id)
  }
}

function makeBlob(bytes: number[] = [1, 2, 3, 4], type = 'image/png'): Blob {
  return new Blob([new Uint8Array(bytes)], { type })
}

function makeRecord(overrides: Partial<UploadedSlideRecord> = {}): UploadedSlideRecord {
  return {
    id: 'upload-1001',
    filename: 'poster.png',
    type: 'image/png',
    size: 4,
    width: 640,
    height: 480,
    createdAt: 1000,
    blob: makeBlob(),
    ...overrides,
  }
}

test('save then load round-trips the blob and metadata', async () => {
  const storage = new MemoryUploadStorage()
  const record = makeRecord()
  assert.equal(await saveUploadedSlide(storage, record), true)

  const loaded = await loadUploadedSlides(storage)
  assert.equal(loaded.length, 1)
  const first = loaded[0]
  assert.equal(first.id, record.id)
  assert.equal(first.filename, record.filename)
  assert.equal(first.type, record.type)
  assert.equal(first.size, record.size)
  assert.equal(first.width, record.width)
  assert.equal(first.height, record.height)
  assert.equal(first.createdAt, record.createdAt)
  assert.ok(first.blob instanceof Blob)
  assert.deepEqual([...new Uint8Array(await first.blob.arrayBuffer())], [1, 2, 3, 4])
})

test('load orders newest first and caps at the tray limit', async () => {
  const storage = new MemoryUploadStorage()
  for (let i = 0; i < MAX_STORED_UPLOADS + 2; i++) {
    await saveUploadedSlide(storage, makeRecord({ id: `upload-${i}`, createdAt: 100 + i }))
  }
  const loaded = await loadUploadedSlides(storage)
  assert.equal(loaded.length, MAX_STORED_UPLOADS)
  assert.deepEqual(
    loaded.map((record) => record.id),
    ['upload-6', 'upload-5', 'upload-4', 'upload-3', 'upload-2'],
  )
})

test('delete removes the stored record', async () => {
  const storage = new MemoryUploadStorage()
  await saveUploadedSlide(storage, makeRecord({ id: 'upload-a', createdAt: 1 }))
  await saveUploadedSlide(storage, makeRecord({ id: 'upload-b', createdAt: 2 }))

  assert.equal(await deleteUploadedSlide(storage, 'upload-a'), true)
  const loaded = await loadUploadedSlides(storage)
  assert.deepEqual(
    loaded.map((record) => record.id),
    ['upload-b'],
  )
})

test('corrupt records are filtered and duplicate ids dropped', async () => {
  const valid = makeRecord({ id: 'upload-good', createdAt: 5 })
  const storage = new MemoryUploadStorage()
  const junk: unknown[] = [
    null,
    undefined,
    'upload-good',
    [],
    {},
    { ...valid, id: 'slide-1' },
    { ...valid, id: 'upload-' },
    { ...valid, id: 'upload-empty-name', filename: '' },
    { ...valid, id: 'upload-gif', type: 'image/gif' },
    { ...valid, id: 'upload-zero-width', width: 0 },
    { ...valid, id: 'upload-nan-height', height: Number.NaN },
    { ...valid, id: 'upload-negative-size', size: -1 },
    { ...valid, id: 'upload-bad-date', createdAt: Number.POSITIVE_INFINITY },
    { ...valid, id: 'upload-no-blob', blob: 'not a blob' },
    { ...valid, id: 'upload-empty-blob', blob: new Blob([]) },
  ]
  for (const entry of junk) storage.records.set(String((entry as { id?: unknown } | null)?.id ?? Math.random()), entry)
  storage.records.set('primary', valid)
  storage.records.set('duplicate', { ...valid, filename: 'other.png' })

  const loaded = await loadUploadedSlides(storage)
  assert.equal(loaded.length, 1)
  assert.equal(loaded[0].id, 'upload-good')
  assert.equal(parseStoredUpload(null), null)
  assert.notEqual(parseStoredUpload(valid), null)
})

test('invalid records are rejected before they reach storage', async () => {
  const storage = new MemoryUploadStorage()
  const saved = await saveUploadedSlide(storage, makeRecord({ type: 'image/gif' }))
  assert.equal(saved, false)
  assert.equal(storage.records.size, 0)
})

test('unavailable storage falls back without throwing', async () => {
  assert.deepEqual(await loadUploadedSlides(null), [])
  assert.equal(await saveUploadedSlide(null, makeRecord()), false)
  assert.equal(await deleteUploadedSlide(null, 'upload-1001'), false)
})

test('storage failures fall back without throwing', async () => {
  const storage = new MemoryUploadStorage()
  const kept = makeRecord({ id: 'upload-kept', createdAt: 1 })
  assert.equal(await saveUploadedSlide(storage, kept), true)

  storage.failPut = true
  assert.equal(await saveUploadedSlide(storage, makeRecord({ id: 'upload-new', createdAt: 2 })), false)
  assert.equal(storage.records.size, 1)

  storage.failList = true
  assert.deepEqual(await loadUploadedSlides(storage), [])

  storage.failRemove = true
  assert.equal(await deleteUploadedSlide(storage, kept.id), false)
  assert.equal(storage.records.size, 1)
})

test('IndexedDB unavailable in this environment resolves to null storage', async () => {
  assert.equal(typeof indexedDB, 'undefined')
  assert.equal(await createUploadStorage(), null)
  assert.equal(await getUploadStorage(), null)

  const broken = {
    open() {
      throw new Error('IDB blocked')
    },
  } as unknown as IDBFactory
  assert.equal(await createUploadStorage(broken), null)
})
