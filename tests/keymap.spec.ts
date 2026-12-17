import { describe, expect, it } from 'vitest'

import { keysForText } from '../src/editor/keymap'

describe('text from the browser, as keys', () => {
  it.each([
    ['^', ['^']],
    ['ˆ', ['^']],
    ['^2', ['^', '2']],
    ['ê', ['^', 'e']],
    ['e\u0302', ['^', 'e']],
    ['Â', ['^', 'A']],
    ['²', ['^', '2']],
    ['⁻', ['^', '-']],
    ['{|', ['{', '|']],
  ])('%s', (text, keys) => {
    expect(keysForText(text)).toEqual(keys)
  })

  it('leaves other accents as they are, for the editor to ignore', () => {
    expect(keysForText('éế')).toEqual(['é', 'ế'])
  })
})
