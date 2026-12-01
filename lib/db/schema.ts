import { boolean, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core"

export const todos = pgTable("todos", {
  id: uuid().defaultRandom().primaryKey(),
  title: text().notNull(),
  completed: boolean().notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
})
