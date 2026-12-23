import { readFileSync } from 'node:fs'
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'

const wasm = readFileSync(new URL('../node_modules/zxing-wasm/dist/reader/zxing_reader.wasm', import.meta.url))

/** Decodes with zxing, independently of the app's encoder and jsQR, without any network access. */
export async function decodePng(png: Uint8Array) {
  const realFetch = globalThis.fetch
  globalThis.fetch = () => { throw new Error('The test decoder must not use the network') }
  try {
    await prepareZXingModule({
      overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer },
      fireImmediately: true,
    })
    // The character set stays at its default. Forcing UTF-8 would hide an encoding problem.
    const results = await readBarcodes(png, { formats: ['QRCode'], tryHarder: true })
    return results.map(({ text, bytes, version }) => ({ text, bytes, version }))
  } finally {
    globalThis.fetch = realFetch
  }
}
