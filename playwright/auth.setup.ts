import { clerk, clerkSetup } from "@clerk/testing/playwright"
import { expect, test as setup } from "@playwright/test"
import { chmod, mkdir, mkdtemp, open, rename, rm } from "node:fs/promises"
import { join } from "node:path"

setup.describe.configure({ mode: "serial" })

setup("initialize Clerk testing", async () => {
  if (
    !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith("pk_test_") ||
    !process.env.CLERK_SECRET_KEY?.startsWith("sk_test_")
  ) {
    throw new Error(
      "Clerk testing requires matching development-instance keys."
    )
  }

  try {
    await clerkSetup()
  } catch {
    throw new Error(
      "Clerk testing setup failed. Check the development keys and connectivity."
    )
  }
  expect(Boolean(process.env.CLERK_TESTING_TOKEN)).toBe(true)
})

setup(
  "save and verify the synthetic user session",
  async ({ page, browser, baseURL }) => {
    const emailAddress = process.env.E2E_CLERK_USER_EMAIL?.trim()
    if (!emailAddress || !baseURL) {
      throw new Error(
        "Set E2E_CLERK_USER_EMAIL to the authorized synthetic account's email."
      )
    }

    await page.goto("/sign-in")
    await expect(page).toHaveURL(
      (url) => url.origin === baseURL && url.pathname === "/sign-in"
    )
    try {
      await clerk.signIn({ page, emailAddress })
    } catch {
      throw new Error(
        "Clerk could not sign in the synthetic user. Confirm the account exists on this instance, the email is correct, and the account has no MFA or required session tasks."
      )
    }

    await page.goto("/")
    const dashboardHeading = /^(Your bots|Meet your first bot)$/
    await expect(
      page.getByRole("heading", { name: dashboardHeading })
    ).toBeVisible()

    const directory = join(process.cwd(), "playwright", ".auth")
    await mkdir(directory, { recursive: true, mode: 0o700 })
    await chmod(directory, 0o700)
    const temporaryDirectory = await mkdtemp(join(directory, "session-"))
    const pendingState = join(temporaryDirectory, "user.json")
    try {
      await (await open(pendingState, "wx", 0o600)).close()
      await page.context().storageState({ path: pendingState })
      await chmod(pendingState, 0o600)

      const fresh = await browser.newContext({
        baseURL,
        storageState: pendingState,
      })
      try {
        const verified = await fresh.newPage()
        await verified.goto("/")
        await expect(
          verified.getByRole("heading", { name: dashboardHeading })
        ).toBeVisible()
      } finally {
        await fresh.close()
      }

      await rename(pendingState, join(directory, "user.json"))
    } finally {
      await rm(temporaryDirectory, { recursive: true, force: true })
    }
  }
)
