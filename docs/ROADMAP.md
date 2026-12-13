# Engineering roadmap

Complexity estimates describe relative implementation scope. Priorities assume continued use of the current Clerk, Workflow, Neon, and Daytona architecture.

## P0 · Reliability and safety

| Work | Problem and proposed solution | Benefit | Dependencies · complexity | Acceptance |
| --- | --- | --- | --- | --- |
| Durable memory | Sandbox deletion removes the only memory copy. Store typed, owner-scoped notes in Neon or an encrypted object store, with explicit audiences and provenance. | Recovery and enforceable sharing. | Data model, scoped retrieval and retention · high | A recreated sandbox recalls approved notes. Direct-only notes remain outside group context. |
| Evaluation framework | Local and mocked baselines leave provider, reload, and restart behavior unmeasured. Add a gated live runner with a disposable fixture and sample budgets. | Repeatable end-to-end evidence. | Test tenancy and usage approval · medium | Live results include model, fixture, sample size, and replayable checks for browser, memory, and recovery cases. |
| Execution tracing | Failure reports carry run IDs, while successful work lacks cross-service timing. Add sanitized spans for reply attempts, model calls, tools, leases, and reconnect. | Faster incident triage and latency attribution. | Event schema, sampling, redaction · medium | A trace joins a synthetic reply and its steps; sensitive inputs are absent. |
| Authorization hardening | Group memory audience checks rely on the model, and Workflow ingress protection depends on the deployment entry point. Enforce owner and audience checks at data access and verify deployment boundaries. | Stronger isolation and safer deployments. | Memory schema and environment fixtures · high | Boundary tests validate group retrieval and deployed ingress; configuration review verifies the intended auth instance. |
| Tool approvals | Remote desktop and filesystem actions are accepted automatically. Pause high-impact actions for owner confirmation using an expiring approval tied to one tool invocation. | User control over risky side effects. | Tool policy, Workflow pause/resume UX · high | Denied or expired approvals leave external state untouched. |
| Workflow idempotency | A stopped or retried attempt can leave an external mutation behind. Add mutation operation IDs, durable outcome records, and reconciliation for outcomes that cannot be confirmed. | Fewer duplicate actions and safer retry. | Tool contracts and operation ledger · high | A lost acknowledgement and replay produce at most one supported mutation, or an explicit unresolved outcome. |

## P1 · Agent infrastructure

| Work | Problem and proposed solution | Benefit | Dependencies · complexity | Acceptance |
| --- | --- | --- | --- | --- |
| Intelligent routing | Group recipients are selected manually. Suggest a recipient from saved roles with a visible owner override. | Faster assignment while preserving control. | Labeled routing evaluations · medium | The routing benchmark meets its documented target and the user can override a suggestion. |
| Delegation and orchestration | One group turn runs one teammate. Add explicit bounded handoffs with a shared task record and scoped context. | Traceable collaboration on multi-step tasks. | Authorization, approvals, idempotency · high | A two-stage test completes within its budget and exposes handoff provenance. |
| Model routing and fallback | The application has one fixed Gemini model. Introduce capability-aware provider configuration and baseline-compatible fallback. | Improved resilience to model errors. | Evaluation data, accounting, provider adapters · high | Supported failure classes select an allowed fallback with accurate metering. |
| Cost tracking | Usage tracks tokens and sandbox seconds. Add dated provider price schedules and attributable per-attempt costs. | Reliable budget and efficiency comparisons. | Tracing, invoice checks, usage reconciliation · medium | A fixture produces reproducible cost per successful task using a recorded price version. |
| Sandbox snapshots | Sandbox deletion can discard workspace files. Add user-scoped artifact checkpoints and explicit restore. | Recoverable workspace state. | Storage policy, provider support, restore evaluation · high | Restore recreates checked files and excludes configured secret locations. |
| MCP integration | Tools are defined in code. Add an approved tool registry with per-teammate and per-environment scopes. | Extensible integrations with attributable actions. | Policy, credential lifecycle and approvals · high | Only approved tools are offered, and revocation takes effect on subsequent actions. |
| Tool permission policies | Current tool exposure is coarse. Add least-privilege profiles for supported filesystem roots, tool classes, and network access. | Smaller action surface per teammate. | Provider enforcement and policy schema · high | Out-of-policy actions are rejected before provider invocation. |

## P2 · Platform capabilities

| Work | Problem and proposed solution | Benefit | Dependencies · complexity | Acceptance |
| --- | --- | --- | --- | --- |
| Scheduled and event-driven agents | Reply runs start from chat requests. Add owner-managed schedules and authenticated events with replay protection. | Repeatable background work. | Rate limits, idempotency, budgeting · high | A test schedule and a duplicate event each produce one bounded execution per trigger. |
| Shared artifacts and workspaces | Sandbox files and chats are scoped to a teammate or owner. Add explicit artifact sharing and workspace membership roles. | Controlled team collaboration. | Tenant model, authorization, retention · high | Invited members see shared artifacts while unshared data stays outside their scope. |
| Templates and versioning | Saved teammate instructions are editable without a version history. Add reusable templates and versioned teammate profiles pinned to runs. | Reproducible profiles and rollback. | Profile schema, provenance, UI · medium | A run records its profile version, and restoring a previous version never rewrites run history. |
| Evaluation dashboards | Results ship as files. Add a dashboard over schema-validated result history. | Easier regression investigation. | Stable metrics schema and scheduled baselines · medium | A reviewer can compare two runs by model, suite, and environment, with sample sizes visible. |
