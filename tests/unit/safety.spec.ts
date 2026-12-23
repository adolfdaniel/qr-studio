import { expect, test } from '@playwright/test'
import { designWarnings, failureAdvice, isPngTooSmall } from '../../src/safety.ts'
import { createMatrix } from '../../src/matrix.ts'
import { defaultStyle, type Style } from '../../src/types.ts'

const ids = (style: Partial<Style>, share = 0) => designWarnings({ ...defaultStyle, ...style }, share).map(({ id }) => id)

test('the default design has no warnings', () => expect(ids({})).toEqual([]))

test('contrast threshold', () => {
  // WCAG ratios on white: #767676 is 4.54 and #777777 is 4.48.
  expect(ids({ paint: { kind: 'solid', color: '#767676' } })).toEqual([])
  expect(ids({ paint: { kind: 'solid', color: '#777777' } })).toEqual(['contrast'])
})

test('the weakest part of a gradient or corner counts', () => {
  expect(ids({ paint: { kind: 'linear', from: '#000000', to: '#dddddd', angle: 0 } })).toEqual(['contrast'])
  expect(ids({ paint: { kind: 'radial', from: '#dddddd', to: '#000000' } })).toEqual(['contrast'])
  expect(ids({ cornerColor: '#ffcc00' })).toEqual(['contrast'])
  // Neither end matches the background, but the middle passes through it.
  expect(ids({ paint: { kind: 'linear', from: '#000000', to: '#ffffff', angle: 0 }, background: '#808080' })).toContain('contrast')
})

test('inverted colours', () => {
  expect(ids({ paint: { kind: 'solid', color: '#ffffff' }, background: '#000000' })).toEqual(['inverted'])
  expect(ids({ cornerColor: '#ffffff', background: '#777777' })).toContain('inverted')
})

test('transparent backgrounds always warn and are judged against white', () => {
  expect(ids({ background: null })).toEqual(['transparent'])
  expect(ids({ background: null, paint: { kind: 'solid', color: '#eeeeee' } })).toEqual(['contrast', 'transparent'])
})

test('quiet zone threshold', () => {
  expect(ids({ quietZone: 4 })).toEqual([])
  expect(ids({ quietZone: 3 })).toEqual(['quiet-zone'])
})

for (const [ecl, limit] of [['L', 0.035], ['M', 0.075], ['Q', 0.125], ['H', 0.15]] as const) {
  test(`large logo threshold at level ${ecl}`, () => {
    expect(ids({ ecl }, limit - 0.0001)).toEqual([])
    expect(ids({ ecl }, limit + 0.0001)).toEqual(['logo'])
  })
}

test('the logo warning makes no claim about remaining capacity', () => {
  const [{ text }] = designWarnings(defaultStyle, 0.2)
  expect(text).toBe('This logo covers a large part of the code. A smaller logo is safer.')
})

test('PNG size threshold', () => {
  expect(isPngTooSmall(512, 120, 4)).toBe(false) // exactly 4 px
  expect(isPngTooSmall(512, 121, 4)).toBe(true)
})

test('failure advice fits the design', () => {
  const advice = (change: Partial<Style> = {}, { logo = false, text = 'hello' } = {}) => {
    const style = { ...defaultStyle, ...change }
    return failureAdvice({ matrix: createMatrix(text, style.ecl), warnings: designWarnings(style) }, style, logo)
  }
  const suggests = (ideas: string) => `Our check couldn't read this design. Try ${ideas}, then test with your phone.`
  const pale = { kind: 'solid', color: '#eeeeee' } as const
  const long = 'x'.repeat(400)

  expect(advice()).toBe("Our check couldn't read this design, but it may still scan. Test it with your phone.")
  expect(advice({}, { logo: true })).toBe(suggests('a smaller logo'))
  expect(advice({ paint: pale })).toBe(suggests('more contrast'))
  expect(advice({ paint: { kind: 'solid', color: '#ffffff' }, background: '#000000' })).toBe(suggests('a dark code on a light background'))
  for (const shape of [{ dots: 'dot' }, { frame: 'circle' }, { centre: 'rounded' }] as const) {
    expect(advice(shape)).toBe(suggests('simpler shapes'))
  }
  expect(advice({}, { text: long })).toBe(suggests('shorter content or a lower correction level'))
  expect(advice({ ecl: 'L' }, { text: long })).toBe(suggests('shorter content'))
  expect(advice({ paint: pale, dots: 'dot' }, { logo: true, text: long }))
    .toBe(suggests('more contrast, a smaller logo, simpler shapes or shorter content'))
})
