import { createInsertSchema } from "drizzle-zod"
import { z } from "zod"

import { chats } from "@/lib/db/schema"

export const updateGroupChatSchema = createInsertSchema(chats, {
  name: z.string().trim().min(1, "Enter a group name.").max(100),
})
  .pick({ name: true })
  .extend({
    botIds: z
      .array(z.string().min(1).max(100))
      .refine(
        (ids) => new Set(ids).size === ids.length,
        "Select distinct bots."
      ),
  })

export const createGroupChatSchema = updateGroupChatSchema.extend({
  botIds: updateGroupChatSchema.shape.botIds.min(
    2,
    "Select at least two bots."
  ),
})

export type GroupChatInput = z.infer<typeof updateGroupChatSchema>
