import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react'
import {
  ELA_REFERENCE_GAIN,
  buildElaLayer,
  buildSobelLayer,
  clampLensToSource,
  contrastRatio,
  ctx2d,
  ditherRegion,
  elaStats,
  extractPalette,
  formatOklch,
  hexOf,
  makeCanvas,
  sourceRectOf,
} from '../lib/layers'
import type { ElaLayer } from '../lib/layers'
import {
  blendFor,
  circlePair,
  clipVesica,
  compoundChips,
  isMagnifier,
  placeChrome,
  strokeCompoundArcs,
} from '../lib/compound'
import type { ChromeItem, Circle } from '../lib/compound'
import { heuristicSpliceVerdict } from '../lib/opticsCore'
import { StaleResultError, createRequestGuard } from '../lib/requestGuard'
import {
  SPLIT_COARSE_STEP,
  SPLIT_STEP,
  clampSplitPosition,
  nudgeSplitPosition,
  splitPositionFromPointer,
} from '../lib/splitWipe'
import {
  buildReportCard,
  buildSwatchCard,
  exportDither,
  exportLightTableSnapshot,
  exportScrubbed,
} from '../lib/cards'
import { activePresetId, presetPatch } from '../lib/lensPresets'
import { ELA_ANOMALY_MAX_REGIONS, findElaAnomalyRegions } from '../lib/elaAnomaly'
import { buildScrubDiff, formatScrubDiff } from '../lib/scrubDiff'
import { samplePointFromPointer } from '../lib/compareSpecimens'
import type { SamplePoint } from '../lib/compareSpecimens'
import { sound } from '../lib/soundEngine'
import type {
  DitherOptions,
  Layout,
  LensState,
  PaletteColor,
  PinCard,
  Specimen,
  SpliceBox,
  SpliceVerdict,
  ThemeName,
} from '../lib/types'
import OpticalLens, { TAU } from './OpticalLens'
import type { LensProbe } from './OpticalLens'
import LensControls from './LensControls'
import MetadataInspector from './MetadataInspector'

const ACTION_LABEL: Record<LensState['type'], string> = {
  ela: 'REPORT',
  chroma: 'SWATCH',
  dither: 'STAMP',
  sobel: 'SCRUB',
}

interface Props {
  specimen: Specimen
  lenses: LensState[]
  selectedLensId: string | null
  theme: ThemeName
  coldOpen: boolean
  splitWipe: boolean
  splitPos: number
  onSplitPos: (pos: number) => void
  onElaTiming: (specimenId: string, ms: number) => void
  onLensMove: (id: string, nx: number, ny: number) => void
  onLensParam: (id: string, patch: Partial<LensState>) => void
  onLensActivate: (id: string) => void
  onLensClose: (id: string) => void
  onEject: (pin: PinCard) => void
  onNotice: (message: string) => void
  /** Shared pointer sample for the side-by-side comparison readout. */
  onPointerSample?: (point: SamplePoint | null) => void
}

interface Frame {
  cx: number
  cy: number
  r: number
  src: { x: number; y: number; w: number; h: number; cx: number; cy: number; r: number }
}

function samePalettes(
  a: Record<string, PaletteColor[]>,
  b: Record<string, PaletteColor[]>,
): boolean {
  const keys = Object.keys(b)
  if (Object.keys(a).length !== keys.length) return false
  for (const key of keys) {
    const left = a[key]
    const right = b[key]
    if (!left || left.length !== right.length) return false
    for (let i = 0; i < right.length; i++) if (left[i].hex !== right[i].hex) return false
  }
  return true
}

function sameReadouts(a: Record<string, number>, b: Record<string, number>): boolean {
  const keys = Object.keys(b)
  if (Object.keys(a).length !== keys.length) return false
  for (const key of keys) if (Math.abs((a[key] ?? 0) - b[key]) > 0.05) return false
  return true
}

function sameProbes(a: Record<string, LensProbe>, b: Record<string, LensProbe>): boolean {
  const keys = Object.keys(b)
  if (Object.keys(a).length !== keys.length) return false
  for (const key of keys) {
    const left = a[key]
    const right = b[key]
    if (!left || !right) return false
    if (left.hex !== right.hex || left.source !== right.source) return false
  }
  return true
}

export default function LightTable({
  specimen,
  lenses,
  selectedLensId,
  theme,
  coldOpen,
  splitWipe,
  splitPos,
  onSplitPos,
  onElaTiming,
  onLensMove,
  onLensParam,
  onLensActivate,
  onLensClose,
  onEject,
  onNotice,
  onPointerSample,
}: Props) {
  const stageRef = useRef<HTMLElement | null>(null)
  const frameRef = useRef<HTMLDivElement | null>(null)
  const baseRef = useRef<HTMLCanvasElement | null>(null)
  const overlayRef = useRef<HTMLCanvasElement | null>(null)
  const scratchRef = useRef<HTMLCanvasElement | null>(null)
  const serialRef = useRef(0)
  const cacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map())
  const elaCacheRef = useRef<Map<string, { layer: ElaLayer; median: number }>>(new Map())
  const elaGuardRef = useRef(createRequestGuard())
  const coldRef = useRef<Set<string>>(new Set())

  const [layout, setLayout] = useState<Layout | null>(null)
  const [layers, setLayers] = useState<{ ela: ElaLayer | null; sobel: HTMLCanvasElement | null; median: number }>({
    ela: null,
    sobel: null,
    median: 0,
  })
  const [building, setBuilding] = useState(false)
  const [palettes, setPalettes] = useState<Record<string, PaletteColor[]>>({})
  const [readouts, setReadouts] = useState<Record<string, number>>({})
  const [probes, setProbes] = useState<Record<string, LensProbe>>({})
  const [probeAnnouncement, setProbeAnnouncement] = useState('')
  const [scrubSummary, setScrubSummary] = useState<string | null>(null)
  const announceRef = useRef<{ timer: number | null; pending: string }>({ timer: null, pending: '' })

  useEffect(() => {
    setScrubSummary(null)
  }, [specimen.id])

  const elaLens = lenses.find((lens) => lens.type === 'ela')
  const sobelLens = lenses.find((lens) => lens.type === 'sobel')
  const needsEla = Boolean(elaLens)
  const needsSobel = Boolean(sobelLens)
  const elaQuality = elaLens?.elaQuality ?? 75
  const sobelThreshold = sobelLens?.threshold ?? 128
  const showInspector = needsSobel

  const ordered = useMemo(() => [...lenses].sort((a, b) => a.z - b.z || a.id.localeCompare(b.id)), [lenses])
  const elaAnomalies = useMemo(
    () =>
      layers.ela
        ? findElaAnomalyRegions(layers.ela.raw, specimen.w, specimen.h, ELA_ANOMALY_MAX_REGIONS)
        : [],
    [layers.ela, specimen.w, specimen.h],
  )

  /* ----------------------------------------------------------- layout --- */
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const measure = () => {
      const rect = stage.getBoundingClientRect()
      const availW = Math.max(160, rect.width - 56)
      const availH = Math.max(160, rect.height - 56 - 92)
      const raw = Math.min(availW / specimen.w, availH / specimen.h)
      const width = Math.max(80, Math.round(specimen.w * raw))
      const height = Math.max(80, Math.round(specimen.h * raw))
      // One scale derived from the rounded width: CSS and working pixels share it.
      setLayout({ width, height, scale: width / specimen.w })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [specimen])

  /* ------------------------------------------------------------- base --- */
  useEffect(() => {
    const canvas = baseRef.current
    if (!canvas || !layout) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(layout.width * dpr)
    canvas.height = Math.round(layout.height * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.imageSmoothingQuality = 'high'
    ctx.clearRect(0, 0, layout.width, layout.height)
    ctx.drawImage(specimen.work, 0, 0, layout.width, layout.height)
  }, [specimen, layout])

  /* ------------------------------------------------------ layer build --- */
  useEffect(() => {
    cacheRef.current.clear()
  }, [specimen])

  useEffect(() => {
    let cancelled = false
    const guard = elaGuardRef.current
    const token = guard.begin()
    const isStale = () => cancelled || !guard.isCurrent(token)
    const sobel = needsSobel ? buildSobelLayer(specimen.lum, specimen.w, specimen.h, sobelThreshold) : null

    if (!needsEla) {
      setLayers({ ela: null, sobel, median: 0 })
      setBuilding(false)
      return () => {
        cancelled = true
      }
    }

    // Derived ELA layers are keyed by specimen and quality, so switching back
    // to a previous quality reuses the existing layer without recomputing.
    const cacheKey = `${specimen.id}|${elaQuality}`
    const cached = elaCacheRef.current.get(cacheKey)
    if (cached) {
      setLayers({ ela: cached.layer, sobel, median: cached.median })
      setBuilding(false)
      return () => {
        cancelled = true
      }
    }

    setLayers({ ela: null, sobel: null, median: 0 })
    setBuilding(true)
    ;(async () => {
      try {
        const startedAt = performance.now()
        const ela = await buildElaLayer(specimen.work, elaQuality, { isStale })
        const elapsed = Math.max(0, performance.now() - startedAt)
        if (isStale()) return
        onElaTiming(specimen.id, elapsed)
        const samples: number[] = []
        for (let i = 0; i < ela.raw.length; i += 3 * 41) samples.push(ela.raw[i])
        samples.sort((a, b) => a - b)
        // Flat facades can yield a zero median; floor it in raw units so the
        // splice ratio stays a strength measurement rather than 1/0.
        const median = Math.max(samples[Math.floor(samples.length / 2)] ?? 0, ela.normalization * 0.35)
        if (elaCacheRef.current.size >= 8) {
          const oldest = elaCacheRef.current.keys().next().value
          if (oldest !== undefined) elaCacheRef.current.delete(oldest)
        }
        elaCacheRef.current.set(cacheKey, { layer: ela, median })
        if (isStale()) return
        setLayers({ ela, sobel, median })
      } catch (error) {
        if (isStale() || error instanceof StaleResultError) return
        onNotice('ELA PIPELINE FAILED · CANVAS REJECTED')
      } finally {
        if (!isStale()) setBuilding(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [specimen, needsEla, needsSobel, elaQuality, sobelThreshold, onNotice, onElaTiming])

  /* ------------------------------------------------------------ nudge --- */
  // Arrow keys nudge the selected lens for the whole table, clamped to the
  // sourceRectOf bounds. Typing fields and any open modal dialog own the keys.
  useEffect(() => {
    if (!layout || !selectedLensId) return
    const modalOpen = () => Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'))
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || modalOpen()) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return
      const dx = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
      const dy = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
      if (!dx && !dy) return
      const lens = lenses.find((candidate) => candidate.id === selectedLensId)
      if (!lens) return
      event.preventDefault()
      const step = event.shiftKey ? 0.04 : 0.01
      const next = clampLensToSource(
        { ...lens, x: lens.x + dx * step, y: lens.y + dy * step },
        specimen,
        layout,
      )
      onLensMove(lens.id, next.x, next.y)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [layout, selectedLensId, lenses, specimen, onLensMove])

  /* ---------------------------------------------------------- geometry --- */
  const frameOf = useCallback(
    (lens: LensState): Frame => {
      if (!layout) {
        return { cx: 0, cy: 0, r: lens.radius, src: { x: 0, y: 0, w: 0, h: 0, cx: 0, cy: 0, r: 0 } }
      }
      // Radii scale with the light table so the composed cold open keeps its
      // proportions on a laptop screen instead of collapsing into one stack.
      const fit = Math.max(0.5, Math.min(1, layout.width / 900))
      const src = sourceRectOf({ ...lens, radius: lens.radius * fit }, specimen, layout)
      return {
        cx: src.cx * layout.scale,
        cy: src.cy * layout.scale,
        r: (src.w / 2) * layout.scale,
        src,
      }
    },
    [layout, specimen],
  )

  const circleOf = useCallback(
    (lens: LensState): Circle => {
      const frame = frameOf(lens)
      return { cx: frame.cx, cy: frame.cy, r: frame.r }
    },
    [frameOf],
  )

  const ditherOptions = useMemo<DitherOptions>(
    () => ({
      dotScale: 1,
      threshold: 128,
      mode: 'bayer',
      ink: theme === 'darkroom' ? [255, 79, 0] : [17, 18, 20],
      paper: theme === 'darkroom' ? [17, 18, 20] : [250, 248, 245],
    }),
    [theme],
  )

  /* ------------------------------------------------- processed sources --- */
  const processedCanvas = useCallback(
    (lens: LensState, src: { x: number; y: number; w: number; h: number }): HTMLCanvasElement | null => {
      const w = Math.max(2, Math.round(src.w))
      const h = Math.max(2, Math.round(src.h))
      const key = [
        lens.type,
        lens.gain,
        lens.elaQuality,
        lens.threshold,
        lens.dotScale,
        lens.mode,
        specimen.id,
        Math.round(src.x),
        Math.round(src.y),
        w,
        h,
      ].join('|')
      const cached = cacheRef.current.get(key)
      if (cached) return cached

      const canvas = makeCanvas(w, h)
      const ctx = ctx2d(canvas)
      if (lens.type === 'ela' && layers.ela) {
        ctx.filter = `brightness(${(lens.gain / ELA_REFERENCE_GAIN).toFixed(3)})`
        ctx.drawImage(layers.ela.canvas, src.x, src.y, src.w, src.h, 0, 0, w, h)
        ctx.filter = 'none'
      } else if (lens.type === 'sobel' && layers.sobel) {
        ctx.drawImage(layers.sobel, src.x, src.y, src.w, src.h, 0, 0, w, h)
      } else if (lens.type === 'dither') {
        const options: DitherOptions = {
          ...ditherOptions,
          dotScale: lens.dotScale,
          threshold: lens.threshold,
          mode: lens.mode,
        }
        ctx.putImageData(ditherRegion(specimen.lum, specimen.w, specimen.h, src, w, h, options), 0, 0)
      } else {
        return null
      }

      if (cacheRef.current.size > 24) cacheRef.current.clear()
      cacheRef.current.set(key, canvas)
      return canvas
    },
    [layers, specimen, ditherOptions],
  )

  /* ------------------------------------------------------------ render --- */
  const render = useCallback(() => {
    const canvas = overlayRef.current
    if (!canvas || !layout) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const width = Math.round(layout.width * dpr)
    const height = Math.round(layout.height * dpr)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.scale(dpr, dpr)

    const drawZoom = (
      source: CanvasImageSource,
      fullSource: boolean,
      frame: Frame,
      zoom: number,
    ) => {
      const { src } = frame
      const sw = src.w / zoom
      const sh = src.h / zoom
      const sx = fullSource ? src.x + (src.w - sw) / 2 : (src.w - sw) / 2
      const sy = fullSource ? src.y + (src.h - sh) / 2 : (src.h - sh) / 2
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(source, sx, sy, sw, sh, frame.cx - frame.r, frame.cy - frame.r, frame.r * 2, frame.r * 2)
      ctx.imageSmoothingEnabled = true
    }

    const paintFilter = (lens: LensState, frame: Frame) => {
      const { src } = frame
      if (lens.type === 'ela' && layers.ela) {
        ctx.filter = `brightness(${(lens.gain / ELA_REFERENCE_GAIN).toFixed(3)})`
        ctx.drawImage(layers.ela.canvas, src.x, src.y, src.w, src.h, frame.cx - frame.r, frame.cy - frame.r, frame.r * 2, frame.r * 2)
        ctx.filter = 'none'
        return
      }
      if (lens.type === 'sobel' && layers.sobel) {
        ctx.drawImage(layers.sobel, src.x, src.y, src.w, src.h, frame.cx - frame.r, frame.cy - frame.r, frame.r * 2, frame.r * 2)
        ctx.strokeStyle = 'rgba(90,226,255,0.16)'
        ctx.lineWidth = 1
        ctx.beginPath()
        const step = 26
        for (let x = frame.cx - frame.r + step; x < frame.cx + frame.r; x += step) {
          ctx.moveTo(x, frame.cy - frame.r)
          ctx.lineTo(x, frame.cy + frame.r)
        }
        for (let y = frame.cy - frame.r + step; y < frame.cy + frame.r; y += step) {
          ctx.moveTo(frame.cx - frame.r, y)
          ctx.lineTo(frame.cx + frame.r, y)
        }
        ctx.stroke()
        return
      }
      if (lens.type === 'dither') {
        const outScale = Math.min(dpr, 1.5)
        const outW = Math.max(8, Math.round(2 * frame.r * outScale))
        const outH = outW
        const options: DitherOptions = {
          ...ditherOptions,
          dotScale: lens.dotScale,
          threshold: lens.threshold,
          mode: lens.mode,
        }
        const image = ditherRegion(specimen.lum, specimen.w, specimen.h, src, outW, outH, options)
        let scratch = scratchRef.current
        if (!scratch) {
          scratch = makeCanvas(outW, outH)
          scratchRef.current = scratch
        }
        if (scratch.width !== outW || scratch.height !== outH) {
          scratch.width = outW
          scratch.height = outH
        }
        scratch.getContext('2d')?.putImageData(image, 0, 0)
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(scratch, frame.cx - frame.r, frame.cy - frame.r, frame.r * 2, frame.r * 2)
        ctx.imageSmoothingEnabled = true
      }
    }

    const paintChroma = (lens: LensState, frame: Frame) => {
      drawZoom(specimen.work, true, frame, 2.5)

      // Compound case 1: magnify what the overlapping filter has produced —
      // whichever side of the magnifier it sits on. A physical loupe reads
      // through the filter in front of it, so stacking order cannot hide this.
      const self = { cx: frame.cx, cy: frame.cy, r: frame.r }
      const filtersUnder: LensState[] = ordered
        .filter((other) => !isMagnifier(other.type))
        .filter((other) => circlePair(circleOf(other), self).hit)
        .sort((a, b) => a.z - b.z)

      for (const under of filtersUnder) {
        const source = processedCanvas(under, frame.src)
        if (!source) continue
        ctx.save()
        clipVesica(ctx, circleOf(under), self)
        drawZoom(source, false, frame, 2.5)
        ctx.restore()
      }

      // Crisp source-pixel grid.
      const px = layout.scale * 2.5
      const step = px < 3 ? Math.ceil(4 / px) * px : px
      ctx.strokeStyle = 'rgba(255,255,255,0.11)'
      ctx.lineWidth = 1
      ctx.beginPath()
      for (let x = frame.cx - frame.r + step; x < frame.cx + frame.r; x += step) {
        ctx.moveTo(Math.round(x) + 0.5, frame.cy - frame.r)
        ctx.lineTo(Math.round(x) + 0.5, frame.cy + frame.r)
      }
      for (let y = frame.cy - frame.r + step; y < frame.cy + frame.r; y += step) {
        ctx.moveTo(frame.cx - frame.r, Math.round(y) + 0.5)
        ctx.lineTo(frame.cx + frame.r, Math.round(y) + 0.5)
      }
      ctx.stroke()

      // Centre reticle: segmented crosshair + sampled pixel tick.
      const cxr = Math.round(frame.cx) + 0.5
      const cyr = Math.round(frame.cy) + 0.5
      ctx.strokeStyle = 'rgba(243,242,238,0.62)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(cxr - 24, cyr)
      ctx.lineTo(cxr - 7, cyr)
      ctx.moveTo(cxr + 7, cyr)
      ctx.lineTo(cxr + 24, cyr)
      ctx.moveTo(cxr, cyr - 24)
      ctx.lineTo(cxr, cyr - 7)
      ctx.moveTo(cxr, cyr + 7)
      ctx.lineTo(cxr, cyr + 24)
      ctx.stroke()
      ctx.strokeStyle = 'rgba(255,79,0,0.95)'
      ctx.strokeRect(cxr - 3.5, cyr - 3.5, 7, 7)
    }

    const filters = ordered.filter((lens) => !isMagnifier(lens.type))
    const chromas = ordered.filter((lens) => isMagnifier(lens.type))

    const paintGlass = (frame: Frame) => {
      const glass = ctx.createRadialGradient(
        frame.cx - frame.r * 0.32,
        frame.cy - frame.r * 0.38,
        frame.r * 0.08,
        frame.cx,
        frame.cy,
        frame.r,
      )
      glass.addColorStop(0, 'rgba(255,255,255,0.10)')
      glass.addColorStop(0.62, 'rgba(255,255,255,0.015)')
      glass.addColorStop(1, 'rgba(0,0,0,0.45)')
      ctx.fillStyle = glass
      ctx.fillRect(frame.cx - frame.r, frame.cy - frame.r, frame.r * 2, frame.r * 2)
    }

    const paintRim = (circle: Circle) => {
      ctx.beginPath()
      ctx.arc(circle.cx, circle.cy, circle.r + 0.5, 0, TAU)
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'
      ctx.lineWidth = 2
      ctx.stroke()
    }

    // Pass 1 — filter lenses, in stacking order. Magnifiers repaint their whole
    // circle opaquely in pass 3, so a filter never needs clipping around them.
    for (const lens of filters) {
      const frame = frameOf(lens)
      const circle = circleOf(lens)
      ctx.save()
      ctx.beginPath()
      ctx.arc(circle.cx, circle.cy, circle.r, 0, TAU)
      ctx.clip()
      paintFilter(lens, frame)
      paintGlass(frame)
      ctx.restore()
      ctx.save()
      paintRim(circle)
      ctx.restore()
    }

    // Pass 2 — filter/filter overlaps are composited inside the vesica.
    for (let i = 0; i < filters.length; i++) {
      for (let j = i + 1; j < filters.length; j++) {
        const lower = filters[i]
        const upper = filters[j]
        const a = circleOf(lower)
        const b = circleOf(upper)
        const pair = circlePair(a, b)
        if (!pair.hit) continue
        ctx.save()
        clipVesica(ctx, a, b)
        paintFilter(lower, frameOf(lower))
        ctx.globalCompositeOperation = blendFor(lower.type, upper.type)
        paintFilter(upper, frameOf(upper))
        ctx.restore()
      }
    }

    // Pass 3 — magnifiers last, so a filter dragged over them compounds instead
    // of hiding the glass.
    for (const lens of chromas) {
      const frame = frameOf(lens)
      const circle = circleOf(lens)
      ctx.save()
      ctx.beginPath()
      ctx.arc(circle.cx, circle.cy, circle.r, 0, TAU)
      ctx.clip()
      paintChroma(lens, frame)
      paintGlass(frame)
      ctx.restore()
      ctx.save()
      paintRim(circle)
      ctx.restore()
    }

    // Pass 4 — compound indicators.
    for (let i = 0; i < ordered.length; i++) {
      for (let j = i + 1; j < ordered.length; j++) {
        const pair = circlePair(circleOf(ordered[i]), circleOf(ordered[j]))
        if (pair.hit) strokeCompoundArcs(ctx, pair)
      }
    }
  }, [ordered, layout, layers, specimen, ditherOptions, frameOf, circleOf, processedCanvas])

  useEffect(() => {
    const frame = requestAnimationFrame(render)
    return () => cancelAnimationFrame(frame)
  }, [render])

  /**
   * The probe numerals live inside a lens bezel, which a screen reader cannot
   * follow. Mirror the newest sample into a polite live region, throttled: a
   * drag samples every frame and a 60 Hz announcement is worse than none.
   */
  useEffect(() => {
    const entries = Object.values(probes)
    if (!entries.length) {
      setProbeAnnouncement('')
      return
    }
    const latest = entries[entries.length - 1]
    const next = `${latest.source} at 2.5× · RGB ${latest.r} ${latest.g} ${latest.b} · ${latest.hex}`
    const slot = announceRef.current
    if (next === slot.pending) return
    slot.pending = next
    if (slot.timer !== null) return
    slot.timer = window.setTimeout(() => {
      slot.timer = null
      setProbeAnnouncement(slot.pending)
    }, 700)
  }, [probes])

  useEffect(
    () => () => {
      if (announceRef.current.timer !== null) window.clearTimeout(announceRef.current.timer)
    },
    [],
  )

  /* ---------------------------------------------------------- sampling --- */
  const underFor = useCallback(
    (lens: LensState): LensState | null => {
      const self = circleOf(lens)
      const candidates = ordered
        .filter((other) => !isMagnifier(other.type))
        .filter((other) => circlePair(circleOf(other), self).hit)
      if (!candidates.length) return null
      // Prefer the filter actually beneath the reticle; otherwise the one that
      // would be painted on top, so the readout names the visible result.
      const containing = candidates.filter((other) => {
        const circle = circleOf(other)
        return Math.hypot(self.cx - circle.cx, self.cy - circle.cy) <= circle.r
      })
      const pool = containing.length ? containing : candidates
      return [...pool].sort((a, b) => b.z - a.z)[0]
    },
    [ordered, circleOf],
  )

  useEffect(() => {
    if (!layout) return
    const wantsChroma = lenses.some((lens) => lens.type === 'chroma')
    const wantsEla = lenses.some((lens) => lens.type === 'ela')
    if (!wantsChroma && !wantsEla) {
      setPalettes({})
      setReadouts({})
      setProbes({})
      return
    }

    let cancelled = false
    const ctx = ctx2d(specimen.work)

    const tick = () => {
      if (cancelled) return
      const nextPalettes: Record<string, PaletteColor[]> = {}
      const nextReadouts: Record<string, number> = {}
      const nextProbes: Record<string, LensProbe> = {}

      for (const lens of lenses) {
        const frame = frameOf(lens)
        const src = frame.src

        if (lens.type === 'ela' && layers.ela) {
          const stats = elaStats(layers.ela.raw, specimen.w, specimen.h, {
            x: src.x,
            y: src.y,
            w: src.w,
            h: src.h,
          })
          nextReadouts[lens.id] = stats.pct
        }

        if (lens.type !== 'chroma') continue

        const under = underFor(lens)
        try {
          const sx = Math.max(0, Math.round(src.x))
          const sy = Math.max(0, Math.round(src.y))
          const sw = Math.max(2, Math.min(specimen.w - sx, Math.round(src.w)))
          const sh = Math.max(2, Math.min(specimen.h - sy, Math.round(src.h)))
          const baseImage = ctx.getImageData(sx, sy, sw, sh)
          // The swatch always harvests the photograph in the glass, even while a
          // compound pass is magnifying a heatmap underneath it.
          nextPalettes[lens.id] = extractPalette(baseImage, src.cx - sx, src.cy - sy, src.r)

          const px = Math.max(0, Math.min(specimen.w - 1, Math.round(src.cx)))
          const py = Math.max(0, Math.min(specimen.h - 1, Math.round(src.cy)))

          let r = 0
          let g = 0
          let b = 0
          let sourceLabel = 'BASE'

          // The reticle reads whatever is literally beneath it: a filter lens in
          // a compound stack wins, otherwise the photograph itself.
          if (under) {
            const underFrame = frameOf(under).src
            const inside = Math.hypot(px - underFrame.cx, py - underFrame.cy) <= underFrame.r
            const processed = inside ? processedCanvas(under, src) : null
            if (processed) {
              const sample = ctx2d(processed).getImageData(0, 0, processed.width, processed.height)
              const localX = Math.max(0, Math.min(sample.width - 1, Math.round(px - Math.round(src.x))))
              const localY = Math.max(0, Math.min(sample.height - 1, Math.round(py - Math.round(src.y))))
              const o = (localY * sample.width + localX) * 4
              r = sample.data[o]
              g = sample.data[o + 1]
              b = sample.data[o + 2]
              sourceLabel = under.type === 'ela' ? 'ELA' : under.type === 'sobel' ? 'X-RAY' : 'DITHER'
            }
          }

          if (sourceLabel === 'BASE') {
            const o = ((py - sy) * sw + (px - sx)) * 4
            r = baseImage.data[o]
            g = baseImage.data[o + 1]
            b = baseImage.data[o + 2]
          }

          nextProbes[lens.id] = {
            r,
            g,
            b,
            hex: hexOf(r, g, b),
            oklch: formatOklch(r, g, b),
            source: sourceLabel,
          }
        } catch {
          nextPalettes[lens.id] = []
        }
      }

      setPalettes((prev) => (samePalettes(prev, nextPalettes) ? prev : nextPalettes))
      setReadouts((prev) => (sameReadouts(prev, nextReadouts) ? prev : nextReadouts))
      setProbes((prev) => (sameProbes(prev, nextProbes) ? prev : nextProbes))
    }

    tick()
    const interval = window.setInterval(tick, 150)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [lenses, layout, layers, specimen, frameOf, underFor, processedCanvas])

  /* --------------------------------------------------------- card makers --- */
  const cropOf = useCallback(
    (lens: LensState) => {
      const src = frameOf(lens).src
      return { x: src.x, y: src.y, w: src.w, h: src.h }
    },
    [frameOf],
  )

  const swatchCardFor = useCallback(
    (lens: LensState): PinCard | null => {
      const palette = palettes[lens.id] ?? []
      if (palette.length < 2) return null
      return buildSwatchCard({
        specimen,
        crop: cropOf(lens),
        palette,
        lensRadius: frameOf(lens).r,
        index: ++serialRef.current,
      })
    },
    [palettes, specimen, cropOf, frameOf],
  )

  const verdictFor = useCallback(
    (
      stats: { mean: number; pct: number; p99: number },
      crop: { x: number; y: number; w: number; h: number },
    ): SpliceVerdict => {
      const ratio = stats.mean / Math.max(1, layers.median)
      if (specimen.forensic) {
        const boxes: SpliceBox[] = specimen.forensic.spliceBoxes?.length
          ? specimen.forensic.spliceBoxes
          : [specimen.forensic.spliceBox]
        const factor = specimen.nativeWidth / specimen.w
        let overlap = 0
        for (const box of boxes) {
          const local = { x: crop.x * factor, y: crop.y * factor, w: crop.w * factor, h: crop.h * factor }
          const overlapW = Math.max(0, Math.min(local.x + local.w, box.left + box.width) - Math.max(local.x, box.left))
          const overlapH = Math.max(0, Math.min(local.y + local.h, box.top + box.height) - Math.max(local.y, box.top))
          overlap = Math.max(overlap, (overlapW * overlapH) / Math.max(1, local.w * local.h))
        }
        return { matched: ratio >= 2 && overlap >= 0.05, ratio, overlap }
      }
      // Uploads (and any specimen without a credit box) use the ELA heuristic.
      if (!layers.ela) return { matched: false, ratio, overlap: 0 }
      const heuristic = heuristicSpliceVerdict(layers.ela.raw, specimen.w, specimen.h, crop)
      return {
        matched: heuristic.matched,
        ratio: heuristic.ratio,
        overlap: 0,
        heuristic: true,
        boundaryContrast: heuristic.boundaryContrast,
      }
    },
    [layers, specimen],
  )

  const reportCardFor = useCallback(
    (lens: LensState): PinCard | null => {
      if (!layers.ela) return null
      const frame = frameOf(lens)
      const crop = cropOf(lens)
      const stats = elaStats(layers.ela.raw, specimen.w, specimen.h, crop)
      const region = makeCanvas(560, 360)
      const regionCtx = region.getContext('2d')
      if (regionCtx) {
        regionCtx.fillStyle = '#0B0C0E'
        regionCtx.fillRect(0, 0, 560, 360)
        regionCtx.filter = `brightness(${(lens.gain / ELA_REFERENCE_GAIN).toFixed(3)})`
        regionCtx.drawImage(layers.ela.canvas, crop.x, crop.y, crop.w, crop.h, 0, 0, 560, 360)
        regionCtx.filter = 'none'
      }

      return buildReportCard({
        specimen,
        region,
        stats,
        gain: lens.gain,
        quality: lens.elaQuality,
        lensRadius: frame.r,
        lens: { type: lens.type, x: lens.x, y: lens.y },
        verdict: verdictFor(stats, crop),
        index: ++serialRef.current,
        anomalies: elaAnomalies,
      })
    },
    [layers, specimen, cropOf, frameOf, verdictFor, elaAnomalies],
  )

  /* -------------------------------------------------------- pin shortcut --- */
  const pinSelected = useCallback(() => {
    if (!layout) return
    const lens =
      lenses.find((candidate) => candidate.id === selectedLensId) ??
      [...lenses].sort((a, b) => b.z - a.z || a.id.localeCompare(b.id))[0]
    if (!lens) {
      onNotice('NO LENS MOUNTED TO PIN')
      return
    }

    let card: PinCard | null = null
    let label = ''
    if (lens.type === 'chroma') {
      if ((palettes[lens.id] ?? []).length < 2) {
        onNotice('NO OPTICAL SAMPLE IN THE GLASS · RESIZE THE LENS')
        return
      }
      card = swatchCardFor(lens)
      label = 'SWATCH'
    } else if (lens.type === 'ela') {
      if (!layers.ela) {
        onNotice('ELA PASS STILL RUNNING')
        return
      }
      card = reportCardFor(lens)
      label = 'REPORT'
    } else {
      onNotice('PIN SUPPORTS ELA AND CHROMA READINGS')
      return
    }
    if (!card) {
      onNotice('READING NOT READY TO PIN')
      return
    }
    sound.shutter()
    onEject(card)
    onNotice(`READING PINNED · ${label}`)
  }, [
    layout,
    lenses,
    selectedLensId,
    palettes,
    layers.ela,
    swatchCardFor,
    reportCardFor,
    onEject,
    onNotice,
  ])

  // P pins the active lens reading. Inputs and open dialogs keep their keys.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'p') return
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
      event.preventDefault()
      pinSelected()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pinSelected])

  /* ------------------------------------------------------------- cold open --- */
  useEffect(() => {
    if (!coldOpen || !layout || building || !layers.ela) return
    if (coldRef.current.has(specimen.id)) return
    const ela = lenses.find((lens) => lens.type === 'ela')
    const chroma = lenses.find((lens) => lens.type === 'chroma')
    if (!ela || !chroma) return
    if ((palettes[chroma.id] ?? []).length < 2) return

    const report = reportCardFor(ela)
    const swatch = swatchCardFor(chroma)
    if (!report || !swatch) return

    coldRef.current.add(specimen.id)
    onEject(report)
    window.setTimeout(() => onEject(swatch), 120)
    onNotice('COLD OPEN · TWO PLATES ALREADY PINNED')
  }, [coldOpen, layout, building, layers.ela, lenses, palettes, specimen.id, reportCardFor, swatchCardFor, onEject, onNotice])

  /* ----------------------------------------------------------- actions --- */
  const handleAction = (lens: LensState, action: 'primary' | 'secondary') => {
    if (!layout) return
    const frame = frameOf(lens)
    const crop = cropOf(lens)
    const serial = ++serialRef.current

    if (lens.type === 'chroma') {
      const palette = palettes[lens.id] ?? []
      if (palette.length < 2) {
        onNotice('NO OPTICAL SAMPLE IN THE GLASS · RESIZE THE LENS')
        return
      }
      const card = buildSwatchCard({ specimen, crop, palette, lensRadius: frame.r, index: serial })
      sound.shutter()
      onEject(card)
      onNotice('SWATCH PLATE EJECTED TO PINBOARD')
      return
    }

    if (lens.type === 'ela') {
      if (!layers.ela) {
        onNotice('ELA PASS STILL RUNNING')
        return
      }
      const stats = elaStats(layers.ela.raw, specimen.w, specimen.h, crop)
      const region = makeCanvas(560, 360)
      const regionCtx = region.getContext('2d')
      if (regionCtx) {
        regionCtx.fillStyle = '#0B0C0E'
        regionCtx.fillRect(0, 0, 560, 360)
        regionCtx.filter = `brightness(${(lens.gain / ELA_REFERENCE_GAIN).toFixed(3)})`
        regionCtx.drawImage(layers.ela.canvas, crop.x, crop.y, crop.w, crop.h, 0, 0, 560, 360)
        regionCtx.filter = 'none'
      }

      const verdict = verdictFor(stats, crop)
      const matched = verdict.matched
      const card = buildReportCard({
        specimen,
        region,
        stats,
        gain: lens.gain,
        quality: lens.elaQuality,
        lensRadius: frame.r,
        lens: { type: lens.type, x: lens.x, y: lens.y },
        verdict,
        index: serial,
        anomalies: elaAnomalies,
      })
      sound.shutter()
      onEject(card)
      onNotice(matched ? 'SPLICE SIGNATURE DETECTED · REPORT EJECTED' : 'FORENSIC REPORT EJECTED')
      return
    }

    if (lens.type === 'dither') {
      const options: DitherOptions = {
        ...ditherOptions,
        dotScale: lens.dotScale,
        threshold: lens.threshold,
        mode: lens.mode,
      }
      if (action === 'primary') exportDither(specimen, options, crop, true)
      else exportDither(specimen, options, null, false)
      sound.click()
      onNotice(action === 'primary' ? 'DITHER LENS CROP EXPORTED' : 'FULL-FRAME DITHER EXPORTED')
      return
    }

    const diffLine = formatScrubDiff(buildScrubDiff(specimen))
    sound.shutter()
    void exportScrubbed(specimen)
      .then(() => {
        setScrubSummary(diffLine)
        onNotice(`METADATA SCRUBBED · ${diffLine}`)
      })
      .catch(() => {
        sound.click()
        onNotice('SCRUB EXPORT FAILED · JPEG ENCODING FAILED')
      })
  }

  const handleSnapshot = async () => {
    const base = baseRef.current
    const overlay = overlayRef.current
    if (!base || !overlay) {
      onNotice('SNAPSHOT FAILED · LIGHT TABLE NOT READY')
      return
    }
    try {
      await exportLightTableSnapshot(base, overlay, specimen)
      sound.shutter()
      onNotice('LIGHT TABLE SNAPSHOT · PNG DOWNLOADED')
    } catch {
      sound.click()
      onNotice('SNAPSHOT FAILED · CANVAS UNAVAILABLE')
    }
  }

  /* ------------------------------------------------------- compound HUD --- */
  const compoundBadges = useMemo(() => {
    if (!layout) return []
    const pairs: Array<{ key: string; ids: [string, string]; a: Circle; b: Circle }> = []
    for (let i = 0; i < ordered.length; i++) {
      for (let j = i + 1; j < ordered.length; j++) {
        pairs.push({
          key: `${ordered[i].id}-${ordered[j].id}`,
          ids: [ordered[i].id, ordered[j].id],
          a: circleOf(ordered[i]),
          b: circleOf(ordered[j]),
        })
      }
    }
    return compoundChips(pairs)
  }, [ordered, layout, circleOf])

  const chromeLayout = useMemo(
    () =>
      placeChrome(
        ordered.map((lens) => ({
          id: lens.id,
          circle: circleOf(lens),
          items: [
            'readout',
            'action',
            'close',
            'aperture' as const,
            ...(lens.type === 'ela' ? ['stepper' as const, 'quality' as const] : []),
            ...(lens.type === 'dither' || lens.type === 'sobel' ? ['mode' as const] : []),
          ] as ChromeItem[],
        })),
        compoundBadges.map((badge) => ({ x: badge.x, y: badge.y })),
      ),
    [ordered, circleOf, compoundBadges],
  )

  const readoutFor = (lens: LensState): string => {
    if (lens.type === 'ela') {
      const delta = readouts[lens.id]
      return delta === undefined ? 'Δ —' : `Δ ${delta.toFixed(1)}%`
    }
    if (lens.type === 'chroma') {
      const palette = palettes[lens.id] ?? []
      const ratio = palette.length > 1 ? contrastRatio(palette[0], palette[1]) : 0
      return ratio ? `${ratio.toFixed(2)}:1` : '—'
    }
    if (lens.type === 'dither') return `THR ${lens.threshold} · ${lens.mode.toUpperCase()}`
    return specimen.gps ? 'GPS EXPOSED' : 'GPS CLEAR'
  }

  /* --------------------------------------------------------- split wipe --- */
  const splitPercent = Math.round(clampSplitPosition(splitPos) * 100)

  const moveSplitFromPointer = (clientX: number) => {
    const frame = frameRef.current
    if (!frame) return
    const rect = frame.getBoundingClientRect()
    onSplitPos(splitPositionFromPointer(clientX, rect))
  }

  const handleSplitPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    moveSplitFromPointer(event.clientX)
  }

  const handleSplitPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    moveSplitFromPointer(event.clientX)
  }

  const handleSplitPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const handleSplitKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? SPLIT_COARSE_STEP : SPLIT_STEP
    let next: number | null = null
    switch (event.key) {
      case 'ArrowLeft':
        next = nudgeSplitPosition(splitPos, -step)
        break
      case 'ArrowRight':
        next = nudgeSplitPosition(splitPos, step)
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = 1
        break
      default:
        return
    }
    event.preventDefault()
    onSplitPos(next)
  }

  /* -------------------------------------------------------------- view --- */
  const topLabels = layout
    ? Array.from({ length: Math.floor(layout.width / 100) + 1 }, (_, i) => i * 100)
    : []
  const leftLabels = layout
    ? Array.from({ length: Math.floor(layout.height / 100) + 1 }, (_, i) => i * 100)
    : []
  const frameStyle = layout
    ? ({
        width: layout.width,
        height: layout.height,
        '--split-x': `${Math.round(clampSplitPosition(splitPos) * layout.width)}px`,
      } as CSSProperties)
    : undefined

  return (
    <section className="stage" ref={stageRef} role="main" aria-label="Illuminated light table">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {probeAnnouncement}
      </div>

      {layout ? (
        <div className="plate" style={{ width: layout.width + 30, height: layout.height + 30 }}>
          <div className="ruler ruler--top" aria-hidden="true">
            {topLabels.map((value) => (
              <span key={value} className="ruler-label mono" style={{ left: value }}>
                {value}
              </span>
            ))}
          </div>
          <div className="ruler ruler--left" aria-hidden="true">
            {leftLabels.map((value) => (
              <span key={value} className="ruler-label mono" style={{ top: value }}>
                {value}
              </span>
            ))}
          </div>

          <div
            ref={frameRef}
            className={`photo-frame${splitWipe ? ' is-split' : ''}`}
            style={frameStyle}
            onPointerMove={
              onPointerSample
                ? (event) => {
                    const point = samplePointFromPointer(
                      event.clientX,
                      event.clientY,
                      event.currentTarget.getBoundingClientRect(),
                    )
                    if (point) onPointerSample(point)
                  }
                : undefined
            }
            onPointerLeave={onPointerSample ? () => onPointerSample(null) : undefined}
          >
            <canvas ref={baseRef} className="layer layer--base" />
            <canvas ref={overlayRef} className="layer layer--overlay" />
            <div className="lens-field">
              {ordered.map((lens, index) => {
                const frame = frameOf(lens)
                return (
                  <OpticalLens
                    key={lens.id}
                    lens={lens}
                    cx={frame.cx}
                    cy={frame.cy}
                    r={frame.r}
                    viewport={{ width: layout.width, height: layout.height }}
                    palette={palettes[lens.id] ?? []}
                    probe={probes[lens.id]}
                    elaAnomalies={lens.type === 'ela' ? elaAnomalies : undefined}
                    onMove={(nx, ny) => onLensMove(lens.id, nx, ny)}
                    onParam={(patch) => onLensParam(lens.id, patch)}
                    onActivate={() => onLensActivate(lens.id)}
                    onClose={() => onLensClose(lens.id)}
                    index={index}
                  />
                )
              })}

              <div className="lens-controls-layer">
                {ordered.map((lens) => {
                const frame = frameOf(lens)
                return (
                  <LensControls
                    key={lens.id}
                    lensId={lens.id}
                    cx={frame.cx}
                    cy={frame.cy}
                    anchors={chromeLayout[lens.id] ?? []}
                    readout={readoutFor(lens)}
                    action={ACTION_LABEL[lens.type]}
                    risk={lens.type === 'sobel' && Boolean(specimen.gps)}
                    gain={lens.type === 'ela' ? lens.gain : undefined}
                    quality={lens.type === 'ela' ? lens.elaQuality : undefined}
                    aperture={lens.radius}
                    ditherMode={lens.type === 'dither' ? lens.mode : undefined}
                    threshold={lens.type === 'dither' ? lens.threshold : undefined}
                    sobelThreshold={lens.type === 'sobel' ? lens.threshold : undefined}
                    lensType={lens.type}
                    activePreset={activePresetId(lens, lens.type)}
                    onPreset={
                      lens.type === 'chroma'
                        ? undefined
                        : (preset) => {
                            sound.click()
                            onLensParam(lens.id, presetPatch(preset, lens.type))
                            onNotice(`PRESET APPLIED · ${preset.label.toUpperCase()}`)
                          }
                    }
                    onAction={() => handleAction(lens, 'primary')}
                    onClose={() => onLensClose(lens.id)}
                    onAperture={(delta) => onLensParam(lens.id, { radius: lens.radius + delta })}
                    onGain={
                      lens.type === 'ela'
                        ? (delta) => onLensParam(lens.id, { gain: Math.min(40, Math.max(10, lens.gain + delta)) })
                        : undefined
                    }
                    onQuality={
                      lens.type === 'ela'
                        ? (value) => onLensParam(lens.id, { elaQuality: value })
                        : undefined
                    }
                    onDitherMode={
                      lens.type === 'dither'
                        ? (mode) => onLensParam(lens.id, { mode })
                        : undefined
                    }
                    onDitherTone={
                      lens.type === 'dither'
                        ? (value) => onLensParam(lens.id, { threshold: value })
                        : undefined
                    }
                    onSobelThreshold={
                      lens.type === 'sobel'
                        ? (value) => onLensParam(lens.id, { threshold: value })
                        : undefined
                    }
                  />
                )
                })}
              </div>

              {compoundBadges.map((badge) => (
                <div
                  key={badge.key}
                  className="compound-badge mono"
                  style={{ left: badge.x, top: badge.y }}
                  aria-hidden="true"
                >
                  {badge.label}
                </div>
              ))}
            </div>

            {splitWipe ? (
              <>
                <span className="split-label split-label--original mono" aria-hidden="true">
                  ORIGINAL
                </span>
                <span className="split-label split-label--optics mono" aria-hidden="true">
                  OPTICS
                </span>
                <div
                  className="split-divider"
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Original image and optical overlay comparison divider"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={splitPercent}
                  aria-valuetext={`${splitPercent}% original photograph, ${100 - splitPercent}% optical overlay`}
                  tabIndex={0}
                  title="Drag or use arrow keys to move the comparison divider"
                  onPointerDown={handleSplitPointerDown}
                  onPointerMove={handleSplitPointerMove}
                  onPointerUp={handleSplitPointerEnd}
                  onPointerCancel={handleSplitPointerEnd}
                  onKeyDown={handleSplitKeyDown}
                >
                  <span className="split-handle" aria-hidden="true">
                    ⇔
                  </span>
                </div>
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      {showInspector ? (
        <MetadataInspector specimen={specimen} onNotice={onNotice} scrubSummary={scrubSummary} />
      ) : null}

      {layout ? (
        <button
          type="button"
          className="snapshot-btn mono"
          onClick={() => void handleSnapshot()}
          aria-label={`Download light table snapshot as PNG (${specimen.filename})`}
          title="Download the photograph with active lenses as PNG"
        >
          SNAPSHOT PNG
        </button>
      ) : null}

      {building ? <div className="scan-badge mono">ELA PASS · ANALYSING PIXELS</div> : null}
    </section>
  )
}
