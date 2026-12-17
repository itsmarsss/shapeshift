import { expect, test } from '@playwright/test'
import { countNamed, fromFileMenu, openEditor } from './helpers'

test('opens the keychain from a link with its name ready to change, and prints it at its own size', async ({ page }) => {
  // Not openEditor: its Escape would clear the name the keychain opens with.
  await page.addInitScript(() => localStorage.setItem('shapeshift-onboarded', '1'))
  await page.goto('/edit?template=keychain')
  const name = page.getByLabel('Text', { exact: true })
  await expect(name).toHaveValue('Alex')
  // Made for printing, so sizes read in millimetres: a 10 mm tall name.
  await expect(page.getByText('Size (mm)')).toBeVisible()
  await expect(page.getByLabel('Size', { exact: true })).toHaveValue('10')
  await name.fill('Robin')
  await expect.poll(countNamed(page, 'Name')).toBe(1)

  await fromFileMenu(page, 'Export for 3D printing')
  const dialog = page.getByRole('dialog', { name: 'Export for 3D printing' })
  // The whole keychain, not just the picked name, at 52 mm long.
  await expect(dialog.getByLabel('Size in millimeters')).toHaveValue('52')
  await expect(dialog).toContainText('52 × 20 × 5 mm')
  await expect(dialog.getByRole('button', { name: 'Whole scene' })).toHaveAttribute('aria-pressed', 'true')
})

test('offers things to print in the templates dialog', async ({ page }) => {
  await openEditor(page)
  await fromFileMenu(page, 'Start from a template')
  const dialog = page.getByRole('dialog', { name: 'Start from a template' })
  await expect(dialog.getByRole('heading', { name: 'Things to print' })).toBeVisible()
  await dialog.getByRole('button', { name: /Coaster/ }).click()
  await expect.poll(countNamed(page, 'Base')).toBe(1)
})

test('rounds a box with the corner roundness slider and undoes it', async ({ page }) => {
  await openEditor(page)
  await page.getByTitle('Add box').click()
  const slider = page.getByLabel('Corner roundness')
  await expect(slider).toHaveValue('0')
  await slider.fill('0.5')
  await expect(slider.locator('xpath=..').getByText('50%')).toBeVisible()
  await page.getByTitle('Undo').click()
  await expect(slider).toHaveValue('0')
})
