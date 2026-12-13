export const paidPlan = "user:pro"
export const paidPlanRequired =
  "A Pro subscription is required to use bots and sandboxes."
export const paidPlanRequiredStatus = 402

export const usageLimits = {
  ai_tokens: 500_000,
  sandbox_seconds: 10 * 60 * 60,
} as const

export const sandboxSlotLimit = 2
export const sandboxLeaseSeconds = 5 * 60
export const sandboxSessionEnding =
  "The sandbox session is ending. Try again shortly."

export type UsageKind = keyof typeof usageLimits

export const usageLimitStatus = 429
export const usageLimitMessages: Record<UsageKind, string> = {
  ai_tokens:
    "This reply would exceed your AI token limit. Check Usage for your reset time.",
  sandbox_seconds:
    "Your sandbox runtime allowance is exhausted. Check Usage for your reset time.",
}

export const sandboxSlotsFull =
  "Both sandbox slots are occupied or reserved. Wait for any bot creation to finish or delete an existing bot to free a slot."
