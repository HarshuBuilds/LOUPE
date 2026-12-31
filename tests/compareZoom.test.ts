import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  COMPARE_ZOOM_PRESETS,
  DEFAULT_COMPARE_ZOOM,
  compareZoomFrame,
  compareZoomPreset,
  cycleCompareZoom,
  fitZoomScale,
  normalizeCompareZoom,
  reticleReading,
} from '../src/lib/compareZoom.ts'

const close = (actual: number, expected: number, epsilon = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} is not within ${epsilon} of ${expected}`)
}

test('compare zoom presets list Fit, 1× and 2× in cycle order', () => {
  assert.deepEqual(
    COMPARE_ZOOM_PRESETS.map((preset) => [preset.id, preset.label, preset.factor]),
    [
      ['fit', 'Fit', null],
      ['1x', '1×', 1],
      ['2x', '2×', 2],
    ],
  )
  assert.equal(DEFAULT_COMPARE_ZOOM, 'fit')
})

test('normalizeCompareZoom keeps known ids and falls back to Fit', () => {
  assert.equal(normalizeCompareZoom('fit'), 'fit')
  assert.equal(normalizeCompareZoom('1x'), '1x')
  assert.equal(normalizeCompareZoom('2x'), '2x')
  assert.equal(normalizeCompareZoom('3x'), 'fit')
  assert.equal(normalizeCompareZoom(null), 'fit')
  assert.equal(normalizeCompareZoom(undefined), 'fit')
  assert.equal(normalizeCompareZoom(''), 'fit')
})

test('cycleCompareZoom steps Fit to 1× to 2× and wraps to Fit', () => {
  assert.equal(cycleCompareZoom('fit'), '1x')
  assert.equal(cycleCompareZoom('1x'), '2x')
  assert.equal(cycleCompareZoom('2x'), 'fit')
  const cycle = [cycleCompareZoom(cycleCompareZoom(cycleCompareZoom('fit')))]
  assert.deepEqual(cycle, ['fit'])
})

test('compareZoomPreset resolves the matching label and factor', () => {
  assert.deepEqual(compareZoomPreset('fit'), { id: 'fit', label: 'Fit', factor: null })
  assert.deepEqual(compareZoomPreset('1x'), { id: '1x', label: '1×', factor: 1 })
  assert.deepEqual(compareZoomPreset('2x'), { id: '2x', label: '2×', factor: 2 })
})

test('fitZoomScale fits the source inside the viewport and guards invalid sizes', () => {
  close(fitZoomScale({ w: 1000, h: 500 }, { width: 500, height: 500 }), 0.5)
  close(fitZoomScale({ w: 400, h: 200 }, { width: 800, height: 800 }), 2)
  close(fitZoomScale({ w: 1200, h: 800 }, { width: 600, height: 600 }), 0.5)
  assert.equal(fitZoomScale({ w: 0, h: 500 }, { width: 500, height: 500 }), 0)
  assert.equal(fitZoomScale({ w: 500, h: 500 }, { width: 0, height: 500 }), 0)
  assert.equal(fitZoomScale({ w: Number.NaN, h: 500 }, { width: 500, height: 500 }), 0)
  assert.equal(fitZoomScale({ w: 500, h: 500 }, { width: Number.POSITIVE_INFINITY, height: 500 }), 0)
})

test('compareZoomFrame sizes Fit, 1× and 2× frames from the viewport', () => {
  const source = { w: 400, h: 200 }
  const viewport = { width: 800, height: 800 }
  assert.deepEqual(compareZoomFrame('fit', source, viewport), {
    id: 'fit',
    label: 'Fit',
    scale: 2,
    width: 800,
    height: 400,
  })
  assert.deepEqual(compareZoomFrame('1x', source, viewport), {
    id: '1x',
    label: '1×',
    scale: 1,
    width: 400,
    height: 200,
  })
  assert.deepEqual(compareZoomFrame('2x', source, viewport), {
    id: '2x',
    label: '2×',
    scale: 2,
    width: 800,
    height: 400,
  })
})

test('compareZoomFrame falls back to an empty frame without usable geometry', () => {
  assert.deepEqual(compareZoomFrame('fit', { w: 400, h: 200 }, { width: 0, height: 0 }), {
    id: 'fit',
    label: 'Fit',
    scale: 0,
    width: 0,
    height: 0,
  })
  assert.deepEqual(compareZoomFrame('2x', { w: 0, h: 200 }, { width: 800, height: 800 }), {
    id: '2x',
    label: '2×',
    scale: 0,
    width: 0,
    height: 0,
  })
  // Fixed presets do not depend on a measured viewport.
  assert.deepEqual(compareZoomFrame('1x', { w: 400, h: 200 }, { width: 0, height: 0 }), {
    id: '1x',
    label: '1×',
    scale: 1,
    width: 400,
    height: 200,
  })
})

test('reticleReading maps the shared point onto the zoomed frame and source pixels', () => {
  const frame = compareZoomFrame('2x', { w: 400, h: 200 }, { width: 800, height: 800 })
  const specimen = { w: 399, h: 199 }
  assert.deepEqual(reticleReading({ x: 0.5, y: 0.5 }, frame, specimen), {
    x: 0.5,
    y: 0.5,
    left: 400,
    top: 200,
    pixelX: 199,
    pixelY: 99,
  })
  assert.deepEqual(reticleReading({ x: 0, y: 0 }, frame, specimen), {
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    pixelX: 0,
    pixelY: 0,
  })
})

test('reticleReading clamps out-of-range points and ignores invalid input', () => {
  const frame = compareZoomFrame('1x', { w: 400, h: 200 }, { width: 800, height: 800 })
  const specimen = { w: 401, h: 201 }
  assert.deepEqual(reticleReading({ x: 2, y: -1 }, frame, specimen), {
    x: 1,
    y: 0,
    left: 400,
    top: 0,
    pixelX: 400,
    pixelY: 0,
  })
  assert.equal(reticleReading(null, frame, specimen), null)
  assert.equal(reticleReading({ x: Number.NaN, y: 0.5 }, frame, specimen), null)
  assert.equal(reticleReading({ x: 0.5, y: Number.POSITIVE_INFINITY }, frame, specimen), null)
})

test('reticleReading keeps the point synced across differing frame sizes', () => {
  const viewport = { width: 600, height: 600 }
  const activeFrame = compareZoomFrame('fit', { w: 1200, h: 600 }, viewport)
  const companionFrame = compareZoomFrame('fit', { w: 600, h: 1200 }, viewport)
  const active = reticleReading({ x: 0.25, y: 0.75 }, activeFrame, { w: 1200, h: 600 })
  const companion = reticleReading({ x: 0.25, y: 0.75 }, companionFrame, { w: 600, h: 1200 })
  assert.ok(active && companion)
  assert.equal(active.x, companion.x)
  assert.equal(active.y, companion.y)
  assert.equal(active.left, 150)
  assert.equal(active.top, 225)
  assert.equal(companion.left, 75)
  assert.equal(companion.top, 450)
  assert.equal(activeFrame.width, 600)
  assert.equal(activeFrame.height, 300)
  assert.equal(companionFrame.width, 300)
  assert.equal(companionFrame.height, 600)
})

test('reticleReading treats an unmeasured frame as zero-sized', () => {
  const frame = compareZoomFrame('fit', { w: 400, h: 200 }, { width: 0, height: 0 })
  assert.deepEqual(reticleReading({ x: 0.5, y: 0.5 }, frame, { w: 400, h: 200 }), {
    x: 0.5,
    y: 0.5,
    left: 0,
    top: 0,
    pixelX: 200,
    pixelY: 100,
  })
  assert.deepEqual(reticleReading({ x: 0.5, y: 0.5 }, null, { w: 400, h: 200 }), {
    x: 0.5,
    y: 0.5,
    left: 0,
    top: 0,
    pixelX: 200,
    pixelY: 100,
  })
})
