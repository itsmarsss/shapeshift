import { expect, test } from '@playwright/test'
import { openEditor } from './helpers'

// The assistant spends no prompt on what the editor can do itself.

test('does a quick command typed in the assistant box without asking the model', async ({ page }) => {
  await openEditor(page)
  let asked = 0
  await page.route('**/api/agent', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    asked++
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'overloaded', error: 'Busy.' }) })
  })
  await page.getByTitle('Add box').click()
  await page.getByRole('textbox', { name: 'Message the assistant' }).fill('make it red')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Done, no prompt used')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Undo', exact: true }).last()).toBeVisible()
  expect(asked).toBe(0)
})

test('offers templates and quick commands when the assistant is busy', async ({ page }) => {
  await openEditor(page)
  await page.route('**/api/agent', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'overloaded', error: 'Model overloaded (529)' }) })
  })
  await page.getByRole('textbox', { name: 'Message the assistant' }).fill('build a castle on a hill')
  await page.keyboard.press('Enter')
  await expect(page.getByText('The assistant is busy right now. Try a template or a quick command.')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('Model overloaded (529)')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Templates' }).getByRole('button')).toHaveCount(3)
  await page.getByRole('button', { name: 'add a ball' }).click()
  await expect(page.getByText('Done, no prompt used')).toBeVisible()
})
