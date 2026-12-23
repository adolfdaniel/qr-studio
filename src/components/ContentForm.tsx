import { useState } from 'react'
import type { Content, ContentType, FieldMessages } from '../types.ts'
import { Check, Choice, TextField } from './fields.tsx'

const types: { value: ContentType; label: string }[] = [
  { value: 'text', label: 'Link or text' },
  { value: 'wifi', label: 'Wi-Fi' },
  { value: 'contact', label: 'Contact' },
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' },
  { value: 'sms', label: 'SMS' },
]

type Props = {
  content: Content
  errors: FieldMessages
  hints: FieldMessages
  capacityError: string | null
  onChange(content: Content): void
}

type TextFieldOptions = { rows?: number; type?: 'tel' | 'email' | 'url' }

export function ContentForm({ content, errors, hints, capacityError, onChange }: Props) {
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set())
  const { type } = content
  const draft = content[type] as Record<string, string | boolean>

  const set = (field: string, value: string | boolean) => onChange({ ...content, [type]: { ...draft, [field]: value } })
  const field = (name: string, label: string, options: TextFieldOptions = {}) => {
    const key = `${type}.${name}`
    return (
      <TextField
        key={key}
        label={label}
        value={draft[name] as string}
        error={touched.has(key) ? errors[name] : undefined}
        hint={hints[name]}
        onTouch={() => setTouched((keys) => (keys.has(key) ? keys : new Set(keys).add(key)))}
        onChange={(value) => set(name, value)}
        {...options}
      />
    )
  }

  return (
    <section className="section" aria-labelledby="content-heading">
      <h2 id="content-heading">Content</h2>
      <div className="section-body">
        <Choice legend="What should the code do?" value={type} options={types} onChange={(next) => onChange({ ...content, type: next })} />
        <div className="grid">
          {type === 'text' && field('text', 'Web address or text', { rows: 3 })}
          {type === 'wifi' && (
            <>
              {field('ssid', 'Network name')}
              <Choice
                legend="Security"
                value={content.wifi.security}
                options={[
                  { value: 'WPA', label: 'WPA/WPA2/WPA3 mixed' },
                  { value: 'WEP', label: 'WEP' },
                  { value: 'nopass', label: 'None' },
                ]}
                onChange={(security) => set('security', security)}
              />
              {content.wifi.security !== 'nopass' && field('password', 'Password')}
              <Check label="Hidden network" checked={content.wifi.hidden} onChange={(hidden) => set('hidden', hidden)} />
            </>
          )}
          {type === 'contact' && (
            <>
              <div className="pair">
                {field('firstName', 'First name')}
                {field('lastName', 'Last name')}
              </div>
              <div className="pair">
                {field('organisation', 'Organisation')}
                {field('title', 'Job title')}
              </div>
              <div className="pair">
                {field('phone', 'Phone number', { type: 'tel' })}
                {field('email', 'Email address', { type: 'email' })}
              </div>
              {field('website', 'Website', { type: 'url' })}
            </>
          )}
          {type === 'email' && (
            <>
              {field('address', 'Email address', { type: 'email' })}
              {field('subject', 'Subject (optional)')}
              {field('body', 'Message (optional)', { rows: 3 })}
            </>
          )}
          {type === 'phone' && field('number', 'Phone number', { type: 'tel' })}
          {type === 'sms' && (
            <>
              {field('number', 'Phone number', { type: 'tel' })}
              {field('message', 'Message (optional)', { rows: 3 })}
            </>
          )}
        </div>
        {capacityError && <p className="message error">{capacityError}</p>}
      </div>
    </section>
  )
}
