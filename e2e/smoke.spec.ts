import { expect, test } from '@playwright/test'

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
