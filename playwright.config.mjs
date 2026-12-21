import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/visual',
  workers: 1,
  timeout: 20000,
  expect: { timeout: 3000 },
  outputDir: 'visual-results/runs',
  reporter: [['list'], ['html', { outputFolder: 'visual-results/report', open: 'never' }]],
  use: {
    browserName: 'chromium',
    headless: true,
    viewport: { width: 1440, height: 900 },
    timezoneId: 'Asia/Shanghai',
    locale: 'zh-CN',
    serviceWorkers: 'block',
    offline: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    actionTimeout: 3500,
  },
});
