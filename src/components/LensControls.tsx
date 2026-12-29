import type { CSSProperties } from 'react'
import type { ChromeAnchor } from '../lib/compound'
import {
  DITHER_ALGORITHMS,
  DITHER_TONE_PRESETS,
  ELA_QUALITY_PRESETS,
  MAX_ELA_QUALITY,
  MIN_ELA_QUALITY,
  ditherToneOf,
} from '../lib/layers'
import { SOBEL_PRESETS, sobelPresetLabel } from '../lib/sobelPresets'
import { LENS_PRESETS } from '../lib/lensPresets'
import type { LensPreset, LensPresetId } from '../lib/lensPresets'
import type { DitherMode, LensType } from '../lib/types'

interface Props {
  lensId: string
  cx: number
  cy: number
  anchors: ChromeAnchor[]
  readout: string
  action: string
  risk?: boolean
  gain?: number
  quality?: number
  aperture?: number
  ditherMode?: DitherMode
  threshold?: number
  sobelThreshold?: number
  lensType?: LensType
  activePreset?: LensPresetId | null
  onAction: () => void
  onClose: () => void
  onGain?: (delta: number) => void
  onQuality?: (quality: number) => void
  onAperture?: (delta: number) => void
  onDitherMode?: (mode: DitherMode) => void
  onDitherTone?: (threshold: number) => void
  onSobelThreshold?: (threshold: number) => void
  onPreset?: (preset: LensPreset) => void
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
  quality,
  aperture,
  ditherMode,
  threshold,
  sobelThreshold,
  lensType,
  activePreset,
  onAction,
  onClose,
  onGain,
  onQuality,
  onAperture,
  onDitherMode,
  onDitherTone,
  onSobelThreshold,
  onPreset,
}: Props) {
  const slot = (item: ChromeAnchor['item']) => anchors.find((anchor) => anchor.item === item)
  const readoutSlot = slot('readout')
  const actionSlot = slot('action')
  const closeSlot = slot('close')
  const stepperSlot = slot('stepper')
  const apertureSlot = slot('aperture')
  const modeSlot = slot('mode')
  const qualitySlot = slot('quality')
  const presetGroup =
    lensType && lensType !== 'chroma' && onPreset ? (
      <div className="lens-presets" role="group" aria-label="Optical lens presets">
        {LENS_PRESETS.map((preset) => {
          const active = activePreset === preset.id
          return (
            <button
              key={preset.id}
              type="button"
              className={`lens-preset-btn mono${active ? ' is-on' : ''}`}
              aria-label={`Apply ${preset.label} lens preset`}
              aria-pressed={active}
              title={preset.hint}
              onClick={(event) => {
                event.stopPropagation()
                onPreset(preset)
              }}
            >
              {preset.label}
            </button>
          )
        })}
      </div>
    ) : null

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

      {qualitySlot && quality !== undefined && onQuality ? (
        <div
          className="lens-quality"
          style={at(cx, cy, qualitySlot)}
          data-lens={lensId}
          role="group"
          aria-label="ELA recompression quality"
        >
          {presetGroup}
          <div className="lens-quality-presets">
            {ELA_QUALITY_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`lens-quality-preset mono${quality === preset ? ' is-on' : ''}`}
                aria-label={`Set recompression quality to ${preset}`}
                aria-pressed={quality === preset}
                onClick={(event) => {
                  event.stopPropagation()
                  onQuality(preset)
                }}
              >
                Q{preset}
              </button>
            ))}
          </div>
          <label className="lens-quality-slider">
            <span className="sr-only">Recompression quality</span>
            <input
              type="range"
              min={MIN_ELA_QUALITY}
              max={MAX_ELA_QUALITY}
              step={1}
              value={quality}
              aria-label={`Recompression quality ${quality}`}
              aria-valuetext={`Quality ${quality}`}
              onChange={(event) => {
                event.stopPropagation()
                onQuality(Number(event.target.value))
              }}
            />
            <span className="lens-quality-val mono" aria-hidden="true">
              Q{quality}
            </span>
          </label>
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

      {modeSlot && sobelThreshold !== undefined && onSobelThreshold ? (
        <div
          className="lens-dither lens-sobel"
          style={at(cx, cy, modeSlot)}
          data-lens={lensId}
          role="group"
          aria-label="Sobel edge threshold"
        >
          {presetGroup}
          <div className="lens-dither-row" role="group" aria-label="Edge threshold presets">
            {SOBEL_PRESETS.map((preset) => {
              const active = sobelThreshold === preset.threshold
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`lens-dither-btn mono${active ? ' is-on' : ''}`}
                  aria-label={`Set edge threshold to ${preset.label.toLowerCase()} (${preset.threshold})`}
                  aria-pressed={active}
                  onClick={(event) => {
                    event.stopPropagation()
                    onSobelThreshold(preset.threshold)
                  }}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
          <div className="lens-dither-state mono" aria-live="polite">
            X-RAY · {sobelPresetLabel(sobelThreshold)} · THR {sobelThreshold}
          </div>
        </div>
      ) : null}

      {modeSlot && ditherMode && threshold !== undefined && onDitherMode && onDitherTone ? (
        <div
          className="lens-dither"
          style={at(cx, cy, modeSlot)}
          data-lens={lensId}
          role="group"
          aria-label="Dither controls"
        >
          {presetGroup}
          <div className="lens-dither-row" role="group" aria-label="Dither algorithm">
            {DITHER_ALGORITHMS.map((algorithm) => (
              <button
                key={algorithm.id}
                type="button"
                className={`lens-dither-btn mono${ditherMode === algorithm.id ? ' is-on' : ''}`}
                aria-label={`Use ${algorithm.label.toLowerCase()} dither algorithm`}
                aria-pressed={ditherMode === algorithm.id}
                onClick={(event) => {
                  event.stopPropagation()
                  onDitherMode(algorithm.id)
                }}
              >
                {algorithm.label}
              </button>
            ))}
          </div>
          <div className="lens-dither-row" role="group" aria-label="Dither tone preset">
            {DITHER_TONE_PRESETS.map((preset) => {
              const active = ditherToneOf(threshold) === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`lens-dither-btn mono${active ? ' is-on' : ''}`}
                  aria-label={`Set dither tone to ${preset.label.toLowerCase()} (level ${preset.threshold})`}
                  aria-pressed={active}
                  onClick={(event) => {
                    event.stopPropagation()
                    onDitherTone(preset.threshold)
                  }}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
          <div className="lens-dither-state mono" aria-live="polite">
            {ditherMode.toUpperCase()} · THR {threshold}
          </div>
        </div>
      ) : null}
    </>
  )
}
