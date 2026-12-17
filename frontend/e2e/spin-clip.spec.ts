import { expect, test } from '@playwright/test'
import { fromFileMenu, openEditor } from './helpers'

test('makes a tall spinning clip and puts the editor back', async ({ page }) => {
  await openEditor(page)
  await page.getByTitle('Add box').click()
  await fromFileMenu(page, 'Make a spinning clip')
  const dialog = page.getByRole('dialog', { name: 'Make a spinning clip' })
  await dialog.getByRole('radio', { name: 'Tall' }).click()
  await expect(dialog).toContainText('1080 by 1920')
  const download = page.waitForEvent('download', { timeout: 30_000 })
  await dialog.getByRole('button', { name: 'Record clip' }).click()
  await expect(dialog.getByRole('progressbar', { name: 'Recording' })).toBeVisible()
  const file = (await download).suggestedFilename()
  expect(file).toMatch(/^shapeshift-spin\.(mp4|webm)$/)
  await expect(dialog.getByRole('status')).toContainText(file.endsWith('mp4') ? 'MP4' : 'WebM')
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toHaveCount(0)
  // Back to editing, with the box still selected.
  await expect(page.getByRole('toolbar', { name: 'Previewing' })).toHaveCount(0)
  await expect(page.locator('input[value="Box"]')).toBeVisible()
})

test('cancels a spinning clip without saving it', async ({ page }) => {
  await openEditor(page)
  await page.getByTitle('Add box').click()
  await fromFileMenu(page, 'Make a spinning clip')
  const dialog = page.getByRole('dialog', { name: 'Make a spinning clip' })
  let downloaded = false
  page.on('download', () => (downloaded = true))
  await dialog.getByRole('button', { name: 'Record clip' }).click()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog.getByRole('button', { name: 'Record clip' })).toBeVisible()
  await page.waitForTimeout(6000)
  expect(downloaded).toBe(false)
})

test('asks for a shape before making a clip of an empty scene', async ({ page }) => {
  await openEditor(page)
  await page.getByRole('button', { name: 'File' }).click()
  const item = page.getByRole('menuitem', { name: 'Make a spinning clip' })
  await expect(item).toHaveAttribute('aria-disabled', 'true')
  await expect(item).toContainText('Add a shape first')
  // It's disabled on purpose; pressing it anyway opens nothing.
  await item.click({ force: true })
  await expect(page.getByRole('dialog', { name: 'Make a spinning clip' })).toHaveCount(0)
})
