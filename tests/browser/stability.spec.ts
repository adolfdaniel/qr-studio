import { expect, test, type Page } from '@playwright/test'
import { enterText, pick, scan, useWideFont } from './helpers.ts'

/** Clicks a control and returns how far the export controls moved, sampled every frame, until `settled` matches. */
const movement = (page: Page, control: string, settled: string) => page.evaluate(async ([control, settled]) => {
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
  const button = document.querySelector('.export .primary')!
  const element = [...document.querySelectorAll<HTMLElement>('label, button')].find(({ textContent }) => textContent!.trim() === control)!
  element.scrollIntoView({ block: 'center' })
  await frame()
  await frame()
  const tops = [button.getBoundingClientRect().top]
  element.click()
  await frame()
  // A few frames more, because the layout follows a change in size.
  for (let after = 0; after < 5;) {
    tops.push(button.getBoundingClientRect().top)
    if (document.querySelector(settled)) after++
    await frame()
  }
  return Math.max(...tops) - Math.min(...tops)
}, [control, settled] as const)

const range = (from: number, to: number, step: number) =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, index) => from + index * step)

const SETTLED = '.scan:not(.checking)'

for (const width of [1280, 1440]) {
  for (const design of ['transparent', 'transparent, wide font', 'transparent, quiet zone 3', 'failing']) {
    test(`a scan does not move the export controls at ${width} wide, ${design}`, async ({ page, browserName }) => {
      test.setTimeout(90_000)
      await page.goto('./')
      if (design.includes('wide font')) await useWideFont(page)
      await enterText(page, 'https://example.com/a')
      await page.getByLabel('Transparent background').check()
      if (design === 'transparent, quiet zone 3' || design === 'failing') await page.getByLabel('Quiet zone').fill('3')
      if (design === 'failing') {
        await page.getByLabel('Code colour', { exact: true }).fill('#fafafa')
        await pick(page, 'Dots', 'Dots')
        await expect(scan(page)).toHaveClass(/fail/)
      }
      const moved: string[] = []
      // The steps are smaller than a line of text, the least a change in wrapping can add.
      for (const height of browserName === 'webkit' ? [800, 832, 864, 880, 1008, 1040] : range(720, 1040, 16)) {
        await page.setViewportSize({ width, height })
        await expect(page.locator(SETTLED)).toBeVisible()
        const distance = await movement(page, 'Separate corner colour', SETTLED)
        if (distance > 3) moved.push(`${Math.round(distance)}px at ${height}`)
      }
      expect(moved).toEqual([])
    })
  }

  test(`an export message does not move the export controls at ${width} wide`, async ({ page, browserName }) => {
    await page.goto('./')
    await enterText(page, 'https://example.com/a')
    await expect(page.locator(SETTLED)).toBeVisible()
    const moved: string[] = []
    for (const height of browserName === 'webkit' ? [720, 752, 784] : range(720, 960, 16)) {
      await page.setViewportSize({ width, height })
      // Any edit clears the last message.
      await page.getByLabel('Separate corner colour').click()
      await expect(page.locator(SETTLED)).toBeVisible()
      const distance = await movement(page, 'Download SVG', '.export .result')
      if (distance > 3) moved.push(`${Math.round(distance)}px at ${height}`)
    }
    expect(moved).toEqual([])
  })
}
