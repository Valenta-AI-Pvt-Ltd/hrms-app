"use client"

import { useState, type FormEvent } from "react"
import Link from "next/link"
import { Globe2, MessageSquare, Newspaper, PenLine, SendHorizontal, ThumbsUp, Trash2, Users } from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { cn } from "@/lib/utils"
import { commentOnPost, deleteFromFeed, likePost, postToFeed } from "@/server/actions/feeds"
import type { FeedRow } from "@/server/feeds"

const card = "rounded-2xl border border-brand-light/40 bg-white transition-shadow hover:shadow-[0_12px_32px_rgba(10,39,53,0.06)]"
const primary =
  "inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-semibold text-white transition hover:bg-ink active:scale-[0.97] disabled:opacity-50 disabled:hover:bg-brand"
/** Small icon buttons under a post: no background, only the colour changes */
const action = "group inline-flex h-8 items-center gap-1.5 text-sm font-medium text-ink/55 transition-colors hover:text-brand disabled:opacity-60"
/** Each post rises in a little after the one above it */
const stagger = (i: number) => ({ animationDelay: `${Math.min(i, 8) * 60}ms` })

/** The company feed: write, like and comment. department: the person's own, if they have one. */
export function Feeds({ orgSlug, posts, olderHref, department }: { orgSlug: string; posts: FeedRow[]; olderHref: string | null; department: string | null }) {
  const [text, setText] = useState("")
  const [only, setOnly] = useState(false)
  const { pending, message, run } = useRun()
  const send = (e: FormEvent) => {
    e.preventDefault()
    run(() => postToFeed(orgSlug, text, only), () => setText(""))
  }
  const audiences = [
    { id: "all", label: "Everyone", icon: Globe2 },
    ...(department ? [{ id: "department", label: department, icon: Users }] : []),
  ]
  return (
    <div className="space-y-4">
      <form onSubmit={send} aria-label="New post" className={cn(card, "p-4 motion-safe:animate-rise sm:p-5")}>
        <div className="flex gap-3">
          <span className="hidden h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand sm:flex" aria-hidden>
            <PenLine className="h-5 w-5" />
          </span>
          <textarea
            aria-label="Your post"
            rows={text ? 4 : 2}
            maxLength={2000}
            required
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Share an update, a win or a question with your colleagues…"
            className="min-h-[3.5rem] w-full resize-none rounded-xl border border-transparent bg-page px-4 py-3 text-[15px] text-ink transition-all placeholder:text-ink/45 focus:border-brand-light focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-light/25"
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 sm:pl-14">
          <div role="radiogroup" aria-label="Who can see this" className="inline-flex gap-1 rounded-xl bg-page p-1">
            {audiences.map(({ id, label, icon: Icon }) => {
              const on = (id === "department") === only
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setOnly(id === "department")}
                  className={cn(
                    "inline-flex h-8 max-w-[12rem] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition",
                    on ? "bg-white text-ink shadow-[0_1px_3px_rgba(10,39,53,0.12)]" : "text-ink/55 hover:text-ink"
                  )}
                >
                  <Icon className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />
                  <span className="truncate">{label}</span>
                </button>
              )
            })}
          </div>
          <div className="flex items-center gap-3">
            {text.length > 0 && <span className={cn("text-xs tabular-nums", text.length > 1800 ? "text-red-600" : "text-muted")}>{text.length}/2000</span>}
            <button type="submit" disabled={pending || !text.trim()} className={primary}>
              {pending ? "Posting…" : "Post"} <SendHorizontal className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>
        <RunMessage message={message} />
      </form>

      {posts.length === 0 && (
        <div className={cn(card, "flex flex-col items-center px-6 py-12 text-center motion-safe:animate-rise")}>
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-tint text-brand motion-safe:animate-float" aria-hidden>
            <Newspaper className="h-7 w-7" />
          </span>
          <p className="mt-4 text-[15px] font-semibold text-ink">No posts yet</p>
          <p className="mt-1 text-sm text-muted">Be the first to share something with the team.</p>
        </div>
      )}
      {posts.map((p, i) => <Post key={p.id} orgSlug={orgSlug} post={p} index={i} />)}
      {olderHref && (
        <Link href={olderHref} scroll={false} className="flex h-11 items-center justify-center rounded-2xl border border-brand-light/40 bg-white text-sm font-semibold text-brand transition-colors hover:bg-brand-tint/60">
          Show older posts
        </Link>
      )}
    </div>
  )
}

function Post({ orgSlug, post: p, index }: { orgSlug: string; post: FeedRow; index: number }) {
  const [open, setOpen] = useState(p.comments.length > 0 && p.comments.length <= 3)
  const [text, setText] = useState("")
  const { pending, message, run } = useRun()
  const n = p.comments.length
  const comment = (e: FormEvent) => {
    e.preventDefault()
    run(() => commentOnPost(orgSlug, p.id, text), () => setText(""))
  }
  const Scope = p.department ? Users : Globe2
  return (
    <article aria-label={`Post by ${p.author.name}`} className={cn(card, "p-4 motion-safe:animate-rise sm:p-5")} style={stagger(index)}>
      <header className="flex items-start gap-3">
        <Avatar name={p.author.name} image={p.author.image} className="h-11 w-11 text-xs" />
        <div className="min-w-0 flex-1">
          <Link href={`/${orgSlug}/people/${p.author.id}`} className="text-[15px] font-semibold text-ink hover:text-brand">{p.author.name}</Link>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <span>{p.at}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-page px-2 py-0.5 font-medium text-ink/70">
              <Scope className="h-3 w-3" aria-hidden /> {p.department ?? "Everyone"}
            </span>
          </p>
        </div>
        {p.canDelete && <Delete label={`Delete post by ${p.author.name}`} pending={pending} onDelete={() => run(() => deleteFromFeed(orgSlug, "post", p.id))} />}
      </header>

      <p className="mt-3 whitespace-pre-line break-words text-[15px] leading-relaxed text-ink">{p.text}</p>

      <div className="mt-3 flex items-center gap-5">
        <button
          type="button"
          aria-pressed={p.liked}
          aria-label={p.liked ? "Unlike" : "Like"}
          disabled={pending}
          onClick={() => run(() => likePost(orgSlug, p.id, !p.liked))}
          className={cn(action, p.liked && "text-brand")}
        >
          {/* key changes when liked, so the icon pops once */}
          <ThumbsUp
            key={String(p.liked)}
            className={cn("h-[18px] w-[18px] transition-transform group-hover:-rotate-12 group-active:scale-75", p.liked && "fill-current motion-safe:animate-pop")}
            aria-hidden
          />
          {p.likes > 0 && <span className="tabular-nums">{p.likes}</span>}
        </button>
        <button type="button" aria-expanded={open} aria-label="Comments" onClick={() => setOpen(!open)} className={cn(action, open && "text-brand")}>
          <MessageSquare className="h-[18px] w-[18px] transition-transform group-active:scale-75" aria-hidden />
          {n > 0 && <span className="tabular-nums">{n}</span>}
        </button>
      </div>
      <RunMessage message={message} onlyErrors />

      {open && (
        <div className="mt-3 space-y-3 border-t border-line pt-3 motion-safe:animate-rise">
          {n > 0 && (
            <ul className="space-y-3">
              {p.comments.map((c) => (
                <li key={c.id} className="group/c flex items-start gap-2.5">
                  <Avatar name={c.author.name} image={c.author.image} className="h-7 w-7 text-[10px]" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted">
                      <span className="text-sm font-semibold text-ink">{c.author.name}</span> · {c.at}
                    </p>
                    <p className="whitespace-pre-line break-words text-sm text-ink">{c.text}</p>
                  </div>
                  {c.canDelete && <Delete label={`Delete comment by ${c.author.name}`} pending={pending} onDelete={() => run(() => deleteFromFeed(orgSlug, "comment", c.id))} />}
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={comment} className="relative">
            <input
              aria-label="Your comment"
              maxLength={1000}
              required
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write a comment…"
              className="h-11 w-full rounded-xl border border-line bg-white pl-4 pr-12 text-sm text-ink transition placeholder:text-ink/40 focus:border-brand-light focus:outline-none focus:ring-4 focus:ring-brand-light/25"
            />
            <button
              type="submit"
              aria-label="Send comment"
              disabled={pending || !text.trim()}
              className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-brand transition hover:text-ink active:scale-90 disabled:text-ink/25"
            >
              <SendHorizontal className="h-[18px] w-[18px]" aria-hidden />
            </button>
          </form>
        </div>
      )}
    </article>
  )
}

/** Asks once before deleting. */
export function Delete({ label, pending, onDelete }: { label: string; pending: boolean; onDelete: () => void }) {
  const [ask, setAsk] = useState(false)
  if (!ask)
    return (
      <button type="button" aria-label={label} title="Delete" onClick={() => setAsk(true)} className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-ink/40 transition-colors hover:bg-red-50 hover:text-red-600">
        <Trash2 className="h-4 w-4" aria-hidden />
      </button>
    )
  return (
    <span role="group" aria-label={label} className="flex flex-shrink-0 gap-1.5">
      <button type="button" autoFocus disabled={pending} onClick={() => setAsk(false)} className="h-8 rounded-lg border border-line bg-white px-2.5 text-sm font-semibold text-ink">Keep</button>
      <button type="button" disabled={pending} onClick={onDelete} className="h-8 rounded-lg bg-red-600 px-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">Delete</button>
    </span>
  )
}
