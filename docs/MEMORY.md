# Teammate memory

Each newly provisioned Daytona sandbox contains an empty `MEMORY.md` in its default workspace. The file is the teammate's shared memory across direct and group chats. It is separate from the transcripts in PostgreSQL. [`createBotSandbox`](../lib/daytona.ts) creates the file, and [the memory tool factory](../workflows/memory-tools.ts) binds reads and writes to the selected teammate's sandbox.

```mermaid
flowchart LR
    D["Direct chat"] --> A["Selected teammate"]
    G["Group chat"] --> A
    A -->|"Model may choose read_memory"| R["Read recent bytes or keyword matches"]
    D -->|"Model may choose save_memory"| W["Validate note and append under lock"]
    R <-->|"Selected sandbox"| F[("MEMORY.md")]
    W --> F
    R --> M["Notes returned to model"]
    R --> U["Read status in client stream"]
```

## Reads and writes

- `read_memory` returns up to the latest 32,000 bytes. A supplied query matches literal text case-insensitively across the file and returns up to the last 32,000 bytes of matching lines. The query is limited to 200 characters. Reading is optional at runtime. The prompt asks the model to read before answering about prior conversations or when saved context would help.
- `save_memory` appends one trimmed line of up to 1,000 characters. It rejects blank, multiline, and NUL-containing input. Concurrent appends through this tool share a file lock, and an immediately repeated identical last line is suppressed. There is no total file-size cap, expiry schedule, or structured update operation. A correction can be appended as a newer note. The prompt asks the model to prefer newer corrections.
- Direct chats register the save tool and can also access workspace files. Groups register only the memory read tool. Successful read content reaches the model, while the browser stream substitutes a read status for the raw result. The group model can still place a retrieved note in its generated reply.

## Retention and privacy

| Event | What the implementation supports |
| --- | --- |
| A different chat with the same teammate | The workflow binds tools to the same sandbox, so a previously saved note can be retrieved when the tool is called. |
| Sandbox lease expiry, stop, or restart | The expiry workflow stops the existing sandbox. Reconnection resumes the same sandbox. The app neither replaces nor resets the file on this path. This is the intended persistence path and needs a live test to confirm the deployed Daytona behavior. |
| Provider removal or explicit deletion | The old sandbox becomes unavailable. A newly provisioned sandbox starts with an empty file. No application backup or restore path exists. |
| A different teammate | Tool binding uses that teammate's sandbox ID. Group participants have separate memory files. |
| Group discussion of a private note | Access to the selected teammate's file is allowed. Sharing only on the owner's request and honoring stated audience restrictions are prompt instructions. |

The note validator does not detect credentials or personal information. The app prompts the model to avoid writing sensitive details. Notes can enter workflow tool results and Gemini context when read, and users can access the workspace from the live desktop. See [Security](SECURITY.md) for trust boundaries and [Roadmap](ROADMAP.md) for memory storage independent of sandbox survival.
