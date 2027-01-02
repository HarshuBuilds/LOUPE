import { summarizeExif } from './exif'
import { computeDHash } from './imageHash'
import type { ExifSummary } from './exif'
import {
  MAX_WORKING_EDGE,
  assertCanvasReadable,
  buildLuminance,
  canvasFromPixels,
  clampToWorking,
  findChromaSeed,
} from './layers'
import { MAX_UPLOAD_EDGE, MAX_UPLOAD_PIXELS, readImageSize } from './imageSize'
import { decodeInWorker, opticsWorkerSupported } from './opticsWorker'
import { StaleResultError } from './requestGuard'
import type { RequestToken } from './requestGuard'
import type { ForensicInfo, Specimen, SpecimenProvenance } from './types'
import { MAX_UPLOAD_BYTES } from './uploadValidation'

export interface LoadOptions {
  /** Returns true when a newer load or slide switch superseded this request. */
  isStale?: () => boolean
}

const BASE = import.meta.env.BASE_URL

export const MAX_UPLOAD_SLIDES = 5
export { MAX_UPLOAD_BYTES }

const PLAN = [
  { slot: '01-camera-exif.jpg', label: 'SPECIMEN 01', role: 'EXIF / PRIVACY' },
  { slot: '02-color-study.jpg', label: 'SPECIMEN 02', role: 'COLOUR / PRINT' },
  { slot: '03-forensic-edit.jpg', label: 'SPECIMEN 03', role: 'FORENSIC SPLICE' },
] as const

const DECODE_FAILED = 'Decode failed — this file is not a readable JPEG, PNG or WebP'

interface CreditsFile {
  specimens: Array<{
    slot: string
    role: string
    source: {
      title: string
      page: string
      license: string
      licenseUrl?: string
      usageTerms: string
      artist: string
    }
    output: { width: number; height: number; bytes: number }
    forensic?: ForensicInfo
  }>
}

/**
 * A specimen reduced to its working resolution, with everything the table needs
 * to sample it. Decoding happens in the optics worker where possible, straight
 * to the working edge, so a 50 MP file never becomes a full-size bitmap.
 */
interface Prepared {
  canvas: HTMLCanvasElement
  source: Blob
  w: number
  h: number
  nativeWidth: number
  nativeHeight: number
  decodeMs: number
  lum: Uint8Array
  chromaSeed: { x: number; y: number }
  exif: ExifSummary
  bytes: number
}

/**
 * Main-thread fallback decode, still resized where the header tells us the
 * dimensions. Engines without a worker keep working, just without the offload.
 */
async function decodeBitmap(
  blob: Blob,
  header: { width: number; height: number } | null,
): Promise<ImageBitmap> {
  const longer = header ? Math.max(header.width, header.height) : 0
  const scale = longer ? Math.min(1, MAX_WORKING_EDGE / longer) : 1
  const resize: ImageBitmapOptions =
    header && scale < 1
      ? header.width >= header.height
        ? { resizeWidth: Math.max(1, Math.round(header.width * scale)), resizeQuality: 'high' }
        : { resizeHeight: Math.max(1, Math.round(header.height * scale)), resizeQuality: 'high' }
      : {}

  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image', ...resize })
  } catch {
    try {
      return await createImageBitmap(blob, resize)
    } catch {
      return await createImageBitmap(blob)
    }
  }
}

const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

async function prepare(
  buffer: ArrayBuffer,
  type: string,
  options?: LoadOptions,
): Promise<Prepared> {
  const startedAt = clock()
  const bytes = buffer.byteLength
  const source = new Blob([buffer], { type })
  const token: RequestToken | undefined = options?.isStale
    ? { isStale: options.isStale }
    : undefined

  if (token?.isStale()) throw new StaleResultError()

  if (opticsWorkerSupported()) {
    try {
      const decoded = await decodeInWorker(buffer, type, MAX_WORKING_EDGE, token)
      if (token?.isStale()) throw new StaleResultError()
      return {
        canvas: canvasFromPixels(decoded.pixels, decoded.width, decoded.height),
        source,
        w: decoded.width,
        h: decoded.height,
        // The file's own dimensions read better than the resized bitmap's.
        nativeWidth: decoded.fileWidth || decoded.nativeWidth,
        nativeHeight: decoded.fileHeight || decoded.nativeHeight,
        decodeMs: Math.max(0, clock() - startedAt),
        lum: decoded.lum,
        chromaSeed: decoded.chromaSeed,
        exif: decoded.exif,
        bytes,
      }
    } catch (error) {
      if (error instanceof StaleResultError || token?.isStale()) throw new StaleResultError()
      // The worker decoded a copy, so the original buffer is intact and the
      // main-thread fallback below takes over.
    }
  }

  const header = readImageSize(buffer)
  let bitmap: ImageBitmap
  try {
    bitmap = await decodeBitmap(source, header)
  } catch {
    if (token?.isStale()) throw new StaleResultError()
    throw new Error(DECODE_FAILED)
  }
  if (token?.isStale()) {
    bitmap.close?.()
    throw new StaleResultError()
  }

  try {
    const { canvas, w, h } = clampToWorking(bitmap)
    const exif = await summarizeExif(buffer)
    if (token?.isStale()) throw new StaleResultError()
    return {
      canvas,
      source,
      w,
      h,
      // Without a header the resized bitmap is the best size we have.
      nativeWidth: header?.width ?? bitmap.width,
      nativeHeight: header?.height ?? bitmap.height,
      decodeMs: Math.max(0, clock() - startedAt),
      lum: buildLuminance(canvas),
      chromaSeed: findChromaSeed(canvas, w, h, Math.round(Math.min(w, h) * 0.15)),
      exif,
      bytes,
    }
  } finally {
    bitmap.close?.()
  }
}

interface AssembleInput {
  id: string
  filename: string
  label: string
  role: string
  prepared: Prepared
  provenance: SpecimenProvenance
  forensic?: ForensicInfo
  isStale?: () => boolean
}

async function assemble(input: AssembleInput): Promise<Specimen> {
  const { prepared } = input
  if (input.isStale?.()) throw new StaleResultError()
  // Refuse early if the pixels are not readable, instead of failing mid-eject.
  if (!assertCanvasReadable(prepared.canvas)) throw new Error('CANVAS TAINTED · SPECIMEN REJECTED')

  return {
    id: input.id,
    filename: input.filename,
    label: input.label,
    role: input.role,
    bytes: prepared.bytes,
    nativeWidth: prepared.nativeWidth,
    nativeHeight: prepared.nativeHeight,
    decodeMs: prepared.decodeMs,
    w: prepared.w,
    h: prepared.h,
    work: prepared.canvas,
    source: prepared.source,
    lum: prepared.lum,
    fingerprint: computeDHash(prepared.lum, prepared.w, prepared.h),
    exif: prepared.exif.rows,
    tagCount: prepared.exif.tagCount,
    gps: prepared.exif.gps,
    hasOrientation: prepared.exif.hasOrientation,
    hasIptcXmp: prepared.exif.hasIptcXmp,
    provenance: input.provenance,
    forensic: input.forensic,
    chromaSeed: prepared.chromaSeed,
  }
}

export async function loadSpecimens(options?: LoadOptions): Promise<Specimen[]> {
  const stale = () => Boolean(options?.isStale?.())
  let credits: CreditsFile = { specimens: [] }
  try {
    const res = await fetch(`${BASE}specimens/credits.json`, {
      cache: 'no-cache',
      mode: 'cors',
      credentials: 'same-origin',
    })
    if (res.ok) credits = (await res.json()) as CreditsFile
  } catch {
    credits = { specimens: [] }
  }

  const results = await Promise.allSettled(
    PLAN.map(async (plan) => {
      // Same-origin by default; CORS-clean if BASE ever points at a CDN.
      // Same-origin credentials keeps gated preview hosts working while still
      // sending no cookies cross-origin.
      const res = await fetch(`${BASE}specimens/${plan.slot}`, {
        mode: 'cors',
        credentials: 'same-origin',
      })
      if (!res.ok) throw new Error(`Could not load ${plan.slot} (${res.status})`)
      const buffer = await res.arrayBuffer()
      if (stale()) throw new StaleResultError()
      const prepared = await prepare(buffer, 'image/jpeg', options)
      if (stale()) throw new StaleResultError()
      const credit = credits.specimens.find((s) => s.slot === plan.slot)

      return assemble({
        isStale: options?.isStale,
        id: plan.slot,
        filename: plan.slot,
        label: plan.label,
        role: plan.role,
        prepared,
        provenance: {
          title: credit?.source.title ?? plan.slot,
          page: credit?.source.page ?? '',
          license: `${credit?.source.license ?? 'CC0'} · ${credit?.source.usageTerms ?? 'PUBLIC DOMAIN DEDICATION'}`,
          usage: credit?.source.usageTerms ?? 'CC0 1.0 UNIVERSAL',
          artist: credit?.source.artist ?? 'UNKNOWN',
        },
        forensic: credit?.forensic,
      })
    }),
  )

  if (stale()) throw new StaleResultError()
  const loaded = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
  if (!loaded.length) {
    // Surface a failure only when every slide failed; one broken slide must
    // not take the whole tray down.
    const failed = results.find((result) => result.status === 'rejected') as PromiseRejectedResult | undefined
    throw failed?.reason instanceof Error ? failed.reason : new Error('SPECIMEN LOAD FAILED')
  }
  return loaded
}

export async function specimenFromFile(
  file: File,
  options?: LoadOptions & { id?: string },
): Promise<Specimen> {
  const buffer = await file.arrayBuffer()
  if (options?.isStale?.()) throw new StaleResultError()

  const size = readImageSize(buffer)
  if (size && (Math.max(size.width, size.height) > MAX_UPLOAD_EDGE || size.width * size.height > MAX_UPLOAD_PIXELS)) {
    throw new Error(
      `IMAGE TOO LARGE · ${size.width}×${size.height} · LIMIT ${MAX_UPLOAD_EDGE} PX / 80 MP`,
    )
  }

  // Some operating systems hand over an empty MIME type; fall back to the name.
  const type =
    file.type ||
    (/\.png$/i.test(file.name) ? 'image/png' : /\.webp$/i.test(file.name) ? 'image/webp' : 'image/jpeg')

  const prepared = await prepare(buffer, type, options)
  if (options?.isStale?.()) throw new StaleResultError()

  return assemble({
    id: options?.id ?? `upload-${Date.now()}`,
    filename: file.name,
    label: 'UPLOADED',
    role: 'OPERATOR UPLOAD',
    prepared,
    isStale: options?.isStale,
    provenance: {
      title: file.name,
      page: '',
      license: 'LOCAL FILE · NEVER LEAVES THIS MACHINE',
      usage: 'LOCAL FILE',
      artist: 'OPERATOR',
    },
  })
}
