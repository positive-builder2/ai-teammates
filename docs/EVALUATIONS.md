# Evaluations

The repository ships an offline evaluation baseline covering application logic. Run `node evals/runners/run.mjs` after installing dependencies. The harness can also write a structured JSON report with `--output`. [Reproduction instructions and live protocol](../evals/README.md)

## Published baseline

| Tier | Passed | Failed | Skipped | Scope |
| --- | ---: | ---: | ---: | --- |
| Deterministic | 5 | 0 | 0 | Chat, teammate, and group inputs. Diagnostic command, file, memory, and screenshot contracts. |
| Mocked integration | 20 | 0 | 0 | Browser search dispatch, lease renewal and expiry, tool adapters, group admission, attempt reuse, stop and retry routing, replay cursor forwarding, selected profile and context, reply completion and failure, and a declined sandbox allowance. |
| Live cases | 0 | 0 | 16 | Deferred pending an authorized disposable environment. The catalog also records one unsupported capability and one untested security case. |

The local run used Node.js 22.23.1 on Linux x64, with 25 assertion cases and no live model or service samples. The JSON records the timestamp, configuration, and individual outcomes. [Local baseline](../evals/results/local-baseline.json), [Live case catalog](../evals/cases/live-cases.json)

- **Passed** means the stated assertion or live acceptance condition succeeded in its listed tier.
- **Failed** means execution missed an acceptance condition or returned an error.
- **Skipped** means the case exists and was deferred. The current live skips need an authorized environment.
- **Not implemented** applies to in-place edits through the dedicated memory tools. A preference correction is a new note.
- **Not tested** applies to live ownership and desktop authorization verification. The separate source review documents the relevant controls. [Security review](SECURITY.md)

Mocked cases verify application decisions with injected responses. The replay cursor test checks that the route forwards the cursor. Browser reconnection and workflow replay need live observations. The memory test checks sandbox selection and argument handling. It observes no durable recall or filesystem persistence. The desktop test checks key dispatch and JPEG mapping. It launches no browser. The usage test observes a route-level denial from a synthetic allowance error. Database-level concurrency and provider token reconciliation remain untested.

The local development instance passed both Clerk Playwright setup checks. Clerk issued a testing token, and the synthetic Free account opened its dashboard in a fresh context loaded from the saved session. These checks are separate from the offline baseline and did not exercise Gemini or Daytona. [Playwright setup](DEMO.md#authenticated-capture-setup)

The same synthetic account passed a Clerk test-mode Pro checkout. A fresh Chromium context verified the [Pro usage page](../assets/screenshots/usage-pro-test.png) with all three allowances unused. This checks subscription entitlement and quota display. It contributes zero agent runs to the live baseline.

## Performance and system quality

The live sample size is zero. Sandbox startup, first text delta, tool latency, task latency, recovery time, task completion, tool success, memory recall, reconnect success, token usage, and cost per success all await live measurements. The local test count measures assertions. Model quality and production latency require their own samples. [Measurement definitions](../evals/README.md#record-and-aggregate-measurements)
