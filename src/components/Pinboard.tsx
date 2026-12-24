import type { PinCard } from '../lib/types'
import { copyText, downloadPinPng } from '../lib/cards'

interface Props {
  pins: PinCard[]
  onRemove: (id: string) => void
  onExportAll: () => void
  onCopy: (message: string) => void
}

export default function Pinboard({ pins, onRemove, onExportAll, onCopy }: Props) {
  return (
    <aside className="pinboard" aria-label="Pinned swatch and report cards">
      <header className="pinboard-head">
        <span className="engraved">PINBOARD OUTPUTS</span>
        <span
          className="mono pinboard-count"
          role="status"
          aria-label={`${pins.length} pinned ${pins.length === 1 ? 'card' : 'cards'}`}
        >
          {String(pins.length).padStart(2, '0')}
        </span>
      </header>

      <div className="pinboard-list">
        {pins.length === 0 ? (
          <div className="pinboard-empty">
            <span className="pinboard-empty-mark" aria-hidden="true">
              ▤
            </span>
            <p className="engraved">NO EJECTED PLATES</p>
            <p className="mono">
              SNAP SWATCH or EJECT REPORT from a lens to pin an output here.
            </p>
          </div>
        ) : (
          pins.map((pin) => (
            <article
              key={pin.id}
              className="pin"
              aria-label={`${pin.kind === 'swatch' ? 'Swatch' : 'Report'} card: ${pin.title}`}
            >
              <div className="pin-tape" aria-hidden="true" />
              <img className="pin-image" src={pin.png} alt={`${pin.title} card preview`} />
              <div className="pin-head">
                <span className={`pin-kind ${pin.kind === 'swatch' ? 'is-swatch' : 'is-report'}`}>
                  {pin.kind === 'swatch' ? 'SWATCH' : 'REPORT'}
                </span>
                <span className="pin-title mono">{pin.title}</span>
                <button
                  type="button"
                  className="pin-remove"
                  onClick={() => onRemove(pin.id)}
                  aria-label={`Unpin ${pin.title}`}
                  title="Unpin"
                >
                  ×
                </button>
              </div>
              <p className="pin-sub mono">{pin.subtitle}</p>
              <div className="pin-actions">
                <button
                  type="button"
                  className="pin-action"
                  aria-label={`Download ${pin.title} as PNG`}
                  onClick={() => downloadPinPng(pin)}
                >
                  PNG
                </button>
                <button
                  type="button"
                  className="pin-action"
                  aria-label={`Copy CSS for ${pin.title}`}
                  onClick={() => {
                    void copyText(pin.css).then((ok) => onCopy(ok ? 'CSS COPIED' : 'CLIPBOARD BLOCKED'))
                  }}
                >
                  CSS
                </button>
                <button
                  type="button"
                  className="pin-action"
                  aria-label={`Copy JSON for ${pin.title}`}
                  onClick={() => {
                    void copyText(JSON.stringify(pin.json, null, 2)).then((ok) =>
                      onCopy(ok ? 'JSON COPIED' : 'CLIPBOARD BLOCKED'),
                    )
                  }}
                >
                  JSON
                </button>
              </div>
            </article>
          ))
        )}
      </div>

      <footer className="pinboard-foot">
        <button
          type="button"
          className="zip-btn"
          onClick={onExportAll}
          aria-label={
            pins.length
              ? `Export all pinned cards as ZIP (${pins.length})`
              : 'Export all pinned cards as ZIP'
          }
          disabled={pins.length === 0}
        >
          EXPORT ALL ZIP
        </button>
      </footer>
    </aside>
  )
}
