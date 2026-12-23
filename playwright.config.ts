import { defineConfig } from '@playwright/test'

const port = Number(process.env.QR_TEST_PORT ?? 4174)
const url = `http://127.0.0.1:${port}/qr-studio/`

export default defineConfig({
  testDir: './tests',
  forbidOnly: !!process.env.CI,
  use: { baseURL: url },
  projects: [
    { name: 'unit', testDir: './tests/unit' },
    {
      name: 'desktop',
      testDir: './tests/browser',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 900 } },
    },
    {
      name: 'mobile',
      testDir: './tests/browser',
      testMatch: ['flow.spec.ts', 'accessibility.spec.ts'],
      use: { browserName: 'chromium', viewport: { width: 320, height: 640 }, hasTouch: true },
    },
    {
      name: 'webkit',
      testDir: './tests/browser',
      testMatch: ['logo.spec.ts', 'export.spec.ts', 'stability.spec.ts', 'states.spec.ts'],
      use: { browserName: 'webkit', viewport: { width: 1280, height: 900 } },
    },
  ],
  webServer: {
    command: `npm run preview -- --host 127.0.0.1 --port ${port} --strictPort`,
    url,
    reuseExistingServer: false,
  },
})
