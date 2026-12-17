import { expect, test, type Page } from '@playwright/test'
import { openEditor } from './helpers'

// The scene panel, which lists everything once nothing is selected.
const sceneList = async (page: Page) => {
  await page.keyboard.press('Escape')
  const list = page.getByRole('list', { name: 'Objects' })
  if (!(await list.isVisible())) await page.getByTitle('Details').click()
  await expect(list).toBeVisible()
  return list
}

test('hides, shows, locks and unlocks things from the object list', async ({ page }) => {
  await openEditor(page)
  await page.getByTitle('Add box').click()
  await page.getByTitle('Add sphere').click()
  const list = await sceneList(page)

  // Hiding keeps the row, dimmed, and says how many are hidden.
  await page.getByRole('button', { name: 'Hide Sphere' }).click()
  await expect(list.getByRole('button', { name: 'Sphere', exact: true })).toBeVisible()
  await expect(page.getByText('1 hidden')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show Sphere' })).toBeVisible()

  // Undo brings it back, redo hides it again.
  await page.keyboard.press('ControlOrMeta+z')
  await expect(page.getByText('1 hidden')).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(page.getByText('1 hidden')).toBeVisible()

  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(page.getByText('1 hidden')).toHaveCount(0)

  // A locked shape can still be picked from the list, and unlocked there.
  await page.getByRole('button', { name: 'Lock Box' }).click()
  await expect(page.getByRole('button', { name: 'Unlock Box' })).toBeVisible()
  await list.getByRole('button', { name: 'Box', exact: true }).click()
  await expect(page.getByText("Locked, so it can't be moved, dropped or deleted by accident.")).toBeVisible()
  // Keys leave it alone too, and say why.
  await page.keyboard.press('Delete')
  await expect(page.getByText("It's locked. Unlock it in the list to change it.")).toBeVisible()
  // Still there and still picked (the list only shows once nothing is).
  await expect(page.getByText("Locked, so it can't be moved, dropped or deleted by accident.")).toBeVisible()
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(page.getByText("Locked, so it can't be moved, dropped or deleted by accident.")).toHaveCount(0)
})

test('a group row hides and locks all of its parts', async ({ page }) => {
  await openEditor(page)
  await page.getByTitle('Add box').click()
  await page.getByTitle('Add sphere').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('ControlOrMeta+g')
  const list = await sceneList(page)
  // Grouping names it "Group" unless that name is taken.
  const group = 'Group'
  // The row reads "Group 2" (the name and how many parts), so find it by its tip.
  await expect(list.getByTitle(`Select all of ${group}`)).toBeVisible()

  await page.getByRole('button', { name: `Hide ${group}` }).click()
  await expect(page.getByText('2 hidden')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show Box' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show Sphere' })).toBeVisible()
  await page.getByRole('button', { name: `Show ${group}` }).click()
  await expect(page.getByText('2 hidden')).toHaveCount(0)

  await page.getByRole('button', { name: `Lock ${group}` }).click()
  await expect(page.getByRole('button', { name: 'Unlock Box' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Unlock Sphere' })).toBeVisible()
})
