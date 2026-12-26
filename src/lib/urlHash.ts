import type { ThemeName } from './types'

/**
 * URL hash helpers for deep-linking the active specimen and theme. Parsing is
 * defensive: unknown themes are dropped and specimen IDs can be validated
 * against the mounted slide list so a stale link falls back safely.
 */
export interface UrlHashState {
  specimenId: string | null
  theme: ThemeName | null
}

function isThemeName(value: string | null): value is ThemeName {
  return value === 'darkroom' || value === 'daylight'
}

export function parseUrlHash(hash: string, validSpecimenIds?: readonly string[]): UrlHashState {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash
  let params: URLSearchParams
  try {
    params = new URLSearchParams(raw)
  } catch {
    return { specimenId: null, theme: null }
  }

  const themeRaw = params.get('theme')
  const theme = isThemeName(themeRaw) ? themeRaw : null

  const specimenRaw = params.get('specimen')?.trim() ?? ''
  let specimenId: string | null = specimenRaw.length ? specimenRaw : null
  if (specimenId && validSpecimenIds && !validSpecimenIds.includes(specimenId)) {
    specimenId = null
  }

  return { specimenId, theme }
}

export function serializeUrlHash(state: Partial<UrlHashState>): string {
  const params = new URLSearchParams()
  const specimenId = state.specimenId?.trim()
  if (specimenId) params.set('specimen', specimenId)
  if (state.theme && isThemeName(state.theme)) params.set('theme', state.theme)
  const query = params.toString()
  return query ? `#${query}` : ''
}
