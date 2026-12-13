# Application database

[`lib/db/schema.ts`](../lib/db/schema.ts) defines six application tables in Neon PostgreSQL. The [server-only database client](../lib/db/index.ts) uses Drizzle with Neon HTTP for queries and batches, and a Neon pool for interactive transactions. Both use `DATABASE_URL` at runtime.

The [sidebar queries](../queries/bot.ts) and [chat transcript query](../queries/chats.ts) retry a transient Neon connection error once. If the sidebar still cannot connect, the [dashboard layout](../app/%28dashboard%29/layout.tsx) shows a retry screen. [Connection handling](../lib/db/neon-connection.ts)

```mermaid
erDiagram
    BOTS ||--o{ CHAT_MEMBERS : joins
    CHATS ||--o{ CHAT_MEMBERS : has
    CHATS ||--o{ CHAT_TURNS : contains
    CHAT_TURNS ||--o{ CHAT_REPLY_ATTEMPTS : has
    BOTS {
      text id PK
      text userid
      text name
      text job
      text instructions
      text sandboxid
    }
    CHATS {
      text id PK
      text userid
      enum kind
      text name
      text last_message_preview
    }
    CHAT_MEMBERS {
      text chat_id PK, FK
      text bot_id PK, FK
    }
    CHAT_TURNS {
      integer id PK
      text chat_id FK
      text message_id
      text user_text
      text assistant_text
    }
    CHAT_REPLY_ATTEMPTS {
      integer id PK
      text chat_id FK
      text message_id FK
      text request_id
      text bot_id
      text run_id UK
      enum status
    }
    USAGE_LEDGER {
      text id PK
      text user_id
      timestamp period_start
      enum kind
      integer amount
      text resource
      timestamp expires_at
      timestamp closed_at
    }
```

The diagram shows physical table relationships. The application gets user IDs from Clerk and applies owner predicates on server paths. The attempt's nullable `bot_id` carries recipient attribution without a foreign key to `bots`. `run_id` references Workflow state at the application level. The ledger's `resource` values identify a bot or sandbox lease target according to entry kind.

## Integrity constraints

- Membership uses a compound primary key. Deleting a bot or chat cascades membership deletion. Deleting a chat also cascades its turns and reply attempts.
- A turn is unique by `(chat_id, message_id)`. Attempts refer to the turn by that pair.
- A request ID is unique within a chat, and an attached Workflow run ID is unique. A partial unique index allows at most one pending attempt per chat. The final assistant write updates the attempt, turn, and sidebar preview in the same SQL statement.
- A partial unique index allows at most one open runtime reservation per sandbox resource. Ledger amounts must be nonnegative.

The application database stores the user and final assistant text. Workflow World stores the execution state and stream. Daytona stores workspace files and memory. Retaining or deleting data in one system does not by itself apply a retention policy to the others.

## Schema changes

Edit [`lib/db/schema.ts`](../lib/db/schema.ts) and run `npm run db:push` against the disposable development database configured by `DATABASE_URL_UNPOOLED`. Use [`drizzle.config.ts`](../drizzle.config.ts) for the CLI connection details. The repository uses schema push and keeps no generated application migrations. [Workflow bootstrap](DEPLOYMENT.md) initializes Workflow's own Postgres schema separately.
