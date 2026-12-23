import { expect, test } from '@playwright/test'
import { addLogo, enterText, expectFitsWidth, pick, showAllWarnings } from './helpers.ts'

for (const [width, height] of [[320, 640], [320, 400], [640, 360], [1280, 500], [1280, 720], [1440, 900]]) {
  for (const textSize of [100, 200]) {
    test(`focused controls stay in view at ${width}×${height}, text ${textSize}%`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('./')
      await enterText(page, 'https://example.com')
      if (height >= 720) await showAllWarnings(page)
      else await addLogo(page)
      await pick(page, 'Code colour style', 'Linear gradient')
      await page.getByLabel('Separate corner colour').check()
      await page.evaluate((size) => { document.documentElement.style.fontSize = `${size}%` }, textSize)
      await expectFitsWidth(page)
      const clipped = await page.locator('.colour-inputs [type=text]').evaluateAll((fields) =>
        fields.filter((field) => field.scrollWidth > field.clientWidth).length)
      expect(clipped, 'hex values cut off').toBe(0)
      // Start just before the first control. Each group of radios is one Tab stop.
      await page.evaluate(() => {
        document.querySelector<HTMLInputElement>('input')!.focus()
        scrollTo(0, 0)
      })
      const stops = await page.evaluate(() => {
        const radios = [...document.querySelectorAll<HTMLInputElement>('input[type=radio]')]
        const others = document.querySelectorAll('input:not([type=radio]), textarea, button:enabled, a[href]')
        return new Set(radios.map(({ name }) => name)).size + others.length
      })
      await page.keyboard.press('Shift+Tab')

      const problem = () => page.evaluate(() => {
        const element = document.activeElement!
        const box = element.getBoundingClientRect()
        const sheet = document.querySelector('.sheet')!
        const covered = sheet.getBoundingClientRect()
        const label = element.getAttribute('aria-label') ?? (element as HTMLInputElement).labels?.[0]?.textContent ?? element.textContent
        const where = `${label} ${JSON.stringify(box)}`
        if (box.top < -1 || box.left < -1 || box.bottom > innerHeight + 1 || box.right > innerWidth + 1) return `outside: ${where}`
        const overlaps = box.top < covered.bottom - 1 && box.bottom > covered.top + 1 && box.left < covered.right && box.right > covered.left
        return overlaps ? `under the preview: ${where}` : null
      })

      let count = 0
      for (; count < 80; count++) {
        await page.keyboard.press('Tab')
        if (await page.evaluate(() => document.activeElement === document.body)) break
        expect(await problem()).toBeNull()
      }
      expect(count).toBe(stops)
      // Tab skips unselected radios, so visit those directly, in both directions.
      const radios = page.locator('input[type=radio]')
      const total = await radios.count()
      for (const index of [...Array(total).keys(), ...[...Array(total).keys()].reverse()]) {
        await radios.nth(index).evaluate((radio: HTMLInputElement) => radio.focus())
        expect(await problem()).toBeNull()
      }
    })
  }
}
