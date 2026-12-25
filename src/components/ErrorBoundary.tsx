import { Component, Fragment } from 'react'
import type { ErrorInfo, ReactNode } from 'react'

interface Props {
  children: ReactNode
  /** Panel name shown on the fallback card, e.g. LIGHT TABLE. */
  label: string
  /** Optional layout class so the fallback fills the panel's grid area. */
  className?: string
  onReset?: () => void
}

interface State {
  failed: boolean
  attempt: number
}

/**
 * Catches render and canvas lifecycle errors inside one panel. The rest of the
 * lab stays usable and the fallback offers a reset that remounts the subtree.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, attempt: 0 }

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[LOUPE] ${this.props.label} render failed`, error, info)
  }

  private reset = () => {
    this.props.onReset?.()
    this.setState((prev) => ({ failed: false, attempt: prev.attempt + 1 }))
  }

  render() {
    if (!this.state.failed) {
      return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>
    }

    const area = this.props.className ? ` ${this.props.className}` : ''
    return (
      <section
        className={`boundary-fallback${area}`}
        role="alert"
        aria-label={`${this.props.label} unavailable`}
      >
        <div className="boundary-card">
          <span className="boundary-mark engraved">OPTICAL LAB FAULT</span>
          <h2 className="boundary-title">{this.props.label} OFFLINE</h2>
          <p className="boundary-body mono">
            This panel could not be rendered. Reset the view to try again; the rest of the lab keeps
            running.
          </p>
          <button type="button" className="boundary-reset" onClick={this.reset}>
            RETRY / RESET
          </button>
        </div>
      </section>
    )
  }
}
