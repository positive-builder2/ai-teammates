# Agent execution

[`chatReply`](../workflows/chat-reply.ts) wraps the AI SDK `WorkflowAgent`. It receives a reply-attempt ID and requester ID and uses the fixed `gemini-3.5-flash-lite` model through [`MeteredGoogleModel`](../workflows/metered-google.ts).

## Context and execution loop

```mermaid
flowchart TD
    Start["Run starts with attempt and requester IDs"] --> Prepare["Attach run and check pending attempt"]
    Prepare --> Pending{"Still pending?"}
    Pending -->|No| Close["Close run stream"]
    Pending -->|Yes| Context["Load profile, current-chat history, and billing period"]
    Context --> Registry["Build instructions and register tools for chat kind"]
    Registry --> Meter["Count input tokens and reserve budget"]
    Meter --> Model["Stream Gemini text and tool requests"]
    Model --> Calls{"Tool calls?"}
    Calls -->|Yes| Tool["Validate inputs and execute tools serially"]
    Tool --> Results["Emit tool events and prepare results for the model"]
    Results --> Limit{"Recognized failure or 20 steps?"}
    Limit -->|No| Meter
    Limit -->|Yes| Final["Select tool failure explanation or assemble reply text"]
    Calls -->|No| Final
    Final --> Save["Write final text only while attempt is pending"]
    Save --> Close
    Context -.->|Error| Fail["Mark pending attempt failed"]
    Model -.->|Unrecoverable error| Fail
    Final -.->|No usable text or model error| Fail
    Fail --> Close
```

`prepareReply` checks the selected teammate against the chat and requester. The prompt includes the teammate's name, job, and optional saved instructions. [`loadReplyContext`](../lib/db/chat-messages.ts) expands every saved user and assistant text in this chat through the target turn, ordered by turn ID. It omits tool outputs and other chats. There is no transcript summarization or context compaction in this path.

The workflow adds memory guidance when a sandbox exists and desktop guidance for direct chats. Explicit browser searches start with `browser_search` and switch to an answer after at most six tool steps. The model can inspect a loading page with `view_screen`. It conditionally registers `show_screen` using a pattern matched against the latest user text. The model decides whether to call `read_memory`. [Memory](MEMORY.md) and [group dispatch](MULTI_AGENT.md) describe the scope.

The tool-enabled agent serializes calls and sets an explicit 20-step ceiling plus a stop predicate for recognized memory and sandbox allowance failures. The model adapter caps output at 4,096 tokens per invocation. The stream has a 60-second step timeout and the agent sets `maxRetries: 0` for model calls. The workflow joins nonempty model step text, or emits and stores a specific user-facing explanation for recognized tool failures. Empty or errored completion marks a still-pending attempt failed. The workflow closes the writable stream in `finally`.

## Tools

```mermaid
sequenceDiagram
    participant G as Gemini
    participant A as WorkflowAgent
    participant T as Tool step
    participant D as Daytona sandbox
    participant S as Workflow stream
    G-->>A: Tool name and arguments
    A->>A: Validate registered tool and Zod input
    Note over A,T: Browser searches open results and return a private image
    A->>T: Execute with server-bound sandbox and billing period
    T->>T: Authorize runtime and resolve sandbox
    T->>D: Start a stopped sandbox or wait for an existing start
    T->>D: Execute permitted operation
    D-->>T: Result or failure
    T-->>A: Structured result
    A->>G: Tool result as model context
    A->>S: Emit tool lifecycle events
```

| Tool | Behavior |
| --- | --- |
| `bash` | Four read-only diagnostics with bounded output: `pwd`, `ls -la`, `df -h .`, and `du -sh .`. |
| `files` | List up to 200 entries, read up to 32,000 bytes of valid UTF-8, or write up to 16,000 characters. Input paths must be relative and exclude `..` path components and NULs. |
| `browser_search` | Open an encoded Google search in Chromium and inspect the desktop image. |
| `desktop` | Click, move, scroll, type, or press keys on the sandbox desktop. Typing accepts `action.type` values `type` and `text` and requires `action.text`. Key presses accept `press` and `key`. |
| `view_screen`, `show_screen` | Capture a compressed JPEG. `view_screen` supplies the image to the model. `show_screen` exposes it in the chat stream when available. |
| `read_memory`, `save_memory` | Read the selected teammate's memory file or append a note in direct chat. |

Application controls include membership checks, tool registration, input schemas, metering, and stream filtering. The reply stream replaces successful `browser_search`, `view_screen` and `read_memory` results with status objects before sending them to the browser. Prompts instruct the model to treat websites and files as data, inspect the screen before acting, keep secrets out of memory, and verify uncertain side effects. Those behaviors depend on model compliance. The `bash` enum limits only that tool because the desktop accepts generic mouse and keyboard input.

Tool steps set Workflow `maxRetries = 0`. The Daytona helper retries qualifying transient reads and connections once after 750 ms. A write or click with an uncertain response can ask the model to inspect state first. A user's reply retry starts a new attempt and can repeat external actions.

## Workflow persistence and stream reconnection

```mermaid
sequenceDiagram
    participant UI as Browser
    participant API as Next.js
    participant DB as Chat database
    participant W as Workflow run
    participant R as Workflow World storage
    API->>DB: Save turn and pending attempt
    API->>W: Start using hook token derived from attempt ID
    W->>R: Persist run state and stream events
    W-->>API: Readable stream
    API-->>UI: UI chunks and run ID header
    opt A competing submit or retry finds a pending reply
        UI->>API: Submit or retry from a stale conversation
        API->>DB: Read the owned transcript and pending request ID
        API-->>UI: Conflict with saved messages and pending request ID
        UI->>API: Replay the pending reply from offset zero
    end
    Note over UI,W: Browser reloads or reconnects
    UI->>API: Request chat page
    API->>DB: Load transcript and pending request ID
    UI->>API: GET reply stream with startIndex
    API->>DB: Check ownership and resolve request or run ID
    API->>W: Open run stream
    W->>R: Read saved chunks and follow new output
    API-->>UI: Replay or resume transformed chunks
    W->>DB: Conditionally save final text
```

[`ensureReplyRun`](../lib/chat-replies.ts) starts with hook token `chat-reply:<attemptId>` and minimum retention of one day. A hook conflict can supply the existing run ID. The response includes `x-workflow-run-id`. [`ChatConversation`](../app/%28dashboard%29/chats/%5BchatId%5D/chat-conversation.tsx) configures `WorkflowChatTransport` and enables resume when the page returns a pending request ID. A reload can replay from the start. The [stream endpoint](../app/api/chat/%5BchatId%5D/replies/%5BreplyId%5D/stream/route.ts) accepts a nonnegative `startIndex` into the transformed UI stream. The application's stored transcript contains text and recipient attribution. Tool displays and screenshots come from stream events.

## Stop, retry, and recovery

```mermaid
stateDiagram-v2
    [*] --> Pending: Submit turn
    Pending --> Completed: Guarded final write
    Pending --> Stopped: Stop or cancelled run reconciliation
    Pending --> Failed: Workflow error or reconciliation
    Stopped --> Retried: New request ID for latest unanswered turn
    Failed --> Retried: New request ID for latest unanswered turn
    Retried --> Pending: Separate reply attempt
    Completed --> [*]
```

The [stop route](../app/api/chat/%5BchatId%5D/replies/%5BreplyId%5D/stop/route.ts) sets the pending attempt to stopped before asking Workflow to cancel. `completeReply` updates the assistant text and sidebar preview only if its pending transition succeeds. Stop cannot undo an action Daytona already accepted. `retryUserTurn` creates an attempt for the latest unanswered turn, copying the previous recipient and retaining the initial user message.

```mermaid
flowchart LR
    Fault["Run start, stream, or process interruption"] --> Attached{"Run ID attached?"}
    Attached -->|No| Resume["Later resume may repeat uncertain start with same hook token"]
    Attached -->|Yes| Check["Check Workflow run status"]
    Check -->|"Active or briefly missing"| Replay["Continue the existing run or check again later"]
    Check -->|"Failed or missing after grace period"| Fail["Mark pending attempt failed"]
    Check -->|"Completed with attempt still pending"| Fail
    Check -->|Cancelled| Stopped["Mark pending attempt stopped"]
    Fail --> Retry["User may retry latest unanswered turn"]
    Stopped --> Retry
```

`refreshReplyStatus` reconciles pending attempts on reconnect or before a competing submission. A missing run gets a 60-second grace period from attempt creation. An uncertain `WorkflowStartError` leaves the attempt eligible for a later start. Other unhandled start errors can mark an unattached attempt failed. A deployed Postgres World keeps run state outside the Next.js process. Recovery across a process restart depends on the store, worker availability, and code compatibility across deployments. External actions do not share the reply transaction.

See [billing](BILLING.md) for quotas, [deployment](DEPLOYMENT.md) for worker topology, and [observability](OBSERVABILITY.md) for diagnostics.
