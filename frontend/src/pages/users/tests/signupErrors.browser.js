import { expect, test } from '@playwright/test'

async function fillGuest(page) {
  await page.goto('/signup')
  await page.getByLabel('First name').fill('Test')
  await page.getByLabel('Last name').fill('Guest')
  await page.getByLabel('Email', { exact: true }).fill('signup-probe@example.com')
  await page.getByLabel('Password').fill('DisposableProbe62!')
  await page.getByLabel('Location', { exact: true }).fill('San Jose, CA')
}

test('signup identifies a database outage when the POST response is unreadable', async ({ page }) => {
  await page.route('**/api/v1/guests/create', route => route.abort())
  await page.route('**/health/dependencies', route => route.fulfill({
    status: 503, json: { dependencies: { mysql: { status: 'down' } } },
  }))
  await fillGuest(page)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('alert')).toContainText('user database is offline')
  await expect(page.getByLabel('Password')).toHaveValue('')
  expect(await page.evaluate(() => sessionStorage.getItem('g1_access_token'))).toBeNull()
})

test('signup explains an unreachable User service', async ({ page }) => {
  await page.route('**/api/v1/guests/create', route => route.abort())
  await page.route('**/health/dependencies', route => route.abort())
  await fillGuest(page)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('alert')).toContainText('Unable to reach the User service')
})

test('signup renders field errors without probing dependencies', async ({ page }) => {
  let probes = 0
  await page.route('**/health/dependencies', route => { probes++; return route.abort() })
  await page.route('**/api/v1/guests/create', route => route.fulfill({
    status: 422, json: { error: { code: 'VALIDATION_ERROR', fields: { email: 'Enter a valid email.' } } },
  }))
  await fillGuest(page)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('alert')).toContainText('Check the highlighted fields')
  await expect(page.getByText('Enter a valid email.', { exact: true })).toBeVisible()
  expect(probes).toBe(0)
})
