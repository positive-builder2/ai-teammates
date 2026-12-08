import type { NextConfig } from "next"
import { withWorkflow } from "workflow/next"

const nextConfig: NextConfig = {
  devIndicators: false,
  experimental: {
    // Avoid reusing stale Turbopack task references across dev sessions.
    turbopackFileSystemCacheForDev: false,
  },
}

export default withWorkflow(nextConfig)
