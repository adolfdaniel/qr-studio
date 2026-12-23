import { expect, test, type Page } from '@playwright/test'
import { enterText, expectFitsWidth, pick, showAllWarnings } from './helpers.ts'

const enlarge = (page: Page, percent: number) =>
  page.evaluate((size) => { document.documentElement.style.fontSize = `${size}%` }, percent)

for (const [width, height] of [[1280, 720], [1440, 900]]) {
  for (const textSize of [100, 200]) {
    test(`export stays reachable and the preview in view at ${width}×${height}, text ${textSize}%`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('./')
      await enterText(page, `https://example.com/${'long'.repeat(425)}`)
      await showAllWarnings(page)
      await pick(page, 'PNG size', '512 px')
      await expect(page.getByText('This size leaves under 4 pixels per module.')).toBeVisible()
      await enlarge(page, textSize)
      await expectFitsWidth(page)

      const found = await page.evaluate(async () => {
        const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
        await frame()
        await frame()
        const inner = [...document.querySelectorAll('main, main *')].filter((element) =>
          ['auto', 'scroll'].includes(getComputedStyle(element).overflowY) && element.tagName !== 'TEXTAREA')
        const controls = [...document.querySelectorAll<HTMLElement>('.export label, .export button')]
        const missing = new Set(controls)
        for (let top = 0; top < document.documentElement.scrollHeight; top += 40) {
          scrollTo(0, top)
          for (const control of missing) {
            const box = control.getBoundingClientRect()
            if (box.top < 0 || box.bottom > innerHeight) continue
            // Only counts when nothing covers it from top to bottom.
            const clear = [box.top + 3, (box.top + box.bottom) / 2, box.bottom - 3].every((y) =>
              control.contains(document.elementFromPoint((box.left + box.right) / 2, y)))
            if (clear) missing.delete(control)
          }
        }
        return { inner: inner.map(({ className }) => className), total: controls.length, missing: [...missing].map(({ textContent }) => textContent) }
      })
      expect(found).toEqual({ inner: [], total: 7, missing: [] })

      await page.getByLabel('Image size').focus()
      await expect(page.getByAltText('Preview of your QR code')).toBeInViewport({ ratio: 1 })
    })
  }
}

for (const [width, height] of [[960, 1200], [1100, 800], [1280, 720], [320, 640]]) {
  test(`the code and its crop marks fit the sheet with 200% text at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('./')
    await enterText(page, 'https://example.com')
    await enlarge(page, 200)
    const boxes = await page.evaluate(() => {
      const box = (element: Element) => {
        const { left, top, right, bottom } = element.getBoundingClientRect()
        return { left, top, right, bottom }
      }
      return { sheet: box(document.querySelector('.sheet')!), parts: [...document.querySelectorAll('.trim, .trim > *')].map(box) }
    })
    expect(boxes.parts).toHaveLength(6)
    for (const part of boxes.parts) {
      expect(part.left).toBeGreaterThanOrEqual(boxes.sheet.left)
      expect(part.top).toBeGreaterThanOrEqual(boxes.sheet.top)
      expect(part.right).toBeLessThanOrEqual(boxes.sheet.right)
      expect(part.bottom).toBeLessThanOrEqual(boxes.sheet.bottom)
      expect(part.right - part.left).toBeCloseTo(part.bottom - part.top, 0)
    }
    expect(boxes.parts[0].right - boxes.parts[0].left).toBeGreaterThan(75)
  })
}
