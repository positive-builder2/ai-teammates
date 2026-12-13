import { readFile } from "node:fs/promises"
import { parseArgs } from "node:util"
import { z } from "zod"

import catalog from "../cases/live-cases.json" with { type: "json" }

const { positionals } = parseArgs({ allowPositionals: true })
if (positionals.length !== 1) {
  throw new Error(
    "Usage: node evals/runners/summarize-live.mjs <approved-run.json>"
  )
}

const milliseconds = z.number().nonnegative()
const sampleSchema = z.strictObject({
  caseId: z.enum(
    catalog.filter(({ status }) => status === "skipped").map(({ id }) => id)
  ),
  status: z.enum(["passed", "failed", "skipped"]),
  startedAt: z.iso.datetime(),
  sandboxStartupMs: milliseconds.optional(),
  firstTextDeltaMs: milliseconds.optional(),
  taskMs: milliseconds.optional(),
  recoveryMs: milliseconds.optional(),
  tokens: z.number().int().nonnegative().optional(),
  costUsd: z.number().nonnegative().optional(),
  tools: z
    .array(
      z.strictObject({
        name: z.string().min(1),
        latencyMs: milliseconds,
        success: z.boolean(),
      })
    )
    .optional(),
})

const suite = z
  .strictObject({
    environment: z.string().min(1),
    revision: z.string().min(1),
    modelId: z.string().min(1),
    configuration: z.string().min(1),
    pricingSource: z.string().min(1).optional(),
    samples: z.array(sampleSchema).min(1),
  })
  .parse(JSON.parse(await readFile(positionals[0], "utf8")))

const executed = suite.samples.filter(({ status }) => status !== "skipped")
if (
  executed.some(({ costUsd }) => costUsd !== undefined) &&
  !suite.pricingSource
) {
  throw new Error("Supply pricingSource when recording USD costs.")
}

function rate(outcomes) {
  const sampleSize = outcomes.length
  const successes = outcomes.filter(Boolean).length
  return {
    sampleSize,
    successes,
    rate: sampleSize ? successes / sampleSize : null,
  }
}

function percentile(values) {
  const sorted = values.toSorted((a, b) => a - b)
  const at = (quantile) =>
    sorted[Math.ceil(sorted.length * quantile) - 1] ?? null
  return { sampleSize: sorted.length, p50: at(0.5), p95: at(0.95) }
}

function caseRate(key) {
  const ids = new Set(
    catalog.filter((entry) => entry.rate === key).map(({ id }) => id)
  )
  return rate(
    executed
      .filter(({ caseId }) => ids.has(caseId))
      .map(({ status }) => status === "passed")
  )
}

function sampleValues(key) {
  return executed.flatMap((sample) =>
    sample[key] === undefined ? [] : [sample[key]]
  )
}

const tools = executed.flatMap((sample) => sample.tools ?? [])
const tokens = sampleValues("tokens")
const successfulTasks = caseRate("task").successes
const taskIds = new Set(
  catalog.filter(({ rate }) => rate === "task").map(({ id }) => id)
)
const taskSamples = executed.filter(({ caseId }) => taskIds.has(caseId))
const costUsdPerSuccessfulTask =
  successfulTasks && taskSamples.every(({ costUsd }) => costUsd !== undefined)
    ? taskSamples.reduce((sum, sample) => sum + sample.costUsd, 0) /
      successfulTasks
    : null

console.log(
  JSON.stringify(
    {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      ...suite,
      sampleSize: {
        submitted: suite.samples.length,
        executed: executed.length,
      },
      metrics: {
        sandboxStartupMs: percentile(sampleValues("sandboxStartupMs")),
        firstTextDeltaMs: percentile(sampleValues("firstTextDeltaMs")),
        toolLatencyMs: percentile(tools.map(({ latencyMs }) => latencyMs)),
        taskMs: percentile(sampleValues("taskMs")),
        recoveryMs: percentile(sampleValues("recoveryMs")),
        taskCompletion: caseRate("task"),
        toolSuccess: rate(tools.map(({ success }) => success)),
        memoryRecall: caseRate("recall"),
        streamReconnect: caseRate("reconnect"),
        tokens: percentile(tokens),
        observedTokens: tokens.length
          ? tokens.reduce((sum, value) => sum + value, 0)
          : null,
        costUsdPerSuccessfulTask,
      },
    },
    null,
    2
  )
)
