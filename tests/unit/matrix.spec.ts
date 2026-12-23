import { expect, test } from '@playwright/test'
import { capacityError, createMatrix, roleMap } from '../../src/matrix.ts'

const limits = { L: 2953, M: 2331, Q: 1663, H: 1273 } as const
const bytes = (text: string) => new TextEncoder().encode(text).length

for (const [level, limit] of Object.entries(limits) as [keyof typeof limits, number][]) {
  test(`level ${level} holds exactly ${limit} bytes`, () => {
    const full = '€'.repeat(Math.floor(limit / 3)) + 'a'.repeat(limit % 3)
    expect(bytes(full)).toBe(limit)
    expect(capacityError(bytes(full), level)).toBeNull()
    expect(createMatrix(full, level).version).toBe(40)

    expect(capacityError(limit + 1, level)).toContain((limit + 1).toLocaleString('en'))
    expect(() => createMatrix(full + 'a', level)).toThrow()
  })
}

test('a lower correction level is suggested only when it fits', () => {
  expect(capacityError(1274, 'H')).toContain('choose level Q')
  expect(capacityError(2332, 'H')).toContain('choose level L')
  expect(capacityError(2954, 'H')).not.toContain('choose level')
})

test('minimum version', () => {
  expect(createMatrix('hi', 'H').version).toBe(1)
  expect(createMatrix('hi', 'H', 2).version).toBe(2)
  expect(createMatrix('x'.repeat(300), 'M', 2).version).toBe(createMatrix('x'.repeat(300), 'M').version)
})

test('the role map matches the fixed patterns drawn by the encoder in every version', () => {
  // Modules that stay the same across different content and correction levels are fixed patterns.
  for (let version = 1; version <= 40; version++) {
    const role = roleMap(version)
    const size = version * 4 + 17
    const matrix = createMatrix('a', 'L', version)
    const count: Record<string, number> = {}
    for (let row = 0; row < size; row++) {
      for (let column = 0; column < size; column++) {
        const kind = role(row, column)
        count[kind] = (count[kind] ?? 0) + 1
        if (kind === 'timing') expect(matrix.dark(row, column), `timing v${version}`).toBe((row + column) % 2 === 0)
        if (kind === 'separator') expect(matrix.dark(row, column), `separator v${version}`).toBe(false)
      }
    }
    expect(count.finder).toBe(147)
    expect(count.separator).toBe(45)
    expect(count.format).toBe(31)
    expect(count.version ?? 0).toBe(version >= 7 ? 36 : 0)

    // Codeword totals from the standard: data modules hold every codeword plus up to 7 spare bits.
    const align = version === 1 ? 0 : Math.floor(version / 7) + 2
    const raw = (16 * version + 128) * version + 64 - (version > 1 ? (25 * align - 10) * align - 55 : 0) - (version >= 7 ? 36 : 0)
    expect(count.data, `data v${version}`).toBe(raw)

    // Each alignment pattern is a dark ring, a light ring and a dark centre.
    for (let row = 2; row < size - 2; row++) {
      for (let column = 2; column < size - 2; column++) {
        const block = [-2, -1, 0, 1, 2].flatMap((dr) => [-2, -1, 0, 1, 2].map((dc) => [dr, dc]))
        if (!block.every(([dr, dc]) => role(row + dr, column + dc) === 'alignment')) continue
        for (const [dr, dc] of block) {
          expect(matrix.dark(row + dr, column + dc), `alignment v${version}`).toBe(Math.max(Math.abs(dr), Math.abs(dc)) !== 1)
        }
      }
    }
  }
})
