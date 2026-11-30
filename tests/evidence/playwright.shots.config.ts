import { defineConfig } from "@playwright/test";
// Screenshot capture against an already-running preview server (SHOT_BASE_URL). No web server is started here.
export default defineConfig({
  testDir: ".",
  testMatch: /dialogShots\.spec\.ts/,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.SHOT_BASE_URL,
    browserName: "chromium",
    launchOptions: { executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] },
    trace: "off",
  },
});
