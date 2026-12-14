"use client"

import { useEffect, useRef, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"

/**
 * "Load more" for long lists. Loads the next batch when the button is clicked,
 * or by itself when it scrolls into view (infinite scroll).
 * `href` is the same page with a bigger ?show= value; the page keeps its scroll position.
 */
export function LoadMore({ href, shown, total, step }: { href: string; shown: number; total: number; step: number }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const ref = useRef<HTMLDivElement>(null)

  function load() {
    if (pending) return
    start(() => router.replace(href, { scroll: false }))
  }

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) load()
      },
      { rootMargin: "300px 0px" } // start loading a little before the bottom is reached
    )
    io.observe(el)
    return () => io.disconnect()
    // href changes after each load, so the observer re-arms for the next batch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [href])

  const next = Math.min(step, total - shown)
  return (
    <div ref={ref} className="flex flex-col items-center gap-2 py-4">
      <p className="text-sm text-muted" aria-live="polite">
        Showing {shown.toLocaleString("en-IN")} of {total.toLocaleString("en-IN")}
      </p>
      <button
        type="button"
        onClick={load}
        disabled={pending}
        className="h-10 px-5 inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white text-sm font-semibold text-ink hover:bg-page disabled:opacity-70"
      >
        {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        {pending ? "Loading…" : `Load ${next} more`}
      </button>
    </div>
  )
}
