import { expect, test } from '@playwright/test'
import { addDays, nightsBetween, todayKey } from '../../bookings/bookingDomain.js'
import previewListings from '../../../data/property-preview.json' with { type: 'json' }

const listing = previewListings.find((entry) => entry.property_id === 2)
const previewPath = '/properties/preview/2'
const title = 'Quiet 2BR Apartment near Willow Glen'
const start = addDays(todayKey(), 3)
const end = addDays(start, 2)

for (const width of [1440, 390]) {
  test(`StayNest preview journey at ${width}px`, async ({ page }) => {
    const errors = []
    const bookings = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/api/v1/bookings/')) bookings.push(request.url())
    })
    await page.setViewportSize({ width, height: 950 })
    await page.goto('/')
    await page.getByRole('link', { name: 'Explore stays', exact: false }).click()
    await expect(page).toHaveURL('/properties')
    await expect(page.getByText('230 preview stays')).toBeVisible()
    await page.getByLabel('Keyword').fill('Quiet 2BR Apartment')
    await page.locator(`a[href="${previewPath}"]`).click()
    await expect(page.getByRole('heading', { name: title })).toBeVisible()
    await expect(page.getByText('Preview listing', { exact: true })).toBeVisible()
    await expect(page.getByRole('img', { name: `${title}, photo 1`, exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'What this place offers' })).toBeVisible()
    await page.getByRole('button', { name: 'View photo 1', exact: true }).click()
    const gallery = page.getByRole('dialog')
    await expect(gallery).toBeVisible()
    await gallery.getByRole('button', { name: 'Next photo' }).click()
    await expect(gallery.getByText(/Photo 2 of/)).toBeVisible()
    await page.keyboard.press('ArrowLeft')
    await expect(gallery.getByText(/Photo 1 of/)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(gallery).not.toBeVisible()
    const panel = page.getByRole('complementary', { name: 'Booking panel' })
    await expect(panel).toContainText(new Intl.NumberFormat('en-US', { style: 'currency', currency: listing.currency }).format(Number(listing.nightly_price)))
    await panel.getByLabel('Check-in').fill(start)
    await panel.getByLabel('Check-out').fill(end)
    await panel.getByRole('combobox', { name: 'Guests' }).press('End')
    await panel.getByRole('combobox', { name: 'Guests' }).press('Enter')
    await expect(panel.getByText(/2 nights selected/)).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Request to book' })).toBeDisabled()
    await expect(panel.getByText(/Availability is unverified/)).toBeVisible()
    const guests = panel.getByRole('combobox', { name: 'Guests' })
    await guests.click()
    await expect(panel.getByRole('option')).toHaveCount(listing.capacity)
    await guests.press('Escape')
    await expect(guests).toHaveAttribute('aria-expanded', 'false')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    expect(bookings).toEqual([])
    expect(errors).toEqual([])
  })
}

test('live property requires a dated quote and passes the selected guests and dates to Booking', async ({ page }) => {
  const user = { id: 1001, role: 'guest', name: 'Guest', email: 'guest@example.test' }
  const claims = Buffer.from(JSON.stringify({
    sub: String(user.id), role: user.role, exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString('base64url')
  await page.addInitScript((token) => sessionStorage.setItem('g1_access_token', token), `test.${claims}.signature`)
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type, x-trace-id, x-request-id',
  }
  const reply = (route, data) => route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers }) : route.fulfill({ headers, json: { data } })
  await page.route('**/api/v1/auth/me', (route) => reply(route, user))
  const live = {
    ...listing, address: { city: listing.city, state: listing.state }, photos: [], status: 'active',
    host: { host_id: 501, can_accept_bookings: true, name: 'Avery' }, cleaning_fee: '40.00',
  }
  let blocked = true
  await page.route('**/api/v1/properties/{get,availability}', async (route) => {
    const body = route.request().postDataJSON()
    if (route.request().url().endsWith('/availability')) {
      await reply(route, { availability_version: 1, unavailable_ranges: [] })
      return
    }
    const nights = nightsBetween(body?.check_in, body?.check_out)
    const subtotal = nights * Number(live.nightly_price)
    const quote = nights > 0
      ? { available_for_dates: !blocked, price_estimate: { nights, subtotal: subtotal.toFixed(2), cleaning_fee: '40.00', total_before_fees: (subtotal + 40).toFixed(2) } }
      : {}
    await reply(route, { ...live, ...quote })
  })
  await page.routeWebSocket('**/ws/properties/**', () => {})
  await page.goto('/properties/2')
  const panel = page.getByRole('complementary', { name: 'Booking panel' })
  const action = panel.getByRole('button', { name: 'Request to book' })
  await expect(action).toBeDisabled()
  await panel.getByLabel('Check-in').fill(start)
  await panel.getByLabel('Check-out').fill(end)
  await expect(panel.getByText('These dates are unavailable.')).toBeVisible()
  await expect(action).toBeDisabled()
  blocked = false
  await panel.getByLabel('Check-out').fill(addDays(end, 1))
  await panel.getByRole('combobox', { name: 'Guests' }).click()
  await panel.getByRole('option', { name: '2 guests' }).click()
  await expect(panel.getByText('$697.00')).toBeVisible()
  await expect(action).toBeEnabled()
  await action.click()
  await expect(page).toHaveURL(`/bookings?property_id=2&check_in=${start}&check_out=${addDays(end, 1)}&guests=2`)
  await expect(page.getByText('2 guests', { exact: true })).toBeVisible()
})
