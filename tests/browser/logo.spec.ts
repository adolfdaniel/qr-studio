import { chromium, expect, test } from '@playwright/test'
import {
  actionStatus, addLogo, chooseLogo, colourAt, download, enterText, makePng, PASS, pixels, pngUrl, preview, scan, svgUrl,
} from './helpers.ts'

const SIDE = 1024
const svgFile = (body: string, attributes = 'viewBox="0 0 100 100"') =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" ${attributes}>${body}</svg>`)

test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await enterText(page, 'https://example.com')
})

test('a wide image is centred with its proportions in the preview, SVG and PNG, and can be removed', async ({ page }) => {
  await addLogo(page, makePng(300, 100, [255, 0, 255]))
  await expect(scan(page)).toHaveText(PASS)
  const sources = {
    preview: (await preview(page).getAttribute('src'))!,
    svg: svgUrl((await download(page, 'Download SVG')).data),
    png: pngUrl((await download(page, 'Download PNG')).data),
  }
  for (const [name, source] of Object.entries(sources)) {
    const data = await pixels(page, source, SIDE)
    let [left, top, right, bottom] = [SIDE, SIDE, 0, 0]
    for (let y = 0; y < SIDE; y++) {
      for (let x = 0; x < SIDE; x++) {
        const [red, green, blue] = colourAt(data, SIDE, x, y)
        if (red < 200 || green > 60 || blue < 200) continue
        left = Math.min(left, x)
        right = Math.max(right, x + 1)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y + 1)
      }
    }
    expect(Math.abs((left + right) / 2 - SIDE / 2), `${name} centred across`).toBeLessThanOrEqual(1)
    expect(Math.abs((top + bottom) / 2 - SIDE / 2), `${name} centred down`).toBeLessThanOrEqual(1)
    expect((right - left) / (bottom - top), `${name} proportions`).toBeCloseTo(3, 0)
    expect(right - left, `${name} size`).toBeGreaterThan(100)
  }

  await page.getByRole('button', { name: 'Remove image' }).click()
  await expect(actionStatus(page)).toHaveText('Centre image removed.')
  await expect(page.getByLabel(/Choose or drop an image/)).toBeFocused()
  expect((await download(page, 'Download SVG')).data.toString()).not.toContain('<image')
})

test('files can be dropped, and a missed drop does not leave the page', async ({ page }) => {
  const png = makePng(50, 50).toString('base64')
  const transfer = await page.evaluateHandle((base64) => {
    const data = new DataTransfer()
    data.items.add(new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], 'logo.png', { type: 'image/png' }))
    return data
  }, png)
  await page.locator('.dropzone').dispatchEvent('drop', { dataTransfer: transfer })
  await expect(page.getByText('Replace image')).toBeVisible()
  expect(await page.evaluate((data) => document.body.dispatchEvent(
    new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true })), transfer)).toBe(false)
})

test('unsupported, damaged and huge files are explained, and the current image stays', async ({ page }) => {
  await addLogo(page)
  const before = (await download(page, 'Download SVG')).data.toString()
  const cases: [name: string, file: Buffer, message: string | RegExp][] = [
    ['text.png', Buffer.from('not an image'), 'Choose a PNG, JPEG, WebP or SVG image.'],
    ['a.gif', Buffer.from('GIF89a\x01\x00\x01\x00', 'latin1'), 'Choose a PNG, JPEG, WebP or SVG image.'],
    ['empty.png', Buffer.alloc(0), 'Choose a PNG, JPEG, WebP or SVG image.'],
    ['corrupt.png', makePng(50, 50).subarray(0, 30), "This image couldn't be read. It may be damaged. Try another file."],
    ['big.png', Buffer.concat([makePng(5, 5), Buffer.alloc(5 * 1024 * 1024)]), 'This file is over 5 MB. Choose a smaller image.'],
    ['wide.png', makePng(8193, 1), /8193 × 1 pixels/],
    ['many.png', makePng(6400, 6400), /6400 × 6400 pixels/],
    ['broken.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><g>'), "This image couldn't be read. It may be damaged. Try another file."],
    ['page.html', Buffer.from('<html><body><svg></svg></body></html>'), "This image couldn't be read. It may be damaged. Try another file."],
    ['nosize.svg', svgFile('', ''), 'This SVG has no size. Add a viewBox, or use a PNG instead.'],
    ['entity.svg', Buffer.from('<!DOCTYPE svg [<!ENTITY a "b">]><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1">&a;</svg>'), /entities aren't supported/],
    ['big.svg', svgFile(`<!--${'x'.repeat(1024 * 1024)}-->`), 'This SVG is over 1 MB. Simplify it, or use a PNG instead.'],
  ]
  for (const [name, file, message] of cases) {
    await chooseLogo(page, file, name)
    await expect(page.locator('#logo-error'), name).toHaveText(message)
  }
  await expect(page.getByLabel(/Replace image/)).toHaveAccessibleDescription(/over 1 MB/)
  expect((await download(page, 'Download SVG')).data.toString()).toBe(before)
})

test.describe('damaged photos', () => {
  const DAMAGED = "This image couldn't be read. It may be damaged. Try another file."
  const photos: Record<string, Buffer> = {}

  // Always made in Chromium, because WebKit cannot write WebP.
  test.beforeAll(async () => {
    const browser = await chromium.launch()
    const page = await browser.newPage()
    for (const [type, side] of [['png', 640], ['jpeg', 640], ['webp', 640], ['jpeg', 96]] as const) {
      const base64 = await page.evaluate(([type, side]) => {
        const canvas = document.createElement('canvas')
        canvas.width = side
        canvas.height = side * 0.75
        const context = canvas.getContext('2d')!
        for (let i = 0; i < 400; i++) {
          context.fillStyle = `hsl(${i * 37} 80% ${30 + (i % 50)}%)`
          context.fillRect((i * 97) % side, (i * 61) % side, 60, 45)
        }
        return canvas.toDataURL(`image/${type}`, 0.9).split(',')[1]
      }, [type, side] as const)
      photos[side === 96 ? 'thumbnail' : type] = Buffer.from(base64, 'base64')
    }
    await browser.close()

    // Cameras store a small complete JPEG inside the metadata of the large one.
    const metadata = Buffer.concat([Buffer.from('\xff\xe1\0\0Exif\0\0', 'latin1'), photos.thumbnail])
    metadata.writeUInt16BE(metadata.length - 2, 2)
    photos.camera = Buffer.concat([photos.jpeg.subarray(0, 2), metadata, photos.jpeg.subarray(2)])
  })

  for (const type of ['png', 'jpeg', 'webp', 'camera']) {
    test(`${type}: whole files are accepted, cut-off ones keep the current image`, async ({ page }) => {
      const photo = photos[type]
      expect(photo.length).toBeGreaterThan(5000)
      const current = page.locator('.dropzone img')
      await chooseLogo(page, photo)
      await expect(current).toBeVisible()
      await expect(page.locator('#logo-error')).toHaveCount(0)
      const before = (await current.getAttribute('src'))!

      for (const share of [0.05, 0.3, 0.6, 0.99]) {
        await chooseLogo(page, photo.subarray(0, photo.length * share))
        await expect(page.locator('#logo-error'), `${share}`).toHaveText(DAMAGED)
        await expect(current).toHaveAttribute('src', before)
        await chooseLogo(page, makePng(5, 5)) // Clears the message, so the next one is new.
        await expect(page.locator('#logo-error')).toHaveCount(0)
        await chooseLogo(page, photo)
        await expect(current).toHaveAttribute('src', before)
      }

      await chooseLogo(page, Buffer.concat([photo, Buffer.from('extra bytes at the end')]))
      await expect(actionStatus(page)).toHaveText('Centre image added.')
      await expect(page.locator('#logo-error')).toHaveCount(0)
    })
  }

  test('png: flipped bytes are noticed', async ({ page }) => {
    for (const share of [0.3, 0.6, 0.9]) {
      const damaged = Buffer.from(photos.png)
      damaged[Math.floor(damaged.length * share)] ^= 0xff
      await page.reload()
      await chooseLogo(page, damaged)
      await expect(page.locator('#logo-error'), `${share}`).toHaveText(DAMAGED)
      await expect(page.locator('.dropzone img')).toHaveCount(0)
    }
  })
})

test('an SVG with embedded HTML is refused with the reason', async ({ page }) => {
  await addLogo(page)
  const before = await page.locator('.dropzone img').getAttribute('src')
  await chooseLogo(page, svgFile('<foreignObject width="50" height="50"><p xmlns="http://www.w3.org/1999/xhtml">Hi</p></foreignObject>'), 'html.svg')
  await expect(page.locator('#logo-error')).toHaveText(
    "SVG files with embedded HTML (foreignObject) aren't supported. Export it again as a plain SVG, or use a PNG.")
  await expect(page.locator('.dropzone img')).toHaveAttribute('src', before!)
  await chooseLogo(page, svgFile('<!-- foreignObject --><rect width="100" height="100"/>'), 'plain.svg')
  await expect(page.locator('#logo-error')).toHaveCount(0)
})

test('type comes from the content, not the file name', async ({ page }) => {
  await chooseLogo(page, svgFile('<rect width="100" height="100" fill="#f0f"/>'), 'photo.jpg', 'image/jpeg')
  await expect(page.getByText('Replace image')).toBeVisible()
})

test('an uploaded SVG cannot run scripts or load anything, and none of it reaches the export', async ({ page, context }) => {
  const requests: string[] = []
  await context.route(/evil\.example/, (route) => {
    requests.push(route.request().url())
    return route.abort()
  })
  let alerted = false
  page.on('dialog', (dialog) => { alerted = true; return dialog.dismiss() })
  await chooseLogo(page, svgFile(`
    <script>window.top.pwned = 1; alert(1)</script>
    <style>@import url("https://evil.example/style.css"); .a { fill: #f0f; background: url(https://evil.example/bg.png) }</style>
    <rect class="a" width="100" height="100" onload="window.top.pwned = 1" onclick="alert(1)"/>
    <image href="https://evil.example/pixel.png" width="10" height="10"/>
    <use href="https://evil.example/sprite.svg#a"/>
    <a href="javascript:alert(1)"><text y="50">hi</text></a>
  `), 'evil.svg', 'image/svg+xml')
  await expect(page.getByText('Replace image')).toBeVisible()
  await expect(scan(page)).toHaveText(PASS)
  const svg = (await download(page, 'Download SVG')).data.toString()
  expect(svg).not.toMatch(/script|evil|foreignObject|javascript|onload|onclick|<style|<use/i)
  expect(await page.evaluate(() => 'pwned' in window)).toBe(false)
  expect(alerted).toBe(false)
  expect(requests).toEqual([])
})

test('styles inside an uploaded SVG keep their colours', async ({ page }) => {
  await chooseLogo(page, svgFile('<style>.a{fill:#ff00ff}</style><rect class="a" width="50" height="100"/><rect x="50" width="50" height="100" style="fill:#00ffff"/>'), 'styled.svg')
  await expect(page.getByText('Replace image')).toBeVisible()
  const data = await pixels(page, svgUrl((await download(page, 'Download SVG')).data), SIDE)
  expect(colourAt(data, SIDE, SIDE / 2 - 20, SIDE / 2)).toEqual([255, 0, 255, 255])
  expect(colourAt(data, SIDE, SIDE / 2 + 20, SIDE / 2)).toEqual([0, 255, 255, 255])
})

test('an SVG with only width and height is scaled, not cropped', async ({ page }) => {
  await chooseLogo(page, svgFile('<rect width="20" height="20" fill="#ff00ff"/>', 'width="20px" height="20"'), 'small.svg')
  await expect(page.getByText('Replace image')).toBeVisible()
  const data = await pixels(page, await page.locator('.dropzone img').getAttribute('src') as string, 100)
  expect(colourAt(data, 100, 95, 95)).toEqual([255, 0, 255, 255])
})

test('a slow upload cannot replace a newer one or undo a removal', async ({ page }) => {
  await page.evaluate(() => {
    const real = File.prototype.arrayBuffer
    const held: (() => void)[] = []
    File.prototype.arrayBuffer = async function () {
      if (this.name.startsWith('slow')) await new Promise<void>((resolve) => held.push(resolve))
      return real.call(this)
    }
    Object.assign(window, { held })
  })
  const release = () => page.evaluate(() => (window as any).held.shift()())
  const current = () => page.locator('.dropzone img').getAttribute('src')

  await chooseLogo(page, makePng(10, 10), 'slow.png')
  await addLogo(page, makePng(20, 20, [255, 0, 0]))
  const newer = await current()
  await release()
  await page.waitForTimeout(200)
  expect(await current()).toBe(newer)

  await chooseLogo(page, makePng(10, 10), 'slow.png')
  await page.getByRole('button', { name: 'Remove image' }).click()
  await release()
  await page.waitForTimeout(200)
  await expect(page.locator('.dropzone img')).toHaveCount(0)
})
