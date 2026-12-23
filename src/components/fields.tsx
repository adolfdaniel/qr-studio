import { useId, useState, type ReactNode } from 'react'

type TextFieldProps = {
  label: string
  value: string
  onChange(value: string): void
  /** Called on the first sign of use, so untouched fields stay quiet. */
  onTouch(): void
  error?: string
  hint?: string
  rows?: number
  type?: 'text' | 'tel' | 'email' | 'url'
}

export function TextField({ label, value, onChange, onTouch, error, hint, rows, type = 'text' }: TextFieldProps) {
  const id = useId()
  const message = error ?? hint
  const shared = {
    id,
    value,
    onChange: (event: { target: { value: string } }) => {
      onTouch()
      onChange(event.target.value)
    },
    onBlur: onTouch,
    'aria-invalid': !!error,
    'aria-describedby': message ? `${id}-message` : undefined,
    autoComplete: 'off',
    autoCapitalize: 'off',
    spellCheck: false,
  }
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {/* type="email" would hide spaces and convert Unicode domains, so only the keyboard is hinted. */}
      {rows
        // Browsers only scroll to the caret, which can leave the box itself partly out of view.
        ? <textarea rows={rows} {...shared} onFocus={(event) => event.target.scrollIntoView({ block: 'nearest' })} />
        : <input type="text" inputMode={type} {...shared} />}
      {message && <p id={`${id}-message`} className={error ? 'message error' : 'message'}>{message}</p>}
    </div>
  )
}

type ChoiceProps<T> = {
  legend: string
  value: T
  options: { value: T; label: string; swatch?: ReactNode }[]
  onChange(value: T): void
  note?: string
}

export function Choice<T extends string | number>({ legend, value, options, onChange, note }: ChoiceProps<T>) {
  const name = useId()
  return (
    <fieldset className="choice" aria-describedby={note ? `${name}-note` : undefined}>
      <legend>{legend}</legend>
      <div className="options">
        {options.map((option) => (
          <label key={option.value} className="option">
            <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} />
            {option.swatch}
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      {note && <p id={`${name}-note`} className="message">{note}</p>}
    </fieldset>
  )
}

export const modules = (count: number) => `${count} ${count === 1 ? 'module' : 'modules'}`

type RangeProps = {
  label: string
  value: number
  min: number
  max: number
  step?: number
  /** Turns the number into words, for example "4 modules". */
  format(value: number): string
  onChange(value: number): void
}

export function Range({ label, value, min, max, step = 1, format, onChange }: RangeProps) {
  const id = useId()
  return (
    <div className="field range">
      <label htmlFor={id}>{label}</label>
      <span aria-hidden="true">{format(value)}</span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={format(value)}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  )
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange(value: string): void }) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const normalise = (text: string) => {
    const hex = text.trim().replace(/^#?/, '#').toLowerCase()
    if (/^#[0-9a-f]{3}$/.test(hex)) return hex.replace(/[0-9a-f]/g, '$&$&')
    return /^#[0-9a-f]{6}$/.test(hex) ? hex : null
  }
  const invalid = draft !== null && !normalise(draft)
  return (
    <div className="field colour">
      <label htmlFor={id}>{label}</label>
      <div className="colour-inputs">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={value}
          onChange={(event) => {
            setDraft(null)
            onChange(event.target.value)
          }}
        />
        <input
          id={id}
          type="text"
          value={draft ?? value}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-message` : undefined}
          onChange={(event) => {
            setDraft(event.target.value)
            const hex = normalise(event.target.value)
            if (hex && hex !== value) onChange(hex)
          }}
          onBlur={() => { if (!invalid) setDraft(null) }}
        />
      </div>
      {invalid && <p id={`${id}-message`} className="message error">Use a hex colour like #1a2b3c. Still using {value}.</p>}
    </div>
  )
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange(checked: boolean): void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  )
}
