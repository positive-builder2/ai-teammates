# Contributing

Read the [architecture](docs/ARCHITECTURE.md) and [repository instructions](AGENTS.md) before changing runtime code. The [deployment guide](docs/DEPLOYMENT.md) describes a disposable development setup.

## Local checks

```bash
npm ci
npm run lint
npm run typecheck
node evals/runners/run.mjs
```

Use Node.js 22.18 or newer for the local evaluation runner. If a change affects the Next.js build or workflow transforms, run `npm run build` with development configuration. For app schema changes, use `npm run db:push` against a disposable Neon branch and follow the schema policy in [AGENTS.md](AGENTS.md).

Include a short description of the behavior change, how you verified it, and any remaining risks. Changes to reply execution should account for reconnect, cancellation, retry, and partial external side effects. Changes to sandbox operations should account for lease expiration, usage accounting, and cleanup.

Update source-linked documentation when application behavior changes. Use synthetic fixtures for tests and media. Keep credentials, browser state, private transcripts, and raw provider logs local. Report suspected vulnerabilities through the [security policy](SECURITY.md).
