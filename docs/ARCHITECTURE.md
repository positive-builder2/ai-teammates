# Architecture

AI Teammates is a Next.js application with durable reply workflows and a Daytona sandbox per provisioned teammate. Teammate profiles and chat history live in Neon PostgreSQL. Desktop state, workspace files, and memory live in the teammate's sandbox.

```mermaid
flowchart LR
    Browser["Browser: React chat and noVNC"]
    subgraph Control["Control plane"]
        App["Next.js pages, Server Actions, and routes"]
    end
    subgraph Execution["Execution plane"]
        World["Vercel Workflow"]
        Agent["AI SDK WorkflowAgent"]
        Tools["Computer and memory steps"]
    end
    subgraph Persistence["Persistence layer"]
        AppDB[("Neon PostgreSQL: profiles, chat, usage")]
        WorldDB[("Postgres World: runs, queue, streams")]
    end
    subgraph Services["External services"]
        Clerk["Clerk Auth and Billing"]
        Gemini["Gemini"]
        Daytona["Daytona API and desktop preview"]
        Sandbox["Per-teammate sandbox: desktop, files, MEMORY.md"]
        Sentry["Sentry"]
    end
    Browser -->|"requests and streamed replies"| App
    App -->|"session and entitlement"| Clerk
    App -->|"read, write, and admit"| AppDB
    App -->|"start, read, cancel"| World
    World <-->|"persist and resume"| WorldDB
    World --> Agent
    Agent -->|"count tokens and stream inference"| Gemini
    Agent -->|"load context, meter, persist reply"| AppDB
    Agent -->|"billing period"| Clerk
    Agent --> Tools
    Tools -->|"reserve runtime"| AppDB
    App -->|"provision, delete, and sign desktop link"| Daytona
    Tools --> Daytona
    Daytona --> Sandbox
    Browser -->|"direct signed WSS"| Daytona
    App -->|"configured telemetry"| Sentry
    Browser -->|"configured telemetry"| Sentry
```

The application and Postgres World can share a physical database when `WORKFLOW_POSTGRES_URL` points to the application database. The two boxes reflect different responsibilities. Local development with `WORKFLOW_TARGET_WORLD` unset uses Workflow Local World.

A [standalone architecture SVG](../assets/diagrams/system-architecture.svg) is available for sharing. It is rendered from the [Mermaid source](../assets/diagrams/system-architecture.mmd).

## Chat request lifecycle

```mermaid
sequenceDiagram
    participant UI as React chat
    participant API as Next.js chat API
    participant Clerk as Clerk
    participant DB as Application database
    participant W as Workflow
    UI->>API: Submit text, message UUID, optional recipient
    API->>Clerk: Resolve caller and Pro entitlement
    API->>DB: Check chat ownership and recipient membership
    API->>DB: Save user turn and pending attempt
    Note over UI,DB: A competing request reloads the saved transcript and follows the pending reply
    API->>W: Start or reuse run for attempt
    API->>DB: Attach run ID
    W->>DB: Load saved context
    W-->>API: Stream model and tool events
    API-->>UI: Filter and transform to UI message chunks
    W->>DB: Persist final assistant text
    UI->>API: Refresh server-rendered transcript on success
```

[The chat route](../app/api/chat/route.ts) validates the text and identifiers and calls `getChatReplyAdmission` in [the chat queries](../queries/chats.ts). `saveUserTurn` batches the turn, attempt, and sidebar preview updates. Two identifiers serve different purposes. The message ID identifies the turn. A request ID identifies the initial attempt or a retry. Uniqueness constraints arbitrate concurrent submissions, and overlapping distinct turns can receive HTTP 409. [Database schema](DATABASE.md) and [agent execution](AGENT_EXECUTION.md) describe the guarantees.

## Source map

| Concern | Entry points | Walkthrough |
| --- | --- | --- |
| Conversation UI and run stream | [ChatConversation](../app/%28dashboard%29/chats/%5BchatId%5D/chat-conversation.tsx), [reply API helpers](../lib/chat-replies.ts) | [Agent execution](AGENT_EXECUTION.md) |
| Model and tools | [chatReply](../workflows/chat-reply.ts), [Gemini adapter](../workflows/metered-google.ts), [computer tools](../workflows/computer-tools.ts) | [Agent execution](AGENT_EXECUTION.md) |
| Group dispatch | [Chat queries](../queries/chats.ts), [group actions](../actions/chat.ts) | [Multi-agent chats](MULTI_AGENT.md) |
| Workspace and desktop | [Bot actions](../actions/bot.ts), [Daytona integration](../lib/daytona.ts), [noVNC viewer](../components/chat-desktop.tsx) | [Sandbox](SANDBOX.md), [Memory](MEMORY.md) |
| State and quotas | [Schema](../lib/db/schema.ts), [usage accounting](../lib/db/usage.ts) | [Database](DATABASE.md), [Billing](BILLING.md) |
| Deployment and security | [Next.js integration](../next.config.ts), [Railway start script](../scripts/railway-start.mjs) | [Deployment](DEPLOYMENT.md), [Security](SECURITY.md) |

The [lockfile](../package-lock.json) records exact dependencies. Trigger.dev example files are scaffolding. Both the chat reply and sandbox expiry entry points use Vercel Workflow.
