import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildContrastMatrix,
  contrastBadge,
  topContrastPairs,
} from '../src/lib/contrastMatrix.ts'
import type { ContrastColor } from '../src/lib/contrastMatrix.ts'

const BLACK: ContrastColor = { hex: '#000000', r: 0, g: 0, b: 0 }
const WHITE: ContrastColor = { hex: '#FFFFFF', r: 255, g: 255, b: 255 }
const MID_GREY: ContrastColor = { hex: '#767676', r: 118, g: 118, b: 118 }
const LIGHT_GREY: ContrastColor = { hex: '#CCCCCC', r: 204, g: 204, b: 204 }

test('contrastBadge maps ratios to AAA, AA or Fail', () => {
  assert.equal(contrastBadge(21), 'AAA')
  assert.equal(contrastBadge(7), 'AAA')
  assert.equal(contrastBadge(6.99), 'AA')
  assert.equal(contrastBadge(4.5), 'AA')
  assert.equal(contrastBadge(4.49), 'Fail')
  assert.equal(contrastBadge(3), 'Fail')
  assert.equal(contrastBadge(1), 'Fail')
})

test('contrastBadge treats non-finite ratios as Fail', () => {
  assert.equal(contrastBadge(Number.NaN), 'Fail')
  assert.equal(contrastBadge(Number.POSITIVE_INFINITY), 'Fail')
})

test('buildContrastMatrix returns no pairs for fewer than two colours', () => {
  assert.deepEqual(buildContrastMatrix([]), [])
  assert.deepEqual(buildContrastMatrix([BLACK]), [])
})

test('buildContrastMatrix builds every unordered pair in palette order', () => {
  const colors = [BLACK, WHITE, MID_GREY]
  const matrix = buildContrastMatrix(colors)
  assert.equal(matrix.length, 3)
  assert.deepEqual(
    matrix.map((pair) => [pair.a.hex, pair.b.hex]),
    [
      ['#000000', '#FFFFFF'],
      ['#000000', '#767676'],
      ['#FFFFFF', '#767676'],
    ],
  )
  assert.ok(Math.abs(matrix[0].ratio - 21) < 0.01)
  assert.equal(matrix[0].badge, 'AAA')
  assert.ok(Math.abs(matrix[1].ratio - 4.58) < 0.1)
  assert.equal(matrix[1].badge, 'AA')
  assert.equal(matrix[2].badge, 'AA')
  for (const pair of matrix) {
    assert.ok(pair.ratio >= 1)
  }
})

test('buildContrastMatrix marks low-contrast pairs as Fail', () => {
  const matrix = buildContrastMatrix([WHITE, LIGHT_GREY])
  assert.equal(matrix.length, 1)
  assert.ok(matrix[0].ratio < 4.5)
  assert.equal(matrix[0].badge, 'Fail')
})

test('topContrastPairs sorts by ratio and honours the limit', () => {
  const colors = [MID_GREY, WHITE, LIGHT_GREY, BLACK]
  const top = topContrastPairs(colors, 3)
  assert.equal(top.length, 3)
  assert.ok(top[0].ratio >= top[1].ratio && top[1].ratio >= top[2].ratio)
  assert.deepEqual([top[0].a.hex, top[0].b.hex], ['#FFFFFF', '#000000'])
  assert.equal(top[0].badge, 'AAA')

  assert.equal(topContrastPairs(colors, 0).length, 0)
  assert.equal(topContrastPairs(colors, -1).length, 0)
  assert.equal(topContrastPairs([WHITE], 3).length, 0)
})
