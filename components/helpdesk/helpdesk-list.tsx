"use client"

import type { Display } from "@/lib/display"
import { useDisplay } from "@/components/display-provider"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useState, useTransition } from "react"
import { createPortal } from "react-dom"
import {
  ChevronRight,
  CircleDot,
  FileText,
  HelpCircle,
  Inbox,
  Laptop,
  LifeBuoy,
  Loader,
  MessageSquare,
  PauseCircle,
  Plus,
  Receipt,
  Search,
  SendHorizontal,
  Check,
  CheckCircle2,
  UserRound,
  Users,
  Wallet,
  X,
} from "lucide-react"
import { createTicket } from "@/server/actions/helpdesk"
import { cn } from "@/lib/utils"
import { categoryOptions } from "@/lib/helpdesk-cases"
import { catIcon } from "./cat-icons"
import { RequiredMark } from "@/components/ui/required-mark"

export type Ticket = {
  id: string
  title: string
  category: string
  status: string
  createdAt: string
  by: string | null
  priority: string
  assignee: string | null
  updatedAt: string
  replies: number
}

// The categories of the New ticket form, from before Ask Us. Older tickets still carry them.
const CATEGORIES = ["IT", "HR", "Finance", "Letter request", "Expense claim", "Other"]
const NEW_TICKET_CATEGORIES = CATEGORIES.filter((c) => c !== "HR") // questions for HR go to the HR desk

export const CATEGORY_ICON: Record<string, typeof Laptop> = {
  IT: Laptop,
  HR: Users,
  Finance: Wallet,
  "Letter request": FileText,
  "Expense claim": Receipt,
  Other: HelpCircle,
}

export const STATUS: Record<string, { label: string; cls: string; dot: string }> = {
  OPEN: { label: "Open", cls: "bg-amber-50 text-amber-800", dot: "bg-amber-500" },
  IN_PROGRESS: { label: "In progress", cls: "bg-brand-tint text-brand-dark", dot: "bg-brand" },
  ON_HOLD: { label: "On hold", cls: "bg-page text-muted", dot: "bg-gray-400" },
  RESOLVED: { label: "Resolved", cls: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" },
  CLOSED: { label: "Closed", cls: "bg-page text-gray-500", dot: "bg-gray-300" },
}

const PRIORITY: Record<string, { label: string; cls: string }> = {
  LOW: { label: "Low", cls: "text-muted" },
  MEDIUM: { label: "Medium", cls: "text-brand" },
  HIGH: { label: "High", cls: "text-amber-700" },
  URGENT: { label: "Urgent", cls: "text-red-600" },
}

export function ago(show: Display, iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (min < 1) return "just now"
  if (min < 60) return `${min} min ago`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  if (d < 30) return `${d} day${d === 1 ? "" : "s"} ago`
  return show.on(iso)
}

export function HelpdeskList({
  orgSlug,
  tickets,
  showAll,
  isHr,
  counts,
  categories,
}: {
  orgSlug: string
  tickets: Ticket[]
  showAll: boolean
  isHr: boolean
  counts: Record<string, number>
  categories: { name: string; icon: string | null }[]
}) {
  const show = useDisplay()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState("")
  const base = `/${orgSlug}/helpdesk`
  const list = `${base}/tickets`

  const options = useMemo(() => categoryOptions(categories.map((c) => c.name), tickets), [categories, tickets])
  const iconOf = useMemo(() => {
    const askUs = new Map(categories.map((c) => [c.name, catIcon(c.icon)]))
    return (name: string) => askUs.get(name) ?? CATEGORY_ICON[name] ?? HelpCircle
  }, [categories])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return tickets.filter(
      (t) =>
        (!category || t.category === category) &&
        (!q || t.title.toLowerCase().includes(q) || (t.by ?? "").toLowerCase().includes(q))
    )
  }, [tickets, query, category])

  const byCategory = options.map((c) => ({ c, n: tickets.filter((t) => t.category === c).length })).filter((x) => x.n > 0)
  const maxCat = Math.max(1, ...byCategory.map((x) => x.n))
  const urgent = tickets.filter((t) => t.priority === "URGENT" || t.priority === "HIGH").length

  const figures = [
    { label: "Open", value: counts.OPEN ?? 0, icon: CircleDot, tone: "bg-amber-50 text-amber-600" },
    { label: "In progress", value: counts.IN_PROGRESS ?? 0, icon: Loader, tone: "bg-brand-tint text-brand" },
    { label: "On hold", value: counts.ON_HOLD ?? 0, icon: PauseCircle, tone: "bg-page text-muted" },
    { label: "Resolved", value: (counts.RESOLVED ?? 0) + (counts.CLOSED ?? 0), icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-600" },
  ]

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">Help desk</h1>
          <p className="mt-1 text-sm text-muted">
            {isHr ? "Every request raised in your company, in one place." : "Raise a request with HR, IT or Finance and follow it here."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          <Plus className="h-4 w-4" aria-hidden /> New ticket
        </button>
      </div>

      {/* Figures */}
      <section aria-label="Tickets by status" className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line lg:grid-cols-4">
        {figures.map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="relative bg-white px-5 py-4">
            <span className={cn("absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-lg", tone)} aria-hidden>
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <span className="block text-[28px] font-semibold leading-none text-ink tabular-nums">{value}</span>
            <span className="mt-2 block text-sm text-muted">{label}</span>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
        {/* Tickets */}
        <section aria-labelledby="tickets-heading" className="overflow-hidden rounded-xl border border-line bg-white">
          <h2 id="tickets-heading" className="sr-only">Tickets</h2>
          <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="inline-flex self-start rounded-lg bg-page p-1">
              {[
                { label: "Open", href: list, on: !showAll },
                { label: "All tickets", href: `${list}?show=all`, on: showAll },
              ].map((t) => (
                <Link
                  key={t.label}
                  href={t.href}
                  aria-current={t.on ? "page" : undefined}
                  className={cn("inline-flex h-8 items-center rounded-md px-3 text-sm", t.on ? "bg-white font-semibold text-ink shadow-sm" : "font-medium text-muted hover:text-ink")}
                >
                  {t.label}
                </Link>
              ))}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <label className="relative block">
                <span className="sr-only">Search tickets</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={isHr ? "Search title or person" : "Search your tickets"}
                  className="h-9 w-full rounded-lg border border-gray-300 bg-white pr-3 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 sm:w-60"
                  style={{ paddingLeft: 36 }}
                />
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                aria-label="Category"
                className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              >
                <option value="">All categories</option>
                {options.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
          </div>

          {shown.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden>
                <Inbox className="h-6 w-6" />
              </span>
              <p className="mt-3 text-sm font-semibold text-ink">
                {tickets.length > 0 ? "No tickets match your search" : showAll ? "No tickets yet" : "No open tickets"}
              </p>
              <p className="mt-1 max-w-sm text-sm text-muted">
                {tickets.length > 0 ? "Try another word or category." : "When you need help from IT or Finance, raise a ticket and track it here."}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {shown.map((t) => {
                const st = STATUS[t.status] ?? STATUS.OPEN
                const pr = PRIORITY[t.priority] ?? PRIORITY.MEDIUM
                const Icon = iconOf(t.category)
                return (
                  <li key={t.id}>
                    <Link href={`${base}/${t.id}`} className="group flex items-center gap-4 px-4 py-3.5 hover:bg-page/60 sm:px-5">
                      <span className="hidden h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-brand-tint text-brand sm:flex" aria-hidden>
                        <Icon className="h-[18px] w-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold text-ink group-hover:text-brand">{t.title}</span>
                          <span className="hidden flex-shrink-0 text-xs text-gray-400 sm:inline">#{t.id.slice(-5).toUpperCase()}</span>
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted" suppressHydrationWarning>
                          <span>{t.category}</span>
                          {isHr && t.by && <><span aria-hidden>·</span><span>{t.by}</span></>}
                          <span aria-hidden>·</span>
                          <span>{ago(show, t.createdAt)}</span>
                          {t.replies > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <span aria-hidden>·</span>
                              <MessageSquare className="h-3 w-3" aria-hidden /> {t.replies}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="hidden w-28 flex-shrink-0 items-center gap-1.5 text-xs text-muted md:flex" title={t.assignee ? `Assigned to ${t.assignee}` : "Not assigned yet"}>
                        <UserRound className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />
                        <span className="truncate">{t.assignee ?? "Unassigned"}</span>
                      </span>
                      <span className={cn("hidden w-16 flex-shrink-0 text-xs font-semibold lg:block", pr.cls)}>{pr.label}</span>
                      <span className={cn("inline-flex flex-shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", st.cls)}>
                        <span className={cn("h-1.5 w-1.5 rounded-full", st.dot)} aria-hidden /> {st.label}
                      </span>
                      <ChevronRight className="h-4 w-4 flex-shrink-0 text-gray-300" aria-hidden />
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
          {shown.length > 0 && (
            <p className="border-t border-line bg-page/60 px-5 py-2.5 text-xs text-muted">
              Showing {shown.length} of {tickets.length} {showAll ? "tickets" : "open tickets"}
            </p>
          )}
        </section>

        {/* Side */}
        <aside className="space-y-5">
          <section aria-labelledby="cat-heading" className="rounded-xl border border-line bg-white p-5">
            <h2 id="cat-heading" className="text-[15px] font-semibold text-ink">By category</h2>
            <p className="text-xs text-muted">{showAll ? "All tickets" : "Open tickets"}</p>
            {byCategory.length === 0 ? (
              <p className="mt-4 text-sm text-muted">Nothing here yet.</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {byCategory.map(({ c, n }) => {
                  const Icon = iconOf(c)
                  return (
                    <li key={c}>
                      <button type="button" onClick={() => setCategory(category === c ? "" : c)} className="block w-full text-left" aria-pressed={category === c}>
                        <span className="flex items-center justify-between text-sm">
                          <span className={cn("inline-flex items-center gap-2", category === c ? "font-semibold text-brand" : "text-ink")}>
                            <Icon className="h-4 w-4 text-muted" aria-hidden /> {c}
                          </span>
                          <span className="font-semibold text-ink tabular-nums">{n}</span>
                        </span>
                        <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-page">
                          <span className="block h-full rounded-full bg-brand" style={{ width: `${(n / maxCat) * 100}%` }} />
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
            {urgent > 0 && (
              <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <span className="font-semibold">{urgent}</span> high or urgent {urgent === 1 ? "ticket" : "tickets"} in this list
              </p>
            )}
          </section>

          <section className="rounded-xl border border-line bg-white p-5">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-tint text-brand" aria-hidden>
              <LifeBuoy className="h-5 w-5" />
            </span>
            <h2 className="mt-3 text-[15px] font-semibold text-ink">Get a faster answer</h2>
            <ul className="mt-2 space-y-1.5 text-sm text-muted">
              <li>Pick the right category so it reaches the right team.</li>
              <li>Add dates, amounts or error messages in the description.</li>
              <li>Reply on the ticket to keep everything in one place.</li>
            </ul>
          </section>
        </aside>
      </div>

      {open && <NewTicket orgSlug={orgSlug} onClose={() => setOpen(false)} />}
    </div>
  )
}

export function NewTicket({ orgSlug, onClose }: { orgSlug: string; onClose: () => void }) {
  const router = useRouter()
  const [category, setCategory] = useState(NEW_TICKET_CATEGORIES[0])
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [message, setMessage] = useState("")
  const [pending, start] = useTransition()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    document.addEventListener("keydown", onKey)
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = ""
    }
  }, [onClose])

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setMessage("")
    start(async () => {
      const res = await createTicket(orgSlug, { title, description, category })
      if (!res.ok) {
        setMessage(res.message ?? "Something went wrong")
        return
      }
      onClose()
      router.refresh()
    })
  }

  const field =
    "mt-1.5 w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center text-left sm:items-center sm:p-6">
      <div className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-ticket-title"
        className="relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-[0_30px_80px_rgba(10,39,53,0.3)] motion-safe:animate-rise sm:max-h-[calc(100dvh-3rem)] sm:max-w-xl sm:rounded-3xl"
      >
        <div className="flex flex-shrink-0 items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-ink text-white" aria-hidden>
              <LifeBuoy className="h-5 w-5" />
            </span>
            <div>
              <h2 id="new-ticket-title" className="text-base font-semibold text-ink">New ticket</h2>
              <p className="text-sm text-muted">Tell us what you need and we&apos;ll get back to you.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-page hover:text-ink" aria-label="Close">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 [scrollbar-width:thin] sm:px-6">
          <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
          <fieldset>
            <legend className="text-sm font-medium text-ink">What is it about?</legend>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {NEW_TICKET_CATEGORIES.map((c) => {
                const Icon = CATEGORY_ICON[c] ?? HelpCircle
                const on = category === c
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    aria-pressed={on}
                    className={cn(
                      "relative flex h-12 items-center gap-2.5 rounded-xl border px-2.5 text-left text-sm transition-colors",
                      on ? "border-brand bg-brand-tint/70 font-semibold text-ink ring-1 ring-brand" : "border-line bg-white text-ink hover:border-brand-light hover:bg-page/60"
                    )}
                  >
                    <span className={cn("flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg", on ? "bg-brand text-white" : "bg-page text-muted")} aria-hidden>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="truncate">{c}</span>
                    {on && <Check className="ml-auto h-4 w-4 flex-shrink-0 text-brand" aria-hidden />}
                  </button>
                )
              })}
            </div>
          </fieldset>
          <label className="block">
            <span className="text-sm font-medium text-ink">Title<RequiredMark /></span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} maxLength={120} placeholder="For example: Laptop not charging" className={cn(field, "h-11 py-0")} />
          </label>
          <label className="block">
            <span className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium text-ink">Describe the request<RequiredMark /></span>
              <span className="text-xs tabular-nums text-muted">{description.length}/2000</span>
            </span>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} required minLength={5} maxLength={2000} rows={4} placeholder="What happened, when, and anything that helps us sort it quickly" className={cn(field, "resize-y")} />
          </label>
          {message && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{message}</p>}
        </div>

        <div className="flex flex-shrink-0 items-center gap-3 border-t border-line bg-page/60 px-5 py-4 sm:px-6">
          <p className="hidden min-w-0 flex-1 text-xs text-muted sm:block">You can follow replies in Cases.</p>
          <div className="flex w-full gap-2 sm:w-auto">
            <button type="button" onClick={onClose} className="h-11 flex-1 rounded-xl border border-line bg-white px-5 text-sm font-semibold text-ink hover:bg-page sm:flex-none">
              Cancel
            </button>
            <button type="submit" disabled={pending} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white shadow-sm shadow-brand/30 hover:bg-brand-dark disabled:opacity-60 sm:flex-none">
              <SendHorizontal className="h-4 w-4" aria-hidden /> {pending ? "Sending…" : "Submit ticket"}
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body
  )
}
