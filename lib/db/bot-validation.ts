import { createInsertSchema } from "drizzle-zod"
import { z } from "zod"

import { bots } from "./schema"

export const insertBotSchema = createInsertSchema(bots, {
  name: z.string().trim().min(1, "Enter a name."),
  job: z.string().trim().min(1, "Enter a job."),
  avatar: (schema) => schema.trim().min(1, "Choose a face."),
  instructions: (schema) => schema.trim(),
})

export const createBotSchema = insertBotSchema
  .pick({ name: true, job: true, avatar: true, instructions: true })
  .required({ avatar: true })

export type CreateBotInput = z.input<typeof createBotSchema>
