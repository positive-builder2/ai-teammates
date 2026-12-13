# Billing and usage

Clerk supplies the `user:pro` entitlement and current subscription period. The application enforces a fixed allowance of **500,000 AI tokens**, **10 hours of sandbox runtime**, and **two sandbox slots**. [`lib/billing.ts`](../lib/billing.ts) defines the limits. [`getUsagePeriod`](../lib/usage-period.ts) looks for a Pro subscription item whose period contains the current time and whose status is active or canceled.

```mermaid
flowchart LR
    Request["Chat, bot creation, or desktop request"] --> Clerk["Check Pro and resolve billing period"]
    Clerk --> Model["Model call: count input tokens"]
    Clerk --> Provision["Bot creation: check slots and reserve runtime"]
    Clerk --> Lease["Desktop or tool: request runtime lease"]
    Model -->|"Reserve input plus output cap"| Ledger[("Postgres usage ledger")]
    Ledger -->|"Admit model call"| Gemini["Generate with Gemini"]
    Gemini -->|"Settle with actual usage when available"| Ledger
    Provision --> Ledger
    Lease -->|"Reuse or extend an active lease"| Ledger
    Lease --> Timer["Workflow wakes at lease expiry"]
    Lease -->|"Expired lease still open"| Cleanup["Stop Daytona and close expired lease"]
    Cleanup -->|"Reserve fresh time"| Ledger
    Timer -->|"Stop Daytona and close lease"| Ledger
    Timer -->|"Deadline extended: wait for new expiry"| Timer
    Ledger --> Usage["Usage page: totals, slots, reset time"]
```

## Model calls

[`MeteredGoogleModel`](../workflows/metered-google.ts) calls Gemini's token-count endpoint on the generation request, then attempts to reserve input tokens plus a 4,096-token output budget. [`reserveAiTokens`](../lib/db/usage.ts) acquires a transaction-scoped advisory lock per owner, checks the billing period and current ledger total, and inserts the reservation if it fits. On complete provider usage, `settleAiTokens` replaces the reservation with actual input plus output. If a valid usage total is unavailable, the reservation can remain counted. Streaming allowance exhaustion is surfaced as an explanatory reply.

## Sandboxes

Slot accounting includes bots with a provisioned sandbox and unexpired in-progress creation reservations. A creation reservation expires after five minutes. Bot deletion frees the corresponding existing slot after the database delete.

[`reserveSandboxTime`](../lib/db/usage.ts) reserves up to five minutes of runtime ahead, bounded by remaining quota and time before the billing period ends. A request reuses an active lease when it already covers the operation. When the remaining time is too short, the request can extend the same lease and charges only the added seconds. When an owned lease is expired and still open, the request confirms the sandbox is stopped, closes the lease, and checks the allowance again before starting a new session. Reserved time stays charged after cleanup, including when the sandbox stops early.

`/usage` shows current period token usage, reserved runtime, slot usage, and a reset countdown. The ledger provides quota accounting. Provider pricing and dollar-denominated per-run costs are absent from the current application. See [the usage page](../app/%28dashboard%29/usage/page.tsx), [sandbox lifecycle](SANDBOX.md), and [database schema](DATABASE.md).
