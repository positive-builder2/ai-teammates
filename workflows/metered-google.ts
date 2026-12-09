import { createGoogleGenerativeAI } from "@ai-sdk/google"
import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4StreamPart,
  LanguageModelV4Usage,
} from "@ai-sdk/provider"
import { WORKFLOW_DESERIALIZE, WORKFLOW_SERIALIZE } from "@workflow/serde"

import {
  reserveAiTokens,
  settleAiTokens,
  UsageLimitError,
} from "@/lib/db/usage"
import type { UsagePeriod } from "@/lib/usage-period"

const maxOutputTokens = 4096
const emptyUsage = {
  inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 0, text: 0, reasoning: 0 },
}
const limitText =
  "This reply would exceed your AI token limit. See [Usage](/usage) for the reset time."

function createMeteredCall(period: UsagePeriod, modelId: string) {
  let reservation: string | undefined
  let limitReached = false
  const model = createGoogleGenerativeAI({
    fetch: async (input, init) => {
      const url = new URL(String(input))
      if (
        reservation ||
        typeof init?.body !== "string" ||
        !/:(?:streamGenerateContent|generateContent)$/.test(url.pathname)
      )
        throw new Error("Unexpected Gemini request during usage accounting.")

      const countUrl = new URL(url)
      countUrl.pathname = countUrl.pathname.replace(/:[^:]+$/, ":countTokens")
      countUrl.search = ""
      const response = await fetch(countUrl, {
        ...init,
        body: JSON.stringify({
          generateContentRequest: {
            ...JSON.parse(init.body),
            model: `models/${modelId}`,
          },
        }),
      })
      if (!response.ok) throw new Error("Gemini could not count input tokens.")
      const { totalTokens } = await response.json()
      if (!Number.isSafeInteger(totalTokens) || totalTokens < 0)
        throw new Error("Gemini returned an invalid input token count.")

      const id = crypto.randomUUID()
      try {
        await reserveAiTokens(period, id, totalTokens + maxOutputTokens)
      } catch (error) {
        limitReached = error instanceof UsageLimitError
        throw error
      }
      reservation = id
      return fetch(input, init)
    },
  })(modelId)

  return {
    model,
    limitReached: () => limitReached,
    async settle(usage: LanguageModelV4Usage) {
      const { inputTokens, outputTokens } = usage
      if (
        reservation &&
        inputTokens.total !== undefined &&
        outputTokens.total !== undefined
      )
        await settleAiTokens(
          reservation,
          inputTokens.total + outputTokens.total
        )
    },
  }
}

export class MeteredGoogleModel implements LanguageModelV4 {
  readonly specificationVersion = "v4"
  readonly provider = "google.generative-ai"
  readonly supportedUrls = {}

  constructor(
    readonly modelId: string,
    readonly period: UsagePeriod
  ) {}

  static [WORKFLOW_SERIALIZE]({ modelId, period }: MeteredGoogleModel) {
    return { modelId, period }
  }

  static [WORKFLOW_DESERIALIZE](data: {
    modelId: string
    period: UsagePeriod
  }) {
    return new MeteredGoogleModel(data.modelId, data.period)
  }

  async doGenerate(options: LanguageModelV4CallOptions) {
    "use step"

    const call = createMeteredCall(this.period, this.modelId)
    const result = await call.model.doGenerate({ ...options, maxOutputTokens })
    await call.settle(result.usage)
    return result
  }

  async doStream(options: LanguageModelV4CallOptions) {
    "use step"

    const call = createMeteredCall(this.period, this.modelId)
    try {
      const result = await call.model.doStream({ ...options, maxOutputTokens })
      return {
        ...result,
        stream: result.stream.pipeThrough(
          new TransformStream<
            LanguageModelV4StreamPart,
            LanguageModelV4StreamPart
          >({
            async transform(part, controller) {
              if (part.type === "finish") await call.settle(part.usage)
              controller.enqueue(part)
            },
          })
        ),
      }
    } catch (error) {
      if (!call.limitReached()) throw error
      return {
        stream: new ReadableStream<LanguageModelV4StreamPart>({
          start(controller) {
            const id = "usage-limit"
            controller.enqueue({ type: "stream-start", warnings: [] })
            controller.enqueue({ type: "text-start", id })
            controller.enqueue({ type: "text-delta", id, delta: limitText })
            controller.enqueue({ type: "text-end", id })
            controller.enqueue({
              type: "finish",
              usage: emptyUsage,
              finishReason: { unified: "stop", raw: "usage-limit" },
            })
            controller.close()
          },
        }),
      }
    }
  }
}
