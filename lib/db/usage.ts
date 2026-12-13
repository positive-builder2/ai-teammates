import "server-only"

import { and, eq, gt, inArray, isNull, sql, sum } from "drizzle-orm"

import {
  sandboxLeaseSeconds,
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
  readonly kind: UsageKind

  constructor(kind: UsageKind, message = usageLimitMessages[kind]) {
    super(message)
    this.name = "UsageLimitError"
    this.kind = kind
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

type SandboxTimeReservation =
  { id: string; expiresAt: number } | { expiredLeaseId: string } | null

export async function reserveSandboxTime(
  period: UsagePeriod,
  sandbox: string,
  minimumSeconds: number
): Promise<SandboxTimeReservation> {
  return withUserLock(period.userId, async (tx) => {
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
      .for("update")
    const now = Date.now()
    const currentExpiry = open?.expiresAt?.getTime()
    if (open && currentExpiry !== undefined) {
      if (open.userId !== period.userId) return null
      if (currentExpiry <= now) return { expiredLeaseId: open.id }
      if (
        open.periodStart.getTime() !== period.start ||
        currentExpiry > period.end
      )
        return null
      if (currentExpiry - now >= minimumSeconds * 1000)
        return { id: open.id, expiresAt: currentExpiry }
    }

    const used = await usedAmount(tx, period, "sandbox_seconds")
    const startsAt = currentExpiry ?? now
    const latestExpiry = Math.min(now + sandboxLeaseSeconds * 1000, period.end)
    const seconds = Math.min(
      usageLimits.sandbox_seconds - used,
      Math.floor((latestExpiry - startsAt) / 1000)
    )
    const expiresAt = startsAt + seconds * 1000
    if (expiresAt - now < minimumSeconds * 1000)
      throw new UsageLimitError("sandbox_seconds")

    if (open && currentExpiry !== undefined) {
      await tx
        .update(usageLedger)
        .set({ amount: open.amount + seconds, expiresAt: new Date(expiresAt) })
        .where(eq(usageLedger.id, open.id))
      return { id: open.id, expiresAt }
    }

    const id = crypto.randomUUID()
    await tx.insert(usageLedger).values({
      ...ledgerEntry(period, "sandbox_seconds", id, seconds),
      resource: sandbox,
      expiresAt: new Date(expiresAt),
    })
    return { id, expiresAt }
  })
}

export async function getActiveSandboxLease(userId: string, sandbox: string) {
  const [lease] = await db
    .select({ expiresAt: usageLedger.expiresAt })
    .from(usageLedger)
    .where(
      and(
        eq(usageLedger.userId, userId),
        eq(usageLedger.resource, sandbox),
        eq(usageLedger.kind, "sandbox_seconds"),
        isNull(usageLedger.closedAt),
        gt(usageLedger.expiresAt, new Date())
      )
    )
  return lease?.expiresAt?.getTime()
}

export async function closeExpiredSandboxLease(
  id: string,
  stop: (sandbox: string) => Promise<void>
) {
  return transactionDb.transaction(async (tx) => {
    // Keep the open lease locked until Daytona confirms the stop. A later
    // reservation can start the sandbox only after this transaction commits.
    const [lease] = await tx
      .select({
        resource: usageLedger.resource,
        expiresAt: usageLedger.expiresAt,
      })
      .from(usageLedger)
      .where(
        and(
          eq(usageLedger.id, id),
          eq(usageLedger.kind, "sandbox_seconds"),
          isNull(usageLedger.closedAt)
        )
      )
      .for("update")
    if (!lease?.resource || !lease.expiresAt) return 0
    const remaining = lease.expiresAt.getTime() - Date.now()
    if (remaining > 0) return remaining

    await stop(lease.resource)
    await tx
      .update(usageLedger)
      .set({ closedAt: new Date() })
      .where(eq(usageLedger.id, id))
    return 0
  })
}
