import {defineConfig} from '@playwright/test';
import base from './playwright.analyzer.config';
// Brew Lab is gated by MODE === 'brew-lab', so the server must run in that mode (not the analyzer dev harness).
const url = 'http://127.0.0.1:4173';
export default defineConfig({
  ...base,
  testMatch: /brewLab(?:Discovery|CollectionRepair)?\.spec\.ts/,
  use: {...base.use, baseURL: url},
  webServer: {command: 'npm run dev -- --mode brew-lab --port 4173 --strictPort --host 127.0.0.1', url, reuseExistingServer: false},
});
