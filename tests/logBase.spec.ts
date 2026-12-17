import katex from 'katex'
import { describe, expect, it } from 'vitest'

import {
  deserializeAtoms,
  latexToRow,
  rowToLatexSource,
  serializeAtoms,
} from '../src/editor/clipboard'
import { type EditorState, emptyState, namedCommand } from '../src/editor/commands'
import { contentMathML } from '../src/editor/exports'
import { type Row, func, group, row, subscript, superscript } from '../src/editor/layout'
import { settleLogBases } from '../src/editor/logBase'
import { importContentMathML } from '../src/editor/mathmlImport'
import { parseRow } from '../src/editor/parse'
import { readPastedData } from '../src/editor/pasteFormats'
import { readPresentation } from '../src/editor/presentationImport'
import { KATEX_EDITOR_OPTIONS, rowToLatex } from '../src/renderers/layoutLatex'
import { presentationMathMLDocument } from '../src/renderers/presentationMathml'
import { json, press, show, type } from './editorHelpers'

const at = (root: Row): EditorState => ({ root, cursor: { path: [], offset: root.length } })
const text = (root: Row) => show(at(root)).replace('‸', '')
const messages = (root: Row) => parseRow(root).diagnostics.map((d) => d.message)

describe('typing a log’s base', () => {
  it('"_" straight after log opens the base, and "(" after it the argument', () => {
    expect(show(type('log_'))).toBe('log_{‸}')
    expect(show(type('log_2('))).toBe('log_{2}(‸)')
    const state = type('y=log_2(x)+1')
    expect(show(state)).toBe('y=log_{2}(x)+1‸')
    expect(json(state)).toEqual(['Equal', 'y', ['Add', ['Log', 'x', 2], 1]])
  })

  it('adds a base to a log already there, keeping its argument', () => {
    const state = press(type('log(x)'), 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', '_2')
    expect(show(state)).toBe('log_{2‸}(x)')
    expect(show(press(state, '('))).toBe('log_{2}(‸x)')
  })

  it('brackets in the base stay in it', () => {
    expect(show(type('log_(a+b'))).toBe('log_{(a+b‸)}')
    expect(show(type('log_2*(a'))).toBe('log_{2·(a‸)}')
    expect(show(type('log_exp(a'))).toBe('log_{exp(a‸)}')
  })

  it('"_" again goes back into the base, and after an exponent too', () => {
    const state = type('log_2', ' ')
    expect(show(state)).toBe('log_{2}‸')
    expect(show(press(state, '_'))).toBe('log_{2‸}')
    expect(show(type('log^2', ' ', '_b(x)'))).toBe('log_{b}^{2}(x)‸')
  })

  it('is only for log: elsewhere "_" is part of a name', () => {
    expect(show(type('logs_2'))).toBe('logs_2‸')
    expect(show(type('mylog_2'))).toBe('mylog_2‸')
    expect(show(type('ln_2'))).toBe('ln_2‸')
    expect(show(type('5{log_'))).toBe('5{log_‸}')
  })

  it('Backspace takes an empty base away', () => {
    expect(show(press(type('log_2'), 'Backspace', 'Backspace'))).toBe('log‸')
  })

  it('\\logbase puts the cursor in the base, round a selection as the argument', () => {
    expect(show(namedCommand('logbase')(emptyState()))).toBe('log_{‸}()')
    const selected = press(type('x+1'), 'SelectAll')
    expect(show(namedCommand('logbase')(selected))).toBe('log_{‸}(x+1)')
  })
})

describe('log(x,2) becomes log_2(x)', () => {
  it('once the cursor leaves the brackets, not before', () => {
    expect(show(type('log(x,2'))).toBe('log(x,2‸)')
    expect(show(type('1+log(x,2)'))).toBe('1+log_{2}(x)‸')
    expect(show(type('log(x,2)+log(y,3)'))).toBe('log_{2}(x)+log_{3}(y)‸')
    expect(show(press(type('log(x,2'), 'ArrowRight', '+1'))).toBe('log_{2}(x)+1‸')
    expect(show(type('log(log(x,2),3)'))).toBe('log_{3}(log_{2}(x))‸')
  })

  it('keeps the cursor in its place elsewhere on the line', () => {
    const written = row('1+log(', '').slice(0, 5)
    const root = [...written, group(row('x,2')), ...row('+', group(row('y')))]
    const inLast: EditorState = { root, cursor: { path: [{ atom: 7, branch: 'body' }], offset: 1 } }
    expect(show(settleLogBases(inLast))).toBe('1+log_{2}(x)+(y‸)')
    expect(show(settleLogBases({ root, cursor: { path: [], offset: 2 } }))).toBe(
      '1+‸log_{2}(x)+(y)',
    )
  })

  it('when its line is left with the cursor inside, the cursor follows what it was in', () => {
    expect(show(settleLogBases(type('log(x,12'), true))).toBe('log_{12‸}(x)')
    expect(show(settleLogBases(press(type('log(x,12'), ...Array(3).fill('ArrowLeft')), true))).toBe(
      'log_{12}(x‸)',
    )
    expect(show(settleLogBases(type('log(x,1/2'), true))).toBe('log_{[1/2‸]}(x)')
  })

  it('leaves what isn’t an argument and a base', () => {
    for (const written of [
      'log(x)',
      'log(x,)',
      'log(,2)',
      'log(x,2,3)',
      'min(x,2)',
      'mylog(x,2)',
    ]) {
      expect(show(type(written))).toBe(`${written}‸`)
    }
  })

  it('means the same', () => {
    const before = [func('log'), group(row('x,2'))]
    const after = settleLogBases(at(before)).root
    expect(text(after)).toBe('log_{2}(x)')
    expect(contentMathML(after)).toBe(contentMathML(before))
  })
})

describe('reading a base', () => {
  it('reads a power of it, and an argument without brackets', () => {
    expect(
      json(at([func('log'), subscript(row('b')), superscript(row('2')), group(row('x'))])),
    ).toEqual(['Power', ['Log', 'x', 'b'], 2])
    expect(json(at([...row('log'), subscript(row('2')), ...row('x')]))).toEqual(['Log', 'x', 2])
  })

  it('reports an empty base, two bases, and a subscript with no log', () => {
    expect(messages([func('log'), subscript(), group(row('x'))])).toEqual(['Empty base of log'])
    expect(messages([func('log'), subscript(row('2')), group(row('x,3'))])).toEqual([
      'log has two bases',
    ])
    expect(messages([...row('lo'), subscript(row('2')), group(row('x'))])).toEqual([
      'A subscript belongs straight after log',
    ])
  })

  it('a variable already called log_k stays one', () => {
    const imported = importContentMathML('<math><ci>log_k</ci></math>')!
    expect(json(at(imported.equations[0]))).toBe('log_k')
    expect(json(at(latexToRow(rowToLatexSource(imported.equations[0]))))).toBe('log_k')
  })
})

describe('drawing, copying and pasting a base', () => {
  const root = () => [func('log'), subscript(row('a+1')), superscript(row('2')), group(row('x'))]

  it('is drawn beside the log, with a power above it', () => {
    const latex = rowToLatex(root())
    expect(latex).toContain('\\nolimits_{')
    const html = katex.renderToString(latex, { ...KATEX_EDITOR_OPTIONS, throwOnError: true })
    expect(html).not.toContain('op-limits')
    for (const typed of ['log_', 'log_2(x)', 'log_2', '']) {
      const drawn = rowToLatex(type(typed).root)
      expect(() =>
        katex.renderToString(drawn, { ...KATEX_EDITOR_OPTIONS, throwOnError: true }),
      ).not.toThrow()
    }
  })

  it('copies as \\log_{…}, which pastes back', () => {
    expect(rowToLatexSource(type('log_2(x)').root)).toBe('\\log_{2}\\left(x\\right)')
    expect(text(latexToRow(rowToLatexSource(root())))).toBe('log_{a+1}^{2}(x)')
    expect(text(deserializeAtoms(serializeAtoms(root()))!)).toBe('log_{a+1}^{2}(x)')
  })

  it.each([
    ['\\log_2(x)', 'log_{2}(x)'],
    ['\\log_{10} x', 'log_{10}x'],
    ['\\log^2_b(x)', 'log_{b}^{2}(x)'],
    ['\\operatorname{log}_b\\left(x\\right)', 'log_{b}(x)'],
    ['log_2(x)', 'log_{2}(x)'],
    ['x_2', 'x_2'],
  ])('reads %s', (latex, expected) => {
    expect(text(latexToRow(latex))).toBe(expected)
  })

  it('reads and writes <logbase>', () => {
    const mathml = contentMathML(type('log_2(x)').root)
    expect(mathml).toContain('<logbase>')
    expect(text(importContentMathML(mathml)!.equations[0])).toBe('log_{2}(x)')
  })

  it.each([
    ['a base', () => type('log_2(x)').root, 'log_{2}(x)'],
    ['a base and a power', root, 'log_{a+1}^{2}(x)'],
    ['a power of the whole', () => type('log_2(x)^3').root, 'log_{2}^{3}(x)'],
  ])('for Word, %s reads back the same', (_, written, expected) => {
    const pasted = readPastedData({
      own: '',
      html: '',
      text: presentationMathMLDocument([written()]),
    })
    if (pasted.kind !== 'presentation') throw new Error(pasted.kind)
    expect(readPresentation(pasted.paste).equations.map(text)).toEqual([expected])
  })
})
