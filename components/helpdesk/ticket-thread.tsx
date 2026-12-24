"use client"

import { useDisplay } from "@/components/display-provider"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { ArrowLeft, Bot, CalendarClock, Check, CircleDot, Hash, Lock, Send, Tag, UserRound } from "lucide-react"
import { cn } from "@/lib/utils"
import { replyToTicket, setTicketStatus } from "@/server/actions/helpdesk"

type Message = {
  id: string
  author: string
  isHrAuthor: boolean
  isMe: boolean
  isAI: boolean
  content: string
  createdAt: string
}

type Props = {
  orgSlug: string
  ticket: {
    id: string
    title: string
    category: string
    status: string
    createdAt: string
    assignee: string | null
  }
  messages: Message[]
  isHr: boolean
}

const STATUS: Record<string, { label: string; cls: string; dot: string }> = {
  OPEN: { label: "Open", cls: "bg-amber-50 text-amber-800", dot: "bg-amber-500" },
  IN_PROGRESS: { label: "In progress", cls: "bg-brand-tint text-brand", dot: "bg-brand" },
  ON_HOLD: { label: "On hold", cls: "bg-gray-100 text-gray-700", dot: "bg-gray-400" },
  RESOLVED: { label: "Resolved", cls: "bg-emerald-50 text-emerald-800", dot: "bg-emerald-500" },
  CLOSED: { label: "Closed", cls: "bg-gray-100 text-gray-600", dot: "bg-gray-400" },
}
// The road a ticket takes; On hold sits beside In progress
const ROAD: [string, string][] = [["OPEN", "Raised"], ["IN_PROGRESS", "Being handled"], ["RESOLVED", "Resolved"], ["CLOSED", "Closed"]]
const stepOf = (status: string) => (status === "ON_HOLD" ? 1 : Math.max(0, ROAD.findIndex(([k]) => k === status)))
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?"

const ACTIONS: [string, string][] = [
  ["IN_PROGRESS", "In progress"],
  ["ON_HOLD", "On hold"],
  ["RESOLVED", "Resolved"],
  ["CLOSED", "Close"],
  ["OPEN", "Reopen"],
]

export function TicketThread({ orgSlug, ticket, messages, isHr }: Props) {
  const show = useDisplay()
  const router = useRouter()
  const [pending, start] = useTransition()
  const [text, setText] = useState("")
  const [message, setMessage] = useState("")

  const st = STATUS[ticket.status] ?? STATUS.OPEN
  const closed = ticket.status === "CLOSED"

  function send(e: React.FormEvent) {
    e.preventDefault()
    setMessage("")
    start(async () => {
      const res = await replyToTicket(orgSlug, ticket.id, text)
      if (!res.ok) {
        setMessage(res.message ?? "Could not send the reply")
        return
      }
      setText("")
      router.refresh()
    })
  }

  function changeStatus(status: string) {
    setMessage("")
    start(async () => {
      const res = await setTicketStatus(orgSlug, ticket.id, status)
      if (!res.ok) {
        setMessage(res.message ?? "Could not update the ticket")
        return
      }
      router.refresh()
    })
  }

  const step = stepOf(ticket.status)
  return (
    <div className="space-y-4">
      <Link href={`/${orgSlug}/helpdesk`} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to Help desk
      </Link>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
        {/* The conversation */}
        <section aria-label="Conversation" className="overflow-hidden rounded-2xl border border-line bg-white">
          <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-4 sm:p-5">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted"><Tag className="h-3.5 w-3.5" aria-hidden />{ticket.category}</p>
              <h1 className="mt-1 break-words text-lg font-semibold leading-snug text-ink sm:text-xl">{ticket.title}</h1>
            </div>
            <span className={cn("inline-flex flex-shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold", st.cls)}>
              <span className={cn("h-1.5 w-1.5 rounded-full", st.dot)} aria-hidden />{st.label}
            </span>
          </header>

          <ul className="space-y-4 bg-page/40 p-4 sm:p-5">
            {messages.map((m) => (
              <li key={m.id} className={cn("flex items-end gap-2.5", m.isMe && "flex-row-reverse")}>
                <span aria-hidden className={cn("flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-[11px] font-bold", m.isAI ? "bg-violet-100 text-violet-700" : m.isMe ? "bg-brand text-white" : m.isHrAuthor ? "bg-ink text-white" : "bg-brand-tint text-brand")}>
                  {m.isAI ? <Bot className="h-4 w-4" /> : initials(m.author)}
                </span>
                <div className={cn("flex max-w-[85%] flex-col sm:max-w-[75%]", m.isMe && "items-end")}>
                  <div className={cn("mb-1 flex flex-wrap items-center gap-1.5 text-xs text-muted", m.isMe && "flex-row-reverse")}>
                    <span className="font-semibold text-ink">{m.isMe ? "You" : m.author}</span>
                    {m.isHrAuthor && !m.isMe && <span className="rounded-full bg-ink px-1.5 py-px text-[10px] font-bold text-white">HR</span>}
                    {m.isAI && <span className="rounded-full bg-violet-100 px-1.5 py-px text-[10px] font-bold text-violet-700">AI</span>}
                    <span suppressHydrationWarning>{show.at(m.createdAt)}</span>
                  </div>
                  <div className={cn("whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed", m.isMe ? "rounded-br-md bg-brand text-white" : "rounded-bl-md border border-line bg-white text-ink")}>
                    {m.content}
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <div className="border-t border-line p-4 sm:p-5">
            {message && <p role="alert" className="mb-3 text-sm text-red-600">{message}</p>}
            {closed ? (
              <p className="flex items-center gap-2.5 rounded-xl bg-page px-4 py-3 text-sm text-muted">
                <Lock className="h-4 w-4 flex-shrink-0" aria-hidden />
                This ticket is closed.{isHr ? " Use Reopen to continue it." : " Raise a new request if you still need help."}
              </p>
            ) : (
              <form onSubmit={send}>
                <label htmlFor="reply" className="sr-only">Write a reply</label>
                <div className="rounded-2xl border border-line bg-white transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
                  <textarea
                    id="reply"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && text.trim()) e.currentTarget.form?.requestSubmit()
                    }}
                    rows={3}
                    maxLength={2000}
                    required
                    placeholder="Write a reply…"
                    className="block w-full resize-none rounded-t-2xl bg-transparent px-4 pt-3 text-sm text-ink placeholder:text-gray-400 focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-3 px-3 pb-3 pt-1">
                    <span className="text-[11px] text-muted"><span className="hidden sm:inline">Ctrl + Enter to send · </span><span className="tabular-nums">{text.length}/2000</span></span>
                    <button type="submit" disabled={pending || !text.trim()} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
                      <Send className="h-4 w-4" aria-hidden /> {pending ? "Sending…" : "Send reply"}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </section>

        {/* Details */}
        <aside className="space-y-4">
          <section aria-labelledby="ticket-details" className="rounded-2xl border border-line bg-white p-4 sm:p-5">
            <h2 id="ticket-details" className="text-sm font-semibold text-ink">Ticket details</h2>
            <dl className="mt-3 space-y-3 text-sm">
              <Row icon={Hash} label="Ticket">#{ticket.id.slice(-6).toUpperCase()}</Row>
              <Row icon={Tag} label="Category">{ticket.category}</Row>
              <Row icon={CalendarClock} label="Opened"><span suppressHydrationWarning>{show.at(ticket.createdAt)}</span></Row>
              <Row icon={UserRound} label="Handled by">{ticket.assignee ?? <span className="text-muted">Not picked up yet</span>}</Row>
            </dl>
          </section>

          <section aria-labelledby="ticket-road" className="rounded-2xl border border-line bg-white p-4 sm:p-5">
            <h2 id="ticket-road" className="text-sm font-semibold text-ink">Progress</h2>
            <ol className="relative mt-3 space-y-3">
              <span aria-hidden className="absolute bottom-3 left-3 top-3 w-0.5 bg-line" />
              {ROAD.map(([key, label], i) => {
                const done = i < step || (i === step && (key === "RESOLVED" || key === "CLOSED"))
                const now = i === step
                return (
                  <li key={key} className="relative flex items-center gap-3 text-sm" aria-current={now ? "step" : undefined}>
                    <span className={cn("relative z-10 flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-white", done ? "bg-emerald-500 text-white" : now ? "bg-brand text-white" : "bg-page text-muted")} aria-hidden>
                      {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : <CircleDot className="h-3.5 w-3.5" />}
                    </span>
                    <span className={cn(now ? "font-semibold text-ink" : done ? "text-ink" : "text-muted")}>
                      {label}
                      {now && ticket.status === "ON_HOLD" && <span className="ml-1.5 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-700">On hold</span>}
                    </span>
                  </li>
                )
              })}
            </ol>
          </section>

          {isHr && (
            <section aria-labelledby="ticket-actions" className="rounded-2xl border border-line bg-white p-4 sm:p-5">
              <h2 id="ticket-actions" className="text-sm font-semibold text-ink">Change status</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {ACTIONS.filter(([value]) => value !== ticket.status).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    disabled={pending}
                    onClick={() => changeStatus(value)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-[13px] font-semibold text-ink hover:border-brand hover:text-brand disabled:opacity-50"
                  >
                    <span className={cn("h-1.5 w-1.5 rounded-full", (STATUS[value] ?? STATUS.OPEN).dot)} aria-hidden />{label}
                  </button>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  )
}

function Row({ icon: Icon, label, children }: { icon: React.ComponentType<{ className?: string }>; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-page text-muted" aria-hidden><Icon className="h-4 w-4" /></span>
      <div className="min-w-0">
        <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</dt>
        <dd className="break-words font-medium text-ink">{children}</dd>
      </div>
    </div>
  )
}
