import { auth } from "@clerk/nextjs/server"
import type { Metadata } from "next"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Progress, ProgressLabel } from "@/components/ui/progress"
import { paidPlan, sandboxSlotLimit, usageLimits } from "@/lib/billing"
import { getUsageTotals } from "@/lib/db/usage"
import { getUsagePeriod } from "@/lib/usage-period"

import { ResetCountdown } from "./reset-countdown"

export const metadata: Metadata = { title: "Usage" }
const number = new Intl.NumberFormat("en-US")

function formatDuration(seconds: number) {
  if (seconds > 0 && seconds < 60) return `${seconds}s`
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`
}

function UsageProgress({
  label,
  used,
  limit,
  format = number.format,
}: {
  label: string
  used: number
  limit: number
  format?: (value: number) => string
}) {
  const value = `${format(used)} of ${format(limit)} used`
  return (
    <Progress value={Math.min(used, limit)} max={limit} aria-valuetext={value}>
      <ProgressLabel>{label}</ProgressLabel>
      <span
        aria-hidden
        className="ml-auto text-sm text-muted-foreground tabular-nums"
      >
        {value}
      </span>
    </Progress>
  )
}

async function loadCurrentUsage(userId: string) {
  try {
    const period = await getUsagePeriod(userId)
    if (!period) return null
    const totals = await getUsageTotals(period)
    return { period, totals, now: Date.now() }
  } catch (error) {
    console.error("Could not load subscription usage", error)
    return null
  }
}

async function CurrentUsage({ userId }: { userId: string }) {
  const usage = await loadCurrentUsage(userId)
  if (!usage)
    return (
      <p className="text-muted-foreground">
        Current usage is temporarily unavailable.
      </p>
    )

  const { period, totals, now } = usage
  return (
    <Card>
      <CardHeader>
        <CardTitle>Current billing period</CardTitle>
        <CardDescription>
          <ResetCountdown key={period.end} end={period.end} now={now} />
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <UsageProgress
          label="AI tokens"
          used={totals.ai_tokens}
          limit={usageLimits.ai_tokens}
        />
        <UsageProgress
          label="Sandbox runtime"
          used={totals.sandbox_seconds}
          limit={usageLimits.sandbox_seconds}
          format={formatDuration}
        />
        <UsageProgress
          label="Sandbox slots"
          used={totals.sandboxSlotsUsed}
          limit={sandboxSlotLimit}
        />
        <p className="text-sm text-muted-foreground">
          Existing sandboxes and bot creations in progress use slots. Deleting a
          bot frees its slot. Sandbox time is reserved in sessions of up to five
          minutes.
        </p>
      </CardContent>
    </Card>
  )
}

export default async function UsagePage() {
  const { userId, has } = await auth.protect()

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-3xl font-semibold tracking-tight">Usage</h1>
      {has({ plan: paidPlan }) ? (
        <CurrentUsage userId={userId} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Free plan</CardTitle>
            <CardDescription>
              Pro includes AI tokens and sandbox time each billing period.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button render={<Link href="/pricing" />}>View plans</Button>
          </CardContent>
        </Card>
      )}
    </main>
  )
}
