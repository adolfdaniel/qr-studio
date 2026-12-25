import { useLayoutEffect, useRef, useState } from 'react'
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

const EDGE = 8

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

  const message = busy ? 'Preparing…' : result?.revision === revision ? result.text : null
  const section = useRef<HTMLElement>(null)
  const slot = useRef<HTMLDivElement>(null)
  const inUse = useRef<Element>(null)

  // A message held at the bottom of the window moves above the control in use instead of covering it.
  // One too tall to leave the controls enough room stays in its place, and the page scrolls to it.
  // On wide screens four lines may still float. A fifth would hide most of the button above the one in use.
  useLayoutEffect(() => {
    if (!message) return
    const place = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
      const room = matchMedia('(min-width: 60em)').matches ? Math.min(innerHeight / 4, 6 * rem) : innerHeight / 5
      slot.current!.toggleAttribute('data-tight', slot.current!.offsetHeight > room)
      const control = inUse.current!.getBoundingClientRect()
      const covered = innerHeight - control.bottom < slot.current!.offsetHeight + 2 * EDGE
      slot.current!.style.bottom = `${covered && control.top < innerHeight ? innerHeight - control.top + EDGE : EDGE}px`
    }
    const follow = ({ target }: FocusEvent) => {
      inUse.current = target as Element
      place()
    }
    const panel = section.current!
    place()
    if (slot.current!.hasAttribute('data-tight')) slot.current!.firstElementChild!.scrollIntoView({ block: 'nearest' })
    panel.addEventListener('focusin', follow)
    window.addEventListener('scroll', place, { passive: true })
    window.addEventListener('resize', place)
    return () => {
      panel.removeEventListener('focusin', follow)
      window.removeEventListener('scroll', place)
      window.removeEventListener('resize', place)
    }
  }, [message])

  async function run(button: Element, start: (design: Design) => ExportOutcome | Promise<ExportOutcome>, success: string) {
    if (!design || busy) return
    inUse.current = button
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
    <section ref={section} className="export" aria-labelledby="export-heading">
      <h2 id="export-heading">Export</h2>
      <Choice legend="PNG size" value={pixels} options={sizes} onChange={(value) => setPixels(value)} />
      {design && isPngTooSmall(pixels, design.matrix.size, quietZone) && (
        <p className="message">This size leaves under 4 pixels per module. Choose a larger one for this code.</p>
      )}
      <div className="buttons">
        <button {...state} className="primary" onClick={({ currentTarget }) => run(currentTarget, (current) => downloadPng(current, pixels, isCurrent), 'PNG downloaded.')}>
          Download PNG
        </button>
        <button {...state} onClick={({ currentTarget }) => run(currentTarget, (current) => downloadSvg(current, isCurrent), 'SVG downloaded.')}>Download SVG</button>
        <button {...state} onClick={({ currentTarget }) => run(currentTarget, (current) => copyPng(current, pixels, isCurrent), 'PNG copied.')}>Copy PNG</button>
      </div>
      <div ref={slot} className="export-message" data-longest={failures['done-outdated']}>
        {message && <p className={busy ? undefined : 'result'}>{message}</p>}
      </div>
    </section>
  )
}
