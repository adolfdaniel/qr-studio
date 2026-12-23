import { expect, test } from '@playwright/test'
import { buildPayload } from '../../src/payload.ts'
import { emptyContent, type Content, type ContentType } from '../../src/types.ts'

function build<T extends ContentType>(type: T, values: Partial<Content[T]>) {
  return buildPayload({ ...emptyContent, type, [type]: { ...emptyContent[type], ...values } })
}
function text<T extends ContentType>(type: T, values: Partial<Content[T]>) {
  const result = build(type, values)
  if (!result.ok) throw new Error(JSON.stringify(result.errors))
  return result.text
}
function errors<T extends ContentType>(type: T, values: Partial<Content[T]>) {
  const result = build(type, values)
  return result.ok ? {} : result.errors
}

test('text is kept exactly, in UTF-8', () => {
  const input = '  https://example.com/?q=£5&x=😀\nсловo '
  const result = build('text', { text: input })
  expect(result).toMatchObject({ ok: true, text: input })
  expect(result.ok && Buffer.from(result.bytes).toString('utf8')).toBe(input)
})

test('blank text is an error and a bare domain only gets a hint', () => {
  expect(errors('text', { text: ' \n ' })).toHaveProperty('text')
  expect(build('text', { text: 'example.com/path' })).toMatchObject({ ok: true, hints: { text: expect.stringContaining('https://') } })
  expect(build('text', { text: 'https://example.com' })).toMatchObject({ hints: {} })
  expect(build('text', { text: 'Hello. World' })).toMatchObject({ hints: {} })
})

test('Wi-Fi escapes every special character', () => {
  expect(text('wifi', { ssid: String.raw`a\b;c,d:e"f`, password: String.raw`\;,:"12345`, hidden: true }))
    .toBe(String.raw`WIFI:T:WPA;S:a\\b\;c\,d\:e\"f;P:\\\;\,\:\"12345;H:true;;`)
  expect(text('wifi', { ssid: 'Кафе ☕', password: 'пароль12' })).toBe('WIFI:T:WPA;S:Кафе ☕;P:пароль12;;')
})

test('Wi-Fi security types', () => {
  expect(text('wifi', { ssid: 'Guest', security: 'nopass', password: 'left over' })).toBe('WIFI:T:nopass;S:Guest;;')
  expect(text('wifi', { ssid: 'Old', security: 'WEP', password: 'abcde' })).toBe('WIFI:T:WEP;S:Old;P:abcde;;')
  expect(errors('wifi', { ssid: 'Old', security: 'WEP' })).toHaveProperty('password')
})

test('Wi-Fi limits are measured in bytes', () => {
  expect(errors('wifi', { ssid: '', password: '12345678' })).toHaveProperty('ssid')
  expect(errors('wifi', { ssid: 'é'.repeat(16), password: '12345678' })).toEqual({})
  expect(errors('wifi', { ssid: 'é'.repeat(16) + 'a', password: '12345678' })).toHaveProperty('ssid')
  for (const [password, valid] of [
    ['1234567', false], ['12345678', true], ['x'.repeat(63), true], ['x'.repeat(64), false], ['aB'.repeat(32), true],
  ] as const) {
    expect(Object.keys(errors('wifi', { ssid: 'n', password })), password).toEqual(valid ? [] : ['password'])
  }
})

test('the Wi-Fi password limit is stated in bytes', () => {
  // 32 characters, but 64 bytes.
  expect(errors('wifi', { ssid: 'n', password: 'é'.repeat(32) }).password).toBe(
    'WPA passwords need 8 to 63 bytes, or exactly 64 hex digits. This one is 64 bytes. Accented and non-Latin characters count as more than one.')
  expect(errors('wifi', { ssid: 'n', password: 'é'.repeat(31) })).toEqual({})
  expect(errors('wifi', { ssid: 'n' })).toEqual({ password: 'Enter the network password.' })
})

test('contact card', () => {
  expect(text('contact', {
    firstName: 'Zoë; "Z"', lastName: 'O\\Neil, Jr', organisation: 'Smith, Sons; Co', title: 'Line 1\nLine 2',
    phone: '+44 (20) 7946-0000', email: "zoë+o'neil@example.com", website: 'https://example.com/a,b;c?d=1',
  })).toBe([
    'BEGIN:VCARD', 'VERSION:3.0',
    String.raw`N:O\\Neil\, Jr;Zoë\; "Z";;;`, String.raw`FN:Zoë\; "Z" O\\Neil\, Jr`,
    String.raw`ORG:Smith\, Sons\; Co`, String.raw`TITLE:Line 1\nLine 2`,
    'TEL:+442079460000', "EMAIL:zoë+o'neil@example.com", 'URL:https://example.com/a,b;c?d=1', 'END:VCARD', '',
  ].join('\r\n'))
})

test('contact needs a name or organisation, and checks optional fields only when filled', () => {
  expect(errors('contact', {})).toHaveProperty('firstName')
  expect(text('contact', { organisation: 'Acme' })).toBe('BEGIN:VCARD\r\nVERSION:3.0\r\nN:;;;;\r\nFN:Acme\r\nORG:Acme\r\nEND:VCARD\r\n')
  expect(Object.keys(errors('contact', { firstName: 'A', phone: '1', email: 'a@b', website: 'javascript:alert(1)' })))
    .toEqual(['phone', 'email', 'website'])
  for (const website of ['example.com', 'https://', 'https://a b.com', 'ftp://example.com']) {
    expect(errors('contact', { firstName: 'A', website }), website).toHaveProperty('website')
  }
})

test('email encodes the recipient, subject and body', () => {
  expect(text('email', { address: ' a?b#c%d&e@example.com ' })).toBe('mailto:a%3Fb%23c%25d%26e@example.com')
  expect(text('email', { address: 'a@example.com', subject: 'Q&A = 100% ☕', body: 'one\ntwo\r\nthree + four' }))
    .toBe('mailto:a@example.com?subject=Q%26A%20%3D%20100%25%20%E2%98%95&body=one%0D%0Atwo%0D%0Athree%20%2B%20four')
  expect(text('email', { address: 'a@example.com', body: 'hi' })).toBe('mailto:a@example.com?body=hi')
})

test('accepted email addresses', () => {
  for (const address of [
    'first.last+tag@example.co.uk', 'пользователь@пример.рф', "o'neil`x@example.com", '_-!$*/=^{|}~@a-b.c1', `a@${'b'.repeat(63)}.com`,
  ]) {
    expect(errors('email', { address }), address).toEqual({})
    expect(errors('contact', { firstName: 'A', email: address }), address).toEqual({})
  }
})

test('rejected email addresses', () => {
  for (const address of [
    '', 'a', '@x.com', 'a@', 'a@b..com', 'a@.com', 'a@b.com.', 'a@b@c.com', '"a b"@x.com', 'a b@x.com', 'a\u0000@x.com', 'a@localhost',
    'a@b/c.com', 'a..b@example.com', '.a@x.com', 'a.@x.com', 'a@-x.com', 'a@x-.com', 'a,b@x.com', '<a@x.com>', `a@${'b'.repeat(64)}.com`,
  ]) {
    expect(errors('email', { address }), address).toHaveProperty('address')
    if (address) expect(errors('contact', { firstName: 'A', email: address }), address).toHaveProperty('email')
  }
  expect(errors('email', { address: '"a b"@x.com' }).address).toBe("Quoted email addresses aren't supported.")
})

test('phone numbers', () => {
  expect(build('phone', { number: '+44 (20) 7946-0000' })).toMatchObject({ text: 'tel:+442079460000', hints: {} })
  expect(build('phone', { number: '020.7946.0000' })).toMatchObject({
    text: 'tel:02079460000', hints: { number: 'Add + and the country code so this works from other countries.' },
  })
  for (const number of ['', '12', '1'.repeat(16), '++123', '1+23', 'call me', '*100']) {
    expect(errors('phone', { number }), number).toHaveProperty('number')
  }
})

test('a bracketed (0) after the country code is dropped, and no other zero', () => {
  for (const [number, expected] of [
    ['+44 (0)20 7946 0958', '+442079460958'],
    ['+44(0)20 7946 0958', '+442079460958'],
    ['+44-( 0 )-20-7946-0958', '+442079460958'],
    ['(+44) (0) 20 7946 0958', '+442079460958'],
    ['+353 (0)1 234 5678', '+35312345678'],
    ['+39 06 1234 5678', '+390612345678'],
    ['+39 (06) 1234 5678', '+390612345678'],
    // Italy, the Vatican and San Marino keep the zero.
    ['+39 (0)6 1234 5678', '+390612345678'],
    ['(+ 39)-( 0 )6 1234 5678', '+390612345678'],
    ['+378 (0)549 123456', '+3780549123456'],
    // The country code may have brackets of its own.
    ['+(44) (0)20 7946 0958', '+442079460958'],
    ['(+44) (0)20 7946 0958', '+442079460958'],
    ['+(353) (0)1 234 5678', '+35312345678'],
    ['+(39) (0)6 1234 5678', '+390612345678'],
    ['+(378) (0)549 123456', '+3780549123456'],
    ['+44 20 (0)946 0958', '+442009460958'],
    ['(020) 7946 0958', '02079460958'],
    ['(0)20 7946 0958', '02079460958'],
  ]) {
    expect(text('phone', { number }), number).toBe(`tel:${expected}`)
    expect(text('sms', { number }), number).toBe(`sms:${expected}`)
    expect(text('contact', { firstName: 'A', phone: number }), number).toContain(`TEL:${expected}\r\n`)
  }
})

test('phone extensions are rejected everywhere', () => {
  for (const number of ['5551234x12', '555 1234 ext. 12', '5551234 extension 12', '5551234;ext=12', '5551234#12', '5551234,12']) {
    const message = "Extensions aren't supported. Enter the main number only."
    expect(errors('phone', { number }), number).toEqual({ number: message })
    expect(errors('sms', { number }), number).toEqual({ number: message })
    expect(errors('contact', { firstName: 'A', phone: number }), number).toEqual({ phone: message })
  }
})

test('SMS', () => {
  expect(text('sms', { number: '+1 555 0100' })).toBe('sms:+15550100')
  expect(text('sms', { number: '5550100', message: 'Hi & bye?\n😀' })).toBe('sms:5550100?body=Hi%20%26%20bye%3F%0D%0A%F0%9F%98%80')
})

test('half an emoji is an error, not a crash', () => {
  expect(errors('text', { text: 'a\ud83d' })).toHaveProperty('text')
  expect(errors('email', { address: 'a@example.com', subject: '\ude00' })).toHaveProperty('subject')
})
