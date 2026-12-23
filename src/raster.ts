import type { Design } from './types.ts'

export type ExportOutcome = 'done' | 'done-outdated' | 'cancelled' | 'unavailable' | 'failed'
export type IsCurrent = (revision: number) => boolean

class StaleExport extends Error {}

/** Draws the exact SVG we export. The background and rotation are only for checking it. */
export async function rasterise(svg: string, pixels: number, background?: string, degrees = 0) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    const angle = degrees * Math.PI / 180
    const side = Math.ceil(pixels * (Math.cos(angle) + Math.sin(angle)))
    canvas.width = canvas.height = side
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is not available')
    if (background) {
      context.fillStyle = background
      context.fillRect(0, 0, side, side)
    }
    if (degrees) {
      context.translate(side / 2, side / 2)
      context.rotate(angle)
      context.translate(-pixels / 2, -pixels / 2)
    }
    context.drawImage(image, 0, 0, pixels, pixels)
    return { canvas, context, side }
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function svgToPng(svg: string, pixels: number) {
  const { canvas } = await rasterise(svg, pixels)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('The browser could not create the PNG')
  return blob
}

async function renderCurrent(design: Design, pixels: number, isCurrent: IsCurrent) {
  if (!isCurrent(design.revision)) throw new StaleExport()
  const blob = await svgToPng(design.svg, pixels)
  if (!isCurrent(design.revision)) throw new StaleExport()
  return blob
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  // Some browsers start reading the blob after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export function downloadSvg(design: Design, isCurrent: IsCurrent): ExportOutcome {
  if (!isCurrent(design.revision)) return 'cancelled'
  saveBlob(new Blob([design.svg], { type: 'image/svg+xml' }), 'qr-code.svg')
  return 'done'
}

export async function downloadPng(design: Design, pixels: number, isCurrent: IsCurrent): Promise<ExportOutcome> {
  try {
    const blob = await renderCurrent(design, pixels, isCurrent)
    // No await between this check and the save, so an edit cannot slip in.
    if (!isCurrent(design.revision)) return 'cancelled'
    saveBlob(blob, 'qr-code.png')
    return 'done'
  } catch (error) {
    return error instanceof StaleExport ? 'cancelled' : 'failed'
  }
}

/** Call directly from a click handler: Safari needs write() to start during the click. */
export async function copyPng(design: Design, pixels: number, isCurrent: IsCurrent): Promise<ExportOutcome> {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') return 'unavailable'
  const png = renderCurrent(design, pixels, isCurrent)
  png.catch(() => {}) // Handled below. This avoids an unhandled rejection.
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
    return isCurrent(design.revision) ? 'done' : 'done-outdated'
  } catch {
    // Browsers may replace our rejection with their own error, so ask the image promise.
    const reason: unknown = await png.then(() => null, (error) => error)
    if (reason instanceof StaleExport) return 'cancelled'
    return reason ? 'failed' : 'unavailable'
  }
}
