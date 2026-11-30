import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: true,
  // Brew Lab needs the Brew Lab build target and the pre-analyzer baseline (PRE_ANALYZER_DIST). It runs via
  // `npm run test:brew-lab`, which sets TEST_BREW_LAB. The production-target run excludes it explicitly.
  testIgnore: process.env.TEST_BREW_LAB ? undefined : /brewLab(?:Discovery)?\.spec\.ts/,
  workers: 2,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:4173",
    browserName: "chromium",
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
      args: ["--no-sandbox"],
    },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: process.env.TEST_PRODUCTION
      ? "npm run preview -- --port 4173 --strictPort"
      : "npm run dev -- --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    {
      name: "mobile-360",
      use: {
        viewport: { width: 360, height: 800 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: "mobile-390",
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: "mobile-430",
      use: {
        viewport: { width: 430, height: 932 },
        isMobile: true,
        hasTouch: true,
      },
    },
    { name: "tablet", use: { viewport: { width: 768, height: 1024 } } },
    { name: "desktop", use: { viewport: { width: 1440, height: 1000 } } },
    // Opt-in Safari engine coverage (TEST_WEBKIT=1, after `npx playwright install webkit`).
    // WebKit is not the installed iOS Safari/home-screen app: also run docs/IPHONE-SMOKE-CHECKLIST.md on a device.
    ...(process.env.TEST_WEBKIT
      ? [
          {
            name: "webkit-iphone",
            use: { ...devices["iPhone 13"], browserName: "webkit" as const, launchOptions: {} },
          },
        ]
      : []),
  ],
});
