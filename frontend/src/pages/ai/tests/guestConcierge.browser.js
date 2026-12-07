import { expect, test } from '@playwright/test'

const taskId = '28591502-dc11-4bfc-9e56-8de11888e403'
const path = '**/api/v1/ai/requests'
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type, x-trace-id, x-request-id',
}
const property = {
  property_id: 101, title: 'Sunny garden apartment', address: { city: 'San Jose', state: 'CA' },
  photos: [], nightly_price: '199.00',
}
const reply = (route, data, status = 200) => route.request().method() === 'OPTIONS'
  ? route.fulfill({ status: 204, headers: cors })
  : route.fulfill({ status, headers: cors, json: { data } })

async function start(page) {
  const user = { id: 1001, role: 'guest', email: 'guest@example.test', name: 'Guest' }
  const claims = Buffer.from(JSON.stringify({
    sub: String(user.id), role: user.role, exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString('base64url')
  await page.addInitScript(token => sessionStorage.setItem('g1_access_token', token), `test.${claims}.signature`)
  await page.route('**/api/v1/auth/me', route => reply(route, user))
  await page.goto('/ai')
  await page.getByLabel('Describe your ideal stay').fill('San Jose for two people, under $250 per night.')
}

test('a guest sees the automatically authorized property and live price after polling', async ({ page }) => {
  let reads = 0
  await page.route(path, route => reply(route, { task_id: taskId, status: 'queued' }, 202))
  await page.route(`${path}/${taskId}`, route => reply(route, ++reads === 1
    ? { task_id: taskId, status: 'queued', authorized: false }
    : { task_id: taskId, status: 'approved', authorized: true, decision: null,
        authorization_source: 'automatic', proposal: { payload: { recommended_property: '101' } } }))
  await page.route('**/api/v1/properties/get', route => reply(route, property))
  await start(page)
  await page.getByRole('button', { name: 'Find my stay' }).click()
  await expect(page.getByText('Looking for stays that fit your preferences…')).toBeVisible()
  const card = page.getByRole('link', { name: /Sunny garden apartment/ })
  await expect(card).toContainText('$199.00 per night')
  await expect(card).toHaveAttribute('href', '/properties/101')
  expect(reads).toBeGreaterThan(1)
})

test('invalid dates stay local and a no-match result never exposes a property', async ({ page }) => {
  let submitted = 0
  await page.route(path, route => {
    submitted++
    return reply(route, { task_id: taskId, status: 'queued' }, 202)
  })
  await page.route(`${path}/${taskId}`, route => reply(route, {
    task_id: taskId, status: 'no_match', authorized: false,
    proposal: { payload: { recommended_property: '101' } },
  }))
  await start(page)
  await page.getByLabel('Check-in (optional)').fill('2099-05-02')
  await page.getByLabel('Check-out (optional)').fill('2099-05-01')
  await page.getByRole('button', { name: 'Find my stay' }).click()
  await expect(page.getByRole('alert')).toContainText('check-out date after check-in')
  expect(submitted).toBe(0)
  await page.getByLabel('Check-out (optional)').fill('2099-05-03')
  await page.getByRole('button', { name: 'Find my stay' }).click()
  await expect(page.getByText(/No stays matched this search/)).toBeVisible()
  await expect(page.locator('.stay-ai-result')).toHaveCount(0)
})

test('failed recommendations allow retry and never load an unauthorized listing', async ({ page }) => {
  let submits = 0
  let lookups = 0
  await page.route(path, route => {
    submits++
    return reply(route, { task_id: taskId, status: 'queued' }, 202)
  })
  await page.route(`${path}/${taskId}`, route => reply(route, {
    task_id: taskId, status: submits === 1 ? 'failed' : 'approved', authorized: false,
    proposal: { payload: { recommended_property: '101' } },
  }))
  await page.route('**/api/v1/properties/get', route => {
    lookups++
    return reply(route, property)
  })
  await start(page)
  await page.getByRole('button', { name: 'Find my stay' }).click()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('This search could not be retrieved.')).toBeVisible()
  await expect(page.locator('.stay-ai-result')).toHaveCount(0)
  expect(lookups).toBe(0)
})

test('an earlier pending request retains guest approval and only links after authorization', async ({ page }) => {
  let accepted = false
  await page.route(`${path}/${taskId}`, route => reply(route, {
    task_id: taskId, status: accepted ? 'approved' : 'pending_review', authorized: accepted,
    can_self_approve: !accepted, proposal: { event_id: taskId, payload: { recommended_property: '101' } },
  }))
  await page.route(`${path}/${taskId}/decision`, route => {
    expect(route.request().postDataJSON().decision).toBe('approved')
    accepted = true
    return reply(route, {}, 202)
  })
  await page.route('**/api/v1/properties/get', route => reply(route, property))
  await start(page)
  await page.goto('/ai?request=' + taskId)
  await expect(page.getByText('Proposed listing · Awaiting approval')).toBeVisible()
  await expect(page.getByRole('link', { name: /Sunny garden apartment/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Approve this recommendation' }).click()
  await expect(page.getByRole('link', { name: /Sunny garden apartment/ })).toHaveAttribute('href', '/properties/101')
})
