import type { CSSProperties } from 'react'
import type { ChromeAnchor } from '../lib/compound'

interface Props {
  lensId: string
  cx: number
  cy: number
  anchors: ChromeAnchor[]
  readout: string
  action: string
  risk?: boolean
  gain?: number
  aperture?: number
  mode?: string
  onAction: () => void
  onClose: () => void
  onGain?: (delta: number) => void
  onAperture?: (delta: number) => void
  onMode?: () => void
}

const MIN_GAIN = 10
const MAX_GAIN = 40
const MIN_RADIUS = 70
const MAX_RADIUS = 170
const APERTURE_STEP = 10

function at(cx: number, cy: number, anchor: ChromeAnchor): CSSProperties {
  const rad = (anchor.angle * Math.PI) / 180
  return {
    left: cx + Math.cos(rad) * anchor.radius,
    top: cy + Math.sin(rad) * anchor.radius,
  }
}

/**
 * Lens chrome lives in a layer above every glass. A readout belonging to a lens
 * buried under a stack therefore stays legible instead of being cut by the front
 * lens's bezel, and each pill's orbit comes from `placeChrome`, so stacked
 * lenses never drop two readouts or two close buttons on the same spot.
 */
export default function LensControls({
  lensId,
  cx,
  cy,
  anchors,
  readout,
  action,
  risk = false,
  gain,
  aperture,
  mode,
  onAction,
  onClose,
  onGain,
  onAperture,
  onMode,
}: Props) {
  const slot = (item: ChromeAnchor['item']) => anchors.find((anchor) => anchor.item === item)
  const readoutSlot = slot('readout')
  const actionSlot = slot('action')
  const closeSlot = slot('close')
  const stepperSlot = slot('stepper')
  const apertureSlot = slot('aperture')
  const modeSlot = slot('mode')

  return (
    <>
      {readoutSlot ? (
        <div
          className={`lens-pill lens-pill--readout${risk ? ' lens-pill--risk' : ''}`}
          style={at(cx, cy, readoutSlot)}
          data-lens={lensId}
        >
          {readout}
        </div>
      ) : null}

      {actionSlot ? (
        <button
          type="button"
          className="lens-pill lens-pill--action"
          style={at(cx, cy, actionSlot)}
          data-lens={lensId}
          aria-label={`${action} — eject this lens output`}
          onClick={(event) => {
            event.stopPropagation()
            onAction()
          }}
        >
          {action}
        </button>
      ) : null}

      {apertureSlot && aperture !== undefined && onAperture ? (
        <div
          className="lens-stepper lens-stepper--aperture"
          style={at(cx, cy, apertureSlot)}
          data-lens={lensId}
          role="group"
          aria-label="Aperture"
        >
          <button
            type="button"
            aria-label="Decrease aperture diameter"
            title="Close the aperture ( - )"
            disabled={aperture <= MIN_RADIUS}
            onClick={(event) => {
              event.stopPropagation()
              onAperture(-APERTURE_STEP)
            }}
          >
            −
          </button>
          <span className="stepper-val mono" aria-label={`${Math.round(aperture * 2)} pixels`}>
            Ø {Math.round(aperture * 2)}
          </span>
          <button
            type="button"
            aria-label="Increase aperture diameter"
            title="Open the aperture ( + )"
            disabled={aperture >= MAX_RADIUS}
            onClick={(event) => {
              event.stopPropagation()
              onAperture(APERTURE_STEP)
            }}
          >
            +
          </button>
        </div>
      ) : null}

      {stepperSlot && gain !== undefined && onGain ? (
        <div
          className="lens-stepper lens-stepper--gain"
          style={at(cx, cy, stepperSlot)}
          data-lens={lensId}
          role="group"
          aria-label="Gain"
        >
          <button
            type="button"
            aria-label="Decrease gain"
            title="Decrease gain"
            disabled={gain <= MIN_GAIN}
            onClick={(event) => {
              event.stopPropagation()
              onGain(-2)
            }}
          >
            −
          </button>
          <span className="stepper-val mono" aria-label={`${gain} times`}>
            {gain}×
          </span>
          <button
            type="button"
            aria-label="Increase gain"
            title="Increase gain"
            disabled={gain >= MAX_GAIN}
            onClick={(event) => {
              event.stopPropagation()
              onGain(2)
            }}
          >
            +
          </button>
        </div>
      ) : null}

      {closeSlot ? (
        <button
          type="button"
          className="lens-pill lens-pill--close"
          style={at(cx, cy, closeSlot)}
          data-lens={lensId}
          aria-label="Close lens"
          title="Close lens"
          onClick={(event) => {
            event.stopPropagation()
            onClose()
          }}
        >
          ×
        </button>
      ) : null}

      {modeSlot && mode && onMode ? (
        <button
          type="button"
          className="lens-mode-single mono"
          style={{ ...at(cx, cy, modeSlot), bottom: 'auto', transform: 'translate(-50%, -50%)' }}
          data-lens={lensId}
          aria-label="Toggle dither mode"
          onClick={(event) => {
            event.stopPropagation()
            onMode()
          }}
        >
          {mode}
        </button>
      ) : null}
    </>
  )
}
