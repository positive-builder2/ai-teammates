import assert from "node:assert/strict"
import { test } from "node:test"

import { POST as submit } from "../../app/api/chat/route.ts"
import { POST as openDesktop } from "../../app/api/chat/[chatId]/desktop/route.ts"
import { POST as stop } from "../../app/api/chat/[chatId]/replies/[replyId]/stop/route.ts"
import { GET as resume } from "../../app/api/chat/[chatId]/replies/[replyId]/stream/route.ts"
import { sandboxSessionEnding, usageLimits } from "../../lib/billing.ts"
import {
  reserveSandboxTime,
  UsageLimitError as LedgerUsageLimitError,
} from "../../lib/db/usage.ts"
import { chatReply } from "../../workflows/chat-reply.ts"
import { createComputerTools } from "../../workflows/computer-tools.ts"
import { createMemoryTools } from "../../workflows/memory-tools.ts"
import { expireSandboxLease } from "../../workflows/sandbox-expiry.ts"
import { resetChatServices } from "../runners/mocks/chat-services.mjs"
import { transactionDb } from "../runners/mocks/usage-db.mjs"
import {
  sandboxServices,
  UsageLimitError,
} from "../runners/mocks/sandbox-services.mjs"

const userId = "synthetic-owner"
const chatId = "synthetic-chat"
const botId = "synthetic-teammate"
const messageId = "861152eb-1780-4c98-979a-fd9ba112604c"
const requestId = "23a146da-4fe0-49e2-9981-0ad546b7b008"
const period = { userId, start: 0, end: 60_000 }
const usage = { botId, sandboxId: "synthetic-sandbox", period }
const attempt = { id: 1, chatId, botId, messageId, status: "pending" }

const authenticate = async () => ({
  userId,
  has: ({ plan }) => plan === "user:pro",
})
const replyResponse = () => new Response("synthetic stream")

function execute(tool, input) {
  return tool.execute(tool.inputSchema.parse(input))
}

function chatRequest(data) {
  return new Request("http://localhost/api/chat", {
    method: "POST",
    body: JSON.stringify({ chatId, messageId, ...data }),
  })
}

function useProfile(kind) {
  return async (id, recipient) => {
    assert.equal(id, chatId)
    assert.equal(recipient, kind === "group" ? botId : null)
    return {
      id: botId,
      userId,
      kind,
      name: "Archivist",
      job: "Research",
      instructions: "Write a short digest.",
      sandboxId: usage.sandboxId,
    }
  }
}

test("a desktop action extends a nearly expired lease only within available runtime", async (t) => {
  const now = 280_000
  const activePeriod = { userId, start: 0, end: 1_000_000 }
  const sandbox = "bot-" + botId
  const lease = {
    id: "synthetic-lease",
    userId,
    periodStart: new Date(0),
    expiresAt: new Date(300_000),
    amount: 300,
  }
  let used = usageLimits.sandbox_seconds - 50
  let updates = 0
  t.mock.method(Date, "now", () => now)
  transactionDb.transaction = (run) =>
    run({
      execute: async () => {},
      select: (fields) => ({
        from: () => ({
          where: () =>
            fields
              ? Promise.resolve([{ used }])
              : {
                  for: async (lock) => {
                    assert.equal(lock, "update")
                    return [lease]
                  },
                },
        }),
      }),
      update: () => ({
        set: (values) => ({
          where: async () => {
            used += values.amount - lease.amount
            Object.assign(lease, values)
            updates++
          },
        }),
      }),
    })

  const reservation = { id: lease.id, expiresAt: 350_000 }
  assert.deepEqual(
    await reserveSandboxTime(activePeriod, sandbox, 42),
    reservation
  )
  assert.equal(lease.amount, 350)
  assert.deepEqual(
    await reserveSandboxTime(activePeriod, sandbox, 42),
    reservation
  )
  assert.equal(updates, 1)
  await assert.rejects(
    reserveSandboxTime(activePeriod, sandbox, 71),
    LedgerUsageLimitError
  )
  assert.equal(updates, 1)
})

test("the expiry workflow waits for the extended deadline", async (t) => {
  let now = 280_000
  const originalDeadline = 300_000
  const renewedDeadline = 350_000
  const leaseId = "synthetic-lease"
  const events = []
  t.mock.method(Date, "now", () => now)
  resetChatServices({
    sleep: async (until) => {
      now = until.getTime()
      events.push(["wake", now])
    },
  })
  sandboxServices.closeLease = async (id) => {
    assert.equal(id, leaseId)
    events.push(["check", now])
    return renewedDeadline - now
  }

  await expireSandboxLease(leaseId, originalDeadline)
  assert.deepEqual(events, [
    ["wake", originalDeadline],
    ["check", originalDeadline],
    ["wake", renewedDeadline],
    ["check", renewedDeadline],
  ])
})

test("diagnostic returns its exit code and bounds the output", async () => {
  sandboxServices.connect = async (requested) => {
    assert.deepEqual(requested, usage)
    return {
      process: {
        async executeCommand(...args) {
          assert.deepEqual(args, ["pwd", undefined, undefined, 10])
          return { exitCode: 0, result: "x".repeat(16_001) }
        },
      },
    }
  }
  const { bash } = createComputerTools(usage, false)
  assert.deepEqual(await execute(bash, { command: "pwd" }), {
    exitCode: 0,
    output: "x".repeat(16_000),
  })
})

test("filesystem adapter writes, reads and replaces a UTF-8 file", async () => {
  const workspace = new Map()
  sandboxServices.connect = async (requested) => {
    assert.deepEqual(requested, usage)
    return {
      fs: {
        async uploadFile(content, path) {
          assert.ok(Buffer.isBuffer(content))
          workspace.set(path, content)
        },
        async getFileDetails(path) {
          return { isDir: false, size: workspace.get(path).length }
        },
        async *downloadFileStream(path) {
          yield workspace.get(path)
        },
      },
    }
  }
  const { files } = createComputerTools(usage, false)
  const path = "notes.txt"
  for (const content of ["Résumé draft", "Résumé revised"]) {
    assert.deepEqual(
      await execute(files, { action: { type: "write", path, content } }),
      { ok: true }
    )
    assert.deepEqual(await execute(files, { action: { type: "read", path } }), {
      content,
    })
  }
})

test("ambiguous file writes return a verification message without repeating the write", async () => {
  let uploads = 0
  sandboxServices.connect = async () => ({
    fs: {
      async uploadFile() {
        uploads++
        throw new Error("Synthetic lost response")
      },
    },
  })
  const { files } = createComputerTools(usage, false)
  const result = await execute(files, {
    action: { type: "write", path: "notes.txt", content: "one" },
  })
  assert.match(result.error, /may have succeeded/)
  assert.equal(uploads, 1)
})

test("browser search opens one encoded results URL and returns a private observation", async () => {
  const query = "sample score & date #1"
  const launches = []
  sandboxServices.connect = async () => ({
    process: {
      async executeCommand(command, cwd, env) {
        assert.ok(!command.includes(query))
        assert.match(command, /chromium .*"\$SEARCH_URL"/)
        launches.push(new URL(env.SEARCH_URL))
        return { exitCode: 0 }
      },
    },
    screenshot: {
      takeCompressed: async () => ({ screenshot: "c2FtcGxl" }),
    },
  })
  const { browser_search } = createComputerTools(usage, false)
  const output = await execute(browser_search, { query })
  assert.equal(launches.length, 1)
  assert.equal(launches[0].origin, "https://www.google.com")
  assert.equal(launches[0].pathname, "/search")
  assert.equal(launches[0].searchParams.get("q"), query)
  assert.equal(browser_search.toModelOutput({ output }).type, "content")
})

test("desktop adapter delegates typing and Enter and maps a JPEG observation", async () => {
  const actions = []
  const base64 = Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString("base64")
  sandboxServices.connect = async () => ({
    keyboard: {
      async type(text) {
        actions.push(["type", text])
      },
      async press(key, modifiers) {
        actions.push(["press", key, modifiers])
      },
    },
    screenshot: {
      async takeCompressed(options) {
        assert.deepEqual(options, {
          format: "jpeg",
          quality: 65,
          showCursor: true,
        })
        return { screenshot: `data:image/jpeg;base64,${base64}` }
      },
    },
  })
  const { desktop, view_screen } = createComputerTools(usage, false)
  const address = "http://localhost:3500/sample.html"
  assert.deepEqual(
    await execute(desktop, { action: { type: "type", text: address } }),
    { ok: true }
  )
  assert.deepEqual(
    await execute(desktop, { action: { type: "text", text: "sample search" } }),
    { ok: true }
  )
  assert.equal(
    desktop.inputSchema.safeParse({ action: { type: "text" } }).success,
    false
  )
  assert.deepEqual(
    await execute(desktop, { action: { type: "press", key: "Return" } }),
    { ok: true }
  )
  await execute(desktop, { action: { type: "key", key: "Return" } })
  assert.deepEqual(actions, [
    ["type", address],
    ["type", "sample search"],
    ["press", "Return", undefined],
    ["press", "Return", undefined],
  ])
  const capture = await execute(view_screen, {})
  assert.deepEqual(capture, { base64 })
  assert.deepEqual(view_screen.toModelOutput({ output: capture }), {
    type: "content",
    value: [
      {
        type: "file",
        mediaType: "image/jpeg",
        data: { type: "data", data: base64 },
      },
    ],
  })
})

test("memory adapter forwards synthetic preference and search inputs with the teammate sandbox", async () => {
  const commands = []
  sandboxServices.connect = async (requested, timeout) => {
    assert.deepEqual(requested, usage)
    assert.equal(timeout, 90)
    return {
      process: {
        async executeCommand(script, _, environment) {
          commands.push({ script, environment })
          const entry = environment.BOT_MEMORY_ENTRY
          return { exitCode: 0, result: entry ? "" : "- Prefer ISO dates" }
        },
      },
    }
  }
  const direct = createMemoryTools(usage, true)
  assert.deepEqual(
    await execute(direct.save_memory, { note: "Prefer ISO dates" }),
    { ok: true }
  )
  const later = createMemoryTools(usage, false)
  assert.deepEqual(await execute(later.read_memory, { query: "ISO dates" }), {
    content: "- Prefer ISO dates",
  })
  assert.deepEqual(
    commands.map(({ environment }) => environment),
    [
      { BOT_MEMORY_ENTRY: "- Prefer ISO dates" },
      { BOT_MEMORY_QUERY: "ISO dates" },
    ]
  )
  assert.ok(
    commands.every(({ script }) => script.includes("/synthetic/MEMORY.md"))
  )
})

test("submit forwards the selected group recipient and reuses a known attempt", async () => {
  let saves = 0
  resetChatServices({
    authenticate,
    async admission(...args) {
      assert.deepEqual(args, [chatId, userId, messageId, botId])
      return {
        chat: { kind: "group", hasRecipient: true },
        attempt: saves ? attempt : undefined,
      }
    },
    async saveTurn(...args) {
      saves++
      assert.deepEqual(args, [chatId, messageId, "Prepare an outline.", botId])
      return attempt
    },
    async ensureRun(saved, owner) {
      assert.equal(saved, attempt)
      assert.equal(owner, userId)
      return saved
    },
    respond: replyResponse,
  })
  for (let i = 0; i < 2; i++) {
    const response = await submit(
      chatRequest({
        trigger: "submit-message",
        metadata: { botId },
        text: " Prepare an outline. ",
      })
    )
    assert.equal(response.status, 200)
    assert.equal(await response.text(), "synthetic stream")
  }
  assert.equal(saves, 1)
})

test("retry retains the user turn and looks up a new request identifier", async () => {
  const calls = []
  resetChatServices({
    authenticate,
    async admission(...args) {
      assert.deepEqual(args, [chatId, userId, requestId, undefined])
      return { chat: { kind: "direct" } }
    },
    async retryTurn(...args) {
      calls.push(args)
    },
    async findAttempt(...args) {
      assert.deepEqual(args, [chatId, requestId])
      return attempt
    },
    async ensureRun(saved) {
      return saved
    },
    respond: replyResponse,
  })
  const response = await submit(
    chatRequest({ trigger: "regenerate-message", requestId })
  )
  assert.equal(response.status, 200)
  assert.deepEqual(calls, [[chatId, messageId, requestId]])
})

test("a competing submit or retry identifies the owned reply to replay", async () => {
  const activeMessageId = "162425d4-14b6-4dd3-8068-59f1e2765e08"
  const activeRequestId = "cb94eff3-adde-468b-9801-f2d51c018476"
  resetChatServices({
    authenticate,
    admission: async () => ({ chat: { kind: "direct" } }),
    async saveTurn() {
      // Another request won the unique constraint after admission was read.
      throw Object.assign(new Error("Unique conflict"), { code: "23505" })
    },
    retryTurn: async () => undefined,
    findAttempt: async () => undefined,
    async ownedTurns(...args) {
      assert.deepEqual(args, [chatId, userId])
      return [
        {
          messageId: activeMessageId,
          userText: "Already running.",
          assistantText: null,
          attempt: { status: "pending", requestId: activeRequestId, botId },
        },
      ]
    },
  })
  for (const fields of [
    { trigger: "submit-message", text: "Keep this in the composer." },
    { trigger: "regenerate-message", requestId },
  ]) {
    const response = await submit(chatRequest(fields))
    assert.equal(response.status, 409)
    assert.equal(response.headers.get("Cache-Control"), "no-store")
    assert.deepEqual(await response.json(), {
      code: "active-reply",
      requestId: activeRequestId,
      messages: [
        {
          id: activeMessageId,
          role: "user",
          metadata: { botId },
          parts: [{ type: "text", text: "Already running." }],
        },
      ],
    })
  }
})

test("an invalid retry with no pending reply reports a retry conflict", async () => {
  resetChatServices({
    authenticate,
    admission: async () => ({ chat: { kind: "direct" } }),
    retryTurn: async () => undefined,
    findAttempt: async () => undefined,
    ownedTurns: async () => [],
  })
  const response = await submit(
    chatRequest({ trigger: "regenerate-message", requestId })
  )
  assert.equal(response.status, 409)
  assert.equal(await response.text(), "This turn can no longer be retried.")
})

test("resume refreshes an owned pending attempt and forwards the replay index", async () => {
  const attached = { ...attempt, runId: "synthetic-run" }
  let reads = 0
  resetChatServices({
    authenticate,
    async ownedChat(...args) {
      assert.deepEqual(args, [chatId, userId])
      return { id: chatId }
    },
    async findAttempt(...args) {
      assert.deepEqual(args, [chatId, requestId])
      return reads++ ? attached : attempt
    },
    async refreshStatus(pending) {
      assert.equal(pending, attempt)
    },
    async ensureRun(saved, owner) {
      assert.equal(saved, attached)
      assert.equal(owner, userId)
      return saved
    },
    respond(saved, index) {
      assert.equal(saved, attached)
      assert.equal(index, 7)
      return replyResponse()
    },
  })
  const response = await resume(
    new Request("http://localhost/stream?startIndex=7"),
    {
      params: Promise.resolve({ chatId, replyId: requestId }),
    }
  )
  assert.equal(response.status, 200)
  assert.equal(reads, 2)
})

test("stop records the terminal attempt and cancels its attached run", async () => {
  const calls = []
  resetChatServices({
    authenticate,
    async ownedChat(...args) {
      assert.deepEqual(args, [chatId, userId])
      return { id: chatId }
    },
    async findAttempt() {
      return attempt
    },
    async end(id, status) {
      calls.push(["end", id, status])
      return { ...attempt, status, runId: "synthetic-run" }
    },
    async cancelRun(run) {
      calls.push(["cancel", run])
    },
  })
  const response = await stop(
    new Request("http://localhost/stop", { method: "POST" }),
    {
      params: Promise.resolve({ chatId, replyId: requestId }),
    }
  )
  assert.equal(response.status, 204)
  assert.deepEqual(calls, [
    ["end", attempt.id, "stopped"],
    ["cancel", "synthetic-run"],
  ])
})

test("desktop route reports a declined allowance before opening the desktop", async () => {
  resetChatServices({
    authenticate,
    async directChat(...args) {
      assert.deepEqual(args, [chatId, userId])
      return { botId, sandboxId: usage.sandboxId }
    },
    async billingPeriod(id) {
      assert.equal(id, userId)
      return period
    },
  })
  sandboxServices.lease = async (requestedPeriod, teammate) => {
    assert.equal(requestedPeriod, period)
    assert.equal(teammate, botId)
    throw new UsageLimitError("Synthetic allowance exhausted.")
  }
  const desktopCalls = []
  sandboxServices.desktop = async (...args) => {
    desktopCalls.push(args)
  }
  const response = await openDesktop(
    new Request("http://localhost/desktop", { method: "POST" }),
    {
      params: Promise.resolve({ chatId }),
    }
  )
  assert.equal(response.status, 429)
  assert.equal(response.headers.get("cache-control"), "no-store")
  assert.deepEqual(desktopCalls, [])
})

test("watching the live desktop follows the existing owned lease without reserving runtime", async () => {
  const expiresAt = Date.now() + 15_000
  let lease
  const watched = []
  resetChatServices({
    authenticate,
    async directChat(...args) {
      assert.deepEqual(args, [chatId, userId])
      return { botId, sandboxId: usage.sandboxId }
    },
  })
  sandboxServices.activeLease = async (...args) => {
    assert.deepEqual(args, [userId, "bot-" + botId])
    return lease
  }
  sandboxServices.lease = () => assert.fail("Watching cannot reserve runtime")
  sandboxServices.desktop = async (...args) => {
    watched.push(args)
    return { status: "ready", expiresAt }
  }
  const watch = () =>
    openDesktop(
      new Request("http://localhost/desktop?mode=watch", { method: "POST" }),
      { params: Promise.resolve({ chatId }) }
    )
  assert.deepEqual(await (await watch()).json(), { status: "waiting" })
  assert.deepEqual(watched, [])

  lease = expiresAt
  const response = await watch()
  assert.equal(response.headers.get("cache-control"), "no-store")
  assert.deepEqual(await response.json(), { status: "ready", expiresAt })
  assert.deepEqual(watched, [[usage.sandboxId, expiresAt, true]])
})

test("workflow forwards group context and selected profile, then persists the reply", async () => {
  const messages = [
    { role: "assistant", content: "The outline begins with scope." },
    { role: "user", content: "Can you add a heading?" },
  ]
  const writable = new WritableStream()
  let saved
  resetChatServices({
    async attach(id, run) {
      assert.deepEqual([id, run], [attempt.id, "synthetic-run"])
      return attempt
    },
    replyBot: useProfile("group"),
    async loadMessages(...args) {
      assert.deepEqual(args, [chatId, messageId])
      return messages
    },
    async billingPeriod(id) {
      assert.equal(id, userId)
      return period
    },
    getWritable: () => writable,
    async stream(agent, options) {
      assert.match(agent.instructions, /Archivist/)
      assert.match(agent.instructions, /Write a short digest\./)
      assert.match(agent.instructions, /This is a group chat/)
      assert.deepEqual(Object.keys(agent.tools), ["read_memory"])
      assert.equal(agent.toolCallConcurrency, 1)
      assert.equal(agent.maxRetries, 0)
      assert.equal(options.messages, messages)
      assert.equal(options.writable, writable)
      assert.deepEqual(options.timeout, { stepMs: 60_000 })
      return {
        steps: [{ text: "Scope and assumptions" }, { text: " " }],
        finishReason: "stop",
      }
    },
    async finish(...args) {
      saved = args
    },
  })
  await chatReply(attempt.id, userId)
  assert.deepEqual(saved, [attempt.id, "Scope and assumptions"])
  await writable.getWriter().closed
})

test("explicit browser searches start directly and have a bounded tool loop", async () => {
  const writable = new WritableStream()
  resetChatServices({
    attach: async () => ({ ...attempt, botId: null }),
    replyBot: useProfile("direct"),
    loadMessages: async () => [
      { role: "user", content: "Search today's sample match score in browser" },
    ],
    billingPeriod: async () => period,
    getWritable: () => writable,
    async stream(agent) {
      assert.ok(agent.tools.browser_search)
      assert.deepEqual(agent.prepareStep({ stepNumber: 0 }), {
        toolChoice: { type: "tool", toolName: "browser_search" },
      })
      assert.equal(agent.prepareStep({ stepNumber: 1 }), undefined)
      assert.deepEqual(agent.prepareStep({ stepNumber: 6 }), {
        toolChoice: "none",
      })
      return { steps: [{ content: [], text: "Sample result" }] }
    },
    finish: async () => {},
  })
  await chatReply(attempt.id, userId)
  await writable.getWriter().closed
})

test("workflow records a model failure and closes the stream", async () => {
  const writable = new WritableStream()
  const endings = []
  resetChatServices({
    async attach() {
      return { ...attempt, botId: null }
    },
    replyBot: useProfile("direct"),
    async loadMessages() {
      return [{ role: "user", content: "Read the sample notes." }]
    },
    async billingPeriod() {
      return period
    },
    getWritable: () => writable,
    async stream(agent) {
      assert.ok(agent.tools.files)
      assert.ok(agent.tools.save_memory)
      assert.equal("show_screen" in agent.tools, false)
      assert.match(agent.instructions, /call view_screen before answering/)
      throw new Error("Synthetic model failure")
    },
    async end(...args) {
      endings.push(args)
    },
  })
  await assert.rejects(chatReply(attempt.id, userId), /Synthetic model failure/)
  assert.deepEqual(endings, [[attempt.id, "failed"]])
  await writable.getWriter().closed
})

test("workflow returns the sandbox session status when a tool cannot get a lease", async () => {
  const chunks = []
  const writable = new WritableStream({ write: (chunk) => chunks.push(chunk) })
  const saved = []
  const steps = [
    {
      text: "",
      content: [
        {
          type: "tool-error",
          toolName: "view_screen",
          error: sandboxSessionEnding,
        },
      ],
    },
  ]
  resetChatServices({
    attach: async () => ({ ...attempt, botId: null }),
    replyBot: useProfile("direct"),
    loadMessages: async () => [{ role: "user", content: "Start the desktop." }],
    billingPeriod: async () => period,
    getWritable: () => writable,
    async stream(agent) {
      assert.ok(agent.stopWhen.some((condition) => condition({ steps })))
      return { steps, finishReason: "tool-calls" }
    },
    async finish(...args) {
      saved.push(args)
    },
  })
  await chatReply(attempt.id, userId)
  assert.deepEqual(saved, [[attempt.id, sandboxSessionEnding]])
  assert.equal(
    chunks.find(({ type }) => type === "text-delta")?.text,
    sandboxSessionEnding
  )
  await writable.getWriter().closed
})
