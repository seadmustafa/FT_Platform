import { defineConfig, devices } from '@playwright/test';

/** Kërkon serverin me profilin demo në portën 8080. Aplikacionet i nis vetë. */
export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  use: { launchOptions: { executablePath: process.env.CHROMIUM_PATH }, locale: 'sq-AL', timezoneId: 'Europe/Tirane', screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  projects: [
    { name: 'panel', testMatch: ['panel.spec.ts', 'whatsapp.spec.ts', 'office.spec.ts'], use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, baseURL: 'http://localhost:5173' } },
    { name: 'pos', testMatch: 'pos.spec.ts', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, baseURL: 'http://localhost:5174' } },
    { name: 'courier', testMatch: 'courier.spec.ts', use: { ...devices['Pixel 7'], baseURL: 'http://localhost:8082' } },
    { name: 'customer', testMatch: 'customer.spec.ts', use: { ...devices['Pixel 7'], baseURL: 'http://localhost:8081' } },
  ],
  webServer: [
    { command: 'npm run dev -w @ft/panel', url: 'http://localhost:5173', reuseExistingServer: true },
    { command: 'npm run dev -w @ft/pos', url: 'http://localhost:5174', reuseExistingServer: true },
    { command: 'npm run build -w @ft/customer && npx vite preview apps/customer --outDir dist --port 8081 --strictPort', url: 'http://localhost:8081', reuseExistingServer: true, timeout: 180_000 },
    { command: 'npm run build -w @ft/courier && npx vite preview apps/courier --outDir dist --port 8082 --strictPort', url: 'http://localhost:8082', reuseExistingServer: true, timeout: 180_000 },
  ],
});
