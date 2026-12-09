# Next.js template

This is a Next.js template with shadcn/ui.

## Adding components

To add components to your app, run the following command:

```bash
npx shadcn@latest add button
```

This will place the ui components in the `components` directory.

## Using components

To use the components in your app, import them as follows:

```tsx
import { Button } from "@/components/ui/button";
```

## Database

Set `DATABASE_URL` to the pooled Neon connection string and
`DATABASE_URL_UNPOOLED` to the direct connection string for the same database
branch. For local development, use `.env.local`.

Import `db` from `@/lib/db` in server-side code. Define application tables in
`lib/db/schema.ts` and run `npm run db:push` to sync the schema to the branch
identified by `DATABASE_URL_UNPOOLED`.

## Railway deployment

Build the `ai-teammates` service with `npm run build` on Node.js 22 or newer.
Set its pre-deploy command to `npm run workflow:bootstrap` and its start
command to `npm run start:railway`. The bootstrap command uses the
`@workflow/world-postgres` version installed from the lockfile and can run
on each deploy.

Set these Railway service variables alongside the existing Neon and Clerk
credentials:

```dotenv
WORKFLOW_TARGET_WORLD=@workflow/world-postgres
WORKFLOW_POSTGRES_URL=${{DATABASE_URL_UNPOOLED}}
WORKFLOW_POSTGRES_WORKER_CONCURRENCY=5
GOOGLE_GENERATIVE_AI_API_KEY=<Gemini API key>
```

Keep `PORT` assigned by Railway and route the public domain to that port.
The public proxy reserves `/.well-known/workflow/` for internal use. The
worker sends queue requests directly to Next.js on `localhost:3001`.
Use `npm run dev` with `WORKFLOW_TARGET_WORLD` unset for Local World.

## Sentry

Set `NEXT_PUBLIC_SENTRY_DSN` in `.env.local` and in the Railway service before
building. Use the DSN from the
[Sentry project's client keys](https://idk-qq9.sentry.io/settings/projects/javascript-nextjs/keys/).
Set `NEXT_PUBLIC_SENTRY_ENVIRONMENT` to the Railway environment name if it
differs from `production`.

Set `SENTRY_AUTH_TOKEN` as a secret Railway build variable to upload source
maps. The Sentry build plugin uses Railway's Git commit SHA to tag releases
and removes public source maps after upload.
