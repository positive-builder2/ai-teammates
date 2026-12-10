import { Skeleton } from "@/components/ui/skeleton"

export default function Loading() {
  return (
    <div role="status" className="flex min-h-0 flex-1 flex-col">
      <span className="sr-only">Loading chat</span>
      <div
        aria-hidden="true"
        className="flex h-14 shrink-0 items-center gap-2.5 border-b px-4 md:h-12"
      >
        <Skeleton className="size-5 rounded-full" />
        <Skeleton className="h-4 w-28" />
      </div>
      <div aria-hidden="true" className="mx-auto mt-auto w-full max-w-3xl p-4">
        <Skeleton className="h-20 w-full rounded-xl" />
      </div>
    </div>
  )
}
