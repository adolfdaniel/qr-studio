import { dotsPath, finderPath } from '../render.ts'
import type { CorrectionLevel, DotShape, Paint, PlainShape, Style } from '../types.ts'
import { Check, Choice, ColorField, modules, Range } from './fields.tsx'

const sample = ['11010', '01110', '10011', '11001', '01011']
const dotShapes: [DotShape, string][] =
  [['square', 'Square'], ['rounded', 'Rounded'], ['dot', 'Dots'], ['connected', 'Connected'], ['bars', 'Bars']]
const plainShapes: [PlainShape, string][] = [['square', 'Square'], ['rounded', 'Rounded'], ['circle', 'Circle']]

const swatch = (path: string, size: number) => (
  <svg className="swatch" viewBox={`0 0 ${size} ${size}`} aria-hidden="true"><path fillRule="evenodd" d={path} /></svg>
)

const dotOptions = dotShapes.map(([value, label]) => ({
  value, label, swatch: swatch(dotsPath(5, (row, column) => sample[row][column] === '1', value), 5),
}))
const frameOptions = plainShapes.map(([value, label]) => ({ value, label, swatch: swatch(finderPath(0, 0, value, 'square'), 7) }))
const centreOptions = plainShapes.map(([value, label]) => ({ value, label, swatch: swatch(finderPath(0, 0, 'square', value), 7) }))

const levels: { value: CorrectionLevel; label: string }[] = [
  { value: 'L', label: 'L, low' },
  { value: 'M', label: 'M, medium' },
  { value: 'Q', label: 'Q, high' },
  { value: 'H', label: 'H, highest' },
]

const firstCornerColor = '#a32a14'

type Props = { style: Style; correctionRaised: boolean; onChange(change: Partial<Style>): void }

export function DesignControls({ style, correctionRaised, onChange }: Props) {
  const { paint } = style
  const first = paint.kind === 'solid' ? paint.color : paint.from
  const second = paint.kind === 'solid' ? '#a32a14' : paint.to

  const setKind = (kind: Paint['kind']) => {
    if (kind === 'solid') onChange({ paint: { kind, color: first } })
    else if (kind === 'linear') onChange({ paint: { kind, from: first, to: second, angle: 45 } })
    else onChange({ paint: { kind, from: first, to: second } })
  }

  return (
    <section className="section" aria-labelledby="design-heading">
      <h2 id="design-heading">Design</h2>
      <div className="section-body">
        <Choice legend="Dots" value={style.dots} options={dotOptions} onChange={(dots) => onChange({ dots })} />
        <div className="pair">
          <Choice legend="Corner frame" value={style.frame} options={frameOptions} onChange={(frame) => onChange({ frame })} />
          <Choice legend="Corner centre" value={style.centre} options={centreOptions} onChange={(centre) => onChange({ centre })} />
        </div>

        <Choice
          legend="Code colour style"
          value={paint.kind}
          options={[
            { value: 'solid', label: 'Solid' },
            { value: 'linear', label: 'Linear gradient' },
            { value: 'radial', label: 'Radial gradient' },
          ]}
          onChange={setKind}
        />
        <div className="pair">
          {paint.kind === 'solid'
            ? <ColorField key="solid" label="Code colour" value={paint.color} onChange={(color) => onChange({ paint: { ...paint, color } })} />
            : (
              <>
                <ColorField
                  key="from"
                  label={paint.kind === 'linear' ? 'Start colour' : 'Inner colour'}
                  value={paint.from}
                  onChange={(from) => onChange({ paint: { ...paint, from } })}
                />
                <ColorField
                  key="to"
                  label={paint.kind === 'linear' ? 'End colour' : 'Outer colour'}
                  value={paint.to}
                  onChange={(to) => onChange({ paint: { ...paint, to } })}
                />
              </>
            )}
        </div>
        {paint.kind === 'linear' && (
          <Range
            label="Gradient angle" value={paint.angle} min={0} max={345} step={15} format={(angle) => `${angle}°`}
            onChange={(angle) => onChange({ paint: { ...paint, angle } })}
          />
        )}

        <div className="pair">
          <div className="grid">
            <Check
              label="Separate corner colour" checked={style.cornerColor !== null}
              onChange={(on) => onChange({ cornerColor: on ? firstCornerColor : null })}
            />
            {/* Stays in the page so CSS can keep its room, or the proof jumps when the controls get shorter. */}
            <div className="corner-colour" hidden={!style.cornerColor}>
              <ColorField
                key={String(!!style.cornerColor)} label="Corner colour" value={style.cornerColor ?? firstCornerColor}
                onChange={(cornerColor) => onChange({ cornerColor })}
              />
            </div>
          </div>
          <div className="grid">
            <Check
              label="Transparent background" checked={style.background === null}
              onChange={(on) => onChange({ background: on ? null : '#ffffff' })}
            />
            {style.background && (
              <ColorField label="Background colour" value={style.background} onChange={(background) => onChange({ background })} />
            )}
          </div>
        </div>

        <Range
          label="Quiet zone" value={style.quietZone} min={0} max={10}
          format={modules}
          onChange={(quietZone) => onChange({ quietZone })}
        />
        <Choice
          legend="Error correction" value={style.ecl} options={levels} onChange={(ecl) => onChange({ ecl })}
          note={correctionRaised
            ? 'Set to H because you added an image. You can change it.'
            : 'Higher levels cope better with dirt or a centre image, but make the code denser.'}
        />
      </div>
    </section>
  )
}
