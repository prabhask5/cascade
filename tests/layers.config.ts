import path from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { chromium, PORT, servers } from "./playwright.config.ts";

const here = import.meta.dirname;
/**
 * The whole browser, without a window: Playwright's small one spaces letters in another way. Letters
 * are smoothed in greys, also where the system would do it in colours on some of the page's layers.
 */
const args = ["--disable-lcd-text", "--font-render-hinting=none"];
const whole =
  "launchOptions" in chromium
    ? { launchOptions: { ...chromium.launchOptions, args } }
    : { channel: "chromium", launchOptions: { args } };
/** The layers beside the end-to-end tests: the comparison with the board, and the measures of speed. */
export default defineConfig({
  outputDir: path.join(here, "test-results"),
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: "list",
  timeout: 60_000,
  use: { baseURL: `http://127.0.0.1:${PORT + 5}` },
  projects: [
    {
      name: "board-phone",
      testDir: path.join(here, "visual"),
      grepInvert: /desktop/,
      use: {
        ...whole,
        browserName: "chromium",
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 1,
      },
    },
    {
      name: "board-desk",
      testDir: path.join(here, "visual"),
      grep: /desktop/,
      use: {
        ...whole,
        browserName: "chromium",
        viewport: { width: 1280, height: 860 },
        deviceScaleFactor: 1,
      },
    },
    {
      name: "perf",
      testDir: path.join(here, "perf"),
      use: {
        ...devices["iPhone 15 Pro"],
        ...chromium,
        browserName: "chromium",
        defaultBrowserType: "chromium",
      },
    },
  ],
  // A server of their own, which nobody sets up.
  webServer: servers(PORT + 5, "layers"),
});
