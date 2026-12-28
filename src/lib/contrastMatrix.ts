import { contrastRatio, wcagGrade } from './opticsCore.ts'

/**
 * Pure pairwise WCAG contrast helpers. Uses LOUPE's shared contrast maths so
 * the harvester summary matches the swatch card badges.
 */
export type ContrastBadge = 'AAA' | 'AA' | 'Fail'

export interface ContrastColor {
  hex: string
  r: number
  g: number
  b: number
}

export interface ContrastPair {
  a: ContrastColor
  b: ContrastColor
  ratio: number
  badge: ContrastBadge
}

export function contrastBadge(ratio: number): ContrastBadge {
  if (!Number.isFinite(ratio)) return 'Fail'
  const grade = wcagGrade(ratio)
  if (grade === 'AAA') return 'AAA'
  if (grade === 'AA') return 'AA'
  return 'Fail'
}

export function buildContrastMatrix(colors: readonly ContrastColor[]): ContrastPair[] {
  const pairs: ContrastPair[] = []
  for (let i = 0; i < colors.length; i++) {
    for (let j = i + 1; j < colors.length; j++) {
      const ratio = contrastRatio(colors[i], colors[j])
      pairs.push({ a: colors[i], b: colors[j], ratio, badge: contrastBadge(ratio) })
    }
  }
  return pairs
}

export function topContrastPairs(
  colors: readonly ContrastColor[],
  limit = 3,
): ContrastPair[] {
  if (limit <= 0) return []
  return buildContrastMatrix(colors)
    .sort(
      (left, right) =>
        right.ratio - left.ratio ||
        left.a.hex.localeCompare(right.a.hex) ||
        left.b.hex.localeCompare(right.b.hex),
    )
    .slice(0, limit)
}
