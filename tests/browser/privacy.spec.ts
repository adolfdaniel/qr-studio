import { expect, test } from '@playwright/test'
import { addLogo, download, enterText, PASS, pick, scan, stubClipboard } from './helpers.ts'

test('a full session talks only to its own site and stores nothing', async ({ page, context, baseURL }) => {
  const requests: string[] = []
  const failures: string[] = []
  const problems: string[] = []
  context.on('request', (request) => requests.push(request.url()))
  context.on('response', (response) => { if (response.status() >= 400) failures.push(response.url()) })
  context.on('requestfailed', (request) => failures.push(request.url()))
  page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) problems.push(message.text()) })
  page.on('pageerror', (error) => problems.push(error.message))

  await stubClipboard(page)
  await page.goto('./')
  await pick(page, 'What should the code do?', 'Contact')
  await page.getByLabel('First name').fill('Private Person')
  await expect(scan(page)).toHaveText(PASS)
  await addLogo(page)
  await pick(page, 'Dots', 'Dots')
  await expect(scan(page)).toHaveText(PASS)
  await download(page, 'Download PNG')
  await download(page, 'Download SVG')
  await page.getByRole('button', { name: 'Copy PNG' }).click()
  await expect(page.locator('.export .result')).toHaveText('PNG copied.')

  const remote = requests.filter((url) => /^(https?|wss?):/.test(url))
  expect(remote.filter((url) => !url.startsWith(baseURL!))).toEqual([])
  expect(remote.some((url) => url.includes('decode.worker'))).toBe(true)
  expect(failures).toEqual([])
  expect(problems).toEqual([])

  expect(page.url()).toBe(baseURL)
  expect(await context.cookies()).toEqual([])
  expect(await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    databases: (await indexedDB.databases()).length,
    caches: (await caches.keys()).length,
    workers: (await navigator.serviceWorker.getRegistrations()).length,
    history: history.length,
  }))).toEqual({ local: 0, session: 0, databases: 0, caches: 0, workers: 0, history: expect.any(Number) })

  await page.reload()
  await pick(page, 'What should the code do?', 'Contact')
  await expect(page.getByLabel('First name')).toHaveValue('')
})

test('the policy blocks third-party requests, inline scripts and forms', async ({ page }) => {
  const escaped: string[] = []
  await page.context().route(/third-party\.example/, (route) => {
    escaped.push(route.request().url())
    return route.abort()
  })
  await page.goto('./')
  const blocked = await page.evaluate(async () => {
    const directives: string[] = []
    document.addEventListener('securitypolicyviolation', (event) => directives.push(event.effectiveDirective))
    await fetch('https://third-party.example/collect').catch(() => {})
    navigator.sendBeacon('https://third-party.example/beacon')
    const add = (tag: string, properties: object) => document.body.append(Object.assign(document.createElement(tag), properties))
    add('img', { src: 'https://third-party.example/pixel.png' })
    add('script', { src: 'https://third-party.example/script.js' })
    add('script', { textContent: 'window.inlineRan = true' })
    add('link', { rel: 'stylesheet', href: 'https://third-party.example/font.css' })
    add('iframe', { src: 'https://third-party.example/frame' })
    await new Promise((resolve) => setTimeout(resolve, 500))
    return { directives: [...new Set(directives)].sort(), inlineRan: 'inlineRan' in window }
  })
  expect(blocked.inlineRan).toBe(false)
  expect(blocked.directives).toEqual(['connect-src', 'frame-src', 'img-src', 'script-src-elem', 'style-src-elem'])
  expect(escaped).toEqual([])
})

test('the built page carries the policy first and works under its subpath', async ({ page, request, baseURL }) => {
  expect(new URL(baseURL!).pathname).toBe('/qr-studio/')
  const html = await (await request.get('./')).text()
  expect(html).toMatch(/<head>\s*<meta http-equiv="Content-Security-Policy"/)
  expect(html).not.toContain('unsafe')
  const assets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(([, url]) => url)
  expect(assets.length).toBeGreaterThanOrEqual(3)
  for (const asset of assets) {
    expect(asset).toMatch(/^\/qr-studio\//)
    const response = await request.get(asset)
    expect(response.status(), asset).toBe(200)
    // The preview server answers unknown paths with the page itself.
    expect(response.headers()['content-type'], asset).not.toContain('text/html')
  }
  await page.goto('./')
  const notices = await page.getByRole('link', { name: 'Third-party notices' }).getAttribute('href')
  expect(await (await request.get(notices!)).text()).toContain('jsqr 1.4.0')
})
