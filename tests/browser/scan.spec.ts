import { expect, test } from '@playwright/test'
import { actionStatus, addLogo, codeStatus, download, enterText, FAIL_CONTRAST, makePng, PASS, pick, scan, UNAVAILABLE } from './helpers.ts'

test('a readable design passes and an unreadable one fails', async ({ page }) => {
  await page.goto('./')
  await enterText(page, 'https://example.com')
  await expect(scan(page)).toHaveText(PASS)
  await page.getByLabel('Code colour', { exact: true }).fill('#fafafa')
  await expect(scan(page)).toHaveText(FAIL_CONTRAST)
  await expect(codeStatus(page)).toHaveText(FAIL_CONTRAST)
  await expect(page.getByRole('list', { name: 'Design warnings' })).toContainText('too similar')
  // A failure warns, but the choice stays with the user.
  await expect(page.getByRole('button', { name: 'Download PNG' })).toBeEnabled()
  await expect(page.locator('body')).not.toContainText(/guarantee|always scan|all scanners/i)
})

test('an inverted code does not pass', async ({ page }) => {
  await page.goto('./')
  await enterText(page, 'https://example.com')
  await page.getByLabel('Code colour', { exact: true }).fill('#ffffff')
  await page.getByLabel('Background colour', { exact: true }).fill('#000000')
  await expect(scan(page)).toHaveText("Our check couldn't read this design. Try a dark code on a light background, then test with your phone.")
  await expect(page.getByRole('list', { name: 'Design warnings' })).toContainText('lighter than the background')
})

test('an export message and a later scan result are both kept for screen readers', async ({ page }) => {
  await page.goto('./')
  await enterText(page, 'https://example.com')
  await download(page, 'Download SVG') // Finishes before the check has started.
  await expect(scan(page)).toHaveText(PASS)
  const statuses = page.getByRole('status')
  await expect(statuses.filter({ hasText: PASS })).toHaveCount(1)
  await expect(statuses.filter({ hasText: 'SVG downloaded.' })).toHaveCount(1)
  await expect(actionStatus(page)).toHaveText('SVG downloaded.')
})

test('failure advice only mentions a logo when there is one', async ({ page }) => {
  await page.goto('./')
  await enterText(page, 'https://example.com')
  await page.getByLabel('Code colour', { exact: true }).fill('#fafafa')
  await expect(scan(page)).toHaveClass(/fail/)
  await expect(scan(page)).not.toContainText('logo')
  await addLogo(page, makePng(50, 50, [250, 250, 250]))
  await expect(scan(page)).toHaveClass(/fail/)
  await expect(scan(page)).toContainText('more contrast or a smaller logo')
})

test('every dot and corner shape passes, with and without an image', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('./')
  await enterText(page, 'https://example.com/some/path?with=query')
  const corners = ['Square', 'Rounded', 'Circle']
  for (const round of ['plain', 'image']) {
    if (round === 'image') await addLogo(page)
    for (const [index, dots] of ['Rounded', 'Dots', 'Connected', 'Bars', 'Square'].entries()) {
      await pick(page, 'Dots', dots)
      await pick(page, 'Corner frame', corners[index % 3])
      await pick(page, 'Corner centre', corners[index % 3])
      await expect(scan(page), `${dots} ${round}`).toHaveText(PASS)
    }
  }
})

test('a result is never shown for a design it did not test', async ({ page }) => {
  await page.addInitScript(() => {
    const held: (() => void)[] = []
    const RealWorker = window.Worker
    window.Worker = class extends RealWorker {
      set onmessage(handler: (event: MessageEvent) => void) {
        super.onmessage = (event) => { held.push(() => handler(event)) }
      }
    }
    Object.assign(window, { held })
  })
  await page.goto('./')
  const heldCount = (count: number) => page.waitForFunction((n) => (window as any).held.length === n, count)
  const release = (index: number) => page.evaluate((i) => (window as any).held[i](), index)

  await enterText(page, 'first')
  await heldCount(1)
  await expect(scan(page)).toHaveText('Checking…')
  await page.getByLabel('Code colour', { exact: true }).fill('#fafafa')
  await heldCount(2)
  await release(0) // The old design was readable. The new one is not.
  await page.waitForTimeout(100)
  await expect(scan(page)).toHaveText('Checking…')
  for (let reply = 1; reply <= 5; reply++) { // An unreadable design is tried five times.
    await heldCount(reply + 1)
    await expect(scan(page)).toHaveText('Checking…')
    await release(reply)
  }
  await expect(scan(page)).toHaveText(FAIL_CONTRAST)

  // Any later edit drops the result at once, before the next check starts.
  const seen = await page.evaluate(() => new Promise<string>((resolve) => {
    const field = document.querySelector('textarea')!
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'second')
    field.dispatchEvent(new Event('input', { bubbles: true }))
    requestAnimationFrame(() => resolve(document.querySelector('.scan')!.textContent!))
  }))
  expect(seen).toBe('Checking…')
})

test('a worker that fails to load is reported as untested', async ({ page }) => {
  await page.route('**/decode.worker*', (route) => route.abort())
  await page.goto('./')
  await enterText(page, 'hello')
  await expect(scan(page)).toHaveText(UNAVAILABLE)
  await expect(codeStatus(page)).toHaveText(UNAVAILABLE)
})

test('a worker that hangs times out, and a fresh one is used next', async ({ page }) => {
  await page.addInitScript(() => {
    const RealWorker = window.Worker
    let first = true
    window.Worker = class extends RealWorker {
      silent = first
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options)
        first = false
      }
      postMessage(message: unknown, transfer: any) {
        if (!this.silent) super.postMessage(message, transfer)
      }
    }
  })
  await page.goto('./')
  await enterText(page, 'hello')
  await expect(scan(page)).toHaveText('Checking…')
  await expect(scan(page)).toHaveText(UNAVAILABLE, { timeout: 8000 })
  await enterText(page, 'hello again')
  await expect(scan(page)).toHaveText(PASS)
})
