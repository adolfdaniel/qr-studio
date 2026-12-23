import qrcode from 'qrcode-generator'
import type { CorrectionLevel, Matrix, Role } from './types.ts'

/** Version 40 limits in byte mode. */
const capacity: Record<CorrectionLevel, number> = { L: 2953, M: 2331, Q: 1663, H: 1273 }

// Plain UTF-8 bytes. The encoder writes no ECI marker, which is what most generators do.
qrcode.stringToBytes = (text) => Array.from(new TextEncoder().encode(text))

export function capacityError(bytes: number, level: CorrectionLevel): string | null {
  if (bytes <= capacity[level]) return null
  const alternative = (['Q', 'M', 'L'] as const).find((other) => bytes <= capacity[other])
  return `This needs ${bytes.toLocaleString('en')} bytes, but correction level ${level} holds up to ` +
    `${capacity[level].toLocaleString('en')}. Shorten the content${alternative ? ` or choose level ${alternative}` : ''}.`
}

export function createMatrix(text: string, level: CorrectionLevel, minimumVersion = 1): Matrix {
  const make = (version: number) => {
    const code = qrcode(version as Parameters<typeof qrcode>[0], level)
    code.addData(text, 'Byte')
    code.make()
    return code
  }
  let code = make(0)
  if ((code.getModuleCount() - 17) / 4 < minimumVersion) code = make(minimumVersion)
  const size = code.getModuleCount()
  const version = (size - 17) / 4
  return { size, version, dark: (row, column) => code.isDark(row, column), role: roleMap(version) }
}

function alignmentCentres(version: number): number[] {
  if (version === 1) return []
  const count = Math.floor(version / 7) + 2
  const last = version * 4 + 10
  // The standard's table follows this spacing, except at version 32.
  const step = version === 32 ? 26 : Math.ceil((last - 6) / (count - 1) / 2) * 2
  return [6, ...Array.from({ length: count - 1 }, (_, index) => last - step * (count - 2 - index))]
}

export function roleMap(version: number): Matrix['role'] {
  const size = version * 4 + 17
  const centres = alignmentCentres(version)
  const near = (value: number) => centres.find((centre) => Math.abs(value - centre) <= 2)

  return (row, column): Role => {
    const top = row < 8
    const left = column < 8
    const bottom = row >= size - 8
    const right = column >= size - 8
    if ((top && (left || right)) || (bottom && left)) {
      const inFinder = (value: number) => value < 7 || value >= size - 7
      return inFinder(row) && inFinder(column) ? 'finder' : 'separator'
    }
    if (row === 6 || column === 6) return 'timing'
    if ((row === 8 && (column < 9 || right)) || (column === 8 && (row < 9 || bottom))) return 'format'
    if (version >= 7 && ((row < 6 && column >= size - 11) || (column < 6 && row >= size - 11))) return 'version'
    const centreRow = near(row)
    const centreColumn = near(column)
    if (centreRow === undefined || centreColumn === undefined) return 'data'
    // There is no alignment pattern where a finder already sits.
    const last = size - 7
    const onFinder = (centreRow === 6 && (centreColumn === 6 || centreColumn === last)) ||
      (centreRow === last && centreColumn === 6)
    return onFinder ? 'data' : 'alignment'
  }
}
