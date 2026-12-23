import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { ContentForm } from './components/ContentForm.tsx'
import { DesignControls } from './components/DesignControls.tsx'
import { ExportPanel } from './components/ExportPanel.tsx'
import { LogoControls } from './components/LogoControls.tsx'
import { ProofNotes, ProofSheet, scanText } from './components/Preview.tsx'
import { capacityError, createMatrix } from './matrix.ts'
import { buildPayload } from './payload.ts'
import { placeLogo, renderSvg } from './render.ts'
import { designWarnings } from './safety.ts'
import {
  defaultLogoOptions, defaultStyle, emptyContent,
  type Content, type Design, type Logo, type LogoImage, type LogoOptions, type Style,
} from './types.ts'
import { useScanCheck } from './useScanCheck.ts'

type State = {
  content: Content
  style: Style
  logo: Logo | null
  /** Once chosen by hand, adding an image no longer changes the correction level. */
  levelChosen: boolean
  revision: number
}

type Action =
  | { type: 'content'; content: Content }
  | { type: 'style'; change: Partial<Style> }
  | { type: 'logo-loaded'; image: LogoImage }
  | { type: 'logo-options'; change: Partial<LogoOptions> }
  | { type: 'logo-removed' }

const initialState: State = { content: emptyContent, style: defaultStyle, logo: null, levelChosen: false, revision: 0 }

function change(state: State, action: Action): State {
  const { style, logo, levelChosen } = state
  switch (action.type) {
    case 'content':
      return { ...state, content: action.content }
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

export function App() {
  const [{ content, style, logo, levelChosen, revision }, dispatch] = useReducer(reducer, initialState)
  const [announcement, setAnnouncement] = useState({ text: '', id: 0 })
  const announce = useCallback((text: string) => setAnnouncement(({ id }) => ({ text, id: id + 1 })), [])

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
  useEffect(() => {
    if (scan && scan !== 'checking') announce(scanText[scan])
  }, [scan, announce])

  // Announced once when the code goes away, not on every keystroke.
  const hasDesign = !!design
  const edited = revision > 0
  useEffect(() => {
    if (edited && !hasDesign) announce('No code yet. Check the content.')
  }, [edited, hasDesign, announce])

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
            announce={announce}
          />
        </div>
        {/* On small screens CSS moves the sheet above the controls. It holds nothing focusable. */}
        <div className="proof">
          <ProofSheet design={design} style={style} />
          <ProofNotes design={design} style={style} scan={scan} needsFix={edited && !payload.ok || !!tooLong} />
          <ExportPanel
            design={design}
            revision={revision}
            quietZone={style.quietZone}
            isCurrent={(candidate) => latest.current === candidate}
            latestRevision={() => latest.current}
            announce={announce}
          />
        </div>
      </main>

      <footer>
        <p><strong>These codes are static.</strong> The content is stored in the image itself. Nobody can edit, expire or track it after export, including us.</p>
        <p>Open source under the MIT licence. <a href={`${import.meta.env.BASE_URL}THIRD-PARTY-NOTICES.txt`}>Third-party notices</a></p>
      </footer>

      <div className="visually-hidden" role="status"><span key={announcement.id}>{announcement.text}</span></div>
    </>
  )
}
