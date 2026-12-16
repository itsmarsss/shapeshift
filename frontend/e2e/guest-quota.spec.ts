import { expect, test } from '@playwright/test'
import { openEditor } from './helpers'

const BUSY = 'Lots of people on this network are using ShapeShift. Sign in free for your own prompts.'

test('sends a browser id with prompts and offers sign-in when the network is busy', async ({ page }) => {
  await openEditor(page)
  let device: string | undefined
  await page.route('**/api/agent', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    device = route.request().headers()['x-shapeshift-device']
    await route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ code: 'network_limit', error: BUSY }) })
  })
  await page.getByRole('textbox', { name: 'Message the assistant' }).fill('a box')
  await page.keyboard.press('Enter')
  await expect(page.getByText(BUSY)).toBeVisible()
  expect(device).toMatch(/^[A-Za-z0-9_-]{16,64}$/)
  // Kept for next time.
  expect(await page.evaluate(() => localStorage.getItem('shapeshift-device'))).toBe(device)
  // No retry for this one; signing in is the way on.
  await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Sign in', exact: true }).last().click()
  await expect(page.getByRole('dialog', { name: 'Sign in to ShapeShift' })).toBeVisible()
})
