import { auth } from "@clerk/nextjs/server"

import {
  paidPlan,
  paidPlanRequired,
  paidPlanRequiredStatus,
  usageLimitStatus,
} from "@/lib/billing"
import {
  botDesktopStartupSeconds,
  botSandboxName,
  getBotDesktop,
} from "@/lib/daytona"
import { getActiveSandboxLease, UsageLimitError } from "@/lib/db/usage"
import { authorizeSandboxTime } from "@/lib/sandbox-usage"
import { getUsagePeriod } from "@/lib/usage-period"
import { getDirectChat } from "@/queries/chats"

const headers = { "Cache-Control": "no-store" }

export async function POST(
  request: Request,
  { params }: { params: Promise<{ chatId: string }> }
) {
  const { userId, has } = await auth()
  if (!userId) return new Response(null, { status: 401, headers })
  if (!has({ plan: paidPlan }))
    return new Response(paidPlanRequired, {
      status: paidPlanRequiredStatus,
      headers,
    })

  const { chatId } = await params
  const chat = await getDirectChat(chatId, userId)
  if (!chat) return new Response(null, { status: 404, headers })

  if (!chat.sandboxId)
    return Response.json({ status: "unavailable" }, { headers })

  try {
    if (new URL(request.url).searchParams.get("mode") === "watch") {
      const expiresAt = await getActiveSandboxLease(
        userId,
        botSandboxName(chat.botId)
      )
      const desktop = expiresAt
        ? await getBotDesktop(chat.sandboxId, expiresAt, true)
        : { status: "waiting" }
      return Response.json(desktop, { headers })
    }

    const period = await getUsagePeriod(userId)
    if (!period)
      return new Response(paidPlanRequired, {
        status: paidPlanRequiredStatus,
        headers,
      })
    const lease = await authorizeSandboxTime(
      period,
      chat.botId,
      botDesktopStartupSeconds
    )
    if (!lease) return Response.json({ status: "session-ending" }, { headers })
    return Response.json(await getBotDesktop(chat.sandboxId, lease.expiresAt), {
      headers,
    })
  } catch (error) {
    if (error instanceof UsageLimitError)
      return new Response(error.message, { status: usageLimitStatus, headers })
    console.error("Could not authorize sandbox connection", error)
    return new Response("Could not verify your usage allowance.", {
      status: 503,
      headers,
    })
  }
}
