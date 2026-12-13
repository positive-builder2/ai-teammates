import { registerHooks } from "node:module"

const root = new URL("../../", import.meta.url)
const mocks = new Map([
  ["@clerk/nextjs/server", "./mocks/chat-services.mjs"],
  ["@ai-sdk/workflow", "./mocks/chat-services.mjs"],
  ["workflow", "./mocks/chat-services.mjs"],
  ["@/lib/chat-replies", "./mocks/chat-services.mjs"],
  ["@/lib/db/chat-messages", "./mocks/chat-services.mjs"],
  ["@/lib/usage-period", "./mocks/chat-services.mjs"],
  ["@/queries/chats", "./mocks/chat-services.mjs"],
  ["./metered-google", "./mocks/chat-services.mjs"],
  ["@/lib/daytona", "./mocks/sandbox-services.mjs"],
  ["@/lib/sandbox-usage", "./mocks/sandbox-services.mjs"],
  ["@/lib/db/usage", "./mocks/sandbox-services.mjs"],
])
const sourceModules = new Map([
  ["@/lib/billing", "lib/billing.ts"],
  ["@/lib/chat-message", "lib/chat-message.ts"],
  ["@/lib/db/schema", "lib/db/schema.ts"],
  ["./schema", "lib/db/schema.ts"],
  ["./computer-tools", "workflows/computer-tools.ts"],
  ["./memory-tools", "workflows/memory-tools.ts"],
])

registerHooks({
  resolve(specifier, context, nextResolve) {
    const fromApp = ["app/", "lib/", "workflows/"].some((directory) =>
      context.parentURL?.startsWith(new URL(directory, root).href)
    )
    if (!fromApp) return nextResolve(specifier, context)

    if (
      context.parentURL === new URL("lib/db/usage.ts", root).href &&
      (specifier === "." || specifier === "server-only")
    )
      return nextResolve(
        new URL("./mocks/usage-db.mjs", import.meta.url).href,
        context
      )

    const mocked = mocks.get(specifier)
    if (mocked)
      return nextResolve(new URL(mocked, import.meta.url).href, context)
    const source = sourceModules.get(specifier)
    if (source) return nextResolve(new URL(source, root).href, context)

    if (
      [
        "ai",
        "zod",
        "drizzle-zod",
        "drizzle-orm",
        "drizzle-orm/pg-core",
        "nanoid",
      ].includes(specifier)
    ) {
      return nextResolve(specifier, context)
    }
    throw new Error(
      `Unexpected application import in local evaluation: ${specifier}`
    )
  },
})
