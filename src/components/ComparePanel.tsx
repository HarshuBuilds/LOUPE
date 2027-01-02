import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import {
  companionCandidates,
  pixelAtSample,
  samplePointFromPointer,
} from '../lib/compareSpecimens'
import type { SamplePoint } from '../lib/compareSpecimens'
import {
  COMPARE_ZOOM_PRESETS,
  compareZoomFrame,
  reticleReading,
} from '../lib/compareZoom'
import type { CompareSize, CompareZoomId } from '../lib/compareZoom'
import {
  hammingBand,
  hammingDistance,
  hammingSimilarity,
  isValidFingerprint,
} from '../lib/imageHash'
import type { SimilarityBand } from '../lib/imageHash'
import type { Specimen } from '../lib/types'

interface Props {
  active: Specimen
  companion: Specimen
  specimens: Specimen[]
  pointer: SamplePoint | null
  zoom: CompareZoomId
  onZoom: (zoom: CompareZoomId) => void
  onSelect: (id: string) => void
  onPointer: (point: SamplePoint | null) => void
}

const EMPTY_VIEWPORT: CompareSize = { width: 0, height: 0 }

const BAND_CLASS: Record<SimilarityBand, string> = {
  Identical: 'is-identical',
  'Near-duplicate': 'is-near-duplicate',
  Similar: 'is-similar',
  Distinct: 'is-distinct',
}

/**
 * Second specimen plate shown beside the light table. The selector offers
 * every specimen except the active one; the coordinate readout is shared with
 * the light table so both plates sample the same normalised pointer position.
 */
export default function ComparePanel({
  active,
  companion,
  specimens,
  pointer,
  zoom,
  onZoom,
  onSelect,
  onPointer,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const [viewport, setViewport] = useState<CompareSize>(EMPTY_VIEWPORT)
  const candidates = useMemo(
    () => companionCandidates(specimens, active.id),
    [specimens, active.id],
  )

  useEffect(() => {
    const element = viewportRef.current
    if (!element) return
    const measure = () => {
      const rect = element.getBoundingClientRect()
      setViewport((prev) =>
        prev.width === rect.width && prev.height === rect.height
          ? prev
          : { width: rect.width, height: rect.height },
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.width = companion.w
    canvas.height = companion.h
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, companion.w, companion.h)
    ctx.drawImage(companion.work, 0, 0, companion.w, companion.h)
  }, [companion])

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const point = samplePointFromPointer(event.clientX, event.clientY, rect)
    if (point) onPointer(point)
  }

  const companionFrame = compareZoomFrame(zoom, { w: companion.w, h: companion.h }, viewport)
  const activeFrame = compareZoomFrame(zoom, { w: active.w, h: active.h }, viewport)
  const companionReticle = reticleReading(pointer, companionFrame, companion)
  const activeReticle = reticleReading(pointer, activeFrame, active)
  const activePx = pixelAtSample(pointer, active)
  const companionPx = pixelAtSample(pointer, companion)
  const activeFp = isValidFingerprint(active.fingerprint) ? active.fingerprint : null
  const companionFp = isValidFingerprint(companion.fingerprint) ? companion.fingerprint : null
  const similarity =
    activeFp && companionFp
      ? {
          band: hammingBand(activeFp, companionFp),
          distance: hammingDistance(activeFp, companionFp),
          pct: hammingSimilarity(activeFp, companionFp),
        }
      : null
  const zoomedStyle =
    companionFrame.width > 0 && companionFrame.height > 0
      ? { width: companionFrame.width, height: companionFrame.height }
      : undefined

  return (
    <aside className="compare-panel" aria-label="Side-by-side specimen comparison">
      <header className="compare-head">
        <span className="engraved">SIDE-BY-SIDE</span>
        <select
          className="compare-select mono"
          value={companion.id}
          onChange={(event) => onSelect(event.target.value)}
          aria-label="Choose companion specimen"
          title="Choose the specimen shown beside the active plate"
        >
          {candidates.map((specimen) => (
            <option key={specimen.id} value={specimen.id}>
              {specimen.filename}
            </option>
          ))}
        </select>
      </header>

      <div className="compare-meta mono">
        <span className="compare-meta-name">{companion.filename}</span>
        <span>
          {companion.nativeWidth}×{companion.nativeHeight}
        </span>
      </div>

      <div className="compare-fingerprints mono">
        <div className="compare-fp-row">
          <span className="compare-fp-label">ACTIVE dHASH</span>
          <span className="compare-fp-value" title={active.fingerprint ?? undefined}>
            {active.fingerprint ?? '—'}
          </span>
        </div>
        <div className="compare-fp-row">
          <span className="compare-fp-label">COMPANION dHASH</span>
          <span className="compare-fp-value" title={companion.fingerprint ?? undefined}>
            {companion.fingerprint ?? '—'}
          </span>
        </div>
        {similarity ? (
          <div className="compare-similarity">
            <span className={`compare-band mono ${BAND_CLASS[similarity.band]}`}>
              {similarity.band}
            </span>
            <span className="compare-sim-meta mono">
              {similarity.distance} bits · {similarity.pct}%
            </span>
          </div>
        ) : null}
      </div>

      <div className="compare-zoom" role="group" aria-label="Compare zoom preset">
        {COMPARE_ZOOM_PRESETS.map((preset) => {
          const selected = preset.id === zoom
          return (
            <button
              key={preset.id}
              type="button"
              className={`compare-zoom-btn mono${selected ? ' is-on' : ''}`}
              aria-pressed={selected}
              aria-label={`Compare zoom ${preset.label}`}
              title={`Set compare zoom to ${preset.label}`}
              onClick={() => onZoom(preset.id)}
            >
              {preset.label}
            </button>
          )
        })}
      </div>

      <div className="compare-frame">
        <div className="compare-viewport" ref={viewportRef}>
          <div className="compare-canvas-wrap">
            <canvas
              ref={canvasRef}
              className="compare-preview"
              style={zoomedStyle}
              onPointerMove={handlePointerMove}
              onPointerLeave={() => onPointer(null)}
              aria-label={`Companion specimen preview: ${companion.filename}`}
            />
            {pointer && companionReticle && companionFrame.width > 0 ? (
              <span
                className="compare-marker"
                style={{ left: `${companionReticle.left}px`, top: `${companionReticle.top}px` }}
                aria-hidden="true"
              />
            ) : pointer ? (
              <span
                className="compare-marker"
                style={{ left: `${pointer.x * 100}%`, top: `${pointer.y * 100}%` }}
                aria-hidden="true"
              />
            ) : null}
          </div>
        </div>
      </div>

      <div className="compare-readout mono" role="status" aria-live="off">
        {pointer && activePx && companionPx && activeReticle && companionReticle ? (
          <>
            <span className="compare-readout-head">
              SYNC X {Math.round(pointer.x * 100)}% · Y {Math.round(pointer.y * 100)}% · ZOOM{' '}
              {companionFrame.label}
            </span>
            <span>
              ACTIVE {activePx.x},{activePx.y} PX · NATIVE {activePx.nativeX},{activePx.nativeY}
            </span>
            <span>
              COMPANION {companionPx.x},{companionPx.y} PX · NATIVE {companionPx.nativeX},
              {companionPx.nativeY}
            </span>
            <span>
              RETICLE {companionReticle.left},{companionReticle.top} PX · FRAME{' '}
              {companionFrame.width}×{companionFrame.height}
            </span>
          </>
        ) : (
          <span>HOVER EITHER PLATE FOR SYNCED COORDINATES · ZOOM {companionFrame.label}</span>
        )}
      </div>
    </aside>
  )
}
