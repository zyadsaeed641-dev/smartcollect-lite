import { defineConfig } from "@playwright/test";

// Separate from the real Supabase E2E suite; no authentication/persistence tests
// are replaced, skipped or weakened by these component tests.
export default defineConfig({
  testDir: "./tests/ui",
  testMatch: "csv-import-ux.spec.ts",
  outputDir: "test-results/csv-ux",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 2,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3200",
    trace: "off",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
      : {},
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 1000 } } },
    { name: "mobile-390", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: "mobile-320", use: { viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: "node tests/ui/serve-importer.mjs",
    url: "http://127.0.0.1:3200/invoices/import",
    reuseExistingServer: false,
    timeout: 120000,
  },
});
