/**
 * Monotonic request token. Each new request supersedes earlier ones so an
 * async result that lands late can be discarded instead of shown as current.
 */
export interface RequestGuard {
  begin(): number
  isCurrent(token: number): boolean
}

/** Minimal stale check passed to async pipelines and the optics worker. */
export interface RequestToken {
  isStale(): boolean
}

export class StaleResultError extends Error {
  constructor() {
    super('STALE RESULT')
    this.name = 'StaleResultError'
  }
}

export function createRequestGuard(): RequestGuard {
  let seq = 0
  return {
    begin() {
      seq += 1
      return seq
    },
    isCurrent(token: number) {
      return token === seq
    },
  }
}

export function tokenFor(guard: RequestGuard, token: number): RequestToken {
  return { isStale: () => !guard.isCurrent(token) }
}

export function isStaleResult(error: unknown): boolean {
  return error instanceof StaleResultError
}
