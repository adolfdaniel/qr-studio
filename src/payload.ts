import type { Content, FieldMessages, PayloadResult } from './types.ts'

const encoder = new TextEncoder()
const byteLength = (text: string) => encoder.encode(text).length

const INVALID_EMAIL = 'Enter a full email address, like name@example.com.'
const BYTES_NOTE = 'Accented and non-Latin characters count as more than one.'
const LOCAL_NUMBER_HINT = 'Add + and the country code so this works from other countries.'

/** In +44 (0)20 the (0) is only dialled inside the country, so the full number must not contain it.
 * Italian (+39, also used by the Vatican) and San Marino (+378) numbers keep their zero. */
const TRUNK_ZERO = /\(\s*0\s*\)/
const KEEPS_ZERO = ['+39', '+378']

const stripFormatting = (number: string) => number.replace(/[\s()[\].\p{Pd}]/gu, '')

function normalisePhone(input: string): string {
  const zero = TRUNK_ZERO.exec(input)
  const before = zero && stripFormatting(input.slice(0, zero.index))
  if (!before || !/^\+\d{1,3}$/.test(before) || KEEPS_ZERO.includes(before)) return stripFormatting(input)
  return before + stripFormatting(input.slice(zero.index + zero[0].length))
}

type Check = { value: string; error?: string; hint?: string }

const atom = String.raw`[\p{L}\p{M}\p{N}!#$%&'*+\-/=?^_\x60{|}~]+`
const localPart = new RegExp(String.raw`^${atom}(?:\.${atom})*$`, 'u')
const domainLabel = /^(?!-)[\p{L}\p{M}\p{N}-]{1,63}(?<!-)$/u

function checkEmail(input: string): Check {
  const value = input.trim()
  if (value.startsWith('"')) return { value, error: "Quoted email addresses aren't supported." }
  const parts = value.split('@')
  const labels = (parts[1] ?? '').split('.')
  const valid = parts.length === 2 && localPart.test(parts[0]) &&
    labels.length >= 2 && labels.every((label) => domainLabel.test(label))
  return valid ? { value } : { value, error: INVALID_EMAIL }
}

function checkPhone(input: string): Check {
  if (/\d.*[x#,]/is.test(input)) {
    return { value: input, error: "Extensions aren't supported. Enter the main number only." }
  }
  const value = normalisePhone(input)
  if (!/^\+?\d{3,15}$/.test(value)) {
    return { value, error: 'Enter a phone number with 3 to 15 digits, like +44 20 7946 0000.' }
  }
  return value.startsWith('+') ? { value } : { value, hint: LOCAL_NUMBER_HINT }
}

function checkWebsite(input: string): Check {
  const value = input.trim()
  const valid = /^https?:\/\//i.test(value) && !/\s/.test(value) && URL.canParse(value)
  return valid ? { value } : { value, error: 'Enter a full web address starting with https:// or http://.' }
}

const escapeWifi = (value: string) => value.replace(/[\\;,:"]/g, '\\$&')
const escapeCard = (value: string) =>
  value.replace(/[\\;,]/g, '\\$&').replace(/\r\n|\r|\n/g, '\\n')
const encodeQuery = (value: string) => encodeURIComponent(value.replace(/\r\n|\r|\n/g, '\r\n'))

export function buildPayload(content: Content): PayloadResult {
  const errors: FieldMessages = {}
  const hints: FieldMessages = {}

  // encodeURIComponent throws on half an emoji, and TextEncoder would silently replace it.
  for (const [field, value] of Object.entries(content[content.type])) {
    if (typeof value === 'string' && !value.isWellFormed()) {
      errors[field] = 'This contains a broken character. Delete it and type it again.'
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors }

  const use = (field: string, { value, error, hint }: Check) => {
    if (error) errors[field] = error
    if (hint) hints[field] = hint
    return value
  }

  const build = (): string => {
    switch (content.type) {
      case 'text': {
        const { text } = content.text
        if (!text.trim()) errors.text = 'Enter a web address or some text.'
        if (/^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#]\S*)?$/i.test(text.trim())) {
          hints.text = 'Add https:// at the start if phones should open this as a link.'
        }
        return text
      }
      case 'wifi': {
        const { ssid, security, password, hidden } = content.wifi
        const ssidBytes = byteLength(ssid)
        if (!ssidBytes) errors.ssid = 'Enter the network name.'
        else if (ssidBytes > 32) errors.ssid = `Network names can be up to 32 bytes. This one is ${ssidBytes}. ${BYTES_NOTE}`
        const passwordBytes = byteLength(password)
        if (security !== 'nopass' && !password) errors.password = 'Enter the network password.'
        else if (security === 'WPA' && !/^[0-9a-f]{64}$/i.test(password) && (passwordBytes < 8 || passwordBytes > 63)) {
          errors.password = `WPA passwords need 8 to 63 bytes, or exactly 64 hex digits. This one is ${passwordBytes} bytes. ${BYTES_NOTE}`
        }
        return `WIFI:T:${security};S:${escapeWifi(ssid)};` +
          (security === 'nopass' ? '' : `P:${escapeWifi(password)};`) + (hidden ? 'H:true;;' : ';')
      }
      case 'contact': {
        const card = content.contact
        const [first, last, organisation, title] =
          [card.firstName, card.lastName, card.organisation, card.title].map((value) => value.trim())
        const fullName = [first, last].filter(Boolean).join(' ')
        if (!fullName && !organisation) errors.firstName = 'Enter a name or an organisation.'
        const lines = [
          'BEGIN:VCARD',
          'VERSION:3.0',
          `N:${escapeCard(last)};${escapeCard(first)};;;`,
          `FN:${escapeCard(fullName || organisation)}`,
        ]
        if (organisation) lines.push(`ORG:${escapeCard(organisation)}`)
        if (title) lines.push(`TITLE:${escapeCard(title)}`)
        if (card.phone.trim()) lines.push(`TEL:${use('phone', checkPhone(card.phone))}`)
        if (card.email.trim()) lines.push(`EMAIL:${escapeCard(use('email', checkEmail(card.email)))}`)
        // A URI value, not text, so vCard 3.0 does not escape it.
        if (card.website.trim()) lines.push(`URL:${use('website', checkWebsite(card.website))}`)
        lines.push('END:VCARD', '')
        return lines.join('\r\n')
      }
      case 'email': {
        const { address, subject, body } = content.email
        const [local, domain = ''] = use('address', checkEmail(address)).split('@')
        const query = [
          subject && `subject=${encodeQuery(subject)}`,
          body && `body=${encodeQuery(body)}`,
        ].filter(Boolean).join('&')
        return `mailto:${encodeURIComponent(local)}@${encodeURIComponent(domain)}${query && `?${query}`}`
      }
      case 'phone':
        return `tel:${use('number', checkPhone(content.phone.number))}`
      case 'sms': {
        const { number, message } = content.sms
        return `sms:${use('number', checkPhone(number))}${message && `?body=${encodeQuery(message)}`}`
      }
    }
  }

  const text = build()
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, text, bytes: encoder.encode(text), hints }
}
