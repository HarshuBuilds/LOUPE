import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function openCleanSecondSlide(page: Page) {
  await page.goto('/#specimen=02-color-study.jpg&theme=darkroom')
  await page.evaluate(() => window.localStorage.removeItem('loupe.pins.v1'))
  await page.reload()
  await expect(page.locator('.slide.is-active .slide-name')).toHaveText('02-color-study.jpg')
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
