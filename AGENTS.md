<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
## Git

- Never create branches, worktrees, or commits automatically. Only do so when the user explicitly asks for that specific action in the current request.
- Leave changes uncommitted in the working tree on the current branch and let the user decide when and how to commit.

## Database schema changes

- Define schema changes in `lib/db/schema.ts` and apply them only with `npm run db:push` (`drizzle-kit push`).
- Never generate or run database migrations.
- This is a development project. Backward compatibility is unnecessary, and all existing database rows are disposable.
- Treat every schema change as a clean slate for development data. Prefer discarding existing rows and never backfill, migrate, or preserve them. Skip compatibility work for old data.


