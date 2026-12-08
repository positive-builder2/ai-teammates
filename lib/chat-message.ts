import type { UIMessage } from "ai"
import { z } from "zod"

export const chatMessageMetadataSchema = z.object({
  botId: z.string().min(1).max(100),
})

export type ChatMessage = UIMessage<z.infer<typeof chatMessageMetadataSchema>>

export const chatMessageSchema = z.object({
  text: z.string().trim().min(1, "Enter a message.").max(32_000),
})
