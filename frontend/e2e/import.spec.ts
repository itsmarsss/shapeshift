import { expect, test, type Page } from '@playwright/test'
import { countNamed, fromFileMenu, openEditor } from './helpers'

// A 50 × 10 mm keychain, 4 mm thick, as a text STL (millimetres, Z up).
function keychainStl() {
  const [x0, y0, z0, x1, y1, z1] = [0, 0, 0, 50, 10, 4]
  const v = (x: number, y: number, z: number) => `vertex ${x} ${y} ${z}`
  const quad = (a: number[], b: number[], c: number[], d: number[]) =>
    [
      [a, b, c],
      [a, c, d],
    ].map((t) => `facet normal 0 0 0\nouter loop\n${t.map((p) => v(p[0], p[1], p[2])).join('\n')}\nendloop\nendfacet`)
  const p = (x: number, y: number, z: number) => [x ? x1 : x0, y ? y1 : y0, z ? z1 : z0]
  const facets = [
    ...quad(p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0)),
    ...quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)),
    ...quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)),
    ...quad(p(0, 1, 0), p(0, 1, 1), p(1, 1, 1), p(1, 1, 0)),
    ...quad(p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)),
    ...quad(p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)),
  ]
  return Buffer.from(`solid keychain\n${facets.join('\n')}\nendsolid keychain\n`)
}

async function addFile(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  const chooser = page.waitForEvent('filechooser')
  await fromFileMenu(page, 'Add a 3D model file')
  await (await chooser).setFiles(file)
}

test('adds an STL at its printed size and prints it at that size', async ({ page }) => {
  await openEditor(page)
  await addFile(page, { name: 'keychain.stl', mimeType: 'model/stl', buffer: keychainStl() })
  await expect.poll(countNamed(page, 'keychain')).toBe(1)
  await fromFileMenu(page, 'Export for 3D printing')
  const dialog = page.getByRole('dialog', { name: 'Export for 3D printing' })
  await expect(dialog).toContainText('50 × 10 × 4 mm')
})

test('adds a model dropped on the editor', async ({ page }) => {
  await openEditor(page)
  const text = keychainStl().toString()
  const transfer = await page.evaluateHandle((stl) => {
    const dt = new DataTransfer()
    dt.items.add(new File([stl], 'dropped_part.stl', { type: 'model/stl' }))
    return dt
  }, text)
  await page.locator('canvas').first().dispatchEvent('dragover', { dataTransfer: transfer })
  await page.locator('canvas').first().dispatchEvent('drop', { dataTransfer: transfer })
  await expect.poll(countNamed(page, 'dropped part')).toBe(1)
})

test('turns away a model with too many triangles', async ({ page }) => {
  await openEditor(page)
  const triangles = 200_001
  const buffer = Buffer.alloc(84 + triangles * 50)
  buffer.writeUInt32LE(triangles, 80)
  await addFile(page, { name: 'statue.stl', mimeType: 'model/stl', buffer })
  await expect(page.getByText(/too detailed to add/)).toBeVisible()
  await expect.poll(countNamed(page, 'statue')).toBe(0)
})
