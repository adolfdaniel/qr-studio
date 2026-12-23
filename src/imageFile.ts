export type RasterType = 'png' | 'jpeg' | 'webp'

const PNG_SIGNATURE = '\x89PNG\r\n\x1a\n'

/** Trusts the file's content, not its name. */
export function detectType(bytes: Uint8Array): RasterType | 'svg' | null {
  const ascii = String.fromCharCode(...bytes.subarray(0, 12))
  if (ascii.startsWith(PNG_SIGNATURE)) return 'png'
  if (ascii.startsWith('\xff\xd8\xff')) return 'jpeg'
  if (ascii.startsWith('RIFF') && ascii.endsWith('WEBP')) return 'webp'
  return /<svg[\s>]/i.test(new TextDecoder().decode(bytes)) ? 'svg' : null
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
  return value
})

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return ~crc >>> 0
}

/** Every chunk up to IEND is whole and matches its checksum. */
function isCompletePng(bytes: Uint8Array, view: DataView) {
  let at = PNG_SIGNATURE.length
  while (at + 12 <= bytes.length) {
    const dataEnd = at + 8 + view.getUint32(at)
    if (dataEnd + 4 > bytes.length) return false
    if (crc32(bytes.subarray(at + 4, dataEnd)) !== view.getUint32(dataEnd)) return false
    if (String.fromCharCode(...bytes.subarray(at + 4, at + 8)) === 'IEND') return true
    at = dataEnd + 4
  }
  return false
}

/** Follows the markers to the end of the image, so the end of an embedded thumbnail does not count. */
function isCompleteJpeg(bytes: Uint8Array, view: DataView) {
  let at = 2
  let hasPixels = false
  while (at + 1 < bytes.length) {
    const marker = bytes[at + 1]
    if (bytes[at] !== 0xff || marker === 0xff) at += 1 // Pixel data or padding.
    else if (marker <= 0x01 || (marker >= 0xd0 && marker <= 0xd7)) at += 2 // Markers without a length.
    else if (marker === 0xd9) return hasPixels
    else {
      if (at + 4 > bytes.length) return false
      if (marker === 0xda) hasPixels = true
      at += 2 + view.getUint16(at + 2)
    }
  }
  return false
}

/** Catches cut-off files, and any damage in a PNG. JPEG and WebP have no checksums to compare. */
export function isComplete(type: RasterType, bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  switch (type) {
    case 'png': return isCompletePng(bytes, view)
    case 'jpeg': return isCompleteJpeg(bytes, view)
    case 'webp': return 8 + view.getUint32(4, true) <= bytes.length
  }
}
