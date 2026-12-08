import { createInsertSchema } from "drizzle-zod"
import { z } from "zod"

import { chats } from "@/lib/db/schema"

export const createGroupChatSchema = createInsertSchema(chats, {
  name: z.string().trim().min(1, "Enter a group name.").max(100),
})
  .pick({ name: true })
  .extend({
    botIds: z
      .array(z.string().min(1).max(100))
      .min(2, "Select at least two bots.")
      .refine(
        (ids) => new Set(ids).size === ids.length,
        "Select distinct bots."
      ),
  })

export type CreateGroupChatInput = z.infer<typeof createGroupChatSchema>
