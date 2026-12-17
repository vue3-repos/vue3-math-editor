// A logarithm's base, in a subscript straight after "log": log_2(x). The
// subscript is an atom of its own (layout.ts), as an exponent is, and belongs
// to the log before it, whether that is typed letters or a function atom.
//
// log(x,2) means the same and can still be typed. Once the cursor has left
// its brackets it is settled into the subscript form (as names are,
// names.ts), so that a base is always shown in one way.

import type { Cursor } from './cursor'
import { nameRuns } from './identifiers'
import {
  type Atom,
  type Row,
  type RowPath,
  type RowPathSegment,
  childRows,
  setChildRow,
  subscript,
} from './layout'

// Whether atoms end at `offset` with a "log": typed as a whole name, or the
// function atom. Not the log of "mylog", or of "logs".
export function logEndsAt(row: Row, offset: number): boolean {
  const before = row[offset - 1]
  if (before?.kind === 'function') return before.name === 'log'
  return nameRuns(row).some((run) => run.end === offset && run.functionName === 'log')
}

interface EditorLike {
  root: Row
  cursor: Cursor
  anchor?: Cursor | null
}

interface WrittenBase {
  // Where the subscript goes (after "log"), and the brackets' place.
  at: number
  brackets: number
  argument: Row
  base: Row
}

// The log(x,b), or log^n(x,b), whose brackets are the atom at `index`: just
// the two arguments, neither of them empty, and no subscript yet.
function writtenBase(row: Row, index: number): WrittenBase | null {
  const brackets = row[index]
  if (brackets.kind !== 'group' || brackets.open !== '(') return null
  const at = row[index - 1]?.kind === 'superscript' ? index - 1 : index
  if (!logEndsAt(row, at)) return null

  const isComma = (atom: Atom) => atom.kind === 'symbol' && atom.value === ','
  const comma = brackets.body.findIndex(isComma)
  const argument = brackets.body.slice(0, comma)
  const base = brackets.body.slice(comma + 1)
  if (comma < 1 || base.length === 0 || base.some(isComma)) return null
  return { at, brackets: index, argument, base }
}

// The state with every log(x,b) the cursor isn't inside (none, with
// `cursorAway`: its line is no longer being edited) as log_b(x). Returns the
// same state when nothing changes.
export function settleLogBases<S extends EditorLike>(state: S, cursorAway = false): S {
  let next = state
  for (;;) {
    const found = findWritten(next.root, [], next, cursorAway)
    if (!found) return next
    next = {
      ...next,
      root: found.root,
      cursor: found.move(next.cursor),
      anchor: next.anchor ? found.move(next.anchor) : next.anchor,
    }
  }
}

const startsWith = (path: RowPath, start: RowPath) =>
  path.length >= start.length &&
  start.every((s, i) => s.atom === path[i].atom && s.branch === path[i].branch)

// The first log(x,b) to change, the tree with it changed, and where a cursor
// in the old tree goes in the new one.
function findWritten(
  row: Row,
  path: RowPath,
  state: EditorLike,
  cursorAway: boolean,
): { root: Row; move: (cursor: Cursor) => Cursor } | null {
  for (let index = 0; index < row.length; index++) {
    const atom = row[index]
    const written = writtenBase(row, index)
    const body: RowPath = [...path, { atom: index, branch: 'body' }]
    const inside = [state.cursor, state.anchor].some((c) => c && startsWith(c.path, body))
    if (written && atom.kind === 'group' && (cursorAway || !inside)) {
      const root = [
        ...row.slice(0, written.at),
        subscript(written.base),
        ...row.slice(written.at, index),
        { ...atom, body: written.argument },
        ...row.slice(index + 1),
      ]
      return { root, move: (cursor) => moved(cursor, path, written) }
    }

    for (const [branch, child] of childRows(atom)) {
      const found = findWritten(child, [...path, { atom: index, branch }], state, cursorAway)
      if (!found) continue
      const root = row.slice()
      root[index] = setChildRow(atom, branch, found.root)
      return { root, move: found.move }
    }
  }
  return null
}

function moved(cursor: Cursor, path: RowPath, { at, brackets, argument }: WrittenBase): Cursor {
  if (!startsWith(cursor.path, path)) return cursor
  const depth = path.length
  const own = cursor.path[depth]
  // In the row itself: past the new subscript, if it was past the log.
  if (!own) return { ...cursor, offset: cursor.offset + (cursor.offset > at ? 1 : 0) }

  const result = cursor.path.slice()
  result[depth] = { ...own, atom: own.atom + (own.atom >= at ? 1 : 0) }
  if (own.atom !== brackets) return { ...cursor, path: result }

  // In the brackets: what was after the comma is now in the subscript.
  const start = argument.length + 1
  const inner: RowPathSegment | undefined = cursor.path[depth + 1]
  if ((inner ? inner.atom : cursor.offset) < start) return { ...cursor, path: result }
  result[depth] = { atom: at, branch: 'sub' }
  if (!inner) return { path: result, offset: cursor.offset - start }
  result[depth + 1] = { ...inner, atom: inner.atom - start }
  return { ...cursor, path: result }
}
