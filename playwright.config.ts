import nextEnv from "@next/env"
import { defineConfig } from "@playwright/test"

nextEnv.loadEnvConfig(process.cwd(), true)

const baseURL = "http://localhost:3000"

export default defineConfig({
  testDir: "./playwright",
  timeout: 120_000,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: {
    baseURL,
    browserName: "chromium",
    launchOptions: { chromiumSandbox: true },
    viewport: { width: 1440, height: 900 },
    trace: "off",
    screenshot: "off",
    video: "off",
  },
  projects: [{ name: "clerk setup", testMatch: "auth.setup.ts" }],
  webServer: {
    command: "npm run dev -- --hostname localhost --port 3000",
    url: `${baseURL}/sign-in`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
