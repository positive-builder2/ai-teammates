# Multi-agent chats

A group chat is a single user's conversation with multiple teammates. On each turn the owner selects one recipient. The chosen teammate responds using its own profile and the conversation's saved transcript. Other teammates can respond to later turns and reference prior replies in that group.

```mermaid
flowchart LR
    Owner["Owner chooses teammate"] --> Submit["Submit group turn with recipient ID"]
    Submit --> Check["Check chat ownership and recipient membership"]
    Check --> Attempt["Persist recipient on reply attempt"]
    Attempt --> Context["Load group transcript and selected profile"]
    Context --> Agent["Run one WorkflowAgent"]
    Agent -->|"Optional read"| Memory["Selected teammate's sandbox memory"]
    Agent --> Reply["Stream and attribute reply"]
    Reply --> History["Persist text in group transcript"]
    History -->|"Future turns"| Context
```

## Membership and dispatch

[`createGroupChat` and `updateGroupChat`](../actions/chat.ts) verify that selected bots belong to the caller. Creation requires at least two distinct bots. Editing permits fewer members, including an empty group. [ChatConversation](../app/%28dashboard%29/chats/%5BchatId%5D/chat-conversation.tsx) requires a valid group recipient before submitting. The chat route checks the supplied recipient belongs to the owned group, stores the recipient on the attempt, and re-resolves membership when preparing execution. A retry uses the original recipient. If that recipient has since left, preparation can fail.

## Context and tools

| Scope | Selected teammate receives |
| --- | --- |
| Profile | Its own name, job, and saved instructions. |
| Group transcript | Earlier user and assistant text from the same group. Context is role/text pairs. The UI can show historical author attribution from attempt metadata while the bot remains in the group, but author IDs are absent from model messages. |
| Workspace | No group desktop route or computer tools. The memory read uses only the selected teammate's sandbox. |
| Direct chats | Direct transcripts stay outside the group context query. The selected teammate's memory can include notes written in a direct chat. |

Group chat supports turn-by-turn collaboration. Dispatch is manual, with one pending reply per chat. Scheduled handoffs, parallel participants, automatic agent selection, and autonomous delegation are roadmap items. See [Agent execution](AGENT_EXECUTION.md), [Memory](MEMORY.md), and [Roadmap](ROADMAP.md).
