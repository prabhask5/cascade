import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const here = import.meta.dirname;
export const PORT = Number(process.env.E2E_PORT ?? 3100);
const INTERNET = Number(process.env.INTERNET_PORT ?? 3190);
const URL_ = `http://127.0.0.1:${PORT}`;
/** The production build, against the local stack and a pretend internet (support/stand-in/internet.ts). */
export const servers = (port: number, data: string) => [
  {
    command: `node ${path.join(here, "support/stand-in/internet.ts")} ${INTERNET}`,
    url: `http://127.0.0.1:${INTERNET}/control`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
  {
    command: `node ${path.join(here, "e2e/support/serve-standalone.mjs")} ${port}`,
    cwd: path.resolve(here, ".."),
    url: `http://127.0.0.1:${port}/api/v1/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      CASCADE_DATA_DIR: path.join(here, ".tmp", data),
      CASCADE_TEST_INTERNET: `http://127.0.0.1:${INTERNET}`,
    },
  },
];
/** WebKit on Linux paints in software, slowly at an iPhone's density. What is checked is laid out in CSS pixels. */
export const once = process.platform === "linux" ? { deviceScaleFactor: 1 } : {};
/** For a machine that has a browser of its own and not Playwright's. */
const executablePath = process.env.CHROMIUM_PATH;
export const chromium = executablePath ? { launchOptions: { executablePath } } : {};

/** WebKit with an iPhone's descriptor is the closest automated stand-in for iOS Safari, and comes first. */
export default defineConfig({
  testDir: path.join(here, "e2e"),
  outputDir: path.join(here, "test-results"),
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    baseURL: URL_,
    trace: "off",
    screenshot: "only-on-failure",
    reducedMotion: "no-preference",
  },
  projects: [
    { name: "webkit-iphone", use: { ...devices["iPhone 15 Pro"], ...once } },
    {
      name: "chromium-iphone",
      use: {
        ...devices["iPhone 15 Pro"],
        ...chromium,
        browserName: "chromium",
        defaultBrowserType: "chromium",
      },
    },
    {
      name: "chromium-desktop",
      use: { ...devices["Desktop Chrome"], ...chromium, viewport: { width: 1280, height: 800 } },
    },
    {
      name: "firefox-desktop",
      use: { ...devices["Desktop Firefox"], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: servers(PORT, "data"),
});
