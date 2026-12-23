import type { DotShape, Logo, Matrix, Paint, PlainShape, Style } from './types.ts'

type IsDark = (row: number, column: number) => boolean

const number = (value: number) => String(Math.round(value * 1000) / 1000)

/** A rectangle whose corners (top-left, top-right, bottom-right, bottom-left) have their own radius. */
function box(x: number, y: number, width: number, height: number, radii: number[]) {
  const [a, b, c, d] = radii
  const arc = (radius: number, dx: number, dy: number) =>
    radius ? `a${number(radius)} ${number(radius)} 0 0 1 ${number(dx)} ${number(dy)}` : ''
  return `M${number(x + a)} ${number(y)}h${number(width - a - b)}${arc(b, b, b)}` +
    `v${number(height - b - c)}${arc(c, -c, c)}h${number(-(width - c - d))}${arc(d, -d, -d)}` +
    `v${number(-(height - d - a))}${arc(a, a, -a)}z`
}

const square = (x: number, y: number, side: number, radius: number) =>
  box(x, y, side, side, [radius, radius, radius, radius])

export function dotsPath(size: number, isDark: IsDark, shape: DotShape, offset = 0): string {
  const dark = (row: number, column: number) =>
    row >= 0 && column >= 0 && row < size && column < size && isDark(row, column)
  let path = ''
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      if (!dark(row, column)) continue
      const x = column + offset
      const y = row + offset
      if (shape === 'square') {
        const start = column
        while (dark(row, column + 1)) column++
        path += `M${x} ${y}h${column - start + 1}v1h${start - column - 1}z`
      } else if (shape === 'dot') {
        path += square(x + 0.04, y + 0.04, 0.92, 0.46)
      } else if (shape === 'rounded') {
        path += square(x + 0.03, y + 0.03, 0.94, 0.3)
      } else {
        const up = dark(row - 1, column)
        const down = dark(row + 1, column)
        if (shape === 'bars') {
          const top = up ? 0 : 0.4
          const bottom = down ? 0 : 0.4
          path += box(x + 0.1, y, 0.8, 1, [top, top, bottom, bottom])
        } else {
          const before = dark(row, column - 1)
          const after = dark(row, column + 1)
          const corner = (first: boolean, second: boolean) => (first || second ? 0 : 0.5)
          path += box(x, y, 1, 1, [corner(up, before), corner(up, after), corner(down, after), corner(down, before)])
        }
      }
    }
  }
  return path
}

const frameRadii: Record<PlainShape, [outer: number, inner: number]> =
  { square: [0, 0], rounded: [2, 1.2], circle: [3.5, 2.5] }
const centreRadius: Record<PlainShape, number> = { square: 0, rounded: 0.8, circle: 1.5 }

/** Needs fill-rule="evenodd" for the hole in the frame. */
export function finderPath(x: number, y: number, frame: PlainShape, centre: PlainShape): string {
  const [outer, inner] = frameRadii[frame]
  return square(x, y, 7, outer) + square(x + 1, y + 1, 5, inner) + square(x + 2, y + 2, 3, centreRadius[centre])
}

/**
 * The square given to a logo. Its width k is odd, like the symbol, so it is exactly centred on whole
 * modules. The cap keeps it clear of the finders, timing, format and version modules.
 */
export function logoBox(n: number, sizePct: number, padding: number) {
  const image = (n * sizePct) / 100
  const needed = Math.ceil((n * sizePct + 200 * padding) / 100)
  const requested = needed % 2 ? needed : needed + 1
  const cap = Math.min(n - 18, Math.floor((n * 36) / 100))
  const maxOdd = cap % 2 ? cap : cap - 1
  const k = Math.min(requested, maxOdd)
  return { k, origin: (n - k) / 2, imageBox: Math.min(image, k - 2 * padding), capped: requested > maxOdd }
}

const shapeRadius = (shape: PlainShape, side: number) =>
  shape === 'square' ? 0 : shape === 'rounded' ? side * 0.2 : side / 2

/** Whether any part of a module lies under the plate. */
export function underPlate(n: number, k: number, shape: PlainShape, row: number, column: number): boolean {
  const origin = (n - k) / 2
  const x = column - origin
  const y = row - origin
  if (x < 0 || y < 0 || x >= k || y >= k) return false
  const radius = shapeRadius(shape, k)
  // How far the module's nearest point reaches into a rounded corner, on each axis.
  const inset = (start: number) => Math.max(radius - (start + 1), start - (k - radius), 0)
  return Math.hypot(inset(x), inset(y)) < radius || radius === 0
}

export function placeLogo(matrix: Matrix, logo: Logo) {
  const layout = logoBox(matrix.size, logo.size, logo.padding)
  const covers: IsDark = (row, column) => underPlate(matrix.size, layout.k, logo.shape, row, column)
  let covered = 0
  for (let row = layout.origin; row < layout.origin + layout.k; row++) {
    for (let column = layout.origin; column < layout.origin + layout.k; column++) {
      if (covers(row, column)) covered++
    }
  }
  return { ...layout, covers, coveredShare: covered / matrix.size ** 2 }
}

export type LogoPlacement = ReturnType<typeof placeLogo>

function paintDefinition(paint: Paint, size: number, offset: number): string {
  if (paint.kind === 'solid') return ''
  const middle = offset + size / 2
  const stops = `<stop offset="0" stop-color="${paint.from}"/><stop offset="1" stop-color="${paint.to}"/>`
  if (paint.kind === 'radial') {
    return `<radialGradient id="ink" gradientUnits="userSpaceOnUse" cx="${middle}" cy="${middle}" ` +
      `r="${number(size * Math.SQRT1_2)}">${stops}</radialGradient>`
  }
  const angle = (paint.angle * Math.PI) / 180
  const reach = (size / 2) * (Math.abs(Math.cos(angle)) + Math.abs(Math.sin(angle)))
  const dx = Math.cos(angle) * reach
  const dy = Math.sin(angle) * reach
  return `<linearGradient id="ink" gradientUnits="userSpaceOnUse" x1="${number(middle - dx)}" y1="${number(middle - dy)}" ` +
    `x2="${number(middle + dx)}" y2="${number(middle + dy)}">${stops}</linearGradient>`
}

export function renderSvg(matrix: Matrix, style: Style, logo: Logo | null, placement: LogoPlacement | null): string {
  const { size } = matrix
  const quiet = style.quietZone
  const side = size + 2 * quiet
  const ink = style.paint.kind === 'solid' ? style.paint.color : 'url(#ink)'
  const dots = dotsPath(
    size,
    (row, column) => matrix.dark(row, column) && matrix.role(row, column) !== 'finder' && !placement?.covers(row, column),
    style.dots,
    quiet,
  )
  const finders = [[0, 0], [size - 7, 0], [0, size - 7]]
    .map(([x, y]) => finderPath(x + quiet, y + quiet, style.frame, style.centre)).join('')

  let definitions = paintDefinition(style.paint, size, quiet)
  let centre = ''
  if (logo && placement) {
    const { k, imageBox } = placement
    const plateAt = quiet + placement.origin
    const imageAt = quiet + (size - imageBox) / 2
    definitions += `<clipPath id="logo"><path d="${square(imageAt, imageAt, imageBox, shapeRadius(logo.shape, imageBox))}"/></clipPath>`
    if (logo.plate) centre += `<path fill="${logo.plate}" d="${square(plateAt, plateAt, k, shapeRadius(logo.shape, k))}"/>`
    centre += `<g clip-path="url(#logo)"><image x="${number(imageAt)}" y="${number(imageAt)}" ` +
      `width="${number(imageBox)}" height="${number(imageBox)}" href="${logo.dataUrl}"/></g>`
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${side * 10}" height="${side * 10}" viewBox="0 0 ${side} ${side}">` +
    (definitions && `<defs>${definitions}</defs>`) +
    (style.background ? `<rect width="${side}" height="${side}" fill="${style.background}"/>` : '') +
    `<path fill="${ink}" d="${dots}"/>` +
    `<path fill="${style.cornerColor ?? ink}" fill-rule="evenodd" d="${finders}"/>` +
    `${centre}</svg>`
}
