import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatOklch, hexOf } from '../src/lib/opticsCore.ts'
import {
  swatchCopiedFeedback,
  swatchCopyLabel,
  swatchHex,
  swatchOklch,
  swatchValue,
} from '../src/lib/swatchCopy.ts'

test('swatchHex upper-cases valid hex and computes missing values from RGB', () => {
  assert.equal(swatchHex({ r: 255, g: 79, b: 0, hex: '#ff4f00' }), '#FF4F00')
  assert.equal(swatchHex({ r: 255, g: 79, b: 0 }), '#FF4F00')
  assert.equal(swatchHex({ r: 255, g: 79, b: 0, hex: 'orange' }), '#FF4F00')
  assert.equal(swatchHex({ r: 300, g: -5, b: 16 }), hexOf(300, -5, 16))
})

test('swatchOklch formats the colour with the shared OKLCH converter', () => {
  assert.equal(swatchOklch({ r: 255, g: 0, b: 0 }), 'oklch(62.8% 0.258 29.2)')
  assert.equal(swatchOklch({ r: 255, g: 0, b: 0 }), formatOklch(255, 0, 0))
})

test('swatchValue dispatches between hex and OKLCH', () => {
  const colour = { r: 0, g: 255, b: 255, hex: '#00ffff' }
  assert.equal(swatchValue(colour, 'hex'), '#00FFFF')
  assert.equal(swatchValue(colour, 'oklch'), formatOklch(0, 255, 255))
})

test('swatchCopyLabel names the format, value and swatch position', () => {
  const colour = { r: 255, g: 0, b: 0, hex: '#FF0000' }
  assert.equal(swatchCopyLabel(colour, 'hex', 0), 'Copy HEX #FF0000 for palette swatch 1')
  assert.equal(
    swatchCopyLabel(colour, 'oklch', 2),
    'Copy OKLCH oklch(62.8% 0.258 29.2) for palette swatch 3',
  )
  assert.equal(swatchCopyLabel(colour, 'hex'), 'Copy HEX #FF0000 for palette swatch')
  assert.equal(
    swatchCopyLabel(colour, 'oklch'),
    'Copy OKLCH oklch(62.8% 0.258 29.2) for palette swatch',
  )
})

test('swatchCopiedFeedback reports the copied format', () => {
  assert.equal(swatchCopiedFeedback('hex'), 'HEX COPIED')
  assert.equal(swatchCopiedFeedback('oklch'), 'OKLCH COPIED')
})
