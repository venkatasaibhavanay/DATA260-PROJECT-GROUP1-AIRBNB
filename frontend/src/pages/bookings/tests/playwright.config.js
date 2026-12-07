import { fileURLToPath } from 'node:url'
import { defineConfig } from '@playwright/test'

const port = Number(process.env.PLAYWRIGHT_FRONTEND_PORT || 5101)
const origin = `http://127.0.0.1:${port}`
const propertyApi = 'http://127.0.0.1:54931'

export default defineConfig({
  testDir: '../..',
  testMatch: '**/*.browser.js',
  workers: 1,
  timeout: 25000,
  outputDir: fileURLToPath(new URL('../../../../dist/booking-test-results', import.meta.url)),
  use: {
    baseURL: origin, timezoneId: 'America/Los_Angeles',
    launchOptions: process.env.BOOKING_SINGLE_PROCESS === '1'
      ? { args: ['--single-process', '--in-process-gpu', '--disable-gpu', '--no-zygote'] } : {},
  },
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${port}`,
    cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
    url: `${origin}/bookings`,
    env: { VITE_PROPERTY_API_URL: propertyApi },
    reuseExistingServer: false,
  },
})
