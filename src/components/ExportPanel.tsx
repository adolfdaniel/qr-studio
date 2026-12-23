import { useState } from 'react'
import { copyPng, downloadPng, downloadSvg, type ExportOutcome, type IsCurrent } from '../raster.ts'
import { isPngTooSmall } from '../safety.ts'
import type { Design } from '../types.ts'
import { Choice } from './fields.tsx'

const sizes = [512, 1024, 2048, 4096].map((value) => ({ value, label: `${value} px` }))

const failures: Record<Exclude<ExportOutcome, 'done'>, string> = {
  'done-outdated': 'Copied, but the design has changed since. Copy again for the latest version.',
  cancelled: 'Export cancelled because the design changed.',
  unavailable: "Copying isn't available here. Download the PNG instead.",
  failed: "The PNG couldn't be created. Try a smaller size.",
}

type Props = {
  design: Design | null
  revision: number
  quietZone: number
  isCurrent: IsCurrent
  latestRevision(): number
  announce(text: string): void
}

export function ExportPanel({ design, revision, quietZone, isCurrent, latestRevision, announce }: Props) {
  const [pixels, setPixels] = useState(1024)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ text: string; revision: number } | null>(null)

  async function run(start: (design: Design) => ExportOutcome | Promise<ExportOutcome>, success: string) {
    if (!design || busy) return
    setBusy(true)
    setResult(null)
    const outcome = await start(design)
    const text = outcome === 'done' ? success : failures[outcome]
    setBusy(false)
    setResult({ text, revision: latestRevision() })
    announce(text)
  }

  // While busy the buttons stay focusable, so the keyboard position is not lost.
  const state = { type: 'button', disabled: !design, 'aria-disabled': busy || undefined } as const

  return (
    <section className="export" aria-labelledby="export-heading">
      <h2 id="export-heading">Export</h2>
      <Choice legend="PNG size" value={pixels} options={sizes} onChange={(value) => setPixels(value)} />
      {design && isPngTooSmall(pixels, design.matrix.size, quietZone) && (
        <p className="message">This size leaves under 4 pixels per module. Choose a larger one for this code.</p>
      )}
      <div className="buttons">
        <button {...state} className="primary" onClick={() => run((current) => downloadPng(current, pixels, isCurrent), 'PNG downloaded.')}>
          Download PNG
        </button>
        <button {...state} onClick={() => run((current) => downloadSvg(current, isCurrent), 'SVG downloaded.')}>Download SVG</button>
        <button {...state} onClick={() => run((current) => copyPng(current, pixels, isCurrent), 'PNG copied.')}>Copy PNG</button>
      </div>
      {busy && <p className="message export-message">Preparing…</p>}
      {result?.revision === revision && <p className="message result export-message">{result.text}</p>}
    </section>
  )
}
