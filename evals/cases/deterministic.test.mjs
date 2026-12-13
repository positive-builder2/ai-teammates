import assert from "node:assert/strict"
import { test } from "node:test"

import {
  chatMessageMetadataSchema,
  chatMessageSchema,
} from "../../lib/chat-message.ts"
import { createBotSchema } from "../../lib/db/bot-validation.ts"
import { createGroupChatSchema } from "../../lib/db/group-chat-validation.ts"
import { createComputerTools } from "../../workflows/computer-tools.ts"
import { createMemoryTools } from "../../workflows/memory-tools.ts"

test("chat input trims text and enforces the message and recipient bounds", () => {
  assert.deepEqual(
    chatMessageSchema.parse({ text: "  Summarize the notes.  " }),
    {
      text: "Summarize the notes.",
    }
  )
  assert.equal(chatMessageSchema.safeParse({ text: " \n " }).success, false)
  assert.equal(
    chatMessageSchema.safeParse({ text: "a".repeat(32_000) }).success,
    true
  )
  assert.equal(
    chatMessageSchema.safeParse({ text: "a".repeat(32_001) }).success,
    false
  )
  assert.equal(
    chatMessageMetadataSchema.safeParse({ botId: "" }).success,
    false
  )
})

test("bot input selects caller-owned fields and validates required values", () => {
  const profile = {
    name: " Archivist ",
    job: " Research ",
    avatar: "synthetic-face",
    instructions: " Use short summaries. ",
    userid: "ignored",
    sandboxid: "ignored",
  }
  assert.deepEqual(createBotSchema.parse(profile), {
    name: "Archivist",
    job: "Research",
    avatar: "synthetic-face",
    instructions: "Use short summaries.",
  })
  assert.equal(
    createBotSchema.safeParse({ ...profile, name: " " }).success,
    false
  )
})

test("group creation requires at least two distinct teammates", () => {
  assert.deepEqual(
    createGroupChatSchema.parse({
      name: " Planning ",
      botIds: ["researcher", "editor"],
    }),
    { name: "Planning", botIds: ["researcher", "editor"] }
  )
  assert.equal(
    createGroupChatSchema.safeParse({ name: "Planning", botIds: ["editor"] })
      .success,
    false
  )
  assert.equal(
    createGroupChatSchema.safeParse({
      name: "Planning",
      botIds: ["editor", "editor"],
    }).success,
    false
  )
})

test("computer tools publish bounded diagnostic and filesystem schemas", () => {
  const { bash, files } = createComputerTools({}, false)
  for (const command of ["pwd", "ls -la", "df -h .", "du -sh ."]) {
    assert.equal(bash.inputSchema.safeParse({ command }).success, true)
  }
  assert.equal(bash.inputSchema.safeParse({ command: "date" }).success, false)
  const write = {
    type: "write",
    path: "notes.txt",
    content: "a".repeat(16_000),
  }
  assert.equal(files.inputSchema.safeParse({ action: write }).success, true)
  assert.equal(
    files.inputSchema.safeParse({
      action: { ...write, content: write.content + "a" },
    }).success,
    false
  )
})

test("memory schemas bound the input and publishing a screenshot is optional", () => {
  const direct = createMemoryTools({}, true)
  const group = createMemoryTools({}, false)
  const note = "a".repeat(1000)
  assert.deepEqual(
    direct.save_memory.inputSchema.parse({ note: `  ${note}  ` }),
    { note }
  )
  assert.equal(
    direct.save_memory.inputSchema.safeParse({ note: note + "a" }).success,
    false
  )
  assert.equal(
    direct.save_memory.inputSchema.safeParse({ note: "a\nb" }).success,
    false
  )
  assert.equal(
    group.read_memory.inputSchema.safeParse({ query: "a".repeat(201) }).success,
    false
  )
  assert.deepEqual(Object.keys(group), ["read_memory"])
  assert.equal("show_screen" in createComputerTools({}, false), false)
  assert.equal("show_screen" in createComputerTools({}, true), true)
})
