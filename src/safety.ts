import type { CorrectionLevel, Design, Paint, Style, Warning } from './types.ts'

const MINIMUM_CONTRAST = 4.5
const MINIMUM_PIXELS_PER_MODULE = 4
const DENSE_VERSION = 10

/** Design limits we chose to be cautious. They do not measure how much damage a code can survive. */
const logoShareLimit: Record<CorrectionLevel, number> = { L: 0.035, M: 0.075, Q: 0.125, H: 0.15 }

const channels = (hex: string) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16))

function luminance(rgb: number[]) {
  const [red, green, blue] = rgb.map((channel) => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function inkSamples(paint: Paint): number[][] {
  if (paint.kind === 'solid') return [channels(paint.color)]
  const from = channels(paint.from)
  const to = channels(paint.to)
  return Array.from({ length: 16 }, (_, index) => from.map((start, i) => start + ((to[i] - start) * index) / 15))
}

export function designWarnings(style: Style, coveredShare = 0): Warning[] {
  const warnings: Warning[] = []
  const background = luminance(channels(style.background ?? '#ffffff'))
  const inks = inkSamples(style.paint)
  if (style.cornerColor) inks.push(channels(style.cornerColor))
  const levels = inks.map(luminance)

  const contrast = Math.min(...levels.map((ink) =>
    (Math.max(ink, background) + 0.05) / (Math.min(ink, background) + 0.05)))
  if (contrast < MINIMUM_CONTRAST) {
    warnings.push({ id: 'contrast', text: 'The code and background colours are too similar. Use a darker code or a lighter background.' })
  }
  if (levels.some((ink) => ink > background)) {
    warnings.push({ id: 'inverted', text: 'Parts of the code are lighter than the background. Many scanners expect dark on light.' })
  }
  if (!style.background) {
    warnings.push({ id: 'transparent', text: 'The background is transparent, so scanning depends on the surface behind it. We checked it on white.' })
  }
  if (style.quietZone < 4) {
    warnings.push({ id: 'quiet-zone', text: 'The quiet zone is under 4 modules. Leave clear space around the code when you use it.' })
  }
  if (coveredShare > logoShareLimit[style.ecl]) {
    warnings.push({ id: 'logo', text: 'This logo covers a large part of the code. A smaller logo is safer.' })
  }
  return warnings
}

/** Suggests only what this design could change. */
export function failureAdvice({ matrix, warnings }: Pick<Design, 'matrix' | 'warnings'>, style: Style, hasLogo: boolean): string {
  const warned = (id: string) => warnings.some((warning) => warning.id === id)
  const ideas: string[] = []
  if (warned('contrast')) ideas.push('more contrast')
  if (warned('inverted')) ideas.push('a dark code on a light background')
  if (hasLogo) ideas.push('a smaller logo')
  if ([style.dots, style.frame, style.centre].some((shape) => shape !== 'square')) ideas.push('simpler shapes')
  if (matrix.version >= DENSE_VERSION) {
    // With a logo, a lower level would trade one risk for another.
    ideas.push(hasLogo || style.ecl === 'L' ? 'shorter content' : 'shorter content or a lower correction level')
  }
  if (!ideas.length) return "Our check couldn't read this design, but it may still scan. Test it with your phone."
  return `Our check couldn't read this design. Try ${new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(ideas)}, then test with your phone.`
}

export const isPngTooSmall = (pixels: number, modules: number, quietZone: number) =>
  pixels / (modules + 2 * quietZone) < MINIMUM_PIXELS_PER_MODULE
