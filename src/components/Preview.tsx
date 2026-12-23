import { useLayoutEffect, useRef } from 'react'
import { finderPath } from '../render.ts'
import { failureAdvice } from '../safety.ts'
import type { Design, Style } from '../types.ts'
import type { ScanStatus } from '../useScanCheck.ts'

const scanText: Record<Exclude<ScanStatus, 'fail'>, string> = {
  checking: 'Checking…',
  pass: "Read correctly by this browser's built-in check. Test with your own phone before printing.",
  unavailable: "The check couldn't run. This design is untested.",
}

export const describeScan = (scan: ScanStatus, design: Design, style: Style, hasLogo: boolean) =>
  scan === 'fail' ? failureAdvice(design, style, hasLogo) : scanText[scan]

const marks: Record<ScanStatus, string> = {
  checking: 'M4 10h.01M10 10h.01M16 10h.01',
  pass: 'M4 10.5l4 4 8-9',
  fail: 'M5 5l10 10M15 5L5 15',
  unavailable: 'M7 7a3 3 0 1 1 4 3c-.7.3-1 .8-1 1.6M10 15.5h.01',
}

function CodeImage({ svg }: { svg: string }) {
  const image = useRef<HTMLImageElement>(null)
  useLayoutEffect(() => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    image.current!.src = url
    return () => URL.revokeObjectURL(url)
  }, [svg])
  return <img ref={image} alt="Preview of your QR code" />
}

type SheetProps = { design: Design | null; style: Style }
type NotesProps = SheetProps & {
  scan: ScanStatus | null
  scanMessage: string | null
  hasLogo: boolean
  /** What to do while there is no code. */
  prompt: string
}

/** The crop marks sit on the edge of the exported image, quiet zone included. */
export function ProofSheet({ design, style }: SheetProps) {
  return (
    <div className="sheet">
      <div className={design && !style.background ? 'trim see-through' : 'trim'}>
        <i /><i /><i /><i />
        {design
          ? <CodeImage svg={design.svg} />
          : (
            <svg className="placeholder" viewBox="-4 -4 33 33" aria-hidden="true">
              <path fillRule="evenodd" d={finderPath(0, 0, 'square', 'square') + finderPath(18, 0, 'square', 'square') + finderPath(0, 18, 'square', 'square')} />
            </svg>
          )}
      </div>
    </div>
  )
}

export function ProofNotes({ design, style, scan, scanMessage, hasLogo, prompt }: NotesProps) {
  if (!design) {
    return (
      <div className="notes">
        <p className="slug">No code yet</p>
        <p>{prompt}</p>
      </div>
    )
  }
  const { matrix, payload, warnings } = design
  const inks = style.paint.kind === 'solid' ? [style.paint.color] : [style.paint.from, style.paint.to]
  const strip = [...inks, style.cornerColor, style.background].filter((colour) => colour !== null)
  return (
    <div className="notes">
      <div className="slug">
        <span>Version {matrix.version}</span>
        <span>{matrix.size} × {matrix.size}</span>
        <span>Level {style.ecl}</span>
        <span>{payload.length.toLocaleString('en')} bytes</span>
        <span className="strip" aria-hidden="true">
          {strip.map((colour, index) => <i key={index} style={{ background: colour }} />)}
        </span>
      </div>
      {scan && (
        <p className={`scan ${scan}`} data-pass={scanText.pass} data-fail={failureAdvice(design, style, hasLogo)}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d={marks[scan]} /></svg>
          <span>{scanMessage}</span>
        </p>
      )}
      {warnings.length > 0 && (
        <ul className="warnings" aria-label="Design warnings">
          {warnings.map(({ id, text }) => <li key={id}>{text}</li>)}
        </ul>
      )}
    </div>
  )
}
