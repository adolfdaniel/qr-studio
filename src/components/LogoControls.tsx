import { useEffect, useRef, useState } from 'react'
import { LogoError, readLogo } from '../logo.ts'
import { defaultLogoOptions, type Logo, type LogoImage, type LogoOptions } from '../types.ts'
import { Check, Choice, ColorField, modules, Range } from './fields.tsx'

type Props = {
  logo: Logo | null
  capped: boolean
  onLoad(image: LogoImage): void
  onChange(change: Partial<LogoOptions>): void
  onRemove(): void
  announce(text: string): void
}

export function LogoControls({ logo, capped, onLoad, onChange, onRemove, announce }: Props) {
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const request = useRef(0)
  const input = useRef<HTMLInputElement>(null)

  // A file dropped beside the drop zone would otherwise replace the page and lose the design.
  useEffect(() => {
    const ignore = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
    }
    window.addEventListener('dragover', ignore)
    window.addEventListener('drop', ignore)
    return () => {
      window.removeEventListener('dragover', ignore)
      window.removeEventListener('drop', ignore)
    }
  }, [])

  async function choose(file: File | undefined) {
    if (!file) return
    // Only the newest request counts, so a slow file cannot replace a later one or undo a removal.
    const id = ++request.current
    setError(null)
    try {
      const image = await readLogo(file)
      if (id !== request.current) return
      onLoad(image)
      announce('Centre image added.')
    } catch (reason) {
      if (id !== request.current) return
      const message = reason instanceof LogoError ? reason.message : "This image couldn't be read."
      setError(message)
      announce(message)
    }
  }

  function remove() {
    request.current++
    setError(null)
    onRemove()
    announce('Centre image removed.')
    // The button disappears, so keep the keyboard position nearby.
    input.current?.focus()
  }

  return (
    <section className="section" aria-labelledby="logo-heading">
      <h2 id="logo-heading">Centre image</h2>
      <div className="section-body">
        <div className="grid">
          <label
            className={dragging ? 'dropzone dragging' : 'dropzone'}
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragging(false)
              void choose(event.dataTransfer.files[0])
            }}
          >
            <input
              ref={input}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              aria-describedby={error ? 'logo-help logo-error' : 'logo-help'}
              onChange={(event) => {
                void choose(event.target.files?.[0])
                event.target.value = '' // Lets the same file be chosen again.
              }}
            />
            {logo && <img src={logo.dataUrl} alt="" />}
            <span>{logo ? 'Replace image' : 'Choose or drop an image'}</span>
          </label>
          <p id="logo-help" className="message">PNG, JPEG, WebP or SVG. It stays in this browser.</p>
          {error && <p id="logo-error" className="message error">{error}</p>}
        </div>

        {logo && (
          <>
            <div className="grid">
              <div className="pair">
                <Range label="Image size" value={logo.size} min={10} max={30} format={(size) => `${size}% of the code`} onChange={(size) => onChange({ size })} />
                <Range label="Image padding" value={logo.padding} min={0} max={2} step={0.5} format={modules} onChange={(padding) => onChange({ padding })} />
              </div>
              {capped && <p className="message">This is the largest size that keeps the code's fixed patterns clear.</p>}
            </div>
            <Choice
              legend="Image shape"
              value={logo.shape}
              options={[
                { value: 'square', label: 'Square' },
                { value: 'rounded', label: 'Rounded' },
                { value: 'circle', label: 'Circle' },
              ]}
              onChange={(shape) => onChange({ shape })}
              note={logo.shape === 'circle' ? 'A circle can crop the corners of your image.' : undefined}
            />
            <div className="pair">
              <div className="grid">
                <Check
                  label="Background behind image" checked={logo.plate !== null}
                  onChange={(on) => onChange({ plate: on ? defaultLogoOptions.plate : null })}
                />
                {logo.plate && <ColorField label="Image background colour" value={logo.plate} onChange={(plate) => onChange({ plate })} />}
              </div>
              <button type="button" onClick={remove}>Remove image</button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
