import "server-only"

import { and, eq, inArray, isNull, sql, sum } from "drizzle-orm"

import {
  sandboxSlotLimit,
  usageLimitMessages,
  usageLimits,
  type UsageKind,
} from "@/lib/billing"
import type { UsagePeriod } from "@/lib/usage-period"

import { db, transactionDb } from "."
import { bots, usageLedger } from "./schema"

type Transaction = Parameters<
  Parameters<typeof transactionDb.transaction>[0]
>[0]

export class UsageLimitError extends Error {
  constructor(
    readonly kind: UsageKind,
    message = usageLimitMessages[kind]
  ) {
    super(message)
    this.name = "UsageLimitError"
  }
}

function inPeriod(period: UsagePeriod) {
  return and(
    eq(usageLedger.userId, period.userId),
    eq(usageLedger.periodStart, new Date(period.start))
  )
}

function userUsageLock(userId: string) {
  return sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`
}

async function withUserLock<T>(
  userId: string,
  run: (tx: Transaction) => Promise<T>
) {
  return transactionDb.transaction(async (tx) => {
    await tx.execute(userUsageLock(userId))
    return run(tx)
  })
}

async function usedAmount(
  tx: Transaction,
  period: UsagePeriod,
  kind: UsageKind
) {
  const [row] = await tx
    .select({ used: sum(usageLedger.amount) })
    .from(usageLedger)
    .where(and(inPeriod(period), eq(usageLedger.kind, kind)))
  return Number(row.used ?? 0)
}

function ledgerEntry(
  period: UsagePeriod,
  kind: UsageKind | "sandbox_creation",
  id: string,
  amount: number
) {
  return {
    userId: period.userId,
    periodStart: new Date(period.start),
    kind,
    id,
    amount,
  }
}

export async function getUsageTotals(period: UsagePeriod) {
  const [
    rows,
    {
      rows: [sandboxes],
    },
  ] = await db.batch([
    db
      .select({ kind: usageLedger.kind, used: sum(usageLedger.amount) })
      .from(usageLedger)
      .where(
        and(
          inPeriod(period),
          inArray(usageLedger.kind, ["ai_tokens", "sandbox_seconds"])
        )
      )
      .groupBy(usageLedger.kind),
    db.execute<{ slots: string }>(sandboxSlotCount(period.userId)),
  ])
  const totals: Record<UsageKind, number> = {
    ai_tokens: 0,
    sandbox_seconds: 0,
  }
  for (const row of rows) {
    if (row.kind !== "sandbox_creation")
      totals[row.kind] = Number(row.used ?? 0)
  }
  return { ...totals, sandboxSlotsUsed: Number(sandboxes.slots) }
}

export async function reserveAiTokens(
  period: UsagePeriod,
  id: string,
  amount: number
) {
  const used = db
    .select({ amount: sql<number>`coalesce(sum(${usageLedger.amount}), 0)` })
    .from(usageLedger)
    .where(and(inPeriod(period), eq(usageLedger.kind, "ai_tokens")))

  // Acquire the lock in a separate statement so the insert sees reservations
  // committed by any transaction that held it first.
  const [, , reservation] = await db.batch([
    db.execute(sql`set transaction isolation level read committed`),
    db.execute(userUsageLock(period.userId)),
    db.execute(sql`
      insert into ${usageLedger} (id, user_id, period_start, kind, amount)
      select ${id}, ${period.userId}, ${new Date(period.start).toISOString()}::timestamptz,
        'ai_tokens', ${amount}::integer
      where clock_timestamp() < ${new Date(period.end).toISOString()}::timestamptz
        and (${used}) + ${amount}::integer <= ${usageLimits.ai_tokens}
      returning id
    `),
  ])
  if (!reservation.rows.length) throw new UsageLimitError("ai_tokens")
}

export async function settleAiTokens(id: string, amount: number) {
  // Keep the reservation if the provider finishes without complete usage metadata.
  if (!Number.isSafeInteger(amount) || amount <= 0) return
  await db.update(usageLedger).set({ amount }).where(eq(usageLedger.id, id))
}

function sandboxSlotCount(userId: string) {
  return sql`
      SELECT
      (SELECT count(*) FROM ${bots}
        WHERE ${bots.userid} = ${userId} AND ${bots.sandboxid} IS NOT NULL)
        +
        (SELECT count(*) FROM ${usageLedger}
          WHERE ${usageLedger.userId} = ${userId}
          AND ${usageLedger.kind} = 'sandbox_creation'
          AND ${usageLedger.closedAt} IS NULL
          AND ${usageLedger.expiresAt} > now()) AS slots
  `
}

export async function reserveSandboxCreation(
  period: UsagePeriod,
  botId: string
) {
  return withUserLock(period.userId, async (tx) => {
    const {
      rows: [row],
    } = await tx.execute<{ slots: string }>(sandboxSlotCount(period.userId))
    if (Number(row.slots) >= sandboxSlotLimit) return false
    await tx.insert(usageLedger).values({
      ...ledgerEntry(period, "sandbox_creation", `bot:${botId}`, 1),
      resource: botId,
      expiresAt: new Date(Date.now() + 5 * 60_000),
    })
    return true
  })
}

export async function releaseSandboxCreation(botId: string) {
  await db.delete(usageLedger).where(eq(usageLedger.id, `bot:${botId}`))
}

export async function reserveSandboxTime(
  period: UsagePeriod,
  sandbox: string,
  minimumSeconds: number
) {
  return withUserLock(period.userId, async (tx) => {
    const now = Date.now()
    const [open] = await tx
      .select()
      .from(usageLedger)
      .where(
        and(
          eq(usageLedger.resource, sandbox),
          eq(usageLedger.kind, "sandbox_seconds"),
          isNull(usageLedger.closedAt)
        )
      )
    if (open?.expiresAt) {
      if (
        open.userId !== period.userId ||
        open.expiresAt.getTime() > period.end ||
        open.expiresAt.getTime() - now < minimumSeconds * 1000
      )
        return null
      return { id: open.id, expiresAt: open.expiresAt.getTime() }
    }
    const used = await usedAmount(tx, period, "sandbox_seconds")
    const seconds = Math.min(
      5 * 60,
      usageLimits.sandbox_seconds - used,
      Math.floor((period.end - now) / 1000)
    )
    if (seconds < minimumSeconds) throw new UsageLimitError("sandbox_seconds")
    const id = crypto.randomUUID()
    const expiresAt = now + seconds * 1000
    await tx.insert(usageLedger).values({
      ...ledgerEntry(period, "sandbox_seconds", id, seconds),
      resource: sandbox,
      expiresAt: new Date(expiresAt),
    })
    return { id, expiresAt }
  })
}

export async function getOpenSandboxLease(id: string) {
  const [lease] = await db
    .select()
    .from(usageLedger)
    .where(
      and(
        eq(usageLedger.id, id),
        eq(usageLedger.kind, "sandbox_seconds"),
        isNull(usageLedger.closedAt)
      )
    )
  return lease
}

export async function closeSandboxLease(id: string) {
  await db
    .update(usageLedger)
    .set({ closedAt: new Date() })
    .where(eq(usageLedger.id, id))
}
