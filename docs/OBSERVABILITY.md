# Observability

The application reports uncaught Next.js and terminal Workflow failures to Sentry, logs selected operational errors to the process console, and records usage reservations in Postgres. Tool outcomes that the agent handles can appear in the chat stream without producing an operational alert.

## Signals in the current implementation

| Signal | Collection path | Details |
| --- | --- | --- |
| Client and Next.js runtime errors | [Client initialization](../instrumentation-client.ts), [server instrumentation](../instrumentation.ts), [server config](../sentry.server.config.ts), [edge config](../sentry.edge.config.ts), [global error boundary](../app/global-error.tsx) | Sentry initializes for browser, Node.js, and edge runtimes. Next.js request errors use `captureRequestError`. The browser error boundary calls `captureException`. |
| Desktop viewer failures | [noVNC viewer](../components/chat-desktop.tsx) | Sentry records a warning tagged with the failure reason, such as preview lookup, viewer setup, or socket timeout. A socket failure is reported if it persists after one reconnect. The event omits breadcrumbs and the signed preview URL. |
| Framework tracing | [Client instrumentation](../instrumentation-client.ts) and [shared options](../lib/sentry-options.ts) | The client exports Sentry's router transition hook. Transaction sampling is configured at 100% in development and 10% elsewhere. The source defines no application-owned spans for model calls, tool actions, or sandbox setup. |
| Terminal Workflow failure | [Server instrumentation](../instrumentation.ts) | Runtime Node.js initialization registers `onRunFailed`. It captures the cause or error with workflow name, run ID, and error code, then awaits a flush capped at 2 seconds. The hook covers reply and lease-expiry workflows. |
| Reply admission and rendering | [Chat route](../app/api/chat/route.ts), [Workflow orchestration](../lib/chat-replies.ts), and [reply workflow](../workflows/chat-reply.ts) | Reply start failures log to the console and return a generic failure. A run ID is attached to the reply attempt and returned on the stream response as `x-workflow-run-id`. Terminal execution errors mark the reply failed and can surface on the stream as generic Gemini errors. |
| Model and tool failures | [Gemini wrapper](../workflows/metered-google.ts), [computer tools](../workflows/computer-tools.ts), [memory tools](../workflows/memory-tools.ts), and [reply workflow](../workflows/chat-reply.ts) | Gemini token admission can produce a user-facing allowance message. Provider failures that terminate a run can reach the failure hook. Tools can return structured error text for the model to handle. Memory failures and sandbox allowance failures have explicit reply handling. There is no dedicated per-tool log or trace for these outcomes. |
| Daytona lifecycle | [Bot actions](../actions/bot.ts), [Daytona integration](../lib/daytona.ts), [metered sandbox access](../lib/sandbox-usage.ts), and [lease workflow](../workflows/sandbox-expiry.ts) | The console records selected provisioning, cleanup, connection, and browser setup failures. Desktop lookup may return a disconnected state. The lease Workflow retries an unsuccessful stop. These paths show no lifecycle counters or alerts. |
| Usage | [Usage ledger](../lib/db/usage.ts) and [usage page](../app/%28dashboard%29/usage/page.tsx) | Postgres tracks token reservations and settlement, sandbox-time leases, and slot usage. The dashboard shows totals for the active billing period. Token reservations can remain charged when complete usage metadata is unavailable. The ledger provides quota accounting and has no per-run cost or latency breakdown. |
| Build metadata | [Next.js configuration](../next.config.ts) | The Sentry build wrapper uses the configured project and optional build auth token, widens client source-map upload, and is configured to remove public source maps after upload. |

```mermaid
flowchart TD
    Request["Browser or server request"] --> Uncaught["Uncaught Next.js error"]
    Uncaught --> Sentry["Sentry"]
    Request --> Viewer["Desktop viewer"]
    Viewer -->|"Connection failure and reason tag"| Sentry
    Request --> Admit["Reply admission"]
    Admit -->|"Caught start error"| Console["Process stderr"]
    Admit --> Run["Reply workflow"]
    Lease["Sandbox lease workflow"] -->|"Terminal failure"| Hook["Workflow failure hook"]
    Run -->|"Terminal failure"| Hook
    Hook -->|"Exception and workflow tags"| Sentry
    Run -->|"Handled tool outcome"| Reply["Chat stream and reply state"]
    Run -->|"Reservation and settlement"| Ledger["Postgres usage ledger"]
    Ledger --> Usage["Usage dashboard"]
```

## Configuration and data handling

Set `NEXT_PUBLIC_SENTRY_DSN` before building and use `NEXT_PUBLIC_SENTRY_ENVIRONMENT` to distinguish deployment environments. Supply `SENTRY_AUTH_TOKEN` as a build secret for source-map upload. Environment names currently fall back to `NODE_ENV`.

The [shared Sentry configuration](../lib/sentry-options.ts) opts out of user info, cookies, headers, request bodies, query parameters, GenAI inputs and outputs, database query data, queue data, and stack-frame variables. Captured exception messages and console arguments are separate paths. Review them for provider response bodies, signed desktop links, private content, and identifiers. [OWASP Logging](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)

## Proposed instrumentation

- Carry a generated request ID through reply admission, workflow metadata, and allowlisted structured logs. Correlate with the existing run ID and attempt ID.
- Record model request latency and time to first token, tool duration and outcome, sandbox startup and stop latency, resume success, and time from a terminal run to reply reconciliation.
- Record provider-reported token usage and reservation settlement against the model and run. Derive cost only when pricing and complete usage metadata are available.
- Emit low-cardinality metrics for pending attempts, overdue leases, CLI and provider errors, retries, and quota rejection. Define alerts for stuck replies, leaks, and elevated provider errors.
- Use OpenTelemetry spans for application-owned steps and propagate the correlation context across the durable execution boundary. Keep credentials, desktop URLs, raw tool results, and conversation text out of exported attributes.
