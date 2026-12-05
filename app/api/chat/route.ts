import { google } from "@ai-sdk/google"
import { auth } from "@clerk/nextjs/server"
import { safeValidateUIMessages, streamText } from "ai"

export async function POST(request: Request) {
  const { userId } = await auth()
  if (!userId) return new Response("Sign in to use chat.", { status: 401 })

  const body = await request.json().catch(() => null)
  const result = await safeValidateUIMessages({ messages: body?.messages })
  if (!result.success) {
    return new Response("Invalid chat messages.", { status: 400 })
  }

  const messages = result.data.flatMap(({ role, parts }) => {
    if (role === "system") return []

    const content = parts
      .filter((part) => part.type === "text")
      .map((part) => part.text)
      .join("")

    return content.trim() ? [{ role, content }] : []
  })
  if (messages.at(-1)?.role !== "user") {
    return new Response("A user message is required.", { status: 400 })
  }

  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return new Response("Set GOOGLE_GENERATIVE_AI_API_KEY to use chat.", {
      status: 503,
    })
  }

  const reply = streamText({
    model: google("gemini-3.5-flash-lite"),
    messages,
    abortSignal: request.signal,
  })

  return reply.toUIMessageStreamResponse({
    sendReasoning: false,
    onError: () => "Gemini could not reply. Please try again.",
  })
}
