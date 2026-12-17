// Which editing command a key press runs. Navigation keys (arrows,
// Home/End) are handled by MathField directly; undo/redo, Enter (new line,
// when not in a piecewise) and "\" command mode by the workbench.

import {
  type Command,
  absBar,
  closeParen,
  closeUnits,
  deleteBackward,
  deleteForward,
  exitStructure,
  insertFraction,
  insertSuperscript,
  insertUnits,
  newPiece,
  nextPlaceholder,
  openParen,
  typeEquals,
  typeSymbol,
} from './commands'
import { KEY_SYMBOLS } from './operators'

export interface KeyLike {
  key: string
  shiftKey?: boolean
}

const SYMBOL_KEYS = /^[A-Za-z0-9_.+\-=,]$/

// The character a key types into the equation, if it types one: "*" is
// shown as "·", "&" as "∧" and "!" as "¬" (see operators.ts).
export function typedText(event: KeyLike): string | null {
  if (SYMBOL_KEYS.test(event.key)) return event.key
  if (event.key in KEY_SYMBOLS) return KEY_SYMBOLS[event.key]
  return event.key === '*' ? '·' : null
}

// Keys that belong to text being composed (a dead key and the key after it, an
// input method): the browser delivers the result as text, not as these keys.
// Safari reports the last one outside the composition, with key code 229.
export function isComposingKey(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229
}

const SUPERSCRIPT_CHARACTERS = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻'
const PLAIN_CHARACTERS = '0123456789+-'

// The keys that text from the browser stands for. Where ^ is a dead key it
// comes joined to the next character if the two make one: ê for ^ then e, and
// on Linux ² for ^ then 2.
export function keysForText(text: string): string[] {
  return Array.from(text.normalize('NFC')).flatMap((character) => {
    const superscript = SUPERSCRIPT_CHARACTERS.indexOf(character)
    if (superscript >= 0) return ['^', PLAIN_CHARACTERS[superscript]]
    if (character === 'ˆ') return ['^']
    const [base, ...accents] = character.normalize('NFD')
    return accents.length === 1 && accents[0] === '\u0302' ? ['^', base] : [character]
  })
}

export function commandForKey(event: KeyLike): Command | null {
  const { key } = event

  const text = typedText(event)
  if (text === '=') return typeEquals
  if (text !== null) return typeSymbol(text)

  switch (key) {
    case '/':
      return insertFraction
    case '^':
      return insertSuperscript
    case '(':
      return openParen
    case ')':
      return closeParen
    case '{':
      return insertUnits
    case '}':
      return closeUnits
    case '|':
      return absBar
    case ' ':
      return exitStructure
    case 'Backspace':
      return deleteBackward
    case 'Delete':
      return deleteForward
    case 'Tab':
      return nextPlaceholder(event.shiftKey ? 'backward' : 'forward')
    case 'Enter':
      // A new piece inside a piecewise; otherwise unused (a new line).
      return event.shiftKey ? null : newPiece
    default:
      return null
  }
}
