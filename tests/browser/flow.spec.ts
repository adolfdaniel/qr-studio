import { expect, test } from '@playwright/test'
import { decodePng } from '../decode.ts'
import { addLogo, download, enterText, codeStatus, actionStatus, exportButtons, PASS, pick, preview, scan } from './helpers.ts'

test.beforeEach(({ page }) => page.goto('./').then(() => undefined))

test('an untouched form is a neutral prompt', async ({ page }) => {
  await expect(page.getByText('Fill in the content to see your code.')).toBeVisible()
  await expect(page.locator('.error')).toHaveCount(0)
  await expect(preview(page)).toHaveCount(0)
  for (const button of exportButtons(page)) await expect(button).toBeDisabled()
  await expect(page.getByText('These codes are static.')).toBeVisible()
})

test('main flow: content, style, image, check and export', async ({ page }) => {
  await enterText(page, 'https://example.com/menu')
  await expect(scan(page)).toHaveText(PASS)
  await expect(codeStatus(page)).toHaveText(PASS)
  await pick(page, 'Dots', 'Rounded')
  await addLogo(page)
  await expect(page.getByText('Set to H because you added an image. You can change it.')).toBeVisible()
  await expect(scan(page)).toHaveText(PASS)
  const { name, data } = await download(page, 'Download PNG')
  expect(name).toBe('qr-code.png')
  expect((await decodePng(data)).map(({ text }) => text)).toEqual(['https://example.com/menu'])
  await expect(actionStatus(page)).toHaveText('PNG downloaded.')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
})

test('invalid content removes the code and blocks every export', async ({ page }) => {
  const cases: [type: string, field: string, valid: string, invalid: string, message: string][] = [
    ['Link or text', 'Web address or text', 'hello', '   ', 'Enter a web address or some text.'],
    ['Contact', 'First name', 'Ada', '', 'Enter a name or an organisation.'],
    ['Email', 'Email address', 'a@example.com', 'a@b/c.com', 'Enter a full email address, like name@example.com.'],
    ['Phone', 'Phone number', '+442079460000', '+44x12', "Extensions aren't supported. Enter the main number only."],
    ['SMS', 'Phone number', '+442079460000', '12', 'Enter a phone number with 3 to 15 digits, like +44 20 7946 0000.'],
  ]
  for (const [type, label, valid, invalid, message] of cases) {
    await pick(page, 'What should the code do?', type)
    const field = page.getByLabel(label, { exact: true })
    await field.fill(valid)
    await expect(preview(page)).toBeVisible()
    for (const button of exportButtons(page)) await expect(button).toBeEnabled()
    await field.fill(invalid)
    await expect(field).toHaveAccessibleDescription(message)
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(preview(page)).toHaveCount(0)
    await expect(scan(page)).toHaveCount(0)
    await expect(page.locator('.notes')).toHaveText(`No code yet${message}`)
    for (const button of exportButtons(page)) await expect(button).toBeDisabled()
    await expect(codeStatus(page)).toHaveText(`No code yet. ${message}`)
  }
})

test('Wi-Fi fields follow the security type', async ({ page }) => {
  await pick(page, 'What should the code do?', 'Wi-Fi')
  await page.getByLabel('Network name').fill('Cafe')
  await page.getByLabel('Password').fill('short')
  await expect(page.getByLabel('Password')).toHaveAccessibleDescription(/8 to 63 bytes.*This one is 5 bytes/)
  await expect(preview(page)).toHaveCount(0)
  await pick(page, 'Security', 'None')
  await expect(page.getByLabel('Password')).toHaveCount(0)
  await expect(preview(page)).toBeVisible()
})

test('content over capacity explains what to do, and recovers', async ({ page }) => {
  await enterText(page, 'x'.repeat(2331))
  await expect(preview(page)).toBeVisible()
  await enterText(page, 'x'.repeat(2332))
  await expect(page.getByText('This needs 2,332 bytes, but correction level M holds up to 2,331. Shorten the content or choose level L.')).toBeVisible()
  await expect(preview(page)).toHaveCount(0)
  for (const button of exportButtons(page)) await expect(button).toBeDisabled()
  await pick(page, 'Error correction', 'L, low')
  await expect(preview(page)).toBeVisible()
})

test('each content type keeps its own draft', async ({ page }) => {
  await enterText(page, 'first')
  await pick(page, 'What should the code do?', 'Phone')
  await page.getByLabel('Phone number').fill('0201234567')
  await expect(page.getByText('Add + and the country code so this works from other countries.')).toBeVisible()
  await pick(page, 'What should the code do?', 'Link or text')
  await expect(page.getByLabel('Web address or text')).toHaveValue('first')
})

test('an invalid hex colour is explained and the last good colour stays', async ({ page }) => {
  await enterText(page, 'hello')
  const field = page.getByLabel('Code colour', { exact: true })
  await field.fill('#12')
  await expect(field).toHaveAccessibleDescription('Use a hex colour like #1a2b3c. Still using #161616.')
  await field.fill('00f')
  await field.blur()
  await expect(field).toHaveValue('#0000ff')
  await expect(page.getByLabel('Code colour picker')).toHaveValue('#0000ff')
})

test('the status names what is still missing without marking untouched fields', async ({ page }) => {
  const cases: [type: string, field: string, value: string, missing: string][] = [
    ['Contact', 'Phone number', '+442079460000', 'Enter a name or an organisation.'],
    ['Wi-Fi', 'Password', 'long enough', 'Enter the network name.'],
    ['Wi-Fi', 'Network name', 'Cafe', 'Enter the network password.'],
    ['SMS', 'Message (optional)', 'Hello', 'Enter a phone number with 3 to 15 digits, like +44 20 7946 0000.'],
    ['Email', 'Subject (optional)', 'Hello', 'Enter a full email address, like name@example.com.'],
  ]
  for (const [type, label, value, missing] of cases) {
    await page.goto('./')
    await pick(page, 'What should the code do?', type)
    await page.getByLabel(label, { exact: true }).fill(value)
    await expect(page.locator('.notes')).toHaveText(`No code yet${missing}`)
    await expect(codeStatus(page)).toHaveText(`No code yet. ${missing}`)
    await expect(page.locator('.error, [aria-invalid=true]')).toHaveCount(0)
  }
})

test('several missing fields are all named', async ({ page }) => {
  await pick(page, 'What should the code do?', 'Wi-Fi')
  await page.getByLabel('Hidden network').check()
  await expect(page.locator('.notes')).toHaveText('No code yetEnter the network name. Enter the network password.')
})

test('blank types keep the neutral prompt after switching type or changing the design', async ({ page }) => {
  const neutral = 'No code yetFill in the content to see your code.'
  await pick(page, 'Dots', 'Rounded')
  await expect(page.locator('.notes')).toHaveText(neutral)
  for (const type of ['Wi-Fi', 'Contact', 'Email', 'Phone', 'SMS', 'Link or text']) {
    await pick(page, 'What should the code do?', type)
    await expect(page.locator('.notes')).toHaveText(neutral)
    await expect(page.locator('.error')).toHaveCount(0)
  }
  // Another type being filled in, or half filled in, says nothing about this one.
  await enterText(page, '  ')
  await expect(page.locator('.notes')).toHaveText('No code yetEnter a web address or some text.')
  await pick(page, 'What should the code do?', 'Phone')
  await expect(page.locator('.notes')).toHaveText(neutral)
})
