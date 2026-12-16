import { expect, test, type Page } from '@playwright/test'
import { fromFileMenu, openEditor } from './helpers'

const material = { color: '#8888ff', metalness: 0, roughness: 0.5, opacity: 1 }
const cube = (id: string, name: string, position: number[]) => ({
  id,
  name,
  geometry: { type: 'box', width: 1, height: 1, depth: 1 },
  position,
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
  material,
})

// Starts the editor with these objects already in the saved scene.
async function openWith(page: Page, objects: object[]) {
  await page.addInitScript((objs) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('shapeshift-scene', JSON.stringify({ version: 2, objects: objs }))
      sessionStorage.setItem('seeded', '1')
    }
  }, objects)
  await openEditor(page)
}

const heightOf = (page: Page, name: string) =>
  page.evaluate(
    (n) => (JSON.parse(localStorage.getItem('shapeshift-scene') ?? '{"objects":[]}').objects as { name: string; position: number[] }[]).find((o) => o.name === n)?.position[1],
    name,
  )

test('says a floating part will fall and drops it in one undo step', async ({ page }) => {
  await openWith(page, [cube('a', 'Base', [0, 0.5, 0]), cube('b', 'Ball', [3, 2, 0])])
  await fromFileMenu(page, 'Export for 3D printing')
  const dialog = page.getByRole('dialog', { name: 'Export for 3D printing' })
  const check = dialog.getByRole('list', { name: 'Print check' })
  await expect(check).toContainText('This part floats and will fall')
  await check.getByRole('button', { name: 'Drop to floor' }).click()
  await expect(dialog.getByText('Ready to print')).toBeVisible()
  await expect.poll(() => heightOf(page, 'Ball')).toBe(0.5)

  await page.keyboard.press('Escape')
  await page.getByTitle('Undo').click()
  await expect.poll(() => heightOf(page, 'Ball')).toBe(2)
})

test('the note after Drop to floor shows over the dialog and undoes it', async ({ page }) => {
  await openWith(page, [cube('a', 'Base', [0, 0.5, 0]), cube('b', 'Ball', [3, 2, 0])])
  await fromFileMenu(page, 'Export for 3D printing')
  const dialog = page.getByRole('dialog', { name: 'Export for 3D printing' })
  await dialog.getByRole('list', { name: 'Print check' }).getByRole('button', { name: 'Drop to floor' }).click()
  await expect.poll(() => heightOf(page, 'Ball')).toBe(0.5)
  const note = page.getByRole('status').filter({ hasText: 'Dropped to the floor.' })
  await note.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => heightOf(page, 'Ball')).toBe(2)
  await expect(dialog).toBeVisible()
})

test('shows the part, then goes back to the dialog', async ({ page }) => {
  await openWith(page, [cube('a', 'Base', [0, 0.5, 0]), cube('b', 'Ball', [3, 2, 0])])
  await fromFileMenu(page, 'Export for 3D printing')
  const dialog = page.getByRole('dialog', { name: 'Export for 3D printing' })
  await dialog.getByRole('button', { name: 'Show me' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('input[value="Ball"]')).toBeVisible()
  const back = page.getByRole('region', { name: 'Print check' }).getByRole('button', { name: 'Back to print' })
  await expect(back).toBeFocused()
  await back.click()
  await expect(dialog.getByText('This part floats and will fall')).toBeVisible()
})

test('says what to do after the file downloads', async ({ page }) => {
  await openEditor(page)
  await page.getByTitle('Add box').click()
  await fromFileMenu(page, 'Export for 3D printing')
  const dialog = page.getByRole('dialog', { name: 'Export for 3D printing' })
  await expect(dialog.getByText('Ready to print')).toBeVisible()
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download STL' }).click()
  await download
  await expect(dialog.getByText('What next?')).toBeVisible()
  await expect(dialog).toContainText('PrusaSlicer')
  await expect(dialog).toContainText('No printer? Try your library or makerspace.')
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toHaveCount(0)
})
