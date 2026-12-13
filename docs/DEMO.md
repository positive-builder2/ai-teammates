# Product demo

Playwright verified the public Railway entry point on December 13, 2026. The app redirected to `/sign-in`, returned HTTP 200, and displayed the sign-in form. The deployment UI showed Clerk development mode. The [public sign-in image](../assets/screenshots/public-sign-in.png) is a real 1440 × 900 Chromium capture.

## Screenshots

The app includes a public screenshot gallery at `/demo`, linked from the sign-in page as **View demo without signing in**. You can browse the gallery and open its full-size captures without an account.

The authenticated captures used a synthetic Clerk development account in a fresh Playwright context. All images use a 1440 × 900 light viewport with the account controls hidden.

| Screen | Capture |
| --- | --- |
| Dashboard | [Empty dashboard with the first-bot prompt](../assets/screenshots/dashboard-empty.png) |
| Teammate setup | [Creation dialog with a synthetic profile draft](../assets/screenshots/teammate-creation.png). The form was left unsubmitted. |
| Group chat setup | [Create a group chat dialog](../assets/screenshots/group-chat-setup.png). The create button stays disabled until at least two teammates are available. |
| Usage | [Free-plan view](../assets/screenshots/usage-free.png) and [Pro usage counters](../assets/screenshots/usage-pro-test.png) after a successful test checkout. |

The synthetic Clerk development account started on Free and received Pro through Clerk's built-in **Pay with test card** checkout. Playwright verified Stripe test mode before submitting and confirmed the app displayed 500,000 AI tokens, 10 hours of sandbox runtime, and two empty slots in a fresh browser context. Those are app allowances. Daytona tracks compute and storage separately. [Clerk test billing](https://clerk.com/docs/guides/billing/overview#how-can-i-test-clerk-billing-flows) · [Daytona billing](https://www.daytona.io/docs/en/billing/)

This screenshot precedes sandbox provisioning. Existing or explicitly approved Daytona sandboxes are needed for the live desktop, agent conversations, and recording below.

## Using chat, the browser, and Usage

| Feature | In the app |
| --- | --- |
| Direct chat | Select an existing teammate on the dashboard or open its conversation in the sidebar. Type a message and select **Send**. Open **Activity** in the reply to inspect any visible tool calls. |
| Remote browser | In a direct chat, ask the teammate to visit a public page in its remote browser. Select **Watch desktop** in the chat header to watch the Daytona desktop in noVNC. Select **Reconnect** if the desktop session expires. [Sandbox and desktop lifecycle](SANDBOX.md) |
| Group chat | Open **Create → Create a group chat**, choose at least two of your teammates, then select **Create group chat**. In the conversation, select a recipient using **Choose a bot** before sending. To compare answers, address each teammate on a separate turn. [Group orchestration](MULTI_AGENT.md) |
| Billing usage | Open your account menu and select **Usage**, or visit `/usage`. Pro accounts see AI tokens, sandbox runtime, sandbox slots, and the current billing period's reset time. The Free page describes the available allowances. [Billing and metering](BILLING.md) |

The group setup capture used Playwright 1.66.0 with Chromium 160.0.8195.19. The agent operates a separate browser inside its Daytona desktop in a direct chat. The [Mew example](../assets/screenshots/mew-browser-search.png) shows a direct reply alongside the scorecard in Chromium.

## Authenticated capture setup

Use a disposable environment with a synthetic Clerk user who has a current Pro entitlement, a test Neon branch, an approved Gemini request budget, and an existing Daytona-backed research teammate. Add a second existing teammate for the group scene. Use test profiles such as **Field Researcher** and **Research Editor**, with instructions to use public sources and avoid transmitting private data. Set the browser to 1440 × 900 and light mode.

Use the project's [Clerk Playwright setup](../playwright/auth.setup.ts) to reuse an authorized synthetic account. With the development keys and `E2E_CLERK_USER_EMAIL` in your local configuration, run `npx playwright install chromium` and then `npx playwright test --project 'clerk setup'`. The setup requests a Clerk testing token, uses Clerk's server-side `signIn` helper, and verifies the dashboard in a fresh context before saving the state. The app runs at `http://localhost:3000`. The synthetic fixture must exist on the configured development instance and must have no MFA or required session tasks for that helper. [Clerk's Playwright authentication guide](https://clerk.com/docs/guides/development/testing/playwright/test-authenticated-flows)

The ignored `playwright/.auth/user.json` file contains private authentication state. The setup keeps traces, screenshots, and video off during sign-in. Record only a fresh authenticated context and review assets before publishing. The agent recording requires an approved fixture with a current Pro entitlement and an existing sandbox.

| Capture | Evidence |
| --- | --- |
| Dashboard and creation | Show both synthetic teammates on the dashboard. Open the creation dialog with safe inputs. Creating another teammate starts a sandbox and consumes a slot. |
| Direct chat | Show the Field Researcher chat and the public reference task. |
| Group chat | Select Field Researcher, then Research Editor, and show the two individually attributed turns in one group transcript. |
| Desktop and browser | Open Desktop in the direct chat. Capture the live view while the remote browser shows the example page. |
| Shell and filesystem | Ask the teammate to use its read-only diagnostics to inspect a synthetic workspace file. Expand the successful tool card and keep its input and output visible. |
| Memory | In a direct chat, ask the teammate to remember “use metric units in field notes.” Capture the confirmed save. Ask it to recall the note in a group turn addressed to the same teammate and capture the tool result. |
| Workflow | Capture the live reply before refresh and the same reply continuing after refresh. Preserve the timing in the recording. |
| Usage | Open Usage for the synthetic Pro account and capture the account's test token and runtime totals. |

## 80-second recording script

| Time | On-screen action | Narration |
| --- | --- | --- |
| 00:00–00:08 | Open the dashboard and select Field Researcher. | “Each teammate has saved instructions and its own cloud computer.” |
| 00:08–00:18 | In the direct chat, send the task below. | “I’m giving the Researcher a small browser task with a file to show for it.” |
| 00:18–00:34 | Expand the first real desktop tool card and open **Desktop**. | “The chat streams the agent’s progress. The desktop shows the remote browser.” |
| 00:34–00:50 | When the remote browser is on the Python documentation and the reply is still running, refresh once. Reopen Desktop if the panel closed. | “Refreshing the page reconnects the chat to the existing reply.” |
| 00:50–01:13 | Show the five-concept summary, workspace filename, and the file read-back. | “The Researcher read the page and saved its notes in its workspace.” |
| 01:13–01:20 | Show the completed reply. If time allows, briefly switch to Usage. | “The saved conversation and usage totals are available after the work finishes.” |

Send this task:

> Open the official Python asyncio documentation in your sandbox browser. Research five important concepts and write a Markdown report with short code examples. Save it as asyncio-report.md at the workspace root, read it back to verify it, and summarize the findings. Use the browser and file tools, and leave the example code unexecuted.

Start recording after sign-in in a clean browser context. Keep the task in one continuous segment around the refresh. If the reply completes before refresh, record a completed reload and report live reconnect as unverified. The approved demo is one task submission. If a tool fails, retain the actual failure in the evidence and describe it accurately.

Export the reviewed recording under `assets/demo/` as a 60–90 second MP4. Optionally export a short animated WebP for inline preview. Store raw captures temporarily in an ignored directory. Review every frame for identity, dashboard notifications, URLs containing capabilities, and other private data before publishing. Add descriptive alt text for approved screenshots.
