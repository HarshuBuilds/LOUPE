import { useEffect, useState } from 'react'
import type { PinCard } from '../lib/types'
import { copyText, downloadPinPng } from '../lib/cards'

interface Props {
  pins: PinCard[]
  undoCount?: number
  onRemove: (id: string) => void
  onClear: () => void
  onUndo?: () => void
  onDismissUndo?: () => void
  onExportAll: () => void
  onCopy: (message: string) => void
}

export default function Pinboard({
  pins,
  undoCount = 0,
  onRemove,
  onClear,
  onUndo,
  onDismissUndo,
  onExportAll,
  onCopy,
}: Props) {
  const [confirming, setConfirming] = useState(false)

  // The clear control guards against a mis-click: a first press arms it and the
  // second clears the board. Leaving it alone disarms it again.
  useEffect(() => {
    if (!confirming) return
    const timer = window.setTimeout(() => setConfirming(false), 3000)
    return () => window.clearTimeout(timer)
  }, [confirming])

  useEffect(() => {
    setConfirming(false)
  }, [pins.length])

  const cardCount = `${pins.length} pinned ${pins.length === 1 ? 'card' : 'cards'}`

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

      {undoCount > 0 && onUndo ? (
        <div className="pinboard-undo" role="status" aria-live="polite">
          <span className="pinboard-undo-text mono">
            {undoCount} {undoCount === 1 ? 'CARD' : 'CARDS'} CLEARED
          </span>
          <button
            type="button"
            className="pin-undo-btn mono"
            onClick={onUndo}
            aria-label={`Undo clear and restore ${undoCount} pinned ${undoCount === 1 ? 'card' : 'cards'}`}
          >
            UNDO
          </button>
          {onDismissUndo ? (
            <button
              type="button"
              className="pin-undo-dismiss"
              onClick={onDismissUndo}
              aria-label="Dismiss pinboard undo banner"
              title="Dismiss"
            >
              ×
            </button>
          ) : null}
        </div>
      ) : null}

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
        {pins.length > 0 ? (
          <button
            type="button"
            className={`pin-clear ${confirming ? 'is-confirming' : ''}`}
            onClick={() => {
              if (confirming) {
                setConfirming(false)
                onClear()
              } else {
                setConfirming(true)
              }
            }}
            aria-label={confirming ? `Confirm clear all ${cardCount}` : `Clear all ${cardCount}`}
            title={confirming ? 'Click again to clear the pinboard' : 'Clear all pinned cards'}
          >
            {confirming ? 'CONFIRM CLEAR?' : 'CLEAR ALL'}
          </button>
        ) : null}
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
