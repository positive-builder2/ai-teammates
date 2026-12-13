<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
## Git

- Never create branches, worktrees, or commits automatically. Only do so when the user explicitly asks for that specific action in the current request.
- Leave changes uncommitted in the working tree on the current branch and let the user decide when and how to commit.

## Forms

- Use the shadcn skill and compose forms from the existing `components/ui` primitives. Use `FieldGroup`, `Field`, `FieldLabel`, and `FieldError` with the appropriate controls. For modal forms, compose `DialogTrigger`, `DialogContent`, `DialogHeader`, and `DialogFooter` from `dialog.tsx`. Include a `DialogTitle` and keep the content scrollable on small screens.
- Use React Hook Form with explicit `defaultValues` and Zod through `zodResolver`. Use `register` for standard inputs and `Controller` for controls that require a controlled value. Use `setValue` and `useWatch` for presets and previews so they reflect the submitted form state.
- For database-backed create forms, derive the Zod insert schema from the Drizzle table with `createInsertSchema` from `drizzle-zod`. Keep validation in a shared `lib/db/*-validation.ts` module. Pick only the fields the caller may submit and use that schema on both the client and server. Trim text and reject whitespace-only values for required text fields.
- Put mutations in `actions/` as Server Actions. For authenticated forms, call `await auth.protect()` inside the action and derive the owner ID from Clerk. Parse incoming data with the shared schema before writing through the server-only Drizzle client. Assign ownership and other server-managed fields on the server. Apply the same ownership scope when reading user-owned records.
- Connect labels to their controls and link inline errors with `aria-describedby`. Set `data-invalid` on the field and `aria-invalid` on the control. Show submission errors in the form, preserve input on failure, and disable submission while the action is pending. Give non-submit buttons `type="button"`.
- After a successful write, refresh the affected view with `revalidatePath` when it displays the saved data. Close a create dialog on success and reset it to fresh defaults when opened again.

Use [the bot dialog](components/bot-dialog.tsx), [its shared validation schema](lib/db/bot-validation.ts), and [its Server Action](actions/bot.ts) as the reference implementation.

## Database schema changes

- Define schema changes in `lib/db/schema.ts` and apply them only with `npm run db:push` (`drizzle-kit push`).
- Never generate or run database migrations.
- This is a development project. Backward compatibility is unnecessary, and all existing database rows are disposable.
- Treat every schema change as a clean slate for development data. Prefer discarding existing rows and never backfill, migrate, or preserve them. Skip compatibility work for old data.


## DiceBear

Use DiceBear 11. Documentation: https://www.dicebear.com/llms.txt

There are seven native cores with identical output, not one library with
wrappers. Use the one matching this project's language. Do not reach for the
JavaScript core when the project is written in something else:

    JavaScript  @dicebear/core + @dicebear/styles
    PHP         dicebear/core + dicebear/styles
    Python      dicebear-core + dicebear-styles
    Rust        dicebear-core + dicebear-styles
    Go          github.com/dicebear/dicebear-go/v11 + github.com/dicebear/styles/v11
    Dart        dicebear_core + dicebear_styles
    C#          DiceBear.Core + DiceBear.Styles

Every style page carries a loading snippet for all seven, for example
https://www.dicebear.com/styles/lorelei/index.md

HTTP API: https://api.dicebear.com/11.x/<style>/svg?seed=<seed> The seed is a
query parameter, not a path segment. Options are query parameters too; array
values are separated by commas.

Options named after a component end in Variant: eyesVariant, not eyes. This
holds in all seven cores and in the HTTP API. Look up the options of a style at
https://api.dicebear.com/11.x/<style>/options.json

Write these forms, not the ones on the left. The left column is pre-10 and the
API does not reject it, so an outdated call runs and silently does the wrong
thing:

    avatars.dicebear.com/api/<style>/<seed>.svg  ->  api.dicebear.com/11.x/<style>/svg?seed=<seed>
    api.dicebear.com/9.x/<style>/svg             ->  api.dicebear.com/11.x/<style>/svg
    npm install @dicebear/collection             ->  npm install @dicebear/styles
    npm install @dicebear/lorelei                ->  npm install @dicebear/styles
    createAvatar(lorelei, { seed })              ->  new Avatar(new Style(definition), { seed })
    { eyes: ['variant01'] }                      ->  { eyesVariant: ['variant01'] }
    ?radius=50                                   ->  ?borderRadius=50

Only JavaScript and the HTTP API have a pre-10 form. The other six cores were
released in 2026 and never had one, so any older-looking PHP, Python, Rust, Go,
Dart or C# API attributed to DiceBear is invented rather than outdated.

<!-- TRIGGER.DEV SKILLS START -->
## Trigger.dev agent skills

This project has Trigger.dev agent skills installed in `.agents/skills/`. Before writing or changing Trigger.dev code (background tasks, scheduled tasks, realtime, or chat.agent AI agents), load the most relevant skill: `trigger-authoring-chat-agent`, `trigger-authoring-tasks`, `trigger-chat-agent-advanced`.
<!-- TRIGGER.DEV SKILLS END -->

## Architecture and verification

- The App Router uses Clerk for authentication and Pro entitlements, Neon and Drizzle for data, and Vercel Workflow for replies and sandbox expiry. The agent uses Gemini and Daytona tools. Read [the architecture](docs/ARCHITECTURE.md) and [reply lifecycle](docs/AGENT_EXECUTION.md) before changing these paths.
- Use Node.js 22.18 or newer, `npm ci`, and `npm run dev` for local development and evaluations. Run `npm run lint`, `npm run typecheck`, and `node evals/runners/run.mjs` before handing off. Run `npm run build` when changing build, routes, or workflow transforms.
- Scope reads and mutations to the authenticated owner on the server. Keep Railway Workflow endpoints on loopback and treat desktop links as short-lived credentials. Keep secrets, browser storage, private transcripts, and raw provider logs out of source, screenshots, and published results.
- Preserve pending-attempt guards, stream offsets, and cancellation semantics. For external mutations, account for partially completed actions and replay. Keep lease accounting and expiry aligned with provider calls. Sandbox-local memory has the same lifecycle as the sandbox.
- Reference source paths in design docs and update affected Mermaid diagrams with behavior changes. Record whether evidence comes from code, local or mocked tests, or a live run.
- Keep default evaluations credential-free. Use synthetic fixtures and write sanitized results with environment, model, configuration, and sample sizes. Get approval before paid calls or cloud provisioning.
- For handoff, review the diff, run relevant checks, verify changed links and diagrams, and report blocked checks and observed failures.
