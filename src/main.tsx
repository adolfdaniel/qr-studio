import { createRoot } from 'react-dom/client'
import type { DecodeReply } from './decode.worker'
import { make } from './gate-pure'
const worker = new Worker(new URL('./decode.worker.ts', import.meta.url), { type: 'module' })
worker.onmessage = (e: MessageEvent<DecodeReply>) => { document.title = new TextDecoder().decode(new Uint8Array(e.data.bytes ?? [])) }
const q = make('gate worker café'); const n = (q.getModuleCount() + 8) * 8
const c = document.createElement('canvas'); c.width = c.height = n
const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, n, n); x.translate(32, 32); q.renderTo2dContext(x, 8)
worker.postMessage({ id: 1, data: x.getImageData(0, 0, n, n).data, width: n, height: n })
createRoot(document.getElementById('root')!).render(<p style={{ color: 'rgb(1, 2, 3)' }}>gate</p>)
