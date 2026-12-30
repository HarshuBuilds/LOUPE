import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  COLOR_VISION_MODES,
  parseHexColor,
  simulateColor,
  simulateHexColor,
  simulatePalette,
} from '../src/lib/colorBlind.ts'

const MODES = ['normal', 'protanopia', 'deuteranopia', 'tritanopia'] as const

test('COLOR_VISION_MODES lists normal and the three simulation modes', () => {
  assert.deepEqual(
    COLOR_VISION_MODES.map((option) => option.id),
    ['normal', 'protanopia', 'deuteranopia', 'tritanopia'],
  )
  assert.deepEqual(
    COLOR_VISION_MODES.map((option) => option.label),
    ['Normal', 'Protanopia', 'Deuteranopia', 'Tritanopia'],
  )
})

test('normal simulation is the identity for RGB and hex colours', () => {
  assert.deepEqual(simulateColor(255, 79, 0, 'normal'), { r: 255, g: 79, b: 0 })
  assert.deepEqual(simulateColor(12, 34, 56, 'normal'), { r: 12, g: 34, b: 56 })
  assert.equal(simulateHexColor('#ff4f00', 'normal'), '#FF4F00')
  assert.equal(simulateHexColor('#00FFFF', 'normal'), '#00FFFF')
})

test('simulation outputs stay inside valid 8-bit and hex bounds', () => {
  const samples = [
    [0, 0, 0],
    [255, 255, 255],
    [255, 0, 0],
    [0, 255, 0],
    [0, 0, 255],
    [255, 255, 0],
    [12, 200, 99],
    [300, -20, 128],
  ] as const
  const hexes = ['#000000', '#ffffff', '#ff4f00', '#00ff00', '#0000ff', '#123456']
  for (const mode of MODES) {
    for (const [r, g, b] of samples) {
      const result = simulateColor(r, g, b, mode)
      for (const channel of [result.r, result.g, result.b]) {
        assert.ok(Number.isInteger(channel), `${mode}: channel must be an integer`)
        assert.ok(channel >= 0 && channel <= 255, `${mode}: channel ${channel} out of range`)
      }
    }
    for (const hex of hexes) {
      const simulated = simulateHexColor(hex, mode)
      assert.match(simulated, /^#[0-9A-F]{6}$/, `${mode}: ${hex} produced ${simulated}`)
    }
  }
})

test('invalid input is clamped and invalid hex falls back safely', () => {
  assert.deepEqual(simulateColor(300, -20, 128, 'deuteranopia'), simulateColor(255, 0, 128, 'deuteranopia'))
  assert.equal(parseHexColor('orange'), null)
  assert.equal(parseHexColor('#12345'), null)
  assert.deepEqual(parseHexColor(' #ff4f00 '), parseHexColor('#FF4F00'))
  assert.equal(simulateHexColor('not-a-colour', 'protanopia'), '#000000')
  assert.equal(simulateHexColor('', 'normal'), '#000000')
})

test('simulation shifts colours deterministically under each deficiency', () => {
  for (const mode of ['protanopia', 'deuteranopia', 'tritanopia'] as const) {
    const first = simulateColor(255, 79, 0, mode)
    const second = simulateColor(255, 79, 0, mode)
    assert.deepEqual(first, second, `${mode} must be deterministic`)
    assert.notDeepEqual(first, { r: 255, g: 79, b: 0 }, `${mode} must shift saturated orange`)
    assert.equal(simulateHexColor('#FF4F00', mode), simulateHexColor('#FF4F00', mode))
  }
  const shifts = new Set(
    (['protanopia', 'deuteranopia', 'tritanopia'] as const).map((mode) =>
      JSON.stringify(simulateColor(255, 79, 0, mode)),
    ),
  )
  assert.equal(shifts.size, 3)
})

test('simulatePalette preserves metadata and returns valid simulated hex values', () => {
  const palette = [
    { hex: '#FF4F00', r: 255, g: 79, b: 0, share: 0.4, nx: 0.1, ny: -0.2 },
    { hex: '#14161A', r: 20, g: 22, b: 26, share: 0.2, nx: 0.3, ny: 0.4 },
  ]
  const normal = simulatePalette(palette, 'normal')
  assert.equal(normal.length, palette.length)
  assert.equal(normal[0].share, 0.4)
  assert.equal(normal[0].nx, 0.1)
  assert.equal(normal[0].hex, '#FF4F00')
  const deuteranopia = simulatePalette(palette, 'deuteranopia')
  assert.equal(deuteranopia.length, 2)
  assert.equal(deuteranopia[1].share, 0.2)
  for (const entry of deuteranopia) assert.match(entry.hex, /^#[0-9A-F]{6}$/)
  assert.deepEqual(simulatePalette(palette, 'deuteranopia'), deuteranopia)
})
