import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  use: {
    baseURL: 'http://127.0.0.1:4173/human-biochemistry-lab/',
    browserName: 'chromium',
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}
  },
  webServer: {
    command: 'PORT=4173 node scripts/serve.mjs',
    url: 'http://127.0.0.1:4173/human-biochemistry-lab/',
    reuseExistingServer: !process.env.CI
  },
  reporter: 'list'
});
