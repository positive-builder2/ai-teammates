import { relations, sql } from "drizzle-orm"
import {
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core"
import { nanoid } from "nanoid"

export const bots = pgTable(
  "bots",
  {
    id: text().primaryKey().$defaultFn(nanoid),
    userid: text().notNull(),
    name: text().notNull(),
    avatar: text().notNull().$defaultFn(nanoid),
    job: text().notNull(),
    instructions: text(),
    sandboxid: text(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("bots_userid_idx").on(table.userid)]
)

export const chatKind = pgEnum("chat_kind", ["direct", "group"])

export const chats = pgTable(
  "chats",
  {
    id: text().primaryKey().$defaultFn(nanoid),
    userid: text().notNull(),
    kind: chatKind().notNull().default("direct"),
    name: text(),
    lastMessagePreview: text("last_message_preview"),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("chats_userid_idx").on(table.userid),
    check(
      "chats_direct_name_null",
      sql`${table.kind} <> 'direct' OR ${table.name} IS NULL`
    ),
  ]
)

export const chatMembers = pgTable(
  "chat_members",
  {
    chatId: text("chat_id")
      .notNull()
      .references(() => chats.id, { onDelete: "cascade" }),
    botId: text("bot_id")
      .notNull()
      .references(() => bots.id, { onDelete: "cascade" }),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.chatId, table.botId] }),
    index("chat_members_bot_id_idx").on(table.botId),
  ]
)

export const chatTurns = pgTable(
  "chat_turns",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    chatId: text("chat_id")
      .notNull()
      .references(() => chats.id, { onDelete: "cascade" }),
    messageId: text("message_id").notNull(),
    userText: text("user_text").notNull(),
    assistantText: text("assistant_text"),
  },
  (table) => [
    unique().on(table.chatId, table.messageId),
    index().on(table.chatId, table.id),
  ]
)

export const chatReplyStatus = pgEnum("chat_reply_status", [
  "pending",
  "completed",
  "stopped",
  "failed",
])

export const chatReplyAttempts = pgTable(
  "chat_reply_attempts",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    chatId: text("chat_id").notNull(),
    messageId: text("message_id").notNull(),
    requestId: text("request_id").notNull(),
    botId: text("bot_id"),
    runId: text("run_id").unique(),
    status: chatReplyStatus().notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      // Match the name PostgreSQL truncated to its identifier limit.
      name: "chat_reply_attempts_chat_id_message_id_chat_turns_chat_id_messa",
      columns: [table.chatId, table.messageId],
      foreignColumns: [chatTurns.chatId, chatTurns.messageId],
    }).onDelete("cascade"),
    unique().on(table.chatId, table.requestId),
    index().on(table.chatId, table.messageId, table.id),
    uniqueIndex("chat_reply_attempts_one_pending_per_chat")
      .on(table.chatId)
      .where(sql`${table.status} = 'pending'`),
  ]
)

export const usageKind = pgEnum("usage_kind", [
  "ai_tokens",
  "sandbox_seconds",
  "sandbox_creation",
])

export const usageLedger = pgTable(
  "usage_ledger",
  {
    id: text().primaryKey(),
    userId: text("user_id").notNull(),
    periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
    kind: usageKind().notNull(),
    amount: integer().notNull(),
    resource: text(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (table) => [
    index("usage_ledger_period_idx").on(
      table.userId,
      table.periodStart,
      table.kind
    ),
    uniqueIndex("usage_ledger_open_sandbox_idx")
      .on(table.resource)
      .where(
        sql`${table.kind} = 'sandbox_seconds' AND ${table.closedAt} IS NULL`
      ),
    check("usage_ledger_nonnegative", sql`${table.amount} >= 0`),
  ]
)

export const botsRelations = relations(bots, ({ many }) => ({
  chatMemberships: many(chatMembers),
}))

export const chatsRelations = relations(chats, ({ many }) => ({
  members: many(chatMembers),
}))

export const chatMembersRelations = relations(chatMembers, ({ one }) => ({
  chat: one(chats, {
    fields: [chatMembers.chatId],
    references: [chats.id],
  }),
  bot: one(bots, {
    fields: [chatMembers.botId],
    references: [bots.id],
  }),
}))
