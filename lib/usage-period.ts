import "server-only"

import { clerkClient } from "@clerk/nextjs/server"

import { paidPlan } from "@/lib/billing"

export type UsagePeriod = {
  userId: string
  start: number
  end: number
}

export async function getUsagePeriod(
  userId: string
): Promise<UsagePeriod | null> {
  const clerk = await clerkClient()
  const subscription = await clerk.billing.getUserBillingSubscription(userId)
  const now = Date.now()
  const item = subscription.subscriptionItems.find(
    ({ plan, status, periodStart, periodEnd }) =>
      `user:${plan?.slug}` === paidPlan &&
      (status === "active" || status === "canceled") &&
      periodStart <= now &&
      periodEnd !== null &&
      now < periodEnd
  )
  return item?.periodEnd
    ? { userId, start: item.periodStart, end: item.periodEnd }
    : null
}
