import { expect, test } from '@playwright/test'
import { createMatrix, roleMap } from '../../src/matrix.ts'
import { logoBox, placeLogo, renderSvg, underPlate } from '../../src/render.ts'
import { defaultLogoOptions, defaultStyle, type Logo, type PlainShape, type Style } from '../../src/types.ts'

const shapes: PlainShape[] = ['square', 'rounded', 'circle']
const logo: Logo = { ...defaultLogoOptions, dataUrl: 'data:image/png;base64,AAAA', width: 200, height: 100 }

test('logo box boundaries', () => {
  for (const [n, size, padding, k, origin, imageBox, capped] of [
    [25, 10, 0, 3, 11, 2.5, false],
    [25, 20, 1, 7, 9, 5, false],
    [25, 30, 0, 7, 9, 7, true],
    [29, 30, 0, 9, 10, 8.7, false],
    [29, 30, 1, 9, 10, 7, true],
    [45, 30, 0, 15, 15, 13.5, false],
    [45, 30, 1, 15, 15, 13, true],
    [73, 30, 1, 25, 24, 21.9, false],
    [73, 30, 2, 25, 24, 21, true],
    [177, 30, 2, 59, 59, 53.1, false],
  ] as const) {
    expect(logoBox(n, size, padding), `${n} ${size} ${padding}`).toEqual({ k, origin, imageBox, capped })
  }
})

test('the logo is centred and never touches a protected module, in every version', () => {
  for (let version = 2; version <= 40; version++) {
    const n = version * 4 + 17
    const role = roleMap(version)
    const cap = Math.min(n - 18, Math.floor((n * 36) / 100))
    const checked = new Set<number>()
    for (let size = 10; size <= 30; size++) {
      for (let padding = 0; padding <= 2; padding += 0.5) {
        const { k, origin, imageBox } = logoBox(n, size, padding)
        const label = `v${version} ${size}% ${padding}`
        expect(k % 2, label).toBe(1)
        expect(k, label).toBeGreaterThanOrEqual(3)
        expect(k, label).toBeLessThanOrEqual(cap)
        expect(Number.isInteger(origin), label).toBe(true)
        expect(origin * 2 + k, label).toBe(n)
        expect(imageBox, label).toBeGreaterThan(0)
        expect(imageBox, label).toBeLessThanOrEqual(k - 2 * padding)
        if (checked.has(k)) continue
        checked.add(k)
        for (const shape of shapes) {
          for (let row = 0; row < n; row++) {
            for (let column = 0; column < n; column++) {
              if (underPlate(n, k, shape, row, column) && !['data', 'alignment'].includes(role(row, column))) {
                throw new Error(`${label} ${shape} covers ${role(row, column)} at ${row},${column}`)
              }
            }
          }
        }
      }
    }
  }
})

test('round plates keep the modules in their corners', () => {
  const count = (shape: PlainShape) => {
    let total = 0
    for (let row = 0; row < 73; row++) for (let column = 0; column < 73; column++) if (underPlate(73, 25, shape, row, column)) total++
    return total
  }
  expect(count('square')).toBe(625)
  expect(count('rounded')).toBeLessThan(625)
  expect(count('circle')).toBeLessThan(count('rounded'))
  expect(count('circle')).toBeGreaterThan(Math.PI * 12.5 ** 2)
  // The middle of each edge touches the circle.
  expect(underPlate(45, 15, 'circle', 15, 22)).toBe(true)
  expect(underPlate(45, 15, 'circle', 15, 15)).toBe(false)
})

test('the SVG centres the logo image and has no dots under it', () => {
  const matrix = createMatrix('https://example.com', 'H', 2)
  const placement = placeLogo(matrix, logo)
  const svg = renderSvg(matrix, defaultStyle, logo, placement)
  const image = svg.match(/<image x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/)!.slice(1).map(Number)
  const side = matrix.size + 8
  expect(image[0] + image[2] / 2).toBeCloseTo(side / 2, 2)
  expect(image[1] + image[3] / 2).toBeCloseTo(side / 2, 2)
  expect(svg).not.toContain('preserveAspectRatio')

  const start = placement.origin + 4
  const end = start + placement.k
  const dots = svg.match(/<path fill="#161616" d="([^"]+)"/)![1]
  for (const [, x, y, width] of dots.matchAll(/M(\d+) (\d+)h(\d+)/g)) {
    const overlaps = Number(y) >= start && Number(y) < end && Number(x) < end && Number(x) + Number(width) > start
    expect(overlaps).toBe(false)
  }
})

test('every style option changes the SVG', () => {
  const matrix = createMatrix('https://example.com', 'M')
  const render = (style: Partial<Style>) => renderSvg(matrix, { ...defaultStyle, ...style }, null, null)
  const outputs = [
    render({}),
    ...(['dot', 'rounded', 'connected', 'bars'] as const).map((dots) => render({ dots })),
    ...(['rounded', 'circle'] as const).flatMap((shape) => [render({ frame: shape }), render({ centre: shape })]),
    render({ paint: { kind: 'solid', color: '#123456' } }),
    ...[0, 45].map((angle) => render({ paint: { kind: 'linear', from: '#123456', to: '#654321', angle } })),
    render({ paint: { kind: 'radial', from: '#123456', to: '#654321' } }),
    render({ cornerColor: '#123456' }),
    render({ background: '#ffeedd' }),
    render({ background: null }),
    render({ quietZone: 2 }),
  ]
  expect(new Set(outputs).size).toBe(outputs.length)
  expect(render({ background: null })).not.toContain('<rect')
})
