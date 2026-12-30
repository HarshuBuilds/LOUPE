import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contrastRatio } from '../src/lib/opticsCore.ts'
import {
  formatPaletteCss,
  formatPaletteJson,
  normalizeSwatchHex,
  paletteFromCardJson,
  swatchCardCssSnippet,
  swatchCardJsonSnippet,
} from '../src/lib/swatchSnippet.ts'

const palette = [
  { hex: '#ff4f00', share: 0.34 },
  { hex: '#14161a', share: 0.2 },
  { hex: '#00ffff', share: 0.125 },
]

test('normalizeSwatchHex upper-cases valid hex and falls back safely', () => {
  assert.equal(normalizeSwatchHex('#ff4f00'), '#FF4F00')
  assert.equal(normalizeSwatchHex(' #abcdef '), '#ABCDEF')
  assert.equal(normalizeSwatchHex('orange'), '#000000')
  assert.equal(normalizeSwatchHex('#12345'), '#000000')
})

test('formatPaletteCss builds one :root block with swatch variables and contrast', () => {
  const ratio = contrastRatio({ r: 255, g: 79, b: 0 }, { r: 20, g: 22, b: 26 })
  const css = formatPaletteCss(palette)
  assert.equal(
    css,
    [
      ':root {',
      '  --swatch-1: #FF4F00; /* 34% */',
      '  --swatch-2: #14161A; /* 20% */',
      '  --swatch-3: #00FFFF; /* 13% */',
      `  --swatch-contrast: ${ratio.toFixed(2)};`,
      '}',
    ].join('\n'),
  )
  assert.equal((css.match(/:root/g) ?? []).length, 1)
  assert.equal((css.match(/--swatch-/g) ?? []).length, 4)
})

test('formatPaletteCss honours an explicit contrast and empty palettes', () => {
  const css = formatPaletteCss(
    [
      { hex: '#112233', share: 0.5 },
      { hex: '#445566', share: 0.5 },
    ],
    4.5,
  )
  assert.equal(
    css,
    [':root {', '  --swatch-1: #112233; /* 50% */', '  --swatch-2: #445566; /* 50% */', '  --swatch-contrast: 4.50;', '}'].join('\n'),
  )
  assert.equal(formatPaletteCss([]), ':root {\n}')
  assert.equal(formatPaletteCss([{ hex: '#112233', share: 0.5 }]), ':root {\n  --swatch-1: #112233; /* 50% */\n  --swatch-contrast: 1.00;\n}')
})

test('formatPaletteJson emits a structured single-palette snippet', () => {
  const parsed = JSON.parse(
    formatPaletteJson(palette, { specimen: '02-color-study.jpg', contrast: 4.5 }),
  )
  assert.deepEqual(parsed, {
    kind: 'loupe.swatch.palette',
    specimen: '02-color-study.jpg',
    palette: [
      { hex: '#FF4F00', share: 0.34 },
      { hex: '#14161A', share: 0.2 },
      { hex: '#00FFFF', share: 0.125 },
    ],
    wcagContrast: 4.5,
    wcagGrade: 'AA',
  })
  assert.equal(formatPaletteJson(palette, { contrast: 4.5 }), formatPaletteJson(palette, { contrast: 4.5 }))
})

test('formatPaletteJson computes contrast when omitted and grades AAA', () => {
  const parsed = JSON.parse(formatPaletteJson(palette))
  const ratio = contrastRatio({ r: 255, g: 79, b: 0 }, { r: 20, g: 22, b: 26 })
  assert.equal('specimen' in parsed, false)
  assert.equal(parsed.wcagContrast, Number(ratio.toFixed(2)))
  const expectedGrade = ratio >= 7 ? 'AAA' : ratio >= 4.5 ? 'AA' : ratio >= 3 ? 'AA LARGE' : 'FAIL'
  assert.equal(parsed.wcagGrade, expectedGrade)
  const low = JSON.parse(formatPaletteJson(palette, { contrast: 1.5 }))
  assert.equal(low.wcagGrade, 'FAIL')
  const high = JSON.parse(formatPaletteJson(palette, { contrast: 7.4 }))
  assert.equal(high.wcagContrast, 7.4)
  assert.equal(high.wcagGrade, 'AAA')
})

test('paletteFromCardJson keeps valid entries and drops malformed ones', () => {
  assert.deepEqual(paletteFromCardJson(null), [])
  assert.deepEqual(paletteFromCardJson({}), [])
  assert.deepEqual(paletteFromCardJson({ palette: 'nope' }), [])
  assert.deepEqual(
    paletteFromCardJson({
      palette: [
        { hex: '#ff4f00', share: 0.34 },
        { hex: 'bad', share: 0.2 },
        { hex: '#00ff00' },
        { share: 0.1 },
        { hex: '#0000ff', share: 2 },
        null,
      ],
    }),
    [
      { hex: '#FF4F00', share: 0.34 },
      { hex: '#000000', share: 0.2 },
      { hex: '#0000FF', share: 1 },
    ],
  )
})

test('swatchCardCssSnippet uses the card palette and falls back to stored CSS', () => {
  const json = {
    kind: 'loupe.swatch',
    specimen: '02-color-study.jpg',
    palette: palette.slice(0, 2).map((colour) => ({ hex: colour.hex, share: colour.share })),
    wcagContrast: 4.5,
  }
  assert.equal(
    swatchCardCssSnippet(json, ':root {\n  --swatch-1: #000000;\n}'),
    [
      ':root {',
      '  --swatch-1: #FF4F00; /* 34% */',
      '  --swatch-2: #14161A; /* 20% */',
      '  --swatch-contrast: 4.50;',
      '}',
    ].join('\n'),
  )
  assert.equal(swatchCardCssSnippet({ kind: 'loupe.swatch' }, ':root { }'), ':root { }')
  assert.equal(swatchCardCssSnippet(null), '')
})

test('swatchCardJsonSnippet uses the card palette and falls back to stored JSON', () => {
  const json = {
    kind: 'loupe.swatch',
    specimen: '02-color-study.jpg',
    palette: palette.slice(0, 2).map((colour) => ({ hex: colour.hex, share: colour.share })),
    wcagContrast: 4.5,
  }
  const snippet = JSON.parse(swatchCardJsonSnippet(json))
  assert.equal(snippet.kind, 'loupe.swatch.palette')
  assert.equal(snippet.specimen, '02-color-study.jpg')
  assert.equal(snippet.wcagContrast, 4.5)
  assert.equal(snippet.wcagGrade, 'AA')
  assert.deepEqual(JSON.parse(swatchCardJsonSnippet({ kind: 'loupe.swatch' })), {
    kind: 'loupe.swatch',
  })
})
