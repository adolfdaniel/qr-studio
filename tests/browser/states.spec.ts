import { expect, test, type Page } from '@playwright/test'
import { enterText, PASS, pick, scan, showAllWarnings, UNAVAILABLE, useWideFont } from './helpers.ts'

const DENIED = "Copying isn't available here. Download the PNG instead."

/** Lets a test hold or break the decoder, and choose how an export ends. Nothing reaches the real clipboard. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const control = { scan: 'run', toBlob: 'run', copy: 'done', held: [] as (() => void)[], finish: () => {} }
    Object.assign(window, { control })
    const RealWorker = window.Worker
    window.Worker = class extends RealWorker {
      postMessage(message: unknown, transfer: any) {
        const send = () => {
          if (control.scan === 'break') this.onerror!(new ErrorEvent('error'))
          else super.postMessage(message, transfer)
        }
        if (control.scan === 'hold') control.held.push(send)
        else send()
      }
    }
    const toBlob = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback, ...rest) {
      if (control.toBlob === 'fail') callback(null)
      else if (control.toBlob === 'hold') control.finish = () => toBlob.call(this, callback, ...rest)
      else toBlob.call(this, callback, ...rest)
    }
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async write([item]: ClipboardItem[]) {
          if (control.copy === 'deny') throw new DOMException('Denied', 'NotAllowedError')
          await item.getType('image/png')
          if (control.copy === 'hold') await new Promise<void>((resolve) => { control.finish = resolve })
        },
      },
    })
  })
  await page.goto('./')
})

const set = (page: Page, change: Record<string, string>) => page.evaluate((c) => { Object.assign((window as any).control, c) }, change)

const releaseScan = (page: Page, mode: 'run' | 'break') => page.evaluate((scan) => {
  const { control } = window as any
  control.scan = scan
  for (const send of control.held.splice(0)) send()
}, mode)

const SIZES = [
  ...[320, 360, 414, 640, 800].map((width) => [width, 100]),
  ...Array.from({ length: 61 }, (_, index) => [960 + index * 8, 100]),
  ...[125, 150, 200].flatMap((text) => [320, ...Array.from({ length: 11 }, (_, index) => 960 + index * 48)].map((width) => [width, text])),
]

/** The height of the scan result, the notes and the export section at each window width and text size. */
async function heights(page: Page, sizes = SIZES) {
  const found: Record<string, number[]> = {}
  for (const [width, text] of sizes) {
    await page.setViewportSize({ width, height: 844 })
    found[`${width}px, text ${text}%`] = await page.evaluate((size) => {
      document.documentElement.style.fontSize = `${size}%`
      return ['.scan', '.notes', '.export'].map((part) => document.querySelector(part)!.getBoundingClientRect().height)
    }, text)
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = '' })
  return found
}

const designs: Record<string, (page: Page) => Promise<unknown>> = {
  passing: async (page) => {
    await enterText(page, 'https://example.com/')
    await expect(scan(page)).toHaveText(PASS)
  },
  'failing, short advice': async (page) => {
    await enterText(page, 'https://e.co/a')
    await page.getByLabel('Code colour', { exact: true }).fill('#fafafa')
    await expect(scan(page)).toHaveText("Our check couldn't read this design. Try more contrast, then test with your phone.")
  },
  'failing, long advice and all warnings': async (page) => {
    await enterText(page, `https://example.com/${'long'.repeat(100)}`)
    await showAllWarnings(page)
    await expect(scan(page)).toHaveText(/more contrast, a smaller logo, simpler shapes or shorter content/)
  },
  'failing, inverted': async (page) => {
    await enterText(page, 'https://e.co/a')
    await page.getByLabel('Code colour', { exact: true }).fill('#ffffff')
    await page.getByLabel('Background colour', { exact: true }).fill('#000000')
    await expect(scan(page)).toHaveClass(/fail/)
  },
}

for (const [name, prepare] of Object.entries(designs)) {
  test(`every scan state has the same height: ${name}`, async ({ page }) => {
    test.setTimeout(90_000)
    await prepare(page)
    const verdict = name === 'passing' ? /pass/ : /fail/
    await set(page, { scan: 'hold' })
    await page.getByLabel('Separate corner colour').check()
    await expect(scan(page)).toHaveText('Checking…')
    const checking = await heights(page)
    await releaseScan(page, 'run')
    await expect(scan(page)).toHaveClass(verdict)
    expect(await heights(page)).toEqual(checking)

    // Back to the same design and forth again, now with a decoder that breaks.
    await set(page, { scan: 'break' })
    await page.getByLabel('Separate corner colour').uncheck()
    await page.getByLabel('Separate corner colour').check()
    await expect(scan(page)).toHaveText(UNAVAILABLE)
    expect(await heights(page)).toEqual(checking)
  })
}

test('every export outcome has the same height', async ({ page }) => {
  test.setTimeout(120_000)
  await designs.passing(page)
  await pick(page, 'PNG size', '512 px')
  const result = page.locator('.export .result')
  const copy = page.getByRole('button', { name: 'Copy PNG' })
  // Counts as a change, but leaves the design as it was so the heights can be compared.
  const editAndUndo = async () => {
    await page.getByLabel('Separate corner colour').check()
    await page.getByLabel('Separate corner colour').uncheck()
  }
  const none = await heights(page)

  const outcomes: [string, () => Promise<unknown>][] = [
    ['PNG copied.', () => copy.click()],
    ['PNG downloaded.', () => page.getByRole('button', { name: 'Download PNG' }).click()],
    ['SVG downloaded.', () => page.getByRole('button', { name: 'Download SVG' }).click()],
    [DENIED, async () => {
      await set(page, { copy: 'deny' })
      await copy.click()
    }],
    ["The PNG couldn't be created. Try a smaller size.", async () => {
      await set(page, { copy: 'done', toBlob: 'fail' })
      await copy.click()
    }],
    ['Export cancelled because the design changed.', async () => {
      await set(page, { toBlob: 'hold' })
      await copy.click()
      await expect(page.locator('.export')).toContainText('Preparing…')
      expect(await heights(page), 'Preparing…').toEqual(none)
      await editAndUndo()
      await page.evaluate(() => (window as any).control.finish())
    }],
    ['Copied, but the design has changed since. Copy again for the latest version.', async () => {
      await set(page, { toBlob: 'run', copy: 'hold' })
      await page.evaluate(() => { (window as any).control.finish = null })
      await copy.click()
      await page.waitForFunction(() => (window as any).control.finish)
      await editAndUndo()
      await page.evaluate(() => (window as any).control.finish())
    }],
  ]
  for (const [message, act] of outcomes) {
    await act()
    await expect(result).toHaveText(message)
    expect(await heights(page), message).toEqual(none)
  }
})

test('nudging a slider on a failing design does not move the export controls', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1064, height: 844 })
  await designs['failing, short advice'](page)
  const moved: string[] = []
  for (const height of [844, ...Array.from({ length: 16 }, (_, index) => 720 + index * 16)]) {
    await page.setViewportSize({ width: 1064, height })
    const slider = page.getByLabel('Quiet zone')
    await slider.fill('4')
    await slider.focus()
    await expect(scan(page)).toHaveClass(/fail/)
    await page.evaluate(() => {
      const tops: number[] = []
      Object.assign(window, { tops })
      const sample = () => {
        tops.push(document.querySelector('.export .primary')!.getBoundingClientRect().top)
        if ((window as any).tops === tops) requestAnimationFrame(sample)
      }
      sample()
    })
    await page.keyboard.press('ArrowRight')
    await expect(slider).toHaveValue('5')
    await expect(scan(page)).toHaveClass(/fail/)
    const distance = await page.evaluate(async () => {
      const { tops } = window as any
      for (let frame = 0; frame < 5; frame++) await new Promise((resolve) => requestAnimationFrame(resolve))
      Object.assign(window, { tops: null })
      return Math.max(...tops) - Math.min(...tops)
    })
    if (distance > 3) moved.push(`${Math.round(distance)}px at ${height}`)
  }
  expect(moved).toEqual([])
})

/** Clicks a button at every scroll position where it is fully visible, and lists what went wrong. */
const clickEverywhere = (page: Page, name: string) => page.evaluate(async (name) => {
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
  const button = [...document.querySelectorAll<HTMLElement>('.export button')].find(({ textContent }) => textContent === name)!
  const clear = (element: Element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect()
    if (top < 0 || bottom > innerHeight || left < 0 || right > innerWidth) return false
    return [0.02, 0.25, 0.5, 0.75, 0.98].every((x) => [0.05, 0.5, 0.95].every((y) => {
      const hit = document.elementFromPoint(left + (right - left) * x, top + (bottom - top) * y)
      return element.contains(hit)
    }))
  }
  const positions: number[] = []
  for (let top = 0; top <= document.documentElement.scrollHeight - innerHeight; top += 20) {
    scrollTo(0, top)
    await frame()
    if (clear(button)) positions.push(top)
  }
  const problems: string[] = []
  for (const top of positions) {
    scrollTo(0, top)
    await frame()
    await frame()
    const before = button.getBoundingClientRect().top
    button.focus({ preventScroll: true })
    button.click()
    do await frame()
    while (!document.querySelector('.export .result'))
    await frame()
    if (!clear(document.querySelector('.export .result')!)) problems.push(`message hidden at ${top}`)
    if (!clear(button)) problems.push(`button covered at ${top}`)
    if (Math.abs(button.getBoundingClientRect().top - before) > 1) problems.push(`controls moved at ${top}`)
  }
  return { count: positions.length, problems }
}, name)

for (const [width, height, text, font] of [
  [1280, 720, 100], [1366, 768, 100], [1440, 900, 100], [1280, 720, 200], [1280, 720, 200, ', wide font'], [1280, 640, 100], [320, 640, 100],
] as [number, number, number, string?][]) {
  for (const design of ['transparent', 'all warnings']) {
    test(`export messages are visible wherever a button is clicked at ${width}×${height}, text ${text}%, ${design}${font ?? ''}`, async ({ page }) => {
      test.setTimeout(90_000)
      await page.setViewportSize({ width, height })
      if (font) await useWideFont(page)
      await enterText(page, 'https://example.com/')
      if (design === 'transparent') await page.getByLabel('Transparent background').check()
      else await showAllWarnings(page)
      await pick(page, 'PNG size', '512 px')
      await expect(page.locator('.scan:not(.checking)')).toBeVisible()
      await page.evaluate((size) => { document.documentElement.style.fontSize = `${size}%` }, text)
      await set(page, { copy: 'deny' })
      const names = width === 1280 && height === 720 ? ['Copy PNG', 'Download PNG', 'Download SVG'] : ['Copy PNG']
      for (const name of names) {
        const { count, problems } = await clickEverywhere(page, name)
        expect(count, name).toBeGreaterThan(4)
        expect(problems, name).toEqual([])
        await page.getByLabel('Separate corner colour').click() // Clears the message.
        await expect(page.locator('.scan:not(.checking)')).toBeVisible()
      }
      await expect(page.locator('.export .result')).toHaveCount(0)
    })
  }
}

for (const [width, height, text, font] of [
  [320, 640, 100], [320, 640, 150], [320, 640, 175], [320, 640, 200], [320, 640, 200, ', wide font'], [390, 664, 200], [320, 400, 200],
] as [number, number, number, string?][]) {
  // Where enlarged text leaves too little room, a click may scroll the page to show the message.
  // The tests above check that nothing moves in larger windows or at normal text size.
  // Not covered: at 1280×720 with text at 200%, Download PNG can't be scrolled fully clear after Copy PNG.
  test(`every export control stays usable while a message shows at ${width}×${height}, text ${text}%${font ?? ''}`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.setViewportSize({ width, height })
    if (font) await useWideFont(page)
    await designs.passing(page)
    await page.evaluate((size) => { document.documentElement.style.fontSize = `${size}%` }, text)
    await set(page, { copy: 'deny' })
    for (const [name, message] of [['Copy PNG', DENIED], ['Download PNG', 'PNG downloaded.'], ['Download SVG', 'SVG downloaded.']]) {
      const found = await page.evaluate(async (name) => {
        const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
        const clear = (element: Element) => {
          const { left, top, right, bottom } = element.getBoundingClientRect()
          if (top < 0 || bottom > innerHeight) return false
          return [0.02, 0.5, 0.98].every((x) => [0.02, 0.25, 0.5, 0.75, 0.98].every((y) =>
            element.contains(document.elementFromPoint(left + (right - left) * x, top + (bottom - top) * y))))
        }
        const button = [...document.querySelectorAll<HTMLElement>('.export button')].find(({ textContent }) => textContent === name)!
        const problems: string[] = []
        // The button just inside the bottom edge, in the middle, and as high as it can be seen.
        const box = button.getBoundingClientRect()
        const lowest = scrollY + box.bottom - innerHeight + 2
        let highest = lowest
        for (let top = lowest; top < lowest + innerHeight; top += 4) {
          scrollTo(0, top)
          await frame()
          if (clear(button)) highest = top
        }
        for (const top of [lowest, (lowest + highest) / 2, highest]) {
          scrollTo(0, top)
          await frame()
          button.focus({ preventScroll: true })
          button.click()
          do await frame()
          while (!document.querySelector('.export .result'))
          await frame()
          if (!clear(document.querySelector('.export .result')!)) problems.push(`message hidden after a click at ${Math.round(top - lowest)}`)
          if (document.activeElement !== button) problems.push('focus moved')
          // At 400px high, the enlarged buttons and message are taller than the window.
          if (innerHeight > 400 && !clear(button)) problems.push(`button covered after a click at ${Math.round(top - lowest)}`)
          for (const control of document.querySelectorAll('.export label, .export button')) {
            // From just inside the bottom edge to the top edge.
            const { top, bottom } = control.getBoundingClientRect()
            const end = scrollY + top
            let next = scrollY + bottom - innerHeight
            let reached = false
            while (!reached && next <= end) {
              scrollTo(0, next)
              await frame()
              reached = clear(control)
              next += 4
            }
            if (!reached) problems.push(`${control.textContent} cannot be reached`)
          }
        }
        return problems
      }, name)
      expect(found, name).toEqual([])
      await expect(page.locator('.export .result')).toHaveText(message)
    }
    // A real click, which only succeeds where nothing covers the button.
    await page.getByRole('button', { name: 'Copy PNG' }).click()
    await expect(page.locator('.export .result')).toHaveText(DENIED)
    await page.getByRole('button', { name: 'Download PNG' }).click()
    await expect(page.locator('.export .result')).toHaveText('PNG downloaded.')
  })
}

for (const [width, height] of [[1280, 720], [1440, 900], [1440, 1200]]) {
  test(`moving focus back to PNG size keeps it clear of the preview at ${width}×${height}, text 200%`, async ({ page, browserName }) => {
    await page.setViewportSize({ width, height })
    await designs.passing(page)
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
    await expect(page.locator('.proof')).not.toHaveClass(/fits/)
    const size = page.getByRole('group', { name: 'PNG size' }).getByLabel('1024 px')
    const covered: string[] = []
    for (let below = 0; below <= 160; below += 8) {
      await page.getByRole('button', { name: 'Download PNG' }).focus()
      // The option starts partly or fully behind the preview.
      await size.evaluate((option, below) => {
        scrollBy(0, option.getBoundingClientRect().top - document.querySelector('.sheet')!.getBoundingClientRect().bottom + below)
      }, below)
      // Safari only tabs to options while Option is held.
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab')
      await expect(size).toBeFocused()
      const hidden = await size.evaluate(async (option) => {
        for (let count = 0; count < 3; count++) await new Promise((resolve) => requestAnimationFrame(resolve))
        return document.querySelector('.sheet')!.getBoundingClientRect().bottom - option.getBoundingClientRect().top
      })
      if (hidden > 0) covered.push(`${Math.round(hidden)}px, starting ${below}px behind`)
    }
    expect(covered).toEqual([])
  })
}
