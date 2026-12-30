import { useEffect, useMemo, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import {
  companionCandidates,
  pixelAtSample,
  samplePointFromPointer,
} from '../lib/compareSpecimens'
import type { SamplePoint } from '../lib/compareSpecimens'
import type { Specimen } from '../lib/types'

interface Props {
  active: Specimen
  companion: Specimen
  specimens: Specimen[]
  pointer: SamplePoint | null
  onSelect: (id: string) => void
  onPointer: (point: SamplePoint | null) => void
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
  onSelect,
  onPointer,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const candidates = useMemo(
    () => companionCandidates(specimens, active.id),
    [specimens, active.id],
  )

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

  const activePx = pixelAtSample(pointer, active)
  const companionPx = pixelAtSample(pointer, companion)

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

      <div className="compare-frame">
        <div className="compare-canvas-wrap">
          <canvas
            ref={canvasRef}
            className="compare-preview"
            onPointerMove={handlePointerMove}
            onPointerLeave={() => onPointer(null)}
            aria-label={`Companion specimen preview: ${companion.filename}`}
          />
          {pointer ? (
            <span
              className="compare-marker"
              style={{ left: `${pointer.x * 100}%`, top: `${pointer.y * 100}%` }}
              aria-hidden="true"
            />
          ) : null}
        </div>
      </div>

      <div className="compare-readout mono" role="status" aria-live="off">
        {pointer && activePx && companionPx ? (
          <>
            <span className="compare-readout-head">
              SYNC X {Math.round(pointer.x * 100)}% · Y {Math.round(pointer.y * 100)}%
            </span>
            <span>
              ACTIVE {activePx.x},{activePx.y} PX
            </span>
            <span>
              COMPANION {companionPx.x},{companionPx.y} PX
            </span>
          </>
        ) : (
          <span>HOVER EITHER PLATE FOR SYNCED COORDINATES</span>
        )}
      </div>
    </aside>
  )
}
