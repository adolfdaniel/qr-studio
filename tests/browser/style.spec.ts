import { expect, test, type Page } from '@playwright/test'
import { addLogo, download, enterText, makePng, pick, pixels, pngUrl, preview, svgUrl } from './helpers.ts'

const SIDE = 512

test('every control changes the preview, SVG and PNG in the same way', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  await enterText(page, 'https://example.com/a/longer/path')
  await pick(page, 'PNG size', '512 px')

  const range = (name: string, value: number) => page.getByLabel(name).fill(String(value))
  const colour = (name: string, value: string) => page.getByLabel(name, { exact: true }).fill(value)
  const steps: [string, (page: Page) => Promise<unknown>][] = [
    ['initial', async () => {}],
    ...['Rounded', 'Dots', 'Connected', 'Bars'].map((shape): [string, () => Promise<unknown>] => [`dots ${shape}`, () => pick(page, 'Dots', shape)]),
    ...['Rounded', 'Circle'].map((shape): [string, () => Promise<unknown>] => [`frame ${shape}`, () => pick(page, 'Corner frame', shape)]),
    ...['Rounded', 'Circle'].map((shape): [string, () => Promise<unknown>] => [`centre ${shape}`, () => pick(page, 'Corner centre', shape)]),
    ['colour', () => colour('Code colour', '#104080')],
    ['linear', () => pick(page, 'Code colour style', 'Linear gradient')],
    ['start', () => colour('Start colour', '#800040')],
    ['end', () => colour('End colour', '#004080')],
    ['angle', () => range('Gradient angle', 120)],
    ['radial', () => pick(page, 'Code colour style', 'Radial gradient')],
    ['inner', () => colour('Inner colour', '#006020')],
    ['outer', () => colour('Outer colour', '#602000')],
    ['corner on', () => page.getByLabel('Separate corner colour').check()],
    ['corner colour', () => colour('Corner colour', '#300060')],
    ['background', () => colour('Background colour', '#ffeecc')],
    ['transparent', () => page.getByLabel('Transparent background').check()],
    ['quiet zone', () => range('Quiet zone', 6)],
    ...['L, low', 'Q, high', 'H, highest'].map((level): [string, () => Promise<unknown>] => [level, () => pick(page, 'Error correction', level)]),
    ['logo', () => addLogo(page, makePng(120, 80))],
    ['logo size', () => range('Image size', 28)],
    ['logo padding', () => range('Image padding', 0)],
    ['logo rounded', () => pick(page, 'Image shape', 'Rounded')],
    ['logo circle', () => pick(page, 'Image shape', 'Circle')],
    ['plate colour', () => colour('Image background colour', '#ffff00')],
    ['plate off', () => page.getByLabel('Background behind image').uncheck()],
  ]

  let previous: { svg: string; shown: number[]; png: number[] } | null = null
  for (const [name, act] of steps) {
    await act(page)
    const svg = (await download(page, 'Download SVG')).data
    const png = (await download(page, 'Download PNG')).data
    const shown = await pixels(page, (await preview(page).getAttribute('src'))!, SIDE)
    const fromSvg = await pixels(page, svgUrl(svg), SIDE)
    const fromPng = await pixels(page, pngUrl(png), SIDE)

    expect(Buffer.from(shown).equals(Buffer.from(fromSvg)), `${name}: preview matches SVG`).toBe(true)
    const difference = fromPng.reduce((sum, value, index) => sum + Math.abs(value - fromSvg[index]), 0) / fromPng.length
    expect(difference, `${name}: PNG matches SVG`).toBeLessThan(1)

    if (previous) {
      expect(svg.toString() !== previous.svg, `${name}: SVG changed`).toBe(true)
      expect(Buffer.from(shown).equals(Buffer.from(previous.shown)), `${name}: preview changed`).toBe(false)
      expect(Buffer.from(fromPng).equals(Buffer.from(previous.png)), `${name}: PNG changed`).toBe(false)
    }
    previous = { svg: svg.toString(), shown, png: fromPng }
  }
})

test('PNG size sets the pixel size', async ({ page }) => {
  await page.goto('./')
  await enterText(page, 'hello')
  for (const size of [512, 1024, 2048, 4096]) {
    await pick(page, 'PNG size', `${size} px`)
    const { data } = await download(page, 'Download PNG')
    expect([data.readUInt32BE(16), data.readUInt32BE(20)]).toEqual([size, size])
  }
})

test('a PNG too small for a dense code is flagged', async ({ page }) => {
  await page.goto('./')
  await enterText(page, 'x'.repeat(1500))
  const note = page.getByText('This size leaves under 4 pixels per module.')
  await pick(page, 'PNG size', '512 px')
  await expect(note).toBeVisible()
  await pick(page, 'PNG size', '2048 px')
  await expect(note).toHaveCount(0)
})

test('a level chosen by hand is not changed by adding or removing an image', async ({ page }) => {
  await page.goto('./')
  await enterText(page, 'hello')
  const level = (name: string) => page.getByRole('group', { name: 'Error correction' }).getByLabel(name)
  await addLogo(page)
  await expect(level('H, highest')).toBeChecked()
  await page.getByRole('button', { name: 'Remove image' }).click()
  await expect(level('M, medium')).toBeChecked()
  await pick(page, 'Error correction', 'Q, high')
  await addLogo(page)
  await expect(level('Q, high')).toBeChecked()
})
