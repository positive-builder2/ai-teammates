# Security review

This source review covers the Next.js request handlers, Server Actions, Workflow agent, desktop connection, usage ledger, and Railway start script. Findings describe controls and gaps visible in the repository. Cross-account enforcement, Daytona isolation, signed preview expiry and active socket revocation require validation in an authorized disposable deployment.

## Threat model

The system protects account-scoped chats, teammate instructions, persistent notes, sandbox files and desktops, provider credentials, and execution allowances. Relevant threats include a user trying to access another account's resources, someone holding a leaked desktop URL, a website or document influencing the model, and repeated requests consuming shared capacity. Application operators and configured service providers have access within their respective trust boundaries.

```mermaid
flowchart LR
    Browser["Untrusted browser"]
    Clerk["Clerk session and plan"]
    subgraph App["Trusted application boundary"]
        Edge["Railway public HTTP proxy"]
        Routes["Next.js routes and Server Actions"]
        Owner["Server-side resource ownership"]
        Runtime["Workflow runtime on loopback"]
    end
    Postgres["Neon application and workflow state"]
    Model["Gemini"]
    Daytona["Daytona teammate sandbox"]
    Web["Untrusted sites and content"]
    Browser --> Edge --> Routes
    Routes --> Clerk
    Routes --> Owner --> Postgres
    Owner --> Runtime
    Runtime --> Postgres
    Runtime --> Model
    Runtime --> Daytona
    Routes --> Daytona
    Routes -->|"Short-lived desktop URL"| Browser
    Browser -->|"Signed WSS connection"| Daytona
    Daytona <-->|"Browser traffic and page content"| Web
```

## Verified controls

| Boundary | Source evidence |
| --- | --- |
| Authentication and authorization | Bot and group mutations call `auth.protect()`. Bot mutations, chat queries, and group membership admission apply the session-derived owner ID to database queries. Chat submission validates the request with Zod and checks the recipient against owned group members. Stream and stop routes authorize the chat before resolving a reply within that chat. See [bot actions](../actions/bot.ts), [chat actions](../actions/chat.ts), [chat queries](../queries/chats.ts), [chat submission](../app/api/chat/route.ts), [stream](../app/api/chat/%5BchatId%5D/replies/%5BreplyId%5D/stream/route.ts), and [stop](../app/api/chat/%5BchatId%5D/replies/%5BreplyId%5D/stop/route.ts). |
| Desktop capability | The [desktop endpoint](../app/api/chat/%5BchatId%5D/desktop/route.ts) requires an authenticated paid owner, an owned direct chat, and a usable sandbox lease. It sends a no-store response. [Daytona integration](../lib/daytona.ts) issues a signed preview for the noVNC port with the remaining lease as its lifetime. [The noVNC client](../components/chat-desktop.tsx) connects directly to Daytona over WSS. |
| Execution boundaries | Workflow preparation binds sandbox tools to the selected bot's stored sandbox ID after ownership validation. Bot provisioning creates a dedicated sandbox. The shell tool accepts four fixed diagnostics. File tools validate relative path syntax and cap content, and desktop tools constrain input shapes. Workflow tool registration excludes computer tools and `save_memory` from group replies. See [reply preparation](../workflows/chat-reply.ts), [computer tools](../workflows/computer-tools.ts), and [sandbox provisioning](../lib/daytona.ts). |
| Response filtering | The [stream transform](../lib/chat-replies.ts) suppresses reasoning and masks raw `view_screen` and successful `read_memory` output on the client stream. The model receives those results in its execution context. The reply workflow gates registration of the screenshot-sharing tool using a request-text pattern. |
| Usage and retry concurrency | [Usage accounting](../lib/db/usage.ts) uses per-user PostgreSQL transaction locks for reservations. [Database constraints](../lib/db/schema.ts) enforce one pending reply per chat and one open lease per sandbox resource. [Reply orchestration](../lib/chat-replies.ts) uses a Workflow hook token per attempt to deduplicate run starts. Mutating tool steps disable automatic retries. |
| Workflow ingress | The [Railway start script](../scripts/railway-start.mjs) exposes a public proxy, rejects Workflow internal paths, and binds Next.js to loopback. [Clerk middleware](../proxy.ts) excludes Workflow internals from its matcher. The deployment topology is part of the security boundary. |
| Secrets and telemetry | Database and Daytona credentials are read on the server. [Sentry options](../lib/sentry-options.ts) disable collection of request bodies, headers, cookies, query parameters, database query data, and GenAI inputs and outputs. See [Observability](OBSERVABILITY.md) for remaining exposure paths. |

## Public deployment observation

On December 13, 2026, the public Railway sign-in page displayed Clerk’s development-mode banner. For production workloads, configure a Clerk production instance and verify the intended domain and auth settings before launch. The observation comes from the [public screenshot](../assets/screenshots/public-sign-in.png). [Clerk environment guidance](https://clerk.com/docs/guides/development/managing-environments)

## High-priority findings

| Severity | Verified condition and impact | Remediation |
| --- | --- | --- |
| High, confidentiality | The group reply has access to the selected teammate's `read_memory`, which reads the same file populated during direct chat. Audience restrictions and sensitive-data handling are model instructions. The conversation query scopes transcript history to the current chat, but previously stored direct-chat details can enter a group response through memory. Current groups are owned by one human account. [Workflow instructions](../workflows/chat-reply.ts) · [Memory tools](../workflows/memory-tools.ts) | Store audience and provenance as structured metadata. Enforce visibility before returning memory to the model. Require explicit owner authorization for disclosure across conversation scopes. |
| High, action integrity | Untrusted pages, screen contents, files and memory enter model context. The model can issue desktop inputs and file writes in direct chats without action-level approval. The fixed diagnostic allowlist applies to the `bash` tool. Desktop capability is governed independently by the sandbox environment. [Computer tools](../workflows/computer-tools.ts) · [Workflow instructions](../workflows/chat-reply.ts) | Enforce tool-level scopes, restrict sandbox egress for sensitive workloads, and require approval before sensitive or irreversible actions. [OWASP Prompt Injection Prevention](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html) |
| High if misdeployed, internal ingress | The Railway wrapper supplies the source-visible public boundary for Workflow routes. A topology exposing Next.js directly removes the wrapper's protection. [Railway start script](../scripts/railway-start.mjs) · [Clerk middleware](../proxy.ts) | Keep the worker ingress private in every deployment and add deployment verification for the internal-route boundary. |

## Other verified gaps

| Severity | Finding | Remediation |
| --- | --- | --- |
| Medium | Desktop authorization occurs when the app issues the signed URL. The direct Daytona connection has no per-session revocation mechanism implemented by the app. Its behavior after credential theft, account changes, or expiry during an active socket depends on provider enforcement. [Desktop endpoint](../app/api/chat/%5BchatId%5D/desktop/route.ts) · [Desktop client](../components/chat-desktop.tsx) | Verify provider expiry and revocation semantics. Minimize lifetime and redact signed URLs throughout telemetry. Add a revocable gateway if active-session termination is required. |
| Medium | The app validates owned chats and bots in queries. Schema constraints cover membership references but carry no same-owner invariant or row-level policies. File paths receive lexical validation and provider-side resolution remains outside the app's control. [Schema](../lib/db/schema.ts) · [Computer tools](../workflows/computer-tools.ts) | Add database defense in depth and ownership regression tests. Verify provider-resolved file paths remain within the permitted workspace and apply a separate policy to sensitive sandbox files. [OWASP Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) |
| Medium | Quotas bound reservations and concurrent pending work per chat. The application routes show no per-account request-rate limit, global execution admission limit, or request-body byte cap before JSON parsing. Gemini token counting precedes reservation. [Chat submission](../app/api/chat/route.ts) · [Gemini metering](../workflows/metered-google.ts) · [Usage accounting](../lib/db/usage.ts) | Apply request size and rate controls before parsing and external calls. Add account and service concurrency limits plus metrics on rejected work. |
| Medium | Cancellation and retry reconcile reply state. Remote side effects may already have occurred when a call is interrupted or its acknowledgement is lost. [Stop route](../app/api/chat/%5BchatId%5D/replies/%5BreplyId%5D/stop/route.ts) · [Computer tools](../workflows/computer-tools.ts) | Track stable operation IDs and outcomes. Require explicit reconciliation before repeating uncertain mutations. |
| Medium | Lease expiry retries stopping a sandbox. Provisioning and deletion span Daytona and Postgres. Cleanup failures can leave resources or records that need reconciliation. Provisioning disables Daytona automatic deletion, and the app has no periodic orphan reconciler. [Bot actions](../actions/bot.ts) · [Daytona integration](../lib/daytona.ts) · [Lease workflow](../workflows/sandbox-expiry.ts) | Reconcile provider resources with bot records and leases, alert on stale entries, and define explicit deletion and retention policies. |
| Medium | Console and Sentry capture paths can receive SDK errors and identifiers outside the configured request and GenAI collection controls. The review verified raw-error capture paths from source. Their runtime payloads depend on the error and provider. [Instrumentation](../instrumentation.ts) · [Bot actions](../actions/bot.ts) | Log allowlisted metadata and scrub exceptions before export. Treat memory, signed URLs, and tool input and output as sensitive at every sink. [OWASP Logging](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html) |

See [private vulnerability reporting](../SECURITY.md).
