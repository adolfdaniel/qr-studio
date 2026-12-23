import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { ContentForm } from './components/ContentForm.tsx'
import { DesignControls } from './components/DesignControls.tsx'
import { ExportPanel } from './components/ExportPanel.tsx'
import { LogoControls } from './components/LogoControls.tsx'
import { describeScan, ProofNotes, ProofSheet } from './components/Preview.tsx'
import { capacityError, createMatrix } from './matrix.ts'
import { buildPayload } from './payload.ts'
import { placeLogo, renderSvg } from './render.ts'
import { designWarnings } from './safety.ts'
import {
  defaultLogoOptions, defaultStyle, emptyContent,
  type Content, type ContentType, type Design, type Logo, type LogoImage, type LogoOptions, type Style,
} from './types.ts'
import { useFitsWindow } from './useFitsWindow.ts'
import { useScanCheck } from './useScanCheck.ts'

const ANNOUNCE_DELAY_MS = 500

type State = {
  content: Content
  style: Style
  logo: Logo | null
  /** Once chosen by hand, adding an image no longer changes the correction level. */
  levelChosen: boolean
  /** Types whose fields were edited. The others are still blank, so nothing in them is missing yet. */
  started: ReadonlySet<ContentType>
  revision: number
}

type Action =
  | { type: 'content'; content: Content }
  | { type: 'style'; change: Partial<Style> }
  | { type: 'logo-loaded'; image: LogoImage }
  | { type: 'logo-options'; change: Partial<LogoOptions> }
  | { type: 'logo-removed' }

const initialState: State = {
  content: emptyContent, style: defaultStyle, logo: null, levelChosen: false, started: new Set(), revision: 0,
}

function change(state: State, action: Action): State {
  const { style, logo, levelChosen } = state
  switch (action.type) {
    case 'content': {
      const { content } = action
      const switched = content.type !== state.content.type
      return { ...state, content, started: switched ? state.started : new Set(state.started).add(content.type) }
    }
    case 'style':
      return { ...state, style: { ...style, ...action.change }, levelChosen: levelChosen || 'ecl' in action.change }
    case 'logo-loaded':
      return {
        ...state,
        logo: { ...(logo ?? defaultLogoOptions), ...action.image },
        style: levelChosen ? style : { ...style, ecl: 'H' },
      }
    case 'logo-options':
      return logo ? { ...state, logo: { ...logo, ...action.change } } : state
    case 'logo-removed':
      return { ...state, logo: null, style: levelChosen ? style : { ...style, ecl: defaultStyle.ecl } }
  }
}

const reducer = (state: State, action: Action & { revision: number }): State =>
  ({ ...change(state, action), revision: action.revision })

/** `id` makes a repeated message count as new. */
function useAnnouncer() {
  const [message, setMessage] = useState({ text: '', id: 0 })
  const announce = useCallback((text: string) => setMessage(({ id }) => ({ text, id: id + 1 })), [])
  return [<span key={message.id}>{message.text}</span>, announce] as const
}

export function App() {
  const [{ content, style, logo, levelChosen, started, revision }, dispatch] = useReducer(reducer, initialState)
  // Separate, so a scan result cannot replace "PNG downloaded." before it is read out.
  const [codeMessage, announceCode] = useAnnouncer()
  const [actionMessage, announceAction] = useAnnouncer()

  // Changes before React renders, so a running export can never miss an edit.
  const latest = useRef(0)
  const edit = (action: Action) => {
    latest.current += 1
    dispatch({ ...action, revision: latest.current })
  }

  const payload = useMemo(() => buildPayload(content), [content])
  const tooLong = payload.ok ? capacityError(payload.bytes.length, style.ecl) : null
  const text = payload.ok && !tooLong ? payload.text : null
  const minimumVersion = logo ? 2 : 1
  const matrix = useMemo(
    () => (text === null ? null : createMatrix(text, style.ecl, minimumVersion)),
    [text, style.ecl, minimumVersion],
  )
  const design = useMemo((): Design | null => {
    if (!payload.ok || !matrix) return null
    const placement = logo && placeLogo(matrix, logo)
    return {
      revision,
      svg: renderSvg(matrix, style, logo, placement),
      payload: payload.bytes,
      warnings: designWarnings(style, placement?.coveredShare),
      matrix,
      logoCapped: !!placement?.capped,
    }
  }, [payload, matrix, style, logo, revision])

  const scan = useScanCheck(design, style.quietZone)
  const scanMessage = scan && design && describeScan(scan, design, style, !!logo)
  useEffect(() => {
    if (scanMessage && scan !== 'checking') announceCode(scanMessage)
  }, [scan, scanMessage, announceCode])

  let prompt = 'Fill in the content to see your code.'
  if (tooLong) prompt = 'The content is too long for this correction level.'
  else if (!payload.ok && started.has(content.type)) prompt = Object.values(payload.errors).join(' ')

  const announcedPrompt = design || !revision ? null : prompt
  useEffect(() => {
    if (!announcedPrompt) return
    // Waits for a pause in typing, because some messages count the characters.
    const timer = setTimeout(() => announceCode(`No code yet. ${announcedPrompt}`), ANNOUNCE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [announcedPrompt, announceCode])

  const proof = useRef<HTMLDivElement>(null)
  const fits = useFitsWindow(proof)

  return (
    <>
      <header className="masthead">
        <h1>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.5" /><path d="M12 0v24M0 12h24" /></svg>
          qr-studio
        </h1>
        <p>Make a QR code that is yours. Everything happens in this browser: no uploads, no accounts, no tracking.</p>
      </header>

      <main>
        <div className="controls">
          <ContentForm
            content={content}
            errors={payload.ok ? {} : payload.errors}
            hints={payload.ok ? payload.hints : {}}
            capacityError={tooLong}
            onChange={(next) => edit({ type: 'content', content: next })}
          />
          <DesignControls
            style={style}
            correctionRaised={!!logo && !levelChosen}
            onChange={(next) => edit({ type: 'style', change: next })}
          />
          <LogoControls
            logo={logo}
            capped={!!design?.logoCapped}
            onLoad={(image) => edit({ type: 'logo-loaded', image })}
            onChange={(next) => edit({ type: 'logo-options', change: next })}
            onRemove={() => edit({ type: 'logo-removed' })}
            announce={announceAction}
          />
        </div>
        {/* On small screens CSS moves the sheet above the controls. It holds nothing focusable. */}
        <div ref={proof} className={fits ? 'proof fits' : 'proof'}>
          <ProofSheet design={design} style={style} />
          <ProofNotes design={design} style={style} scan={scan} scanMessage={scanMessage} hasLogo={!!logo} prompt={prompt} />
          <ExportPanel
            design={design}
            revision={revision}
            quietZone={style.quietZone}
            isCurrent={(candidate) => latest.current === candidate}
            latestRevision={() => latest.current}
            announce={announceAction}
          />
        </div>
      </main>

      <footer>
        <p><strong>These codes are static.</strong> The content is stored in the image itself. Nobody can edit, expire or track it after export, including us.</p>
        <p>Open source under the MIT licence. <a href={`${import.meta.env.BASE_URL}THIRD-PARTY-NOTICES.txt`}>Third-party notices</a></p>
      </footer>

      <div className="visually-hidden" role="status" aria-label="Code status">{codeMessage}</div>
      <div className="visually-hidden" role="status" aria-label="Action status">{actionMessage}</div>
    </>
  )
}
