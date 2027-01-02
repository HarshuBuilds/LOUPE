import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function openCleanSecondSlide(page: Page) {
  await page.goto('/#specimen=02-color-study.jpg&theme=darkroom')
  await page.evaluate(() => window.localStorage.removeItem('loupe.pins.v1'))
  await page.reload()
  await expect(page.locator('.slide.is-active .slide-name')).toHaveText('02-color-study.jpg')
}

async function pinSwatchAndReport(page: Page) {
  await page.keyboard.press('b')
  await page.locator('.lens-pill--action', { hasText: 'SWATCH' }).click()
  await expect(page.locator('.pin')).toHaveCount(1)

  await page.keyboard.press('a')
  await expect(page.locator('.lens-pill--readout', { hasText: 'Δ' })).toContainText('%')
  await page.locator('.lens-pill--action', { hasText: 'REPORT' }).click()
  await expect(page.locator('.pin')).toHaveCount(2)
}

test('app loads the bundled slides and light table', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.brand-name')).toHaveText('LOUPE')
  await expect(page.locator('.slide').first()).toBeVisible()
  await expect(page.locator('.slide.is-active .slide-name')).toBeVisible()
  await expect(page.locator('.stage')).toBeVisible()
  await expect(page.locator('.slide')).toHaveCount(3)
})

test('shortcut sheet opens with ? and F1 and closes with Escape', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.slide').first()).toBeVisible()

  await page.keyboard.press('Shift+Slash')
  await expect(page.locator('.sheet')).toBeVisible()
  await expect(page.locator('.sheet')).toContainText('Clear all mounted lenses')
  await expect(page.locator('.sheet')).toContainText('Pin the active lens reading to the pinboard')

  await page.keyboard.press('Escape')
  await expect(page.locator('.sheet')).toHaveCount(0)

  await page.keyboard.press('F1')
  await expect(page.locator('.sheet')).toBeVisible()
  await page.keyboard.press('F1')
  await expect(page.locator('.sheet')).toHaveCount(0)
})

test('[ and ] cycle the active slide', async ({ page }) => {
  await page.goto('/')
  const activeName = page.locator('.slide.is-active .slide-name')
  await expect(activeName).toBeVisible()
  const first = (await activeName.innerText()).trim()

  await page.keyboard.press('BracketRight')
  await expect(activeName).not.toHaveText(first)

  await page.keyboard.press('BracketLeft')
  await expect(activeName).toHaveText(first)
})

test('A to D mount lenses and R clears them', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.slide').first()).toBeVisible()

  await page.keyboard.press('r')
  const mounts: Array<[string, string]> = [
    ['a', 'lens--ela'],
    ['b', 'lens--chroma'],
    ['c', 'lens--dither'],
    ['d', 'lens--sobel'],
  ]
  for (const [key, className] of mounts) {
    await page.keyboard.press(key)
    await expect(page.locator(`.${className}`)).toBeVisible()
  }
  await expect(page.locator('.lens')).toHaveCount(4)

  await page.keyboard.press('r')
  await expect(page.locator('.lens')).toHaveCount(0)
  await expect(page.locator('.notice')).toContainText('ALL LENSES CLEARED')
})

test('pinned cards persist in the pinboard across reload', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => window.localStorage.removeItem('loupe.pins.v1'))
  await page.reload()
  await expect(page.locator('.slide').first()).toBeVisible()

  await page.keyboard.press('r')
  await page.keyboard.press('b')
  const action = page.locator('.lens-pill--action', { hasText: 'SWATCH' })
  await expect(action).toBeVisible()
  await action.click()
  await expect(page.locator('.pin').first()).toBeVisible()

  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem('loupe.pins.v1')))
    .toBeTruthy()
  const stored = await page.evaluate(() => window.localStorage.getItem('loupe.pins.v1'))
  expect(stored).toContain('loupe.swatch')

  await page.reload()
  await expect(page.locator('.slide').first()).toBeVisible()
  await expect(page.locator('.pin').first()).toBeVisible()
  const restored = await page.evaluate(() => window.localStorage.getItem('loupe.pins.v1'))
  expect(restored).toBeTruthy()
})

test('P pins the active lens reading and ignores typing targets', async ({ page }) => {
  await openCleanSecondSlide(page)

  await page.keyboard.press('b')
  await expect(page.locator('.lens--chroma')).toBeVisible()
  await expect(page.locator('.lens-pill--action', { hasText: 'SWATCH' })).toBeVisible()

  await page.keyboard.press('p')
  await expect(page.locator('.pin').first()).toBeVisible()
  await expect(page.locator('.pin-kind').first()).toHaveText('SWATCH')
  await expect(page.locator('.notice')).toContainText('READING PINNED · SWATCH')
})

test('arrow keys nudge the focused lens inside the plate', async ({ page }) => {
  await openCleanSecondSlide(page)

  await page.keyboard.press('b')
  const lens = page.locator('.lens--chroma')
  await expect(lens).toBeVisible()
  await lens.focus()

  const before = await lens.boundingBox()
  expect(before).not.toBeNull()
  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => (await lens.boundingBox())?.x ?? 0).toBeGreaterThan(before!.x + 1)

  const mid = await lens.boundingBox()
  await page.keyboard.press('Shift+ArrowDown')
  await expect.poll(async () => (await lens.boundingBox())?.y ?? 0).toBeGreaterThan(mid!.y + 1)
})

test('ELA quality, Dither and Sobel preset controls update their pressed state and readout', async ({
  page,
}) => {
  await openCleanSecondSlide(page)

  await page.keyboard.press('a')
  const quality = page.locator('.lens-quality')
  await expect(quality).toBeVisible()
  const q92 = quality.getByRole('button', { name: /quality to 92/i })
  await q92.click()
  await expect(q92).toHaveAttribute('aria-pressed', 'true')
  await expect(quality.locator('.lens-quality-val')).toHaveText('Q92')

  await page.keyboard.press('r')
  await page.keyboard.press('c')
  const dither = page.locator('.lens-dither')
  await expect(dither).toBeVisible()
  const atkinson = dither.getByRole('button', { name: /atkinson dither algorithm/i })
  await atkinson.click()
  await expect(atkinson).toHaveAttribute('aria-pressed', 'true')
  const highlight = dither.getByRole('button', { name: /dither tone to highlight/i })
  await highlight.click()
  await expect(highlight).toHaveAttribute('aria-pressed', 'true')
  await expect(dither.locator('.lens-dither-state')).toContainText('ATKINSON · THR 160')

  await page.keyboard.press('r')
  await page.keyboard.press('d')
  const sobel = page.locator('.lens-sobel')
  await expect(sobel).toBeVisible()
  const crisp = sobel.getByRole('button', { name: /edge threshold to crisp/i })
  await crisp.click()
  await expect(crisp).toHaveAttribute('aria-pressed', 'true')
  await expect(sobel.locator('.lens-dither-state')).toContainText('X-RAY · CRISP · THR 160')
})

test('pinboard filter chips filter by lens type and Undo restores cleared cards', async ({ page }) => {
  await openCleanSecondSlide(page)

  await page.keyboard.press('b')
  await page.locator('.lens-pill--action', { hasText: 'SWATCH' }).click()
  await expect(page.locator('.pin')).toHaveCount(1)

  await page.keyboard.press('a')
  await expect(page.locator('.lens-pill--readout', { hasText: 'Δ' })).toContainText('%')
  await page.locator('.lens-pill--action', { hasText: 'REPORT' }).click()
  await expect(page.locator('.pin')).toHaveCount(2)

  const chips = page.locator('.pin-filter-chip')
  await expect(chips).toHaveCount(5)
  await expect(chips).toHaveText(['ALL', 'ELA', 'CHROMATIC', 'DITHER', 'EXIF'])

  await page.getByRole('button', { name: /show chromatic cards/i }).click()
  await expect(page.locator('.pin')).toHaveCount(1)
  await expect(page.locator('.pin-kind')).toHaveText('SWATCH')

  await page.getByRole('button', { name: /show ela cards/i }).click()
  await expect(page.locator('.pin')).toHaveCount(1)
  await expect(page.locator('.pin-kind')).toHaveText('REPORT')

  await page.getByRole('button', { name: /show dither cards/i }).click()
  await expect(page.locator('.pin')).toHaveCount(0)
  await expect(page.locator('.pinboard-empty')).toContainText('NO DITHER PLATES')

  await page.getByRole('button', { name: /show all cards/i }).click()
  await expect(page.locator('.pin')).toHaveCount(2)

  await page.locator('.pin-clear').click()
  await page.locator('.pin-clear').click()
  await expect(page.locator('.pinboard-undo')).toBeVisible()
  await expect(page.locator('.pinboard-undo')).toContainText('2 CARDS CLEARED')
  await expect(page.locator('.pin')).toHaveCount(0)

  await page.locator('.pin-undo-btn').click()
  await expect(page.locator('.pin')).toHaveCount(2)
  await expect(page.locator('.pinboard-undo')).toHaveCount(0)
  await expect(page.locator('.notice')).toContainText('PINBOARD RESTORED')
})

test('URL hash deep-links the active specimen and theme and ignores invalid values', async ({
  page,
}) => {
  await page.goto('/#specimen=03-forensic-edit.jpg&theme=daylight')
  await expect(page.locator('.slide.is-active .slide-name')).toHaveText('03-forensic-edit.jpg')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'daylight')
  expect(page.url()).toContain('specimen=03-forensic-edit.jpg')
  expect(page.url()).toContain('theme=daylight')

  await page.locator('.switch').first().click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'darkroom')
  await expect.poll(() => new URL(page.url()).hash).toContain('theme=darkroom')

  await page.keyboard.press('BracketRight')
  await expect
    .poll(() => new URL(page.url()).hash)
    .toContain('specimen=01-camera-exif.jpg')

  await page.goto('/#specimen=missing.jpg&theme=neon')
  await expect(page.locator('.slide.is-active .slide-name')).toHaveText('03-forensic-edit.jpg')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'darkroom')
})

test('V toggles split-wipe and T toggles the theme', async ({ page }) => {
  await page.goto('/#specimen=02-color-study.jpg&theme=darkroom')
  await expect(page.locator('.slide.is-active .slide-name')).toHaveText('02-color-study.jpg')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'darkroom')

  await page.keyboard.press('v')
  await expect(page.locator('.photo-frame.is-split')).toBeVisible()
  await expect(page.locator('.split-divider')).toBeVisible()
  await expect(page.locator('.split-label--original')).toBeVisible()

  await page.keyboard.press('v')
  await expect(page.locator('.photo-frame.is-split')).toHaveCount(0)
  await expect(page.locator('.split-divider')).toHaveCount(0)

  await page.keyboard.press('t')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'daylight')
  await page.keyboard.press('t')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'darkroom')
})

test('pinboard empty state explains pinning and reset filters restores cards', async ({ page }) => {
  await openCleanSecondSlide(page)
  await expect(page.locator('.pinboard-empty')).toContainText('PRESS P')
  await expect(page.locator('.pinboard-empty')).toContainText('LENS CARD BUTTON')
  await expect(page.locator('.pin-reset-btn')).toHaveCount(0)

  await pinSwatchAndReport(page)

  await page.getByRole('button', { name: /show dither cards/i }).click()
  await expect(page.locator('.pinboard-empty')).toContainText('NO DITHER PLATES')
  const reset = page.locator('.pin-reset-btn')
  await expect(reset).toBeVisible()
  await reset.click()
  await expect(page.locator('.pin')).toHaveCount(2)
  await expect(page.getByRole('button', { name: /show all cards/i })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  const search = page.locator('.pin-search-input')
  await search.fill('no-such-card')
  await expect(page.locator('.pinboard-empty')).toContainText('NO MATCHING PLATES')
  await page.locator('.pin-reset-btn').click()
  await expect(search).toHaveValue('')
  await expect(page.locator('.pin')).toHaveCount(2)
})

test('pinboard notes, text search, and sorting work together', async ({ page }) => {
  await openCleanSecondSlide(page)
  await pinSwatchAndReport(page)

  const search = page.locator('.pin-search-input')
  await search.fill('swatch')
  await expect(page.locator('.pin')).toHaveCount(1)
  await expect(page.locator('.pin-kind').first()).toHaveText('SWATCH')

  await page.locator('.pin-note-input').first().fill('cloned masonry seam')
  await search.fill('masonry')
  await expect(page.locator('.pin')).toHaveCount(1)
  await expect(page.locator('.pin-note-input').first()).toHaveValue('cloned masonry seam')

  await page.locator('.pin-search-clear').click()
  await expect(search).toHaveValue('')
  await expect(page.locator('.pin')).toHaveCount(2)

  const sort = page.locator('.pin-sort')
  await sort.selectOption('lens')
  await expect(sort).toHaveValue('lens')
  await expect(page.locator('.pin-kind').first()).toHaveText('REPORT')
  await sort.selectOption('oldest')
  await expect(page.locator('.pin')).toHaveCount(2)
  await sort.selectOption('specimen')
  await expect(page.locator('.pin')).toHaveCount(2)
  await sort.selectOption('newest')
  await expect(page.locator('.pin')).toHaveCount(2)

  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem('loupe.pins.v1')))
    .toContain('cloned masonry seam')

  await page.reload()
  await expect(page.locator('.pin')).toHaveCount(2)
  await expect(page.locator('.pin-note-input').first()).toHaveValue('cloned masonry seam')
})

test('pinboard HTML and CSV export buttons download files', async ({ page }) => {
  await openCleanSecondSlide(page)
  await pinSwatchAndReport(page)

  const [htmlDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.pin-bulk-btn', { hasText: 'EXPORT HTML' }).click(),
  ])
  expect(htmlDownload.suggestedFilename()).toMatch(/^loupe-pinboard-\d{4}-\d{2}-\d{2}\.html$/)
  await expect(page.locator('.notice')).toContainText('PINBOARD HTML REPORT EXPORTED')

  const [csvDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.pin-bulk-btn', { hasText: 'EXPORT CSV' }).click(),
  ])
  expect(csvDownload.suggestedFilename()).toMatch(/^loupe-pinboard-\d{4}-\d{2}-\d{2}\.csv$/)
  await expect(page.locator('.notice')).toContainText('PINBOARD CSV EXPORTED')
})

test('lens presets apply and reset active lens parameters', async ({ page }) => {
  await openCleanSecondSlide(page)

  await page.keyboard.press('a')
  const quality = page.locator('.lens-quality')
  await expect(quality).toBeVisible()
  const forensics = page.getByRole('button', { name: /apply high-contrast forensics lens preset/i })
  await forensics.click()
  await expect(forensics).toHaveAttribute('aria-pressed', 'true')
  await expect(quality.locator('.lens-quality-val')).toHaveText('Q92')
  await expect(page.locator('.notice')).toContainText('PRESET APPLIED · HIGH-CONTRAST FORENSICS')

  const defaults = page.getByRole('button', { name: /apply default lens preset/i })
  await defaults.click()
  await expect(defaults).toHaveAttribute('aria-pressed', 'true')
  await expect(quality.locator('.lens-quality-val')).toHaveText('Q75')

  await page.keyboard.press('r')
  await page.keyboard.press('c')
  const dither = page.locator('.lens-dither')
  await expect(dither).toBeVisible()
  const printDither = page.getByRole('button', { name: /apply print dither lens preset/i })
  await printDither.click()
  await expect(printDither).toHaveAttribute('aria-pressed', 'true')
  await expect(dither.locator('.lens-dither-state')).toContainText('ATKINSON · THR 96')

  await page.keyboard.press('r')
  await page.keyboard.press('d')
  const sobel = page.locator('.lens-sobel')
  await expect(sobel).toBeVisible()
  const sobelForensics = page.getByRole('button', {
    name: /apply high-contrast forensics lens preset/i,
  })
  await sobelForensics.click()
  await expect(sobel.locator('.lens-dither-state')).toContainText('X-RAY · CRISP · THR 160')
  await page.getByRole('button', { name: /apply default lens preset/i }).click()
  await expect(sobel.locator('.lens-dither-state')).toContainText('X-RAY · STANDARD · THR 128')
})

test('S opens the compare panel and Z cycles the zoom presets', async ({ page }) => {
  await openCleanSecondSlide(page)
  await page.keyboard.press('s')

  const panel = page.locator('.compare-panel')
  await expect(panel).toBeVisible()
  await expect(panel.locator('.compare-meta-name')).toBeVisible()

  const fit = panel.getByRole('button', { name: /compare zoom fit/i })
  const one = panel.getByRole('button', { name: /compare zoom 1×/i })
  const two = panel.getByRole('button', { name: /compare zoom 2×/i })
  await expect(fit).toHaveAttribute('aria-pressed', 'true')

  await page.keyboard.press('z')
  await expect(one).toHaveAttribute('aria-pressed', 'true')
  await expect(panel.locator('.compare-readout')).toContainText('ZOOM 1×')

  await page.keyboard.press('z')
  await expect(two).toHaveAttribute('aria-pressed', 'true')
  await expect(panel.locator('.compare-readout')).toContainText('ZOOM 2×')

  await page.keyboard.press('z')
  await expect(fit).toHaveAttribute('aria-pressed', 'true')

  await panel.locator('.compare-preview').hover()
  await expect(panel.locator('.compare-marker')).toBeVisible()
  await expect(panel.locator('.compare-readout')).toContainText('RETICLE')
})

test('Chromatic lens N / P / D / T colour-blindness toggle updates pressed state', async ({
  page,
}) => {
  await openCleanSecondSlide(page)
  await page.keyboard.press('b')

  const lens = page.locator('.lens--chroma')
  await expect(lens).toBeVisible()
  const buttons = lens.locator('.cvd-btn')
  await expect(buttons).toHaveText(['N', 'P', 'D', 'T'])

  const modes: Array<[string, string]> = [
    ['Protanopia', 'P'],
    ['Deuteranopia', 'D'],
    ['Tritanopia', 'T'],
    ['Normal', 'N'],
  ]
  for (const [label, short] of modes) {
    const button = lens.getByRole('button', {
      name: new RegExp(`colour vision simulation: ${label}`, 'i'),
    })
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(button).toHaveText(short)
  }
})

test('per-card snippet copy buttons copy CSS and JSON with feedback', async ({ page }) => {
  await openCleanSecondSlide(page)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.keyboard.press('b')
  await page.locator('.lens-pill--action', { hasText: 'SWATCH' }).click()

  const pin = page.locator('.pin').first()
  await expect(pin).toBeVisible()

  await pin.getByRole('button', { name: /copy :root css snippet/i }).click()
  await expect(pin.locator('.pin-copy-feedback')).toHaveText('CSS COPIED')
  const css = await page.evaluate(() => navigator.clipboard.readText())
  expect(css).toContain(':root')
  expect(css).toContain('--swatch-1')

  await pin.getByRole('button', { name: /copy json snippet/i }).click()
  await expect(pin.locator('.pin-copy-feedback')).toHaveText('JSON COPIED')
  const json = await page.evaluate(() => navigator.clipboard.readText())
  expect(json).toContain('loupe.swatch.palette')
})

test('ELA anomaly readout lists top regions in the forensics lens', async ({ page }) => {
  await page.goto('/#specimen=03-forensic-edit.jpg&theme=darkroom')
  await expect(page.locator('.slide.is-active .slide-name')).toHaveText('03-forensic-edit.jpg')

  const anomalies = page.locator('.ela-anomalies')
  await expect(anomalies).toBeVisible()
  await expect(anomalies).toContainText('TOP ELA REGION')
  const line = anomalies.locator('.ela-anomaly-line').first()
  await expect(line).toBeVisible()
  await expect(line).toContainText('Δ')
  await expect(line).toContainText('×')
})

test('pinboard Markdown export downloads and COPY MD copies the report', async ({ page }) => {
  await openCleanSecondSlide(page)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await pinSwatchAndReport(page)

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.pin-bulk-btn', { hasText: 'EXPORT MD' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^loupe-pinboard-\d{4}-\d{2}-\d{2}\.md$/)
  await expect(page.locator('.notice')).toContainText('PINBOARD MARKDOWN EXPORTED')

  await page.locator('.pin-bulk-btn', { hasText: 'COPY MD' }).click()
  await expect(page.locator('.notice')).toContainText('MARKDOWN REPORT COPIED')
  const markdown = await page.evaluate(() => navigator.clipboard.readText())
  expect(markdown).toContain('# LOUPE — Pinboard lab report')
  expect(markdown).toContain('| # | Kind | Lens |')
})

test('top bar shows a compact luminance histogram for the active specimen', async ({ page }) => {
  await page.goto('/#specimen=02-color-study.jpg&theme=darkroom')
  await expect(page.locator('.slide.is-active .slide-name')).toHaveText('02-color-study.jpg')

  const histogram = page.locator('.mini-hist')
  await expect(histogram).toBeVisible()
  await expect(histogram.locator('.mini-hist-bar')).toHaveCount(16)
  await expect(page.locator('.meta-item--hist')).toContainText('LUMA')
  const summary = page.locator('.mini-hist-summary')
  await expect(summary).toContainText('SH ')
  await expect(summary).toContainText('MID ')
  await expect(summary).toContainText('HI ')
  await expect(summary).toContainText('CLIP ')
})

test('H cycles the histogram channel mode and the toggle button matches', async ({ page }) => {
  await page.goto('/#specimen=02-color-study.jpg&theme=darkroom')
  await expect(page.locator('.slide.is-active .slide-name')).toHaveText('02-color-study.jpg')

  const mode = page.locator('.mini-hist-mode')
  await expect(mode).toHaveText('LUMA')
  await expect(mode).toHaveAttribute('aria-keyshortcuts', 'H')

  await page.keyboard.press('h')
  await expect(mode).toHaveText('R')
  await expect(mode).toHaveAttribute('aria-label', /red/i)
  await page.keyboard.press('h')
  await expect(mode).toHaveText('G')
  await page.keyboard.press('h')
  await expect(mode).toHaveText('B')
  await page.keyboard.press('h')
  await expect(mode).toHaveText('LUMA')

  await mode.click()
  await expect(mode).toHaveText('R')
  await expect(page.locator('.mini-hist-bar')).toHaveCount(16)
})

test('pinboard reorder buttons switch to manual order and persist it', async ({ page }) => {
  await openCleanSecondSlide(page)
  await page.evaluate(() => window.localStorage.removeItem('loupe.pin-order.v1'))
  await page.reload()
  await expect(page.locator('.slide.is-active .slide-name')).toHaveText('02-color-study.jpg')
  await pinSwatchAndReport(page)

  await expect(page.locator('.pin-kind').first()).toHaveText('REPORT')
  const first = page.locator('.pin').first()
  await expect(first.getByRole('button', { name: /move .* up/i })).toBeDisabled()
  await first.getByRole('button', { name: /move .* down/i }).click()

  await expect(page.locator('.pin-sort')).toHaveValue('manual')
  await expect(page.locator('.pin-kind').first()).toHaveText('SWATCH')
  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem('loupe.pin-order.v1')))
    .toBeTruthy()
  const order = await page.evaluate(() =>
    JSON.parse(window.localStorage.getItem('loupe.pin-order.v1') ?? '[]'),
  )
  expect(Array.isArray(order)).toBe(true)
  expect(order).toHaveLength(2)

  await page.reload()
  await expect(page.locator('.pin')).toHaveCount(2)
  await page.locator('.pin-sort').selectOption('manual')
  await expect(page.locator('.pin-kind').first()).toHaveText('SWATCH')
})

test('report cards show a forensics severity badge and rationale', async ({ page }) => {
  await openCleanSecondSlide(page)
  await pinSwatchAndReport(page)

  const report = page.locator('.pin', { has: page.locator('.pin-kind.is-report') })
  const badge = report.locator('.pin-severity')
  await expect(badge).toBeVisible()
  await expect(badge).toHaveText(/^(CLEAN|REVIEW|FLAGGED)$/)
  await expect(report.locator('.pin-rationale')).toContainText(/EXIF/)
  await expect(
    page.locator('.pin', { has: page.locator('.pin-kind.is-swatch') }).locator('.pin-severity'),
  ).toHaveCount(0)
})

test('ReportPreviewModal previews Markdown with copy, downloads and Escape close', async ({
  page,
}) => {
  await openCleanSecondSlide(page)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await pinSwatchAndReport(page)

  await page.locator('.pin-bulk-btn', { hasText: 'PREVIEW MD' }).click()
  const modal = page.locator('.report-preview')
  await expect(modal).toBeVisible()
  await expect(modal).toHaveAttribute('role', 'dialog')
  await expect(modal.locator('.report-preview-code')).toContainText('# LOUPE — Pinboard lab report')
  await expect(modal.locator('.report-preview-code')).toContainText('| # | Kind | Lens |')

  await modal.getByRole('button', { name: /copy markdown report/i }).click()
  await expect(modal.locator('.report-preview-feedback')).toHaveText('MARKDOWN COPIED')
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toContain('# LOUPE — Pinboard lab report')

  const [mdDownload] = await Promise.all([
    page.waitForEvent('download'),
    modal.getByRole('button', { name: /download markdown report/i }).click(),
  ])
  expect(mdDownload.suggestedFilename()).toMatch(/^loupe-pinboard-\d{4}-\d{2}-\d{2}\.md$/)

  const [htmlDownload] = await Promise.all([
    page.waitForEvent('download'),
    modal.getByRole('button', { name: /download html report/i }).click(),
  ])
  expect(htmlDownload.suggestedFilename()).toMatch(/^loupe-pinboard-\d{4}-\d{2}-\d{2}\.html$/)

  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
})

test('scrubbed JPEG export reports the stripped metadata categories', async ({ page }) => {
  await page.goto('/#specimen=01-camera-exif.jpg&theme=darkroom')
  await expect(page.locator('.slide.is-active .slide-name')).toHaveText('01-camera-exif.jpg')

  await page.keyboard.press('d')
  const inspector = page.locator('.metadata-inspector')
  await expect(inspector).toBeVisible()
  const action = page.locator('.lens-pill--action', { hasText: 'SCRUB' })
  await expect(action).toBeVisible()

  const [download] = await Promise.all([page.waitForEvent('download'), action.click()])
  expect(download.suggestedFilename()).toMatch(/-scrubbed\.jpg$/)

  const summary = inspector.locator('.metadata-scrub-summary')
  await expect(summary).toBeVisible()
  await expect(summary).toContainText('METADATA CATEGORIES STRIPPED')
  await expect(summary).toContainText('EXIF')
  await expect(summary).toContainText('GPS')
  await expect(summary).toContainText('IPTC/XMP')
  await expect(summary).toContainText('ORIENTATION')
  await expect(page.locator('.notice')).toContainText('METADATA SCRUBBED')
})

test('top bar shows the dHash fingerprint readout and copies it in one click', async ({ page }) => {
  await page.goto('/#specimen=02-color-study.jpg&theme=darkroom')
  await expect(page.locator('.slide.is-active .slide-name')).toHaveText('02-color-study.jpg')
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])

  const fingerprint = page.locator('.meta-fingerprint')
  await expect(fingerprint).toBeVisible()
  const value = (await fingerprint.innerText()).trim()
  expect(value).toMatch(/^[0-9a-f]{16}$/)

  await fingerprint.click()
  await expect(page.locator('.notice')).toContainText('FINGERPRINT COPIED')
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toBe(value)
})

test('compare panel shows both dHash fingerprints and a Hamming similarity badge', async ({
  page,
}) => {
  await openCleanSecondSlide(page)
  await page.keyboard.press('s')

  const panel = page.locator('.compare-panel')
  await expect(panel).toBeVisible()
  const values = panel.locator('.compare-fp-value')
  await expect(values).toHaveCount(2)
  await expect(values.nth(0)).toHaveText(/^[0-9a-f]{16}$/)
  await expect(values.nth(1)).toHaveText(/^[0-9a-f]{16}$/)

  const band = panel.locator('.compare-band')
  await expect(band).toHaveText(/^(Identical|Near-duplicate|Similar|Distinct)$/i)
  await expect(panel.locator('.compare-sim-meta')).toContainText('bits')
  await expect(panel.locator('.compare-sim-meta')).toContainText('%')
})

test('multi-file upload accepts valid images and reports skipped invalid files', async ({ page }) => {
  await page.goto('/#specimen=02-color-study.jpg&theme=darkroom')
  await expect(page.locator('.slide')).toHaveCount(3)

  const multiInputs = page.locator('input[type="file"][multiple]')
  await expect(multiInputs).toHaveCount(2)
  const trayInput = page.locator('.dropzone input[type="file"]')
  await expect(trayInput).toHaveAttribute('multiple', '')

  const first = readFileSync(join(process.cwd(), 'public/specimens/02-color-study.jpg'))
  const second = readFileSync(join(process.cwd(), 'public/specimens/01-camera-exif.jpg'))
  await trayInput.setInputFiles([
    { name: 'batch-one.jpg', mimeType: 'image/jpeg', buffer: first },
    { name: 'batch-two.jpg', mimeType: 'image/jpeg', buffer: second },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image') },
  ])

  await expect(page.locator('.notice')).toContainText('Added 2 images, skipped 1 invalid file')
  await expect(page.locator('.slide')).toHaveCount(5)
  await expect(page.locator('.slide-name', { hasText: 'batch-one.jpg' })).toBeVisible()
  await expect(page.locator('.slide-name', { hasText: 'batch-two.jpg' })).toBeVisible()
})

test('shortcut sheet and report preview trap focus and restore it to the trigger', async ({
  page,
}) => {
  await openCleanSecondSlide(page)

  const help = page.locator('.help-btn')
  await help.click()
  await expect(page.locator('.sheet')).toBeVisible()
  await expect(page.locator('.sheet-close')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.locator('.sheet-close')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(page.locator('.sheet-close')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.sheet')).toHaveCount(0)
  await expect(help).toBeFocused()

  await pinSwatchAndReport(page)
  const previewTrigger = page.locator('.pin-bulk-btn', { hasText: 'PREVIEW MD' })
  await previewTrigger.click()

  const modal = page.locator('.report-preview')
  await expect(modal).toBeVisible()
  const close = modal.locator('.sheet-close')
  await expect(close).toBeFocused()

  await page.keyboard.press('Shift+Tab')
  await expect(modal.locator('.report-preview-action').last()).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(close).toBeFocused()

  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  await expect(previewTrigger).toBeFocused()
})

test('Reset workspace confirm clears pins, lenses, theme and open panels', async ({ page }) => {
  await page.goto('/#specimen=02-color-study.jpg&theme=daylight')
  await page.evaluate(() => window.localStorage.removeItem('loupe.pins.v1'))
  await page.reload()
  await expect(page.locator('.slide.is-active .slide-name')).toHaveText('02-color-study.jpg')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'daylight')

  await page.keyboard.press('b')
  await page.locator('.lens-pill--action', { hasText: 'SWATCH' }).click()
  await expect(page.locator('.pin')).toHaveCount(1)
  await page.keyboard.press('s')
  await expect(page.locator('.compare-panel')).toBeVisible()

  const reset = page.locator('.reset-workspace-btn')
  await reset.click()
  await expect(reset).toContainText('Confirm reset?')
  await expect(reset).toHaveAttribute('aria-label', 'Confirm reset workspace')
  await reset.click()

  await expect(page.locator('.notice')).toContainText('WORKSPACE RESET')
  await expect(page.locator('.pin')).toHaveCount(0)
  await expect(page.locator('.compare-panel')).toHaveCount(0)
  await expect(page.locator('.lens')).toHaveCount(0)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'darkroom')
  await expect(page.locator('.slide.is-active .slide-name')).toHaveText('03-forensic-edit.jpg')
  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem('loupe.pins.v1')))
    .toBeNull()
  expect(new URL(page.url()).hash).toBe('')
})
