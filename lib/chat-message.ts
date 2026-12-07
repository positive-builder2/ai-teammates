import { z } from "zod"

export const chatMessageSchema = z.object({
  text: z.string().trim().min(1, "Enter a message.").max(32_000),
})
