export type ContentType = 'text' | 'wifi' | 'contact' | 'email' | 'phone' | 'sms'

/** Keeps a draft for every type, so switching type loses nothing. */
export type Content = {
  type: ContentType
  text: { text: string }
  wifi: { ssid: string; security: 'WPA' | 'WEP' | 'nopass'; password: string; hidden: boolean }
  contact: {
    firstName: string
    lastName: string
    organisation: string
    title: string
    phone: string
    email: string
    website: string
  }
  email: { address: string; subject: string; body: string }
  phone: { number: string }
  sms: { number: string; message: string }
}

export type FieldMessages = Record<string, string>
export type PayloadResult =
  | { ok: true; text: string; bytes: Uint8Array; hints: FieldMessages }
  | { ok: false; errors: FieldMessages }

export type CorrectionLevel = 'L' | 'M' | 'Q' | 'H'
export type Role = 'data' | 'alignment' | 'finder' | 'separator' | 'timing' | 'format' | 'version'
export type Matrix = {
  size: number
  version: number
  dark(row: number, column: number): boolean
  role(row: number, column: number): Role
}

export type DotShape = 'square' | 'dot' | 'rounded' | 'connected' | 'bars'
export type PlainShape = 'square' | 'rounded' | 'circle'
export type Paint =
  | { kind: 'solid'; color: string }
  | { kind: 'linear'; from: string; to: string; angle: number }
  | { kind: 'radial'; from: string; to: string }

export type Style = {
  dots: DotShape
  frame: PlainShape
  centre: PlainShape
  paint: Paint
  cornerColor: string | null
  background: string | null
  quietZone: number
  ecl: CorrectionLevel
}

export type LogoImage = { dataUrl: string; width: number; height: number }
export type LogoOptions = {
  /** Percent of the symbol width, 10 to 30. */
  size: number
  /** Modules, 0 to 2 in steps of 0.5. */
  padding: number
  shape: PlainShape
  plate: string | null
}
export type Logo = LogoImage & LogoOptions

export type Warning = { id: string; text: string }

export type Design = {
  revision: number
  svg: string
  payload: Uint8Array
  warnings: Warning[]
  matrix: Matrix
  /** The logo asked for more room than the code can give. */
  logoCapped: boolean
}

export const emptyContent: Content = {
  type: 'text',
  text: { text: '' },
  wifi: { ssid: '', security: 'WPA', password: '', hidden: false },
  contact: { firstName: '', lastName: '', organisation: '', title: '', phone: '', email: '', website: '' },
  email: { address: '', subject: '', body: '' },
  phone: { number: '' },
  sms: { number: '', message: '' },
}

export const defaultStyle: Style = {
  dots: 'square',
  frame: 'square',
  centre: 'square',
  paint: { kind: 'solid', color: '#161616' },
  cornerColor: null,
  background: '#ffffff',
  quietZone: 4,
  ecl: 'M',
}

export const defaultLogoOptions: LogoOptions = { size: 20, padding: 1, shape: 'square', plate: '#ffffff' }
