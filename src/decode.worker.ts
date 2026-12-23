import jsQR from 'jsqr'

export type DecodeRequest = { id: number; data: Uint8ClampedArray; width: number; height: number }
export type DecodeReply = { id: number; bytes: number[] | null }

self.onmessage = ({ data: request }: MessageEvent<DecodeRequest>) => {
  // dontInvert: a light-on-dark code must not pass here when many phones would miss it.
  const found = jsQR(request.data, request.width, request.height, { inversionAttempts: 'dontInvert' })
  const reply: DecodeReply = { id: request.id, bytes: found ? found.binaryData : null }
  self.postMessage(reply)
}
