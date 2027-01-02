import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import TopTelemetryBar from './components/TopTelemetryBar'
import SlideTray from './components/SlideTray'
import LightTable from './components/LightTable'
import ComparePanel from './components/ComparePanel'
import LensDock from './components/LensDock'
import Pinboard from './components/Pinboard'
import ShortcutSheet from './components/ShortcutSheet'
import ErrorBoundary from './components/ErrorBoundary'
import { MAX_UPLOAD_SLIDES, loadSpecimens, specimenFromFile } from './lib/specimens'
import { formatBatchUploadSummary, validateUploadFile } from './lib/uploadValidation'
import { exportAllZip, loadPins, savePins } from './lib/cards'
import {
  clearUploadedSlides,
  deleteUploadedSlide,
  getUploadStorage,
  loadUploadedSlides,
  saveUploadedSlide,
} from './lib/uploadStore'
import { sound } from './lib/soundEngine'
import { createRequestGuard, isStaleResult } from './lib/requestGuard'
import { SPLIT_DEFAULT, clampSplitPosition } from './lib/splitWipe'
import { cycleHistogramChannel } from './lib/luminanceHistogram'
import type { HistogramChannel } from './lib/luminanceHistogram'
import { resolveCompanionId } from './lib/compareSpecimens'
import type { SamplePoint } from './lib/compareSpecimens'
import { DEFAULT_COMPARE_ZOOM, cycleCompareZoom } from './lib/compareZoom'
import type { CompareZoomId } from './lib/compareZoom'
import { parseUrlHash, serializeUrlHash } from './lib/urlHash'
import {
  DEFAULT_WORKSPACE_THEME,
  cleanWorkspaceUrl,
  clearPinnedStorage,
  defaultSpecimenAfterReset,
} from './lib/workspaceReset'
import type { LensState, LensType, PinCard, Specimen, SpliceBox, ThemeName } from './lib/types'

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

type LensDefaults = Omit<LensState, 'id' | 'type'>

const LENS_DEFAULTS: Record<LensType, LensDefaults> = {
  ela: { x: 0.4, y: 0.46, radius: 112, gain: 22, elaQuality: 75, threshold: 128, dotScale: 2, mode: 'bayer', z: 1, rotation: 0 },
  chroma: { x: 0.64, y: 0.4, radius: 100, gain: 22, elaQuality: 75, threshold: 128, dotScale: 2, mode: 'bayer', z: 1, rotation: 0 },
  dither: { x: 0.5, y: 0.64, radius: 104, gain: 22, elaQuality: 75, threshold: 128, dotScale: 2, mode: 'bayer', z: 1, rotation: 0 },
  sobel: { x: 0.56, y: 0.36, radius: 118, gain: 22, elaQuality: 75, threshold: 128, dotScale: 2, mode: 'bayer', z: 1, rotation: 0 },
}

/** The most obvious doctored region on this specimen, in normalised photo space. */
function spliceAnchor(specimen: Specimen): { x: number; y: number } {
  const boxes: SpliceBox[] = specimen.forensic
    ? specimen.forensic.spliceBoxes?.length
      ? specimen.forensic.spliceBoxes
      : [specimen.forensic.spliceBox]
    : []
  // The clone on plain masonry is the composed hero target; fall back to the
  // strongest measured region for uploaded or unlabelled specimens.
  const box =
    boxes.find((candidate) => candidate.label === 'CLONED MASONRY') ??
    [...boxes].sort((a, b) => (b.elaRatio ?? 0) - (a.elaRatio ?? 0))[0]
  if (!box) return { x: 0.44, y: 0.5 }
  return {
    x: clamp((box.left + box.width / 2) / Math.max(1, specimen.nativeWidth), 0.14, 0.86),
    y: clamp((box.top + box.height / 2) / Math.max(1, specimen.nativeHeight), 0.14, 0.86),
  }
}

/**
 * The cold open: one forensic lens parked on the fabrication, one chromatic
 * magnifier on the richest colour region, deliberately overlapping so the
 * compound optic is already on screen three seconds in.
 */
function coldOpenLenses(specimen: Specimen): LensState[] {
  const anchor = spliceAnchor(specimen)
  const boxes: SpliceBox[] = specimen.forensic
    ? specimen.forensic.spliceBoxes?.length
      ? specimen.forensic.spliceBoxes
      : [specimen.forensic.spliceBox]
    : []
  // The colour plate is the vivid half of the forgery; without one, fall back
  // to the measured richest region of the photograph.
  const plate = boxes.find((box) => box.label === 'PASTED PLATE')
  const seed = plate
    ? {
        x: (plate.left + plate.width / 2) / Math.max(1, specimen.nativeWidth),
        y: (plate.top + plate.height / 2) / Math.max(1, specimen.nativeHeight),
      }
    : specimen.chromaSeed ?? { x: clamp(anchor.x + 0.1, 0.2, 0.8), y: clamp(anchor.y + 0.04, 0.2, 0.8) }
  const chromaX = clamp(seed.x, 0.18, 0.82)
  const chromaY = clamp(seed.y, 0.18, 0.82)

  return [
    {
      id: 'ela-primary',
      type: 'ela',
      ...LENS_DEFAULTS.ela,
      x: anchor.x,
      y: anchor.y,
      // 104 keeps the clone fully inside the glass while leaving the magnifier
      // clear of it, so the swatch harvests real colour rather than ELA noise.
      radius: 104,
      gain: 22,
      z: 1,
    },
    {
      id: 'chroma-primary',
      type: 'chroma',
      ...LENS_DEFAULTS.chroma,
      x: chromaX,
      y: chromaY,
      radius: 84,
      z: 2,
    },
  ]
}

function startingLenses(specimen: Specimen): LensState[] {
  return specimen.forensic ? coldOpenLenses(specimen) : []
}

export default function App() {
  const [bundled, setBundled] = useState<Specimen[]>([])
  const [uploads, setUploads] = useState<Specimen[]>([])
  const [activeId, setActiveId] = useState('')
  const [lenses, setLenses] = useState<LensState[]>([])
  const [pins, setPins] = useState<PinCard[]>(() => loadPins())
  const [clearedPins, setClearedPins] = useState<PinCard[] | null>(null)
  const [activeLensId, setActiveLensId] = useState<string | null>(null)
  const [theme, setTheme] = useState<ThemeName>(
    () => parseUrlHash(typeof window === 'undefined' ? '' : window.location.hash).theme ?? 'darkroom',
  )
  const [audioOn, setAudioOn] = useState(true)
  const [notice, setNotice] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [scanning, setScanning] = useState(true)
  const [busyUpload, setBusyUpload] = useState(false)
  const [coldOpen, setColdOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [splitWipe, setSplitWipe] = useState(false)
  const [splitPos, setSplitPos] = useState(SPLIT_DEFAULT)
  const [compareOn, setCompareOn] = useState(false)
  const [compareId, setCompareId] = useState<string | null>(null)
  const [compareZoom, setCompareZoom] = useState<CompareZoomId>(DEFAULT_COMPARE_ZOOM)
  const [samplePoint, setSamplePoint] = useState<SamplePoint | null>(null)
  const [histogramChannel, setHistogramChannel] = useState<HistogramChannel>('luma')
  const [elaTimings, setElaTimings] = useState<Record<string, number>>({})

  const studioRef = useRef<HTMLDivElement | null>(null)
  const uploadInputRef = useRef<HTMLInputElement | null>(null)
  const noticeTimer = useRef<number | null>(null)
  const zCounter = useRef(2)
  const bootGuard = useRef(createRequestGuard())
  const uploadGuard = useRef(createRequestGuard())
  const suppressHashRef = useRef<string | null>(null)

  const specimens = useMemo(() => [...uploads, ...bundled], [uploads, bundled])
  const active = specimens.find((specimen) => specimen.id === activeId) ?? specimens[0] ?? null
  const companion = useMemo(() => {
    const id = resolveCompanionId(specimens, active?.id, compareId)
    return id ? specimens.find((specimen) => specimen.id === id) ?? null : null
  }, [specimens, active?.id, compareId])
  const compareActive = compareOn && Boolean(companion)
  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return ''
    const hash = serializeUrlHash({ specimenId: active?.id ?? activeId, theme })
    return `${window.location.origin}${window.location.pathname}${window.location.search}${hash}`
  }, [active?.id, activeId, theme])

  const showNotice = useCallback((message: string) => {
    setNotice(message)
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(null), 2800)
  }, [])

  const closeHelp = useCallback(() => setHelpOpen(false), [])

  /* --------------------------------------------------------------- boot --- */
  useEffect(() => {
    let cancelled = false
    const token = bootGuard.current.begin()
    const isStale = () => cancelled || !bootGuard.current.isCurrent(token)
    setScanning(true)

    // Restore previously uploaded slides from IndexedDB. A missing store or a
    // corrupt record just means fewer slides, never a failed boot.
    const restoreUploads = async (): Promise<Specimen[]> => {
      const storage = await getUploadStorage()
      const records = await loadUploadedSlides(storage)
      if (!records.length || isStale()) return []
      const settled = await Promise.all(
        records.map(async (record) => {
          try {
            const file = new File([record.blob], record.filename, { type: record.type })
            return await specimenFromFile(file, { id: record.id, isStale })
          } catch {
            return null
          }
        }),
      )
      return settled.filter((specimen): specimen is Specimen => specimen !== null)
    }

    Promise.all([
      loadSpecimens({ isStale }),
      restoreUploads().catch(() => [] as Specimen[]),
    ])
      .then(([list, restored]) => {
        if (isStale()) return
        setBundled(list)
        setUploads(restored)
        const all = [...restored, ...list]
        const hashState = parseUrlHash(
          window.location.hash,
          all.map((specimen) => specimen.id),
        )
        const linked = hashState.specimenId
          ? all.find((specimen) => specimen.id === hashState.specimenId) ?? null
          : null
        const target = linked ?? restored[0] ?? list.find((specimen) => specimen.forensic) ?? list[0]
        if (target) {
          // Never stomp a specimen the operator mounted while the slides were
          // still decoding.
          setActiveId((prev) => prev || target.id)
          setLenses((prev) => (prev.length ? prev : startingLenses(target)))
          setColdOpen(Boolean(target.forensic))
        }
      })
      .catch((error: Error) => {
        if (isStale() || isStaleResult(error)) return
        showNotice(error.message || 'SPECIMEN LOAD FAILED')
      })
      .finally(() => {
        if (isStale()) return
        setLoading(false)
        setScanning(false)
      })
    return () => {
      cancelled = true
    }
  }, [showNotice])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    sound.setEnabled(audioOn)
  }, [audioOn])

  useEffect(() => {
    const unlock = () => sound.unlock()
    window.addEventListener('pointerdown', unlock, { once: true })
    return () => window.removeEventListener('pointerdown', unlock)
  }, [])

  useEffect(() => {
    savePins(pins)
  }, [pins])

  // Keep the URL hash in step with the mounted specimen and theme so reloads
  // and shared links reopen the same view. replaceState avoids history spam.
  useEffect(() => {
    if (!activeId) return
    const next = serializeUrlHash({ specimenId: activeId, theme })
    if (suppressHashRef.current !== null) {
      const suppressed = suppressHashRef.current
      suppressHashRef.current = null
      if (next === suppressed) return
    }
    if (window.location.hash === next) return
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}${next}`,
    )
  }, [activeId, theme])

  /* -------------------------------------------------------------- lenses --- */
  const selectedLensId = useMemo(() => {
    if (lenses.some((lens) => lens.id === activeLensId)) return activeLensId
    const top = [...lenses].sort((a, b) => b.z - a.z || a.id.localeCompare(b.id))[0]
    return top?.id ?? null
  }, [lenses, activeLensId])

  const promoteLens = useCallback((id: string) => {
    setActiveLensId(id)
    setLenses((prev) => {
      const target = prev.find((lens) => lens.id === id)
      if (!target) return prev
      const top = prev.reduce((max, lens) => Math.max(max, lens.z), 0)
      if (target.z === top) return prev
      zCounter.current = top + 1
      return prev.map((lens) => (lens.id === id ? { ...lens, z: top + 1 } : lens))
    })
  }, [])

  const removeLens = useCallback((id: string) => {
    sound.click()
    setActiveLensId((prev) => (prev === id ? null : prev))
    setLenses((prev) => prev.filter((lens) => lens.id !== id))
  }, [])

  const clearLenses = useCallback(() => {
    if (!lenses.length) return
    setLenses([])
    setActiveLensId(null)
    sound.click()
    showNotice('ALL LENSES CLEARED')
  }, [lenses.length, showNotice])

  const moveSplitPos = useCallback((pos: number) => setSplitPos(clampSplitPosition(pos)), [])

  const recordElaTiming = useCallback((specimenId: string, ms: number) => {
    setElaTimings((prev) => (prev[specimenId] === ms ? prev : { ...prev, [specimenId]: ms }))
  }, [])

  const toggleTheme = useCallback(() => {
    sound.click()
    setTheme((prev) => (prev === 'darkroom' ? 'daylight' : 'darkroom'))
  }, [])

  const cycleHistogram = useCallback(() => {
    setHistogramChannel((prev) => cycleHistogramChannel(prev))
    sound.click()
  }, [])

  const toggleSplitWipe = useCallback(() => {
    const next = !splitWipe
    setSplitWipe(next)
    sound.click()
    showNotice(next ? 'SPLIT WIPE ON · DRAG OR USE ARROW KEYS' : 'SPLIT WIPE OFF')
  }, [splitWipe, showNotice])

  const toggleCompare = useCallback(() => {
    setCompareOn((prev) => !prev)
    setSamplePoint(null)
    sound.click()
  }, [])

  const resetWorkspace = useCallback(() => {
    // Stop any decode in flight and clear every piece of session state.
    uploadGuard.current.begin()
    setBusyUpload(false)
    setPins([])
    setClearedPins(null)
    try {
      clearPinnedStorage(typeof window === 'undefined' ? null : window.localStorage)
    } catch {
      // Blocked storage: in-memory state is still cleared below.
    }
    void getUploadStorage()
      .then((storage) => clearUploadedSlides(storage))
      .catch(() => 0)
    const target = defaultSpecimenAfterReset(bundled)
    const nextTheme: ThemeName = DEFAULT_WORKSPACE_THEME
    suppressHashRef.current = serializeUrlHash({ specimenId: target?.id ?? '', theme: nextTheme })
    if (typeof window !== 'undefined') {
      window.history.replaceState(
        null,
        '',
        cleanWorkspaceUrl(window.location.pathname, window.location.search),
      )
    }
    setUploads([])
    setActiveId(target?.id ?? '')
    setActiveLensId(null)
    setColdOpen(false)
    setLenses([])
    setSplitWipe(false)
    setSplitPos(SPLIT_DEFAULT)
    setCompareOn(false)
    setCompareId(null)
    setCompareZoom(DEFAULT_COMPARE_ZOOM)
    setSamplePoint(null)
    setTheme(nextTheme)
    sound.click()
    showNotice('WORKSPACE RESET · PINS, UPLOADS AND LENSES CLEARED')
  }, [bundled, showNotice])

  const selectCompanion = useCallback((id: string) => {
    setCompareId(id)
    setSamplePoint(null)
    sound.click()
  }, [])

  const samplePointer = useCallback((point: SamplePoint | null) => {
    setSamplePoint(point)
  }, [])

  const toggleLens = useCallback((type: LensType) => {
    sound.click()
    setLenses((prev) => {
      if (prev.some((lens) => lens.type === type)) return prev.filter((lens) => lens.type !== type)
      const index = prev.length
      zCounter.current = Math.max(zCounter.current, ...prev.map((lens) => lens.z), 0) + 1
      return [
        ...prev,
        {
          id: `${type}-${Date.now()}`,
          type,
          ...LENS_DEFAULTS[type],
          z: zCounter.current,
          x: clamp(LENS_DEFAULTS[type].x + (index % 3) * 0.05, 0.2, 0.8),
          y: clamp(LENS_DEFAULTS[type].y + (index % 2) * 0.06, 0.2, 0.8),
        },
      ]
    })
  }, [])

  const moveLens = (id: string, nx: number, ny: number) => {
    setLenses((prev) =>
      prev.map((lens) => (lens.id === id ? { ...lens, x: clamp(nx, 0, 1), y: clamp(ny, 0, 1) } : lens)),
    )
  }

  const patchLens = (id: string, patch: Partial<LensState>) => {
    setLenses((prev) =>
      prev.map((lens) => {
        if (lens.id !== id) return lens
        const next: LensState = { ...lens, ...patch }
        if (patch.radius !== undefined) next.radius = clamp(patch.radius, 70, 170)
        if (patch.gain !== undefined) next.gain = clamp(Math.round(patch.gain), 10, 40)
        if (patch.elaQuality !== undefined) next.elaQuality = clamp(Math.round(patch.elaQuality), 50, 98)
        if (patch.threshold !== undefined) next.threshold = clamp(Math.round(patch.threshold), 0, 255)
        if (patch.dotScale !== undefined) next.dotScale = clamp(Math.round(patch.dotScale), 1, 6)
        if (patch.rotation !== undefined) next.rotation = ((patch.rotation % 360) + 360) % 360
        return next
      }),
    )
  }

  const selectSpecimen = useCallback(
    (id: string) => {
      const target = specimens.find((specimen) => specimen.id === id)
      if (!target) return
      // A slide switch supersedes any upload decode still in flight.
      uploadGuard.current.begin()
      setBusyUpload(false)
      setActiveId(id)
      setActiveLensId(null)
      setSamplePoint(null)
      // The forensic slide opens composed; every other slide starts as a
      // clean table so the operator mounts the optics they want.
      setLenses(startingLenses(target))
      setColdOpen(false)
      sound.click()
    },
    [specimens],
  )

  /* ----------------------------------------------------------- shortcuts --- */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      // A focused lens handles its own keys first (brackets rotate the bezel).
      if (event.defaultPrevented) return
      // The shortcut sheet (and any other modal dialog) owns the keyboard
      // while open; shortcuts must not rearrange the table behind it.
      if (helpOpen || document.querySelector('[role="dialog"][aria-modal="true"]')) return

      if (event.key === '?' || event.key === 'F1') {
        event.preventDefault()
        setHelpOpen((prev) => !prev)
        sound.click()
        return
      }

      if (event.key === '[' || event.key === ']') {
        if (!specimens.length) return
        event.preventDefault()
        const index = specimens.findIndex((specimen) => specimen.id === activeId)
        const base = index < 0 ? 0 : index
        const delta = event.key === ']' ? 1 : -1
        const next = specimens[(base + delta + specimens.length) % specimens.length]
        if (next && next.id !== activeId) selectSpecimen(next.id)
        return
      }

      if (event.key.toLowerCase() === 'r') {
        event.preventDefault()
        clearLenses()
        return
      }

      if (event.key.toLowerCase() === 't') {
        event.preventDefault()
        toggleTheme()
        return
      }

      if (event.key.toLowerCase() === 'h') {
        event.preventDefault()
        cycleHistogram()
        return
      }

      if (event.key.toLowerCase() === 'v') {
        event.preventDefault()
        toggleSplitWipe()
        return
      }

      if (event.key.toLowerCase() === 's') {
        if (!companion) return
        event.preventDefault()
        toggleCompare()
        return
      }

      if (event.key.toLowerCase() === 'z') {
        if (!compareActive) return
        event.preventDefault()
        setCompareZoom((prev) => cycleCompareZoom(prev))
        sound.click()
        return
      }

      const mount: Record<string, LensType> = { a: 'ela', b: 'chroma', c: 'dither', d: 'sobel' }
      const type = mount[event.key.toLowerCase()]
      if (type) {
        event.preventDefault()
        toggleLens(type)
      }
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [helpOpen, specimens, activeId, selectSpecimen, clearLenses, toggleSplitWipe, toggleCompare, companion, compareActive, toggleTheme, toggleLens, cycleHistogram])

  /* -------------------------------------------------------------- uploads --- */
  const handleUpload = async (files: readonly File[]) => {
    if (!files.length) return
    if (uploads.length >= MAX_UPLOAD_SLIDES) {
      showNotice(`SLIDE TRAY FULL · ${MAX_UPLOAD_SLIDES} UPLOAD LIMIT · REMOVE A SLIDE TO ADD MORE`)
      sound.click()
      return
    }
    const remaining = MAX_UPLOAD_SLIDES - uploads.length
    let skippedInvalid = 0
    let skippedOverLimit = 0
    const accepted: File[] = []
    for (const file of files) {
      const validation = validateUploadFile(file)
      if (!validation.valid) {
        skippedInvalid += 1
        continue
      }
      if (accepted.length >= remaining) {
        skippedOverLimit += 1
        continue
      }
      accepted.push(file)
    }
    if (!accepted.length) {
      showNotice(formatBatchUploadSummary({ added: 0, skippedInvalid, skippedOverLimit }))
      sound.click()
      return
    }

    const token = uploadGuard.current.begin()
    const isStale = () => !uploadGuard.current.isCurrent(token)
    setBusyUpload(true)
    const stamp = Date.now()
    const mounted: Array<{ specimen: Specimen; file: File }> = []
    try {
      for (let index = 0; index < accepted.length; index++) {
        const file = accepted[index]
        if (isStale()) return
        try {
          const specimen = await specimenFromFile(file, {
            isStale,
            id: `upload-${stamp}-${index}`,
          })
          if (isStale()) return
          mounted.push({ specimen, file })
        } catch (error) {
          if (isStale() || isStaleResult(error)) return
          // One unreadable image must not abort the rest of the batch.
          skippedInvalid += 1
        }
      }
      if (!mounted.length) {
        showNotice(formatBatchUploadSummary({ added: 0, skippedInvalid, skippedOverLimit }))
        sound.click()
        return
      }

      const added = mounted.map((entry) => entry.specimen)
      setUploads((prev) => [...added, ...prev].slice(0, MAX_UPLOAD_SLIDES))
      const activated = added[added.length - 1]
      setActiveId(activated.id)
      setActiveLensId(null)
      // Persist each file blob and metadata. If IndexedDB is missing or the
      // quota is full the slides still mount for this session.
      for (const { specimen, file } of mounted) {
        void (async () => {
          const blob = specimen.source ?? file
          const storage = await getUploadStorage()
          await saveUploadedSlide(storage, {
            id: specimen.id,
            filename: specimen.filename,
            type: /^image\/(jpeg|png|webp)$/i.test(blob.type) ? blob.type : 'image/jpeg',
            size: blob.size,
            width: specimen.nativeWidth,
            height: specimen.nativeHeight,
            createdAt: Date.now(),
            blob,
          })
        })()
      }
      // An upload starts on a clean table: carrying the previous specimen's
      // optics over would compose lenses over an unrelated photograph.
      setLenses(startingLenses(activated))
      setColdOpen(false)
      showNotice(formatBatchUploadSummary({ added: added.length, skippedInvalid, skippedOverLimit }))
      sound.shutter()
    } catch (error) {
      if (isStale() || isStaleResult(error)) return
      skippedInvalid += 1
      showNotice(formatBatchUploadSummary({ added: mounted.length, skippedInvalid, skippedOverLimit }))
      sound.click()
    } finally {
      if (!isStale()) setBusyUpload(false)
    }
  }

  const removeUpload = useCallback(
    (id: string) => {
      if (!id.startsWith('upload-')) return
      const index = specimens.findIndex((specimen) => specimen.id === id)
      if (index < 0) return
      const remainingUploads = uploads.filter((specimen) => specimen.id !== id)
      setUploads(remainingUploads)
      void (async () => {
        const storage = await getUploadStorage()
        await deleteUploadedSlide(storage, id)
      })()
      if (activeId === id) {
        // Fall through to the slide that takes the removed slot, or the one
        // before it when the last slide was removed.
        const remaining = [...remainingUploads, ...bundled]
        const neighbor = remaining[Math.min(index, remaining.length - 1)] ?? null
        setActiveId(neighbor?.id ?? '')
        setActiveLensId(null)
        setLenses(neighbor ? startingLenses(neighbor) : [])
        setColdOpen(false)
      }
      sound.click()
    },
    [specimens, uploads, activeId, bundled],
  )

  /* ----------------------------------------------------------------- pins --- */
  const addPin = useCallback((pin: PinCard) => {
    setClearedPins(null)
    setPins((prev) => [pin, ...prev].slice(0, 20))
  }, [])

  const removePin = useCallback((id: string) => {
    setPins((prev) => prev.filter((pin) => pin.id !== id))
    sound.click()
  }, [])

  const clearPins = useCallback(() => {
    if (!pins.length) return
    setClearedPins(pins)
    setPins([])
    showNotice('PINBOARD CLEARED · UNDO AVAILABLE')
    sound.click()
  }, [pins, showNotice])

  const undoClearPins = useCallback(() => {
    if (!clearedPins?.length) return
    setPins(clearedPins)
    setClearedPins(null)
    showNotice('PINBOARD RESTORED')
    sound.click()
  }, [clearedPins, showNotice])

  const dismissUndo = useCallback(() => setClearedPins(null), [])

  const updatePinNote = useCallback((id: string, note: string) => {
    setPins((prev) => prev.map((pin) => (pin.id === id ? { ...pin, note } : pin)))
  }, [])

  const importPins = useCallback((incoming: PinCard[]) => {
    if (!incoming.length) return
    setClearedPins(null)
    setPins((prev) => {
      const seen = new Set(prev.map((pin) => pin.id))
      const fresh = incoming.filter((pin) => {
        if (seen.has(pin.id)) return false
        seen.add(pin.id)
        return true
      })
      return [...prev, ...fresh].slice(0, 20)
    })
    sound.shutter()
  }, [])

  const selectSlide = useCallback(
    (id: string) => {
      if (id === activeId) return
      selectSpecimen(id)
    },
    [activeId, selectSpecimen],
  )

  const exportAllPins = useCallback(() => {
    exportAllZip(pins, specimens)
    showNotice('ARCHIVE WRITTEN · ZIP DOWNLOADED')
    sound.shutter()
  }, [pins, specimens, showNotice])

  return (
    <div
      className="studio"
      ref={studioRef}
      // The sheet is portalled outside this subtree, so hiding the table here
      // takes it out of the accessibility tree and the tab order in one move.
      inert={helpOpen}
      aria-hidden={helpOpen || undefined}
    >
      <h1 className="sr-only">LOUPE — optical darkroom and image forensics</h1>

      <TopTelemetryBar
        specimen={active}
        theme={theme}
        audioOn={audioOn}
        shareUrl={shareUrl}
        scanning={scanning}
        onTheme={toggleTheme}
        onAudio={() => {
          setAudioOn((prev) => !prev)
          sound.click()
        }}
        onUpload={() => uploadInputRef.current?.click()}
        onHelp={() => setHelpOpen(true)}
        onNotice={showNotice}
        onResetWorkspace={resetWorkspace}
        elaMs={active ? elaTimings[active.id] ?? null : null}
        histogramChannel={histogramChannel}
        onCycleHistogram={cycleHistogram}
      />

      <SlideTray
        specimens={specimens}
        activeId={active?.id ?? ''}
        onSelect={selectSlide}
        onUpload={(files) => void handleUpload(files)}
        onRemove={removeUpload}
        busy={busyUpload || loading}
      />

      <ErrorBoundary
        label="LIGHT TABLE"
        className="stage"
        onReset={() => {
          setLenses(active ? startingLenses(active) : [])
          setColdOpen(false)
        }}
      >
        <div className={`stage-cluster${compareActive ? ' has-compare' : ''}`}>
          {active ? (
            <LightTable
              specimen={active}
              lenses={lenses}
              selectedLensId={selectedLensId}
              theme={theme}
              coldOpen={coldOpen && Boolean(active.forensic)}
              splitWipe={splitWipe}
              splitPos={splitPos}
              onSplitPos={moveSplitPos}
              onElaTiming={recordElaTiming}
              onLensMove={moveLens}
              onLensParam={patchLens}
              onLensActivate={promoteLens}
              onLensClose={removeLens}
              onEject={addPin}
              onNotice={showNotice}
              onPointerSample={compareActive ? samplePointer : undefined}
            />
          ) : (
            <section className="stage stage--empty" role="main">
              <div className="boot">
                <span className="boot-mark">LOUPE</span>
                <span className="engraved">
                  {loading ? 'CALIBRATING OPTICS · READING SPECIMENS' : 'NO SPECIMEN MOUNTED'}
                </span>
                <span className="boot-bar" aria-hidden="true">
                  <span />
                </span>
              </div>
            </section>
          )}
          {active && companion && compareActive ? (
            <ComparePanel
              active={active}
              companion={companion}
              specimens={specimens}
              pointer={samplePoint}
              zoom={compareZoom}
              onZoom={setCompareZoom}
              onSelect={selectCompanion}
              onPointer={samplePointer}
            />
          ) : null}
        </div>
      </ErrorBoundary>

      <LensDock
        active={lenses.map((lens) => lens.type)}
        onToggle={toggleLens}
        onClear={clearLenses}
        splitWipe={splitWipe}
        onToggleSplit={toggleSplitWipe}
        compareOn={compareActive}
        compareDisabled={!companion}
        onToggleCompare={toggleCompare}
      />

      <ErrorBoundary label="PINBOARD" className="pinboard">
        <Pinboard
          pins={pins}
          undoCount={clearedPins?.length ?? 0}
          onRemove={removePin}
          onClear={clearPins}
          onUndo={undoClearPins}
          onDismissUndo={dismissUndo}
          onCopy={showNotice}
          onExportAll={exportAllPins}
          onImport={importPins}
          onNote={updatePinNote}
        />
      </ErrorBoundary>

      <input
        ref={uploadInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        aria-label="Choose one or more image files"
        hidden
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          if (files.length) void handleUpload(files)
          event.target.value = ''
        }}
      />

      <ShortcutSheet open={helpOpen} onClose={closeHelp} />

      <div className={`notice ${notice ? 'is-visible' : ''}`} role="status" aria-live="polite">
        {notice}
      </div>
    </div>
  )
}
