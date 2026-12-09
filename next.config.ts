import { withSentryConfig } from "@sentry/nextjs/config"
import type { NextConfig } from "next"
import { withWorkflow } from "workflow/next"

const nextConfig: NextConfig = {
  devIndicators: false,
  experimental: {
    // Avoid reusing stale Turbopack task references across dev sessions.
    turbopackFileSystemCacheForDev: false,
  },
}

export default withSentryConfig(withWorkflow(nextConfig), {
  org: "idk-qq9",
  project: "javascript-nextjs",
  authToken: process.env.SENTRY_AUTH_TOKEN,
  widenClientFileUpload: true,
  sourcemaps: { delete: true },
})
