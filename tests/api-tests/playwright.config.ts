import { defineConfig } from '@playwright/test';

export default defineConfig({
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 15_000,
  grepInvert: process.env.KNOWN_BUGS ? undefined : /@known-bug/,
  reporter: [['list'], ['html', { open: 'never' }], ['junit', { outputFile: 'test-results/junit.xml' }]],
  use: { trace: 'retain-on-failure' }, // keep the request/response trace of a failed test for the HTML report
  projects: [
    {
      name: 'designed-data',
      testDir: './specs/designed',
      use: { baseURL: process.env.DESIGNED_API_URL ?? 'http://localhost:5001' },
    },
    {
      name: 'real-data',
      testDir: './specs/real',
      use: { baseURL: process.env.REAL_API_URL ?? 'http://localhost:5000' },
    },
  ],
});
