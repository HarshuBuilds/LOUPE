/**
 * Durable storage for user-uploaded slides. Records live in IndexedDB as a
 * file Blob plus the metadata the tray needs to rebuild a slide on reload.
 * Every call is failure-tolerant: a missing IndexedDB (private mode, old
 * engine) or a full quota degrades to an in-memory session, never an error.
 */

export const UPLOAD_DB_NAME = 'loupe-uploads'
export const UPLOAD_DB_VERSION = 1
export const UPLOAD_STORE_NAME = 'slides'
export const MAX_STORED_UPLOADS = 5

const UPLOAD_MIME = /^image\/(jpeg|png|webp)$/i

export interface UploadedSlideRecord {
  id: string
  filename: string
  type: string
  size: number
  width: number
  height: number
  createdAt: number
  blob: Blob
}

export interface UploadStorage {
  list(): Promise<unknown[]>
  put(record: UploadedSlideRecord): Promise<void>
  remove(id: string): Promise<void>
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isPositiveNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0

/** Validate one stored record; anything malformed or partial is dropped. */
export function parseStoredUpload(value: unknown): UploadedSlideRecord | null {
  if (!isRecord(value)) return null
  const { id, filename, type, size, width, height, createdAt, blob } = value
  if (typeof id !== 'string' || !/^upload-[\w-]+$/.test(id)) return null
  if (typeof filename !== 'string' || filename.length === 0 || filename.length > 512) return null
  if (typeof type !== 'string' || !UPLOAD_MIME.test(type)) return null
  if (typeof size !== 'number' || !Number.isFinite(size) || size < 0) return null
  if (!isPositiveNumber(width) || !isPositiveNumber(height)) return null
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt) || createdAt < 0) return null
  if (typeof Blob === 'undefined' || !(blob instanceof Blob) || blob.size === 0) return null
  return { id, filename, type, size, width, height, createdAt, blob }
}

/** Filter corrupt entries, drop duplicate ids, newest first, capped at the tray limit. */
export function parseStoredUploads(values: unknown[]): UploadedSlideRecord[] {
  const seen = new Set<string>()
  const records: UploadedSlideRecord[] = []
  for (const value of values) {
    const record = parseStoredUpload(value)
    if (!record || seen.has(record.id)) continue
    seen.add(record.id)
    records.push(record)
  }
  records.sort((a, b) => b.createdAt - a.createdAt)
  return records.slice(0, MAX_STORED_UPLOADS)
}

export async function loadUploadedSlides(storage: UploadStorage | null): Promise<UploadedSlideRecord[]> {
  if (!storage) return []
  try {
    const raw = await storage.list()
    if (!Array.isArray(raw)) return []
    return parseStoredUploads(raw)
  } catch {
    return []
  }
}

export async function saveUploadedSlide(
  storage: UploadStorage | null,
  record: UploadedSlideRecord,
): Promise<boolean> {
  if (!storage) return false
  const valid = parseStoredUpload(record)
  if (!valid) return false
  try {
    await storage.put(valid)
    return true
  } catch {
    // Quota or transaction failure: the slide stays mounted for this session.
    return false
  }
}

export async function deleteUploadedSlide(
  storage: UploadStorage | null,
  id: string,
): Promise<boolean> {
  if (!storage) return false
  try {
    await storage.remove(id)
    return true
  } catch {
    return false
  }
}

/** Remove every stored upload record; returns how many records were cleared. */
export async function clearUploadedSlides(storage: UploadStorage | null): Promise<number> {
  if (!storage) return 0
  try {
    const raw = await storage.list()
    if (!Array.isArray(raw)) return 0
    const seen = new Set<string>()
    let removed = 0
    for (const entry of raw) {
      if (!entry || typeof entry !== 'object') continue
      const id = (entry as { id?: unknown }).id
      if (typeof id !== 'string' || seen.has(id)) continue
      seen.add(id)
      try {
        await storage.remove(id)
        removed++
      } catch {
        // Keep clearing the rest of the records.
      }
    }
    return removed
  } catch {
    return 0
  }
}

function openDatabase(factory: IDBFactory): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    let request: IDBOpenDBRequest
    try {
      request = factory.open(UPLOAD_DB_NAME, UPLOAD_DB_VERSION)
    } catch {
      resolve(null)
      return
    }
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(UPLOAD_STORE_NAME)) {
        db.createObjectStore(UPLOAD_STORE_NAME, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      resolve(db)
    }
    request.onerror = () => resolve(null)
    request.onblocked = () => resolve(null)
  })
}

function indexedDbStorage(db: IDBDatabase): UploadStorage {
  return {
    list: () =>
      new Promise((resolve, reject) => {
        try {
          const request = db.transaction(UPLOAD_STORE_NAME, 'readonly').objectStore(UPLOAD_STORE_NAME).getAll()
          request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : [])
          request.onerror = () => reject(request.error ?? new Error('upload store read failed'))
        } catch (error) {
          reject(error)
        }
      }),
    put: (record) =>
      new Promise((resolve, reject) => {
        try {
          const tx = db.transaction(UPLOAD_STORE_NAME, 'readwrite')
          tx.objectStore(UPLOAD_STORE_NAME).put(record)
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error ?? new Error('upload store write failed'))
          tx.onabort = () => reject(tx.error ?? new Error('upload store write aborted'))
        } catch (error) {
          reject(error)
        }
      }),
    remove: (id) =>
      new Promise((resolve, reject) => {
        try {
          const tx = db.transaction(UPLOAD_STORE_NAME, 'readwrite')
          tx.objectStore(UPLOAD_STORE_NAME).delete(id)
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error ?? new Error('upload store delete failed'))
          tx.onabort = () => reject(tx.error ?? new Error('upload store delete aborted'))
        } catch (error) {
          reject(error)
        }
      }),
  }
}

/** Open the browser database, or return null when IndexedDB is not usable. */
export async function createUploadStorage(factory?: IDBFactory | null): Promise<UploadStorage | null> {
  const idb = factory ?? (typeof indexedDB === 'undefined' ? null : indexedDB)
  if (!idb) return null
  const db = await openDatabase(idb)
  return db ? indexedDbStorage(db) : null
}

let sharedStorage: Promise<UploadStorage | null> | null = null

/** Shared browser connection; resolves to null rather than rejecting. */
export function getUploadStorage(): Promise<UploadStorage | null> {
  if (!sharedStorage) {
    sharedStorage = createUploadStorage().catch(() => null)
  }
  return sharedStorage
}
