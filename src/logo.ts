import { detectType, isComplete } from './imageFile.ts'
import type { LogoImage } from './types.ts'

const MEGABYTE = 1024 * 1024
const MAX_SIDE = 8192
const MAX_PIXELS = 40_000_000
/** Plenty for the largest PNG export, where the logo is at most 30% of 4096 px. */
const STORED_SIDE = 1024

export class LogoError extends Error {}

const UNREADABLE = "This image couldn't be read. It may be damaged. Try another file."

function svgSize(root: Element): [width: number, height: number] | null {
  const viewBox = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number)
  if (viewBox.length === 4 && viewBox.every(Number.isFinite) && viewBox[2] > 0 && viewBox[3] > 0) {
    return [viewBox[2], viewBox[3]]
  }
  const [width, height] = ['width', 'height'].map((name) => {
    const match = /^\s*(\d*\.?\d+)(?:px)?\s*$/.exec(root.getAttribute(name) ?? '')
    return match ? Number(match[1]) : 0
  })
  return width > 0 && height > 0 ? [width, height] : null
}

/** Gives the SVG a definite size. The markup is only parsed here, never added to the page. */
function prepareSvg(source: string) {
  if (/<!ENTITY/i.test(source)) throw new LogoError("SVG files with entities aren't supported. Export it again as a plain SVG.")
  const parsed = new DOMParser().parseFromString(source, 'image/svg+xml')
  const root = parsed.documentElement
  if (parsed.querySelector('parsererror') || root.localName !== 'svg' || root.namespaceURI !== 'http://www.w3.org/2000/svg') {
    throw new LogoError(UNREADABLE)
  }
  // Browsers refuse to redraw these, or leave the HTML out.
  if (parsed.getElementsByTagNameNS('*', 'foreignObject').length) {
    throw new LogoError("SVG files with embedded HTML (foreignObject) aren't supported. Export it again as a plain SVG, or use a PNG.")
  }
  const size = svgSize(root)
  if (!size) throw new LogoError('This SVG has no size. Add a viewBox, or use a PNG instead.')
  const scale = STORED_SIDE / Math.max(...size)
  const width = Math.max(1, Math.round(size[0] * scale))
  const height = Math.max(1, Math.round(size[1] * scale))
  if (!root.hasAttribute('viewBox')) root.setAttribute('viewBox', `0 0 ${size[0]} ${size[1]}`)
  root.setAttribute('width', String(width))
  root.setAttribute('height', String(height))
  return { blob: new Blob([new XMLSerializer().serializeToString(parsed)], { type: 'image/svg+xml' }), width, height }
}

function load(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    // An <img> never runs scripts or fetches external resources from an SVG.
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new LogoError(UNREADABLE))
    image.src = url
  })
}

/** Redraws an uploaded image as a plain PNG, which drops scripts, links and metadata. */
export async function readLogo(file: File): Promise<LogoImage> {
  if (file.size > 5 * MEGABYTE) throw new LogoError('This file is over 5 MB. Choose a smaller image.')
  let bytes: Uint8Array
  try {
    bytes = new Uint8Array(await file.arrayBuffer())
  } catch {
    throw new LogoError(UNREADABLE)
  }
  const type = detectType(bytes)
  if (!type) throw new LogoError('Choose a PNG, JPEG, WebP or SVG image.')
  if (type === 'svg' && file.size > MEGABYTE) throw new LogoError('This SVG is over 1 MB. Simplify it, or use a PNG instead.')

  // Browsers draw a damaged photo as far as it goes, so an <img> alone would accept half an image.
  if (type !== 'svg' && !isComplete(type, bytes)) throw new LogoError(UNREADABLE)

  const svg = type === 'svg' ? prepareSvg(new TextDecoder().decode(bytes)) : null
  const url = URL.createObjectURL(svg ? svg.blob : file)
  try {
    const image = await load(url)
    let width = svg?.width ?? image.naturalWidth
    let height = svg?.height ?? image.naturalHeight
    if (!width || !height) throw new LogoError(UNREADABLE)
    if (Math.max(width, height) > MAX_SIDE || width * height > MAX_PIXELS) {
      throw new LogoError(`This image is ${width} × ${height} pixels. Choose one up to 8192 pixels wide or high and 40 megapixels.`)
    }
    await image.decode()
    const scale = Math.min(1, STORED_SIDE / Math.max(width, height))
    width = Math.max(1, Math.round(width * scale))
    height = Math.max(1, Math.round(height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new LogoError(UNREADABLE)
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, 0, 0, width, height)
    return { dataUrl: canvas.toDataURL('image/png'), width, height }
  } catch (error) {
    throw error instanceof LogoError ? error : new LogoError(UNREADABLE)
  } finally {
    URL.revokeObjectURL(url)
  }
}
