# Daytona sandbox and desktop

A provisioned bot maps to a Daytona sandbox named `bot-<botId>`. The application stores Daytona's returned sandbox ID on the bot. It uses that ID to connect, and uses the generated name for runtime leases and expiry. The server holds the Daytona credential. Tools and the user operate within the selected bot's workspace.

## Provisioning

```mermaid
sequenceDiagram
    participant UI as Bot form
    participant A as createBot
    participant Q as Usage ledger
    participant W as Workflow
    participant D as Daytona
    participant DB as Application database
    UI->>A: Submit profile
    A->>A: Authenticate and validate
    A->>Q: Reserve creation slot and runtime lease
    A->>W: Start lease-expiry workflow
    A->>D: Create sandbox with generated name
    A->>D: Upload empty MEMORY.md
    A->>DB: Batch profile, direct chat, membership, and slot closure
    A-->>UI: Return result and revalidate dashboard
```

[`createBot`](../actions/bot.ts) handles failed creation by releasing the creation slot and attempting sandbox cleanup when applicable. If a database batch returns an error, it checks whether the bot was committed before deleting the sandbox. Daytona creation and app database writes form separate operations. If confirmation or cleanup fails, an orphaned resource can remain. Deletion asks Daytona to delete first, then removes the bot and its direct chats. Group memberships cascade when the bot is removed.

## Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Provisioning: Create with reserved slot and runtime
    Provisioning --> Started: Daytona ready and memory initialized
    Provisioning --> Removed: Cleanup on initialization failure
    Started --> Started: Authorized operation extends the current lease
    Started --> Stopped: Lease expiry or provider auto-stop
    Stopped --> Starting: Authorized tool or desktop request
    Started --> Stopping: Stop requested
    Stopping --> Stopped: Daytona confirms stop
    Starting --> Starting: Concurrent callers wait for the same start
    Starting --> Started: Start or wait for ready state
    Archived --> Starting: Authorized request
    Paused --> Starting: Authorized request
    RecoverableError --> Starting: Daytona recover
    Stopped --> Stopped: Reconcile an expired open lease before a new start
    Started --> Removed: Explicit or provider deletion
    Stopped --> Removed: Explicit or provider deletion
    Removed --> [*]
```

[`createBotSandbox` and `connectBotSandbox`](../lib/daytona.ts) use a five-minute Daytona inactivity fallback to match the maximum time reserved ahead. An authorized connection aligns the idle interval and refreshes Daytona activity. The app still explicitly stops the sandbox at the ledger deadline. The connector resumes stopped, archived, or paused resources and waits for a pending stop to finish before starting. If a concurrent start returns a conflict, it checks the provider state and joins a start already in progress. Auto-delete remains disabled for stopped sandboxes.

[`authorizeSandboxTime`](../lib/sandbox-usage.ts) must obtain enough lease time for the operation and start the [expiry workflow](../workflows/sandbox-expiry.ts). A request near expiry can extend the active lease within the remaining allowance and billing period. Renewal and cleanup lock the [same lease row](../lib/db/usage.ts). The workflow checks the persisted deadline and sleeps again if the lease was extended. If an expired lease is still open, the next authorized request confirms Daytona has stopped before reserving fresh time. Cleanup failures retry after 30 seconds, with a step retry maximum of 100. See [Billing](BILLING.md) for accounting and [Memory](MEMORY.md) for retention.

## Browser, screenshot, and live desktop

The agent can use desktop clicks, keystrokes, and images to work with the sandbox browser. The desktop setup helper checks for Chromium and prepares its sandbox helper when needed. The code starts or waits for Daytona computer-use processes. The [browser search tool](../workflows/computer-tools.ts) opens a results URL in Chromium on the same display. It passes the URL as an environment variable and retries screenshot reads independently of the launch.

**Watch desktop** opens a live view beside the direct chat on desktop and below it on mobile. The chat and active reply stay mounted. [The noVNC viewer](../components/chat-desktop.tsx) starts in view-only mode. **Take control** lets the user send keyboard and mouse events to the shared desktop. **Stop** returns the viewer to view-only mode. The agent can still use the desktop during an active reply.

The [desktop route](../app/api/chat/%5BchatId%5D/desktop/route.ts) checks authentication, the Pro plan, and chat ownership. Watching looks up the existing lease and waits for the sandbox’s noVNC process. It can attach near the end of a lease without reserving runtime or starting a desktop process. **Start desktop** is a separate action that uses the usual runtime reservation and startup path.

[`getBotDesktop`](../lib/daytona.ts) returns a no-store response with a signed `wss:` preview for `/websockify` on port 6080. The browser retries one socket closure or timeout with the same URL, checks for a renewed lease when the signed link expires, and follows the next session while a reply is in progress. The Railway HTTP proxy handles the initial app request, while the WebSocket goes to Daytona.

```mermaid
sequenceDiagram
    participant Browser as Chat and live desktop
    participant API as Desktop route
    participant Agent as Reply workflow
    participant D as Daytona desktop
    Agent->>D: Start desktop tools under a runtime lease
    Browser->>API: Watch the owned sandbox
    API->>D: Check noVNC and sign a lease-bounded preview
    Browser->>D: Connect to the shared display over WebSocket
    par Live desktop
        D-->>Browser: Display updates
    and Active reply
        Agent->>D: Browse and use desktop tools
        Agent-->>Browser: Stream reply and tool progress
    end
```

A chat screenshot comes from the agent's screenshot tool and the workflow stream. See [Agent execution](AGENT_EXECUTION.md) for how screenshot outputs are filtered.
