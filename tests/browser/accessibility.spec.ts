import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { actionStatus, addLogo, enterText, expectFitsWidth, PASS, pick, preview, scan } from './helpers.ts'

async function expectNoSeriousIssues(page: Page, state: string) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  const serious = violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')
  expect(serious.map(({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html).join(' | ')}`), state).toEqual([])
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`no serious accessibility issues, ${colorScheme}`, async ({ page }) => {
    // Without transitions, colours are not measured halfway through a change.
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await page.goto('./')
    await expectNoSeriousIssues(page, 'empty')
    await expectFitsWidth(page)

    await enterText(page, 'https://example.com')
    await addLogo(page)
    await pick(page, 'Code colour style', 'Linear gradient')
    await page.getByLabel('Separate corner colour').check()
    await expect(scan(page)).toHaveText(PASS)
    await expectNoSeriousIssues(page, 'completed')
    await expectFitsWidth(page)

    await page.getByLabel('Start colour', { exact: true }).fill('#fafafa')
    await page.getByLabel('End colour', { exact: true }).fill('#fafafa')
    await page.getByLabel('Corner colour', { exact: true }).fill('#fafafa')
    await expect(scan(page)).toHaveText("Our check couldn't read this design. Try more contrast or a smaller logo, then test with your phone.")
    await page.getByLabel('Transparent background').check()
    await expectNoSeriousIssues(page, 'failed check')

    await page.getByLabel('Start colour', { exact: true }).fill('nope')
    await page.locator('input[type=file]').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('x') })
    await expect(page.locator('#logo-error')).toBeVisible()
    for (const type of ['Wi-Fi', 'Contact', 'SMS', 'Phone', 'Email']) {
      await pick(page, 'What should the code do?', type)
      await expectNoSeriousIssues(page, type)
      await expectFitsWidth(page)
    }
    await page.getByLabel('Email address').fill('nope')
    await expect(preview(page)).toHaveCount(0)
    await expectNoSeriousIssues(page, 'error')
    await expectFitsWidth(page)
  })
}

test('the whole flow works with only a keyboard', async ({ page }) => {
  await page.goto('./')
  const tabTo = async (name: string | RegExp, role: 'radio' | 'textbox' | 'button' | 'slider') => {
    const target = page.getByRole(role, { name, exact: typeof name === 'string' })
    for (let presses = 0; presses < 60; presses++) {
      await page.keyboard.press('Tab')
      if (await target.evaluateAll((elements) => elements.some((element) => element === document.activeElement))) return
    }
    throw new Error(`Could not reach ${name}`)
  }
  await tabTo('Link or text', 'radio')
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight')
  await expect(page.getByLabel('Phone', { exact: true })).toBeChecked()
  await tabTo('Phone number', 'textbox')
  await page.keyboard.type('+442079460000')
  await expect(scan(page)).toHaveText(PASS)
  await tabTo('Square', 'radio')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('group', { name: 'Dots' }).getByLabel('Rounded')).toBeChecked()
  await tabTo('Quiet zone', 'slider')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByLabel('Quiet zone')).toHaveValue('5')
  await tabTo('Download PNG', 'button')
  const downloaded = page.waitForEvent('download')
  await page.keyboard.press('Enter')
  await downloaded
  await expect(actionStatus(page)).toHaveText('PNG downloaded.')
  await expect(page.getByRole('button', { name: 'Download PNG' })).toBeFocused()
})

test('focus is visible and controls are labelled', async ({ page }) => {
  await page.goto('./')
  await enterText(page, 'hello')
  await addLogo(page)
  const unlabelled = await page.locator('input, textarea, button').evaluateAll((elements) =>
    elements.filter((element) => !(element as HTMLInputElement).labels?.length && !element.getAttribute('aria-label') && !element.textContent)
      .map((element) => element.outerHTML))
  expect(unlabelled).toEqual([])
  await page.keyboard.press('Tab')
  for (let i = 0; i < 25; i++) {
    const outlined = await page.evaluate(() => {
      let element: Element | null = document.activeElement
      if (element === document.body) return true
      while (element && element !== document.body) {
        if (getComputedStyle(element).outlineStyle === 'solid' && getComputedStyle(element).opacity !== '0') return true
        element = element.closest('.option, .dropzone') === element ? null : element.parentElement
      }
      return document.activeElement!.outerHTML
    })
    expect(outlined).toBe(true)
    await page.keyboard.press('Tab')
  }
})

test('reduced motion removes transitions', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./')
  const durations = await page.locator('*').evaluateAll((elements) =>
    [...new Set(elements.flatMap((element) => [getComputedStyle(element).transitionDuration, getComputedStyle(element).animationDuration]))])
  expect(durations.every((duration) => ['0s', 'auto'].includes(duration))).toBe(true)
})
