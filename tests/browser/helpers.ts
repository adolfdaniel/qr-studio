import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { crc32, deflateSync } from 'node:zlib'
import { expect, test, type Browser, type Page } from '@playwright/test'

export const PASS = "Read correctly by this browser's built-in check. Test with your own phone before printing."
export const FAIL_CONTRAST = "Our check couldn't read this design. Try more contrast, then test with your phone."
export const UNAVAILABLE = "The check couldn't run. This design is untested."

export const preview = (page: Page) => page.getByAltText('Preview of your QR code')
export const scan = (page: Page) => page.locator('.scan')
/** What a screen reader is told about the code, and about exports and images. */
export const codeStatus = (page: Page) => page.getByRole('status', { name: 'Code status' })
export const actionStatus = (page: Page) => page.getByRole('status', { name: 'Action status' })
export const exportButtons = (page: Page) =>
  ['Download PNG', 'Download SVG', 'Copy PNG'].map((name) => page.getByRole('button', { name }))

/** Stands in for the wide default fonts of some systems, such as DejaVu Sans on Linux. Every system has a wide monospace font.
    Naming it twice stops browsers from making it smaller. */
export const useWideFont = (page: Page) =>
  page.evaluate(() => document.documentElement.style.setProperty('--sans', 'monospace, monospace'))

export async function enterText(page: Page, text: string) {
  await page.getByLabel('Web address or text').fill(text)
}

export const pick = (page: Page, group: string, option: string) =>
  page.getByRole('group', { name: group, exact: true }).getByLabel(option, { exact: true }).check()

export async function download(page: Page, button: 'Download PNG' | 'Download SVG') {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()])
  return { name: file.suggestedFilename(), data: await readFile(await file.path()) }
}

/** Opens an exported SVG on its own, with no network, and takes a picture of it. */
export async function screenshotSvg(browser: Browser, svg: Buffer) {
  const side = Number(/ width="(\d+)"/.exec(svg.toString())![1])
  const path = test.info().outputPath(`export-${Math.random()}.svg`)
  await (await import('node:fs/promises')).writeFile(path, svg)
  const context = await browser.newContext({ offline: true, viewport: { width: side, height: side } })
  try {
    const page = await context.newPage()
    await page.goto(pathToFileURL(path).href)
    return await page.screenshot()
  } finally {
    await context.close()
  }
}

/** A solid PNG. `declared` lets a test claim dimensions the file does not contain. */
export function makePng(width: number, height: number, [red, green, blue] = [0, 170, 90], declared = { width, height }) {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const sum = Buffer.alloc(4)
    sum.writeUInt32BE(crc32(body))
    return Buffer.concat([length, body, sum])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(declared.width, 0)
  header.writeUInt32BE(declared.height, 4)
  header.set([8, 2, 0, 0, 0], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, Buffer.from([red, green, blue]))])
  const pixels = Buffer.concat(Array.from({ length: height }, () => row))
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0)),
  ])
}

export async function chooseLogo(page: Page, buffer: Buffer, name = 'logo.png', mimeType = 'image/png') {
  await page.locator('input[type=file]').setInputFiles({ name, mimeType, buffer })
}

export async function addLogo(page: Page, buffer = makePng(120, 120)) {
  await chooseLogo(page, buffer)
  await expect(page.getByText('Replace image')).toBeVisible()
}

/** Stands in for the clipboard, so a test cannot replace what the user copied. */
export const stubClipboard = (page: Page) => page.addInitScript(() => {
  Object.defineProperty(navigator, 'clipboard', {
    value: { write: async ([item]: ClipboardItem[]) => { await item.getType('image/png') } },
  })
})

/** The most warnings a design can have at once: "inverted" needs a background and "transparent" needs none. */
export async function showAllWarnings(page: Page) {
  await addLogo(page)
  await page.getByLabel('Image size').fill('30')
  await page.getByLabel('Image padding').fill('2')
  await pick(page, 'Dots', 'Dots')
  await pick(page, 'Error correction', 'L, low')
  await page.getByLabel('Transparent background').check()
  await page.getByLabel('Quiet zone').fill('0')
  await page.getByLabel('Code colour', { exact: true }).fill('#fafafa')
  await expect(page.locator('.scan.fail')).toBeVisible()
  await expect(page.locator('.warnings li')).toHaveCount(4)
}

/** Draws an image in the page and returns its RGBA pixels. They travel as text, because long lists of numbers are very slow. */
export async function pixels(page: Page, source: string, side: number) {
  const data = await page.evaluate(async ([source, side]) => {
    const image = new Image()
    image.src = source
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = side
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0, side, side)
    const bytes = context.getImageData(0, 0, side, side).data
    let text = ''
    for (let start = 0; start < bytes.length; start += 8192) text += String.fromCharCode(...bytes.subarray(start, start + 8192))
    return btoa(text)
  }, [source, side] as const)
  return Array.from(Buffer.from(data, 'base64'))
}

export const svgUrl = (svg: Buffer) => `data:image/svg+xml;base64,${svg.toString('base64')}`
export const pngUrl = (png: Buffer) => `data:image/png;base64,${png.toString('base64')}`

export function colourAt(data: number[], side: number, x: number, y: number) {
  const start = (Math.round(y) * side + Math.round(x)) * 4
  return data.slice(start, start + 4)
}

export const expectFitsWidth = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
