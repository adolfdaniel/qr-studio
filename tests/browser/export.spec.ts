import { expect, test, type Page } from '@playwright/test'
import { roleMap } from '../../src/matrix.ts'
import { logoBox, underPlate } from '../../src/render.ts'
import { decodePng } from '../decode.ts'
import { addLogo, download, enterText, exportButtons, live, pick, preview, screenshotSvg } from './helpers.ts'

const CANCELLED = 'Export cancelled because the design changed.'

async function expectDecodes(page: Page, expected: string) {
  const png = (await download(page, 'Download PNG')).data
  expect((await decodePng(png)).map(({ text }) => text), 'PNG').toEqual([expected])
  const svg = (await download(page, 'Download SVG')).data
  const picture = await screenshotSvg(page.context().browser()!, svg)
  expect((await decodePng(picture)).map(({ text }) => text), 'SVG').toEqual([expected])
  return svg.toString()
}

test.describe('decoded by an independent reader', () => {
  test.beforeEach(({ page }) => page.goto('./').then(() => undefined))

  for (const text of ['café', '£5 naïve ÿ', 'Ã©', 'Привет', 'こんにちは', 'مرحبا', '😀👩‍👩‍👧']) {
    test(`text: ${text}`, async ({ page }) => {
      await enterText(page, text)
      await expectDecodes(page, text)
    })
  }

  const types: [name: string, fields: Record<string, string>, expected: string][] = [
    ['Wi-Fi', { 'Network name': 'Café; 5G', Password: 'pa:ss"word\\' }, 'WIFI:T:WPA;S:Café\\; 5G;P:pa\\:ss\\"word\\\\;;'],
    ['Contact', { 'First name': 'Zoë', 'Last name': 'Li, Jr', 'Phone number': '+44 20 7946 0000' },
      'BEGIN:VCARD\r\nVERSION:3.0\r\nN:Li\\, Jr;Zoë;;;\r\nFN:Zoë Li\\, Jr\r\nTEL:+442079460000\r\nEND:VCARD\r\n'],
    ['Email', { 'Email address': 'a?b@example.com', 'Subject (optional)': 'Hi & bye' }, 'mailto:a%3Fb@example.com?subject=Hi%20%26%20bye'],
    ['Phone', { 'Phone number': '+1 (555) 0100' }, 'tel:+15550100'],
    ['SMS', { 'Phone number': '+15550100', 'Message (optional)': 'Yes 👍' }, 'sms:+15550100?body=Yes%20%F0%9F%91%8D'],
  ]
  for (const [type, fields, expected] of types) {
    test(`type: ${type}`, async ({ page }) => {
      await pick(page, 'What should the code do?', type)
      for (const [label, value] of Object.entries(fields)) await page.getByLabel(label, { exact: true }).fill(value)
      await expectDecodes(page, expected)
    })
  }

  test('all dot and corner shapes', async ({ page }) => {
    test.setTimeout(60_000)
    const url = 'https://example.com/shapes'
    await enterText(page, url)
    const corners = ['Square', 'Rounded', 'Circle']
    for (const [index, dots] of ['Square', 'Rounded', 'Dots', 'Connected', 'Bars'].entries()) {
      await pick(page, 'Dots', dots)
      await pick(page, 'Corner frame', corners[index % 3])
      await pick(page, 'Corner centre', corners[(index + 1) % 3])
      await expectDecodes(page, url)
    }
  })

  test('gradients, corner colour and transparency', async ({ page }) => {
    const url = 'https://example.com/colour'
    await enterText(page, url)
    await pick(page, 'Code colour style', 'Linear gradient')
    await page.getByLabel('Separate corner colour').check()
    await expectDecodes(page, url)
    await pick(page, 'Code colour style', 'Radial gradient')
    await page.getByLabel('Transparent background').check()
    const svg = await expectDecodes(page, url)
    expect(svg).not.toContain('<rect')
  })

  test('a full version 40 code', async ({ page }) => {
    await pick(page, 'PNG size', '2048 px')
    const text = 'https://example.com/' + 'abcdefghij'.repeat(231)
    await enterText(page, text)
    await expect(page.getByText('Version 40')).toBeVisible()
    await expectDecodes(page, text)
  })

  for (const [version, length, padding] of [[7, 62, 0], [14, 190, 1], [21, 395, 1]]) {
    test(`largest logo over alignment patterns, version ${version}`, async ({ page }) => {
      const text = 'https://example.com/'.padEnd(length, 'abc123')
      await enterText(page, text)
      await addLogo(page)
      await page.getByLabel('Image size').fill('30')
      await page.getByLabel('Image padding').fill(String(padding))
      await expect(page.getByText(`Version ${version}`, { exact: true })).toBeVisible()
      await expect(page.getByText('Level H', { exact: true })).toBeVisible()

      const size = version * 4 + 17
      const { k } = logoBox(size, 30, padding)
      if (version === 14) expect(k).toBe(25)
      const role = roleMap(version)
      let covered = 0
      for (let row = 0; row < size; row++) {
        for (let column = 0; column < size; column++) {
          if (underPlate(size, k, 'square', row, column) && role(row, column) === 'alignment') covered++
        }
      }
      expect(covered).toBeGreaterThan(0)
      await expectDecodes(page, text)
    })
  }

  test('the SVG is self-contained', async ({ page }) => {
    await enterText(page, 'hello')
    await addLogo(page)
    await pick(page, 'Code colour style', 'Linear gradient')
    const svg = (await download(page, 'Download SVG')).data.toString()
    expect(svg).not.toMatch(/<script|foreignObject|<style|\son\w+=|xlink|@import/i)
    const references = [...svg.matchAll(/(?:href|src)="([^"]*)"|url\(([^)]*)\)/g)].map(([, link, url]) => link ?? url)
    expect(references.length).toBeGreaterThan(0)
    for (const reference of references) expect(reference).toMatch(/^(#\w+|data:image\/png;base64,[A-Za-z0-9+/=]+)$/)
    await expect(live(page)).toHaveText(/SVG downloaded|Read correctly/)
    await expect(page.getByText('SVG downloaded.').first()).toBeVisible()
  })
})

test.describe('clipboard and delayed exports', () => {
  // Holds toBlob until released, and records what a clipboard would have received.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const state = {
        hold: false, held: [] as (() => void)[], images: [] as Blob[], writesInClick: [] as boolean[],
        reject: false, holdWrite: false, finishWrite: () => {},
      }
      Object.assign(window, { state })
      const toBlob = HTMLCanvasElement.prototype.toBlob
      HTMLCanvasElement.prototype.toBlob = function (callback, ...rest) {
        toBlob.call(this, (blob) => {
          if (state.hold) state.held.push(() => callback(blob))
          else callback(blob)
        }, ...rest)
      }
      let inClick = false
      window.addEventListener('click', () => { inClick = true }, true)
      window.addEventListener('click', () => { inClick = false })
      window.ClipboardItem = class { constructor(public data: Record<string, Promise<Blob>>) {} } as any
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          async write([item]: any[]) {
            state.writesInClick.push(inClick)
            if (state.reject) throw new DOMException('Denied', 'NotAllowedError')
            let image: Blob
            try {
              image = await item.data['image/png']
            } catch {
              throw new DOMException('Replaced by the browser', 'NotAllowedError')
            }
            state.images.push(image)
            if (state.holdWrite) await new Promise<void>((resolve) => { state.finishWrite = resolve })
          },
        },
      })
    })
    await page.goto('./')
    await enterText(page, 'original')
  })

  const set = (page: Page, change: Record<string, boolean>) => page.evaluate((c) => { Object.assign((window as any).state, c) }, change)
  const held = (page: Page) => page.waitForFunction(() => (window as any).state.held.length === 1)
  const release = (page: Page) => page.evaluate(() => (window as any).state.held.shift()())
  const images = (page: Page) => page.evaluate(() => (window as any).state.images.length)
  const outcome = (page: Page) => page.locator('.export .result')

  test('copies a PNG that decodes, starting the write inside the click', async ({ page }) => {
    await page.getByRole('button', { name: 'Copy PNG' }).click()
    await expect(outcome(page)).toHaveText('PNG copied.')
    const bytes = await page.evaluate(async () =>
      Array.from(new Uint8Array(await (window as any).state.images[0].arrayBuffer())))
    expect((await decodePng(Uint8Array.from(bytes))).map(({ text }) => text)).toEqual(['original'])
    expect(await page.evaluate(() => (window as any).state.writesInClick)).toEqual([true])
  })

  test('a missing or refused clipboard suggests the download', async ({ page }) => {
    const message = "Copying isn't available here. Download the PNG instead."
    await set(page, { reject: true })
    await page.getByRole('button', { name: 'Copy PNG' }).click()
    await expect(outcome(page)).toHaveText(message)
    await enterText(page, 'again')
    await expect(outcome(page)).toHaveCount(0)
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
    await page.getByRole('button', { name: 'Copy PNG' }).click()
    await expect(outcome(page)).toHaveText(message)
  })

  test('a PNG the browser cannot create is reported', async ({ page }) => {
    await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = (callback) => callback(null) })
    for (const name of ['Download PNG', 'Copy PNG']) {
      await page.getByRole('button', { name }).click()
      await expect(outcome(page)).toHaveText("The PNG couldn't be created. Try a smaller size.")
      await enterText(page, name)
    }
  })

  for (const button of ['Download PNG', 'Copy PNG'] as const) {
    for (const [edit, value] of [['another design', 'changed'], ['no content', '']]) {
      test(`${button}: editing to ${edit} cancels it`, async ({ page }) => {
        const downloads: unknown[] = []
        page.on('download', (file) => downloads.push(file))
        await set(page, { hold: true })
        await page.getByRole('button', { name: button }).click()
        await held(page)
        await enterText(page, value)
        await expect(preview(page)).toHaveCount(value ? 1 : 0)
        await release(page)
        await expect(outcome(page)).toHaveText(CANCELLED)
        await expect(live(page)).toHaveText(new RegExp(`${CANCELLED}|Read correctly`))
        await page.waitForTimeout(200)
        expect(downloads).toHaveLength(0)
        expect(await images(page)).toBe(0)
      })
    }

    test(`${button}: an unchanged design is exported once`, async ({ page }) => {
      const downloads: unknown[] = []
      page.on('download', (file) => downloads.push(file))
      await set(page, { hold: true })
      const element = page.getByRole('button', { name: button })
      await element.click()
      await held(page)
      for (const other of exportButtons(page)) await expect(other).toHaveAttribute('aria-disabled', 'true')
      await element.click({ force: true }) // Ignored while the first export runs.
      await release(page)
      await expect(outcome(page)).toHaveText(button === 'Copy PNG' ? 'PNG copied.' : 'PNG downloaded.')
      await page.waitForTimeout(200)
      expect(downloads).toHaveLength(button === 'Copy PNG' ? 0 : 1)
      expect(await images(page)).toBe(button === 'Copy PNG' ? 1 : 0)
      expect(await page.evaluate(() => (window as any).state.held.length)).toBe(0)
    })
  }

  test('a copy that can no longer be withdrawn says it is outdated', async ({ page }) => {
    await set(page, { holdWrite: true })
    await page.getByRole('button', { name: 'Copy PNG' }).click()
    await expect.poll(() => images(page)).toBe(1)
    await enterText(page, 'changed')
    await page.evaluate(() => (window as any).state.finishWrite())
    await expect(outcome(page)).toHaveText('Copied, but the design has changed since. Copy again for the latest version.')
  })
})

test('the real clipboard receives a PNG', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium lets a test grant clipboard access')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('./')
  await enterText(page, 'from the clipboard')
  await page.getByRole('button', { name: 'Copy PNG' }).click()
  await expect(page.locator('.export .result')).toHaveText('PNG copied.')
  const bytes = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read()
    return Array.from(new Uint8Array(await (await item.getType('image/png')).arrayBuffer()))
  })
  expect((await decodePng(Uint8Array.from(bytes))).map(({ text }) => text)).toEqual(['from the clipboard'])
})
