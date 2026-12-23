import { useEffect, useState } from 'react'
import type { DecodeReply, DecodeRequest } from './decode.worker.ts'
import { rasterise } from './raster.ts'
import type { Design } from './types.ts'

type Verdict = 'pass' | 'fail' | 'unavailable'
export type ScanStatus = Verdict | 'checking'

const SETTLE_MS = 250
const TIMEOUT_MS = 5000
// Held exactly level, jsQR often mistakes data for a corner when the corners are styled.
// A camera never holds a code that level, so try a few angles, like a hand would.
const ANGLES = [0, 10, 20, 30]
// One small, coarse picture blurs the details of styled corners and rescues most of the rest.
const COARSE = { pixelsPerModule: 3, angle: 15 }

let worker: Worker | null = null
let lastId = 0
const pending = new Map<number, { resolve(bytes: number[] | null): void; reject(error: Error): void }>()

function restart(reason: string) {
  worker?.terminate()
  worker = null
  for (const { reject } of pending.values()) reject(new Error(reason))
  pending.clear()
}

function startWorker() {
  const started = new Worker(new URL('./decode.worker.ts', import.meta.url), { type: 'module' })
  started.onmessage = ({ data }: MessageEvent<DecodeReply>) => {
    pending.get(data.id)?.resolve(data.bytes)
    pending.delete(data.id)
  }
  started.onerror = () => restart('The decoder failed')
  return started
}

async function decode(image: ImageData): Promise<number[] | null> {
  worker ??= startWorker()
  const id = ++lastId
  let timer = 0
  try {
    return await new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      timer = setTimeout(() => restart('The decoder took too long'), TIMEOUT_MS)
      const request: DecodeRequest = { id, data: image.data, width: image.width, height: image.height }
      worker!.postMessage(request, [image.data.buffer])
    })
  } finally {
    clearTimeout(timer)
  }
}

async function check({ svg, payload, matrix }: Design, quietZone: number, isCurrent: () => boolean): Promise<Verdict> {
  try {
    const modules = matrix.size + 2 * quietZone
    const pixels = Math.min(1600, Math.max(512, modules * 8))
    const attempts = [
      ...ANGLES.map((angle) => ({ pixels, angle })),
      { pixels: modules * COARSE.pixelsPerModule, angle: COARSE.angle },
    ]
    for (const { pixels, angle } of attempts) {
      if (!isCurrent()) break
      const { context, side } = await rasterise(svg, pixels, '#ffffff', angle)
      const bytes = await decode(context.getImageData(0, 0, side, side))
      if (bytes?.length === payload.length && bytes.every((byte, index) => byte === payload[index])) return 'pass'
    }
    return 'fail'
  } catch {
    return 'unavailable'
  }
}

/** Reads the rendered code back. A result is only ever shown for the exact SVG it tested. */
export function useScanCheck(design: Design | null, quietZone: number): ScanStatus | null {
  const [result, setResult] = useState<{ svg: string; status: Verdict } | null>(null)
  const svg = design?.svg

  useEffect(() => {
    if (!design) return
    let current = true
    const timer = setTimeout(async () => {
      const status = await check(design, quietZone, () => current)
      if (current) setResult({ svg: design.svg, status })
    }, SETTLE_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
    // The SVG identifies the design. Edits that leave it unchanged need no new check.
  }, [svg])

  if (!design) return null
  return result?.svg === design.svg ? result.status : 'checking'
}
