# Deployment and onboarding

The repository runs Next.js with the Workflow compiler plugin. Local development uses Workflow Local World. The Railway launcher runs a public HTTP proxy and a loopback-only Next.js process with a Postgres World worker inside the app process. There is no tracked Railway service manifest. [Next.js configuration](../next.config.ts) · [Railway launcher](../scripts/railway-start.mjs) · [Worker startup](../instrumentation.ts)

## Local development

1. Install Node.js 22 or newer and run `npm ci` from the repository root.
2. Copy [`.env.example`](../.env.example) to `.env.local`. Use a Clerk development instance and a disposable Neon branch.
3. Set `DATABASE_URL` to the pooled Neon connection string and `DATABASE_URL_UNPOOLED` to the direct connection string for the same branch. Run `npm run db:push` only after verifying the target branch and reviewing any schema changes. [Database configuration](../drizzle.config.ts) · [Database client](../lib/db/index.ts)
4. Set the matching Clerk publishable and secret keys. Configure the hosted or embedded auth settings for `/sign-in` and `/sign-up`. For bot creation, model, and desktop testing, enable Clerk Billing with a user plan whose slug is `pro` and use a test user with a current entitlement. [Root layout](../app/layout.tsx) · [Billing details](BILLING.md)
5. Set `DAYTONA_API_KEY` for the test workspace. `DAYTONA_API_URL` is optional and defaults to `https://app.daytona.io/api`. The bot starts a sandbox during creation. Use existing test infrastructure or obtain approval before creating resources with a cost. [Daytona implementation](../lib/daytona.ts)
6. Set `GOOGLE_GENERATIVE_AI_API_KEY` for Google Generative AI with access to `gemini-3.5-flash-lite`. The model is selected in source. [Provider wrapper](../workflows/metered-google.ts) · [Reply workflow](../workflows/chat-reply.ts)
7. For optional Sentry reporting, set `NEXT_PUBLIC_SENTRY_DSN` and optionally `NEXT_PUBLIC_SENTRY_ENVIRONMENT` before building. Set `SENTRY_AUTH_TOKEN` as a build secret only for the configured Sentry project. A different Sentry project also requires changing the build upload org and project in [Next.js configuration](../next.config.ts). [Observability](OBSERVABILITY.md)
8. Leave `WORKFLOW_TARGET_WORLD` unset and run `npm run dev`. Open [localhost:3000](http://localhost:3000). Keep the dev server local because the Railway public workflow-route filter runs only with the Railway launcher.

The repository uses Drizzle schema push for app tables, with no generated application migrations. Workflow bootstrap initializes the installed SDK's separate runtime structures. It does not create app tables. [App schema](../lib/db/schema.ts) · [Postgres World documentation](https://workflow-sdk.dev/worlds/postgres)

## Railway configuration

Configure the service from the repository root with these commands. Set credentials separately in Railway. Set the same public Clerk and Sentry values at build time and runtime.

| Setting | Value |
| --- | --- |
| Node | 22 or newer |
| Install | `npm ci` |
| Build | `npm run build` |
| Pre-deploy | `npm run workflow:bootstrap` |
| Start | `npm run start:railway` |
| `WORKFLOW_TARGET_WORLD` | `@workflow/world-postgres` |
| `WORKFLOW_POSTGRES_URL` | Direct Workflow database URL. For the same Neon branch as the app, use Railway reference `${{DATABASE_URL_UNPOOLED}}`. |
| `WORKFLOW_POSTGRES_WORKER_CONCURRENCY` | `5` as a starting service configuration |
| Public port | Railway-provided `PORT`, with internal port `3001` reserved |

For a production workload, configure a Clerk production instance and its verified domain. Use a separate development instance for test accounts and billing fixtures. [Clerk production setup](https://clerk.com/docs/guides/development/deployment/production)

The pre-deploy command validates the Workflow URL and runs `bootstrap` from the locked Postgres World dependency. The existing app database must already have its schema. Review app schema changes independently of deployment. [Repository scripts](../package.json) · [Railway pre-deploy guide](https://docs.railway.com/deployments/pre-deploy-command)

```mermaid
flowchart LR
  B["User browser"] -->|"HTTPS and streamed replies"| E["Railway public ingress"]
  subgraph R["Railway app service"]
    E --> P["Node HTTP proxy on PORT"]
    P -->|"public paths only"| N["Next.js on localhost:3001"]
    N --- W["Postgres World worker in Next.js"]
    W -->|"queue callbacks over loopback"| N
  end
  N -->|"app queries and usage"| D["Neon app tables"]
  W -->|"state, streams and jobs"| Q["Workflow Postgres database"]
  N --> C["Clerk and Sentry"]
  N --> G["Gemini and Daytona API"]
  B -->|"signed WSS direct to Daytona"| V["Daytona desktop"]
```

The launcher keeps `/.well-known/workflow/` private and forwards streamed HTTP responses. Route only the public proxy port through Railway. This repository has no dedicated readiness endpoint or tracked healthcheck configuration. A public HTTP smoke check confirms responsiveness, while a disposable authenticated workflow is needed to check queue, provider, database, and desktop connectivity. [Railway healthcheck behavior](https://docs.railway.com/deployments/healthchecks)

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Sign-in redirects or fails | Match Clerk keys to the same instance, check auth routes and allowed host settings, and rebuild if a public key changed. |
| Bot creation returns a plan error | Check the test user's `user:pro` entitlement and billing window. |
| Missing tables or Neon errors | Confirm both database URLs target the intended branch and that app schema push ran on the development target. |
| Queued replies stall | Check the configured World, bootstrap status, worker startup, Workflow connection string, and loopback proxy path. |
| Gemini returns an error | Check provider key scope, model access, quota, and the app usage ledger. |
| Desktop disconnects | Check the sandbox lease and Daytona state. Request a fresh desktop connection via the UI. |
| A build cannot fetch fonts | Next.js loads Geist and Geist Mono via `next/font/google`. Check build-time network access. |
| Missing Sentry events or source maps | Check the build-time DSN, Sentry org and project, source-map token, and target environment. |
