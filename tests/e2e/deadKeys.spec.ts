// Characters that don't come as one key press: ^ where it is a dead key, and
// characters typed with AltGr or Option. Playwright has no keyboard layouts, so
// these send what Chromium does for them, through the DevTools protocol.

import { type CDPSession, expect, test } from '@playwright/test'

import { Workbench } from './workbench'

let wb: Workbench
let cdp: CDPSession

test.beforeEach(async ({ page }) => {
  wb = new Workbench(page)
  await wb.goto()
  await wb.focusLine(0)
  cdp = await page.context().newCDPSession(page)
})

const dead = async () => {
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'rawKeyDown',
    key: 'Dead',
    code: 'Digit6',
    modifiers: 8,
    windowsVirtualKeyCode: 229,
  })
}
// macOS and Linux: the dead key starts a composition, shown as ^.
const compose = (text: string) =>
  cdp.send('Input.imeSetComposition', { text, selectionStart: 1, selectionEnd: 1 })
const commit = (text: string) => cdp.send('Input.insertText', { text })

const SQUARED = ['Power', 'x', 2]

test('a dead ^, composed with the next key (macOS, Linux)', async () => {
  await wb.type('x')
  await dead()
  await compose('^')
  await wb.expectMathJson('x')
  await commit('^')
  await wb.type('2')
  await wb.expectMathJson(SQUARED)
})

test('a dead ^ and the next character committed together', async () => {
  await wb.type('x')
  await dead()
  await compose('^')
  await commit('^2')
  await wb.type('+1')
  await wb.expectMathJson(['Power', 'x', ['Add', 2, 1]])
})

test('a dead ^ joined to a vowel is an exponent', async () => {
  await wb.type('x')
  await dead()
  await compose('^')
  await commit('ê')
  await wb.expectMathJson(['Power', 'x', 'e'])
})

test('a dead ^ with no composition (Windows): the next key is left to the browser', async () => {
  await wb.type('x')
  await dead()
  // The key says only "2"; the text it gives has the ^.
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: '2',
    code: 'Digit2',
    windowsVirtualKeyCode: 50,
    text: '^2',
  })
  await wb.expectMathJson(SQUARED)
  await wb.type('3')
  await wb.expectMathJson(['Power', 'x', 23])
})

test('a dead key then an ordinary character loses nothing', async () => {
  await wb.type('x+')
  await dead()
  await wb.type('y')
  await wb.type('z')
  await wb.expectMathJson(['Add', 'x', 'yz'])
})

test('characters typed with AltGr or Option', async () => {
  await commit('|')
  await wb.type('x')
  await wb.expectMathJson(['Abs', 'x'])
})

// Option+Shift+7 on a German Mac; AltGr, which Windows reports as Ctrl+Alt.
for (const [layout, modifiers] of [
  ['Option', 1 | 8],
  ['AltGr', 1 | 2],
] as const) {
  test(`\\ typed with ${layout} opens the command list`, async () => {
    await cdp.send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key: '\\',
      code: 'Digit7',
      modifiers,
      windowsVirtualKeyCode: 55,
    })
    await commit('\\')
    await expect(wb.page.locator('[data-role="command-list"]')).toBeVisible()
    await wb.type('sqrt')
    await wb.press('Enter')
    await wb.type('x')
    await wb.expectMathJson(['Sqrt', 'x'])
  })
}

test('a dead \\ committed with the next letter starts the command with it', async () => {
  await dead()
  await commit('\\a')
  await expect(wb.page.locator('[data-role="command"]')).toHaveText('\\a')
  // Another \ leaves the command as it is.
  await wb.type('\\')
  await wb.settle()
  await expect(wb.page.locator('[data-role="command"]')).toHaveText('\\a')
})

test('a read-only line takes no text', async ({ page }) => {
  await wb.goto('/?readonly')
  await wb.focusLine(0)
  const before = await wb.shape()
  await dead()
  await commit('^2')
  await wb.settle()
  expect(await wb.shape()).toEqual(before)
  await expect(page.locator('.math-field input').first()).toHaveValue('')
})
