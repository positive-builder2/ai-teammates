# AI Teammates

**Persistent AI teammates with dedicated cloud computers, memory, and durable execution.**

![Next.js 16](https://img.shields.io/badge/Next.js-16-000000)
![AI SDK 7](https://img.shields.io/badge/AI%20SDK-7-5c4ee5)
![Workflow 5](https://img.shields.io/badge/Workflow-5-222222)
![Daytona](https://img.shields.io/badge/Daytona-cloud%20sandboxes-215854)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-336791)

[Live app](https://ai-teammates-production-845a884b.up.railway.app/) ·
[Architecture](docs/ARCHITECTURE.md) · [Setup](docs/DEPLOYMENT.md) ·
[Demo](docs/DEMO.md) · [Evaluations](docs/EVALUATIONS.md)

[![New bot dialog with a Documentation Researcher profile, a technical research role, and an example instruction](assets/screenshots/teammate-creation.png)](assets/screenshots/teammate-creation.png)

*Give a teammate a name and a job. Use **How it should work** to add standing instructions, such as asking your researcher to cite sources.*

## What it does

Give a teammate a job and standing instructions, then return to its conversation, files, and saved notes as work continues. AI Teammates pairs a chat interface with a dedicated remote computer per teammate and a workflow that runs on the server. A browser refresh can reconnect to an active reply. Files belong to the teammate's sandbox, so work can continue across replies and ordinary sandbox stops.

| Capability | Current implementation |
| --- | --- |
| Specialized teammates | Saved name, job, and instructions. Creating a teammate provisions a Daytona sandbox and opens a private conversation. |
| Direct and group conversations | Each turn targets one teammate. In a group, the owner explicitly selects a recipient who sees the group transcript and can read that teammate's memory. |
| Computer use | In direct chats, tools read and write files, run an allowlist of shell diagnostics, capture screenshots, and operate the desktop. Browser interaction uses the desktop UI. The owner can open a live noVNC view. |
| Memory | Model-selected tools read and append concise notes in the teammate's sandbox. Writes are available in direct chats. Sandbox deletion or recreation can lose those notes. |
| Reply execution | A Workflow run streams Gemini output, supports reconnecting by stream offset, and saves final text to PostgreSQL. Stop cancels the active attempt. Retry starts a fresh attempt. |
| Access and operations | Clerk authentication and Pro entitlements gate resource use. A PostgreSQL ledger tracks token and sandbox allowances. Sentry reports application and workflow errors. |

### Watch a teammate work

[![Mew reports a cricket result in chat beside the scorecard open in Chromium on the live desktop](assets/screenshots/mew-browser-search.png)](assets/screenshots/mew-browser-search.png)

*Mew checks a cricket score in Chromium and reports the result in chat. Select **Take control** to use the desktop yourself.*

[Chat and remote browser walkthrough](docs/DEMO.md#using-chat-the-browser-and-usage) · [More screenshots](docs/DEMO.md#screenshots)

## How it fits together

![The browser sends chat requests to Next.js and connects directly to Daytona for the desktop. Vercel Workflow runs the agent, which uses Gemini and Daytona tools.](assets/diagrams/overview.svg)

[Full architecture diagram](assets/diagrams/system-architecture.svg) · [Mermaid source](assets/diagrams/system-architecture.mmd) · [Architecture guide](docs/ARCHITECTURE.md)

The chat API reserves a reply in PostgreSQL before starting a run. Workflow steps handle remote operations and stream output, and the browser can reconnect to the recorded stream. Sandbox leases bound tool and desktop access. The expiry workflow stops the computer, and Daytona has its own idle-stop setting. See the [reply lifecycle](docs/AGENT_EXECUTION.md) and [sandbox lifecycle](docs/SANDBOX.md).

| Layer | Locked dependencies |
| --- | --- |
| Web | Next.js 16.4.6, React 19.3.1, TypeScript 5.9.3, Tailwind CSS 4.3.5, shadcn/ui |
| Agent runtime | AI SDK 7.1.1, Workflow 5.9.0, Gemini `gemini-3.5-flash-lite` |
| Execution | Daytona SDK 2.8.0, noVNC 1.7.0 |
| Data | Neon PostgreSQL, Drizzle ORM 0.45.4, Workflow Postgres World 5.5.3 |
| Service | Clerk 7.10.11, Sentry 11.25.0, Railway |

## Develop locally

Use Node.js 22 or newer and a disposable development Neon branch. Full bot and desktop flows require a Clerk Pro test entitlement and configured Gemini and Daytona accounts.

```bash
npm ci
cp .env.example .env.local
# Fill in development credentials before syncing the development schema.
npm run db:push
npm run dev
```

Open [localhost:3000](http://localhost:3000). Local development defaults to Workflow Local World. The [environment template](.env.example) and [deployment guide](docs/DEPLOYMENT.md) cover service setup and the Railway build, Workflow bootstrap, and runtime topology.

## Documentation

[Agent execution](docs/AGENT_EXECUTION.md) · [Memory](docs/MEMORY.md) · [Group chats](docs/MULTI_AGENT.md) · [Sandboxes](docs/SANDBOX.md) · [Database](docs/DATABASE.md) · [Billing](docs/BILLING.md) · [Observability](docs/OBSERVABILITY.md)

## Evaluations and limits

The offline baseline passed **25 cases** on Node.js 22.23.1, including five deterministic cases and twenty mocked integrations. Run `node evals/runners/run.mjs` on Node.js 22.18 or newer to reproduce it. Live model, recovery, latency, and cost measurements are pending. [Evaluation report](docs/EVALUATIONS.md)

- Group conversations use manual recipient selection. The agent does not delegate to other teammates.
- Memory is attached to the sandbox. Group memory sharing relies on model instructions for audience restrictions.
- Workflow recovery and reply retry have different semantics. Remote side effects can survive a stop or failed attempt.
- The live desktop grant is a short-lived Daytona capability. Browser actions run without per-action approval.

See the [security review](docs/SECURITY.md), [engineering roadmap](docs/ROADMAP.md), and [contribution guide](CONTRIBUTING.md).
