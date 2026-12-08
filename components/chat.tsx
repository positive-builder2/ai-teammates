"use client"

import { getToolName, isToolUIPart, type UIMessage } from "ai"
import {
  FileTextIcon,
  MonitorIcon,
  MousePointer2Icon,
  TerminalIcon,
} from "lucide-react"
import Image from "next/image"

import { ToolInput, ToolOutput } from "@/components/ai-elements/tool"
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace"

const desktopTitles: Record<string, string> = {
  click: "Click",
  move: "Move pointer",
  scroll: "Scroll",
  type: "Type text",
  press: "Press key",
}

const fileTitles: Record<string, string> = {
  list: "List files",
  read: "Read file",
  write: "Write file",
}

function actionType(input: unknown) {
  if (input && typeof input === "object" && "action" in input) {
    const { action } = input
    if (
      action &&
      typeof action === "object" &&
      "type" in action &&
      typeof action.type === "string"
    ) {
      return action.type
    }
  }
  return ""
}

function outputProperty(output: unknown, key: "error" | "base64") {
  if (output && typeof output === "object" && key in output) {
    const value = (output as Record<string, unknown>)[key]
    if (typeof value === "string") return value
  }
}

export function ChatToolCalls({ parts }: { parts: UIMessage["parts"] }) {
  const calls = parts
    .filter(isToolUIPart)
    .filter((part) => getToolName(part) !== "view_screen")
  if (calls.length === 0) return null

  const screenshots = calls.flatMap((part) => {
    if (
      getToolName(part) !== "show_screen" ||
      part.state !== "output-available"
    )
      return []
    const image = outputProperty(part.output, "base64")
    return image ? [{ id: part.toolCallId, image }] : []
  })

  const events = calls.map((part) => {
    const name = getToolName(part)
    const category = name === "files" ? fileTitles : desktopTitles
    const fallback = {
      show_screen: { title: "Show screen", icon: MonitorIcon },
      files: { title: "Files", icon: FileTextIcon },
      desktop: { title: "Desktop", icon: MousePointer2Icon },
      bash: { title: "Run command", icon: TerminalIcon },
    }[name] ?? { title: name, icon: MousePointer2Icon }
    const title = category[actionType(part.input)] ?? fallback.title
    const Icon = fallback.icon
    const output = part.state === "output-available" ? part.output : undefined
    const error =
      part.state === "output-error"
        ? part.errorText
        : outputProperty(output, "error")
    const image =
      name === "show_screen" ? outputProperty(output, "base64") : undefined
    const status =
      part.state === "input-streaming"
        ? "pending"
        : part.state === "input-available"
          ? "running"
          : error
            ? "error"
            : undefined
    const line = (
      <TraceLine status={status}>
        <TraceIcon>
          <Icon />
        </TraceIcon>
        <TraceTitle>{title}</TraceTitle>
      </TraceLine>
    )

    if (image) return <div key={part.toolCallId}>{line}</div>

    return output !== undefined || error ? (
      <TraceCollapsible key={part.toolCallId}>
        <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          {part.input !== undefined && <ToolInput input={part.input} />}
          <ToolOutput output={error ? undefined : output} errorText={error} />
        </TraceCollapsibleContent>
      </TraceCollapsible>
    ) : (
      <div key={part.toolCallId}>{line}</div>
    )
  })

  return (
    <>
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceTitle>Activity</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <Trace>{events}</Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
      {screenshots.map(({ id, image }) => (
        <Image
          key={id}
          unoptimized
          src={`data:image/jpeg;base64,${image}`}
          alt="Bot desktop screenshot"
          width={1280}
          height={720}
          className="h-auto w-full rounded-md"
        />
      ))}
    </>
  )
}
