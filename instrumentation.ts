import { captureRequestError } from "@sentry/nextjs"

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config")
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config")
  }

  if (
    process.env.NEXT_RUNTIME !== "nodejs" ||
    process.env.NEXT_PHASE === "phase-production-build" ||
    process.env.WORKFLOW_TARGET_WORLD !== "@workflow/world-postgres"
  ) {
    return
  }

  if (!process.env.WORKFLOW_POSTGRES_URL) {
    throw new Error(
      "Set WORKFLOW_POSTGRES_URL for the Workflow Postgres World."
    )
  }

  const { getWorld } = await import("workflow/runtime")
  const world = await getWorld()
  await world.start?.()
}

export const onRequestError = captureRequestError
