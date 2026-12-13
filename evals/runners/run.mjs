import { writeFile } from "node:fs/promises"
import { arch, platform } from "node:os"
import { parseArgs } from "node:util"
import { run } from "node:test"
import { basename, relative } from "node:path"
import { fileURLToPath } from "node:url"

import "./local-imports.mjs"

const { values } = parseArgs({ options: { output: { type: "string" } } })
const root = fileURLToPath(new URL("../../", import.meta.url))
const cases = ["deterministic", "mocked"].map((tier) =>
  fileURLToPath(new URL(`../cases/${tier}.test.mjs`, import.meta.url))
)
const startedAt = new Date().toISOString()
const results = []
let summary

for await (const { type, data } of run({ files: cases, isolation: "none" })) {
  if (type === "test:summary") summary = data
  if (type !== "test:pass" && type !== "test:fail") continue
  const status =
    data.skip || data.todo
      ? "skipped"
      : type === "test:pass"
        ? "passed"
        : "failed"
  const file = data.file ? relative(root, data.file) : null
  const tier = file ? basename(file).split(".")[0] : null
  const result = { name: data.name, file, tier, status }
  if (data.details?.error) result.error = data.details.error.message
  results.push(result)
}

if (!summary) throw new Error("Node test runner did not return a summary.")
const report = {
  schemaVersion: 1,
  startedAt,
  finishedAt: new Date().toISOString(),
  environment: {
    node: process.version,
    platform: platform(),
    architecture: arch(),
  },
  configuration: {
    runner: "node:test",
    cases: cases.map((file) => relative(root, file)),
    infrastructure: "in-memory service doubles",
    modelId: null,
    liveSampleSize: 0,
  },
  sampleSize: summary.counts.tests,
  counts: {
    passed: summary.counts.passed,
    failed: summary.counts.failed,
    skipped: summary.counts.skipped + summary.counts.todo,
    cancelled: summary.counts.cancelled,
  },
  results,
}

for (const { status, name, error } of results) {
  console.log(`[${status}] ${name}`)
  if (error) console.error(error)
}
console.log(
  `${report.counts.passed} passed, ${report.counts.failed} failed, ${report.counts.skipped} skipped, ${report.counts.cancelled} cancelled`
)
if (values.output) {
  await writeFile(values.output, JSON.stringify(report, null, 2) + "\n")
}
if (!summary.success || results.length === 0) process.exitCode = 1
