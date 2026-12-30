import type { LensType } from '../lib/types'

export const LENS_SPECS: Array<{
  type: LensType
  code: string
  name: string
  glyph: string
}> = [
  { type: 'ela', code: 'A', name: 'FORENSICS', glyph: '◎' },
  { type: 'chroma', code: 'B', name: 'CHROMA', glyph: '◉' },
  { type: 'dither', code: 'C', name: 'DITHER', glyph: '▦' },
  { type: 'sobel', code: 'D', name: 'EXIF X-RAY', glyph: '⌖' },
]

interface Props {
  active: LensType[]
  onToggle: (type: LensType) => void
  onClear: () => void
  splitWipe: boolean
  onToggleSplit: () => void
  compareOn: boolean
  compareDisabled?: boolean
  onToggleCompare: () => void
}

export default function LensDock({
  active,
  onToggle,
  onClear,
  splitWipe,
  onToggleSplit,
  compareOn,
  compareDisabled = false,
  onToggleCompare,
}: Props) {
  return (
    <div className="dock" role="toolbar" aria-label="Optical instrument dock">
      <div className="dock-body">
        {LENS_SPECS.map((spec) => {
          const isOn = active.includes(spec.type)
          return (
            <button
              key={spec.type}
              type="button"
              className={`dock-btn ${isOn ? 'is-on' : ''}`}
              aria-label={`${spec.name} lens (${spec.code})`}
              aria-pressed={isOn}
              aria-keyshortcuts={spec.code}
              title={`${spec.name} lens · shortcut ${spec.code}`}
              onClick={() => onToggle(spec.type)}
            >
              <span className="dock-glyph" aria-hidden="true">
                {spec.glyph}
              </span>
              <span className="dock-text">
                <span className="dock-code mono">{spec.code}</span>
                <span className="dock-name engraved">{spec.name}</span>
              </span>
              <span className="dock-led" aria-hidden="true" />
            </button>
          )
        })}
        <button
          type="button"
          className="dock-btn dock-btn--clear"
          aria-label="Clear all mounted lenses (R)"
          aria-keyshortcuts="R"
          title="Clear all mounted lenses · shortcut R"
          disabled={active.length === 0}
          onClick={onClear}
        >
          <span className="dock-glyph" aria-hidden="true">
            ◌
          </span>
          <span className="dock-text">
            <span className="dock-code mono">R</span>
            <span className="dock-name engraved">CLEAR</span>
          </span>
        </button>
        <button
          type="button"
          className={`dock-btn dock-btn--split ${splitWipe ? 'is-on' : ''}`}
          aria-label="Split-wipe comparison (V)"
          aria-pressed={splitWipe}
          aria-keyshortcuts="V"
          title="Toggle split-wipe comparison of original and optics · shortcut V"
          onClick={onToggleSplit}
        >
          <span className="dock-glyph" aria-hidden="true">
            ◫
          </span>
          <span className="dock-text">
            <span className="dock-code mono">V</span>
            <span className="dock-name engraved">SPLIT</span>
          </span>
          <span className="dock-led" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`dock-btn dock-btn--compare ${compareOn ? 'is-on' : ''}`}
          aria-label="Side-by-side specimen comparison (S)"
          aria-pressed={compareOn}
          aria-keyshortcuts="S"
          title={
            compareDisabled
              ? 'Compare needs a second specimen in the tray'
              : 'Compare the active specimen with another · shortcut S'
          }
          disabled={compareDisabled}
          onClick={onToggleCompare}
        >
          <span className="dock-glyph" aria-hidden="true">
            ⧉
          </span>
          <span className="dock-text">
            <span className="dock-code mono">S</span>
            <span className="dock-name engraved">COMPARE</span>
          </span>
          <span className="dock-led" aria-hidden="true" />
        </button>
      </div>
      <div className="dock-hint mono">
        DRAG RING · WHEEL APERTURE · SHIFT PARAM · ALT DOTS · V WIPE · S COMPARE · ? KEYS
      </div>
    </div>
  )
}
