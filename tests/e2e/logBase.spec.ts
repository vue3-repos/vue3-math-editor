import { expect, test } from '@playwright/test'

import { Workbench } from './workbench'

let wb: Workbench

test.beforeEach(async ({ page }) => {
  wb = new Workbench(page)
  await wb.goto()
  await wb.focusLine(0)
})

test('a typed base is drawn below and beside the log', async () => {
  await wb.type('log_2(x)')
  await wb.expectMathJson(['Log', 'x', 2])
  const g = await wb.glyphBox(0, 'r', 2)
  const base = await wb.atomBox(0, 'r/3.sub', 0)
  const x = await wb.atomBox(0, 'r/4.body', 0)
  expect(base.left).toBeGreaterThanOrEqual(g.right - 1)
  expect(base.right).toBeLessThan(x.left)
  expect((base.top + base.bottom) / 2).toBeGreaterThan((x.top + x.bottom) / 2)
})

test('log(x,2) becomes log_2(x) at the closing bracket; undo puts back what was typed', async () => {
  await wb.type('log(x,2')
  await expect(wb.line(0).locator('[data-row="r/3.sub"]')).toHaveCount(0)
  await wb.type(')')
  await expect(wb.line(0).locator('[data-row="r/3.sub"]')).toHaveText('2')
  await wb.expectMathJson(['Log', 'x', 2])
  await wb.press('ControlOrMeta+z')
  await expect(wb.line(0).locator('[data-row="r/3.body"]')).toContainText('x,2')
  await expect(wb.cursor()).toHaveText('3.body @ 3')
})

test('leaving the line converts it too', async () => {
  await wb.type('log(x,2')
  await wb.page.keyboard.press('Enter')
  await expect(wb.line(0).locator('[data-row="r/3.sub"]')).toHaveText('2')
})

test('the toolbar button opens the base, then Tab goes to the argument', async () => {
  await wb.tool('function', 'Logarithm with a base')
  await wb.type('2')
  await wb.press('Tab')
  await wb.type('x')
  await wb.expectMathJson(['Log', 'x', 2])
})
