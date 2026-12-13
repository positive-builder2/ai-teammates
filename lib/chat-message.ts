import type { UIMessage } from "ai"
import { z } from "zod"

export const chatMessageMetadataSchema = z.object({
  botId: z.string().min(1).max(100),
})

export type ChatMessage = UIMessage<z.infer<typeof chatMessageMetadataSchema>>

export type ActiveReplyConflict = {
  code: "active-reply"
  requestId: string
  messages: ChatMessage[]
}

export function chatMessagesFromTurns(
  turns: readonly {
    messageId: string
    userText: string
    assistantText: string | null
    attempt: { botId: string | null } | null
  }[]
) {
  return turns.flatMap<ChatMessage>(
    ({ messageId, userText, assistantText, attempt }) => {
      const metadata = attempt?.botId ? { botId: attempt.botId } : undefined
      const message: ChatMessage = {
        id: messageId,
        role: "user",
        metadata,
        parts: [{ type: "text", text: userText }],
      }
      if (!assistantText) return [message]
      return [
        message,
        {
          id: `reply-${messageId}`,
          role: "assistant",
          metadata,
          parts: [{ type: "text", text: assistantText }],
        },
      ]
    }
  )
}

export const chatMessageSchema = z.object({
  text: z.string().trim().min(1, "Enter a message.").max(32_000),
})
