"use client"

import { useState, type FormEvent } from "react"
import Link from "next/link"
import { MessageSquare, ThumbsUp, Trash2 } from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { cn } from "@/lib/utils"
import { commentOnPost, deleteFromFeed, likePost, postToFeed } from "@/server/actions/feeds"
import type { FeedRow } from "@/server/feeds"

const card = "rounded-xl border border-line bg-white"
const area = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-ink placeholder:text-gray-500"
const primary = "h-9 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
const quiet = "inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted hover:bg-page hover:text-ink disabled:opacity-60"

/** The company feed: write, like and comment. department: the person's own, if they have one. */
export function Feeds({ orgSlug, posts, olderHref, department }: { orgSlug: string; posts: FeedRow[]; olderHref: string | null; department: string | null }) {
  const [text, setText] = useState("")
  const [only, setOnly] = useState(false)
  const { pending, message, run } = useRun()
  const send = (e: FormEvent) => {
    e.preventDefault()
    run(() => postToFeed(orgSlug, text, only), () => setText(""))
  }
  return (
    <div className="space-y-4">
      <form onSubmit={send} aria-label="New post" className={cn(card, "space-y-3 p-4 sm:p-5")}>
        <textarea aria-label="Your post" rows={3} maxLength={2000} required value={text} onChange={(e) => setText(e.target.value)} placeholder="Share something with your colleagues" className={area} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="text-sm text-muted">
            For{" "}
            <select value={only ? "department" : "all"} onChange={(e) => setOnly(e.target.value === "department")} className="ml-1 h-9 rounded-lg border border-gray-300 bg-white px-2 text-sm text-ink">
              <option value="all">Everyone</option>
              {department && <option value="department">{department}</option>}
            </select>
          </label>
          <button type="submit" disabled={pending || !text.trim()} className={primary}>{pending ? "Posting…" : "Post"}</button>
        </div>
        <RunMessage message={message} />
      </form>

      {posts.length === 0 && <p className={cn(card, "p-6 text-center text-sm text-muted")}>No posts yet. Write the first one.</p>}
      {posts.map((p) => <Post key={p.id} orgSlug={orgSlug} post={p} />)}
      {olderHref && (
        <Link href={olderHref} scroll={false} className="flex h-10 items-center justify-center rounded-lg border border-line bg-white text-sm font-semibold text-brand hover:bg-page">Show older posts</Link>
      )}
    </div>
  )
}

function Post({ orgSlug, post: p }: { orgSlug: string; post: FeedRow }) {
  const [open, setOpen] = useState(p.comments.length > 0 && p.comments.length <= 3)
  const [text, setText] = useState("")
  const { pending, message, run } = useRun()
  const n = p.comments.length
  const comment = (e: FormEvent) => {
    e.preventDefault()
    run(() => commentOnPost(orgSlug, p.id, text), () => setText(""))
  }
  return (
    <article aria-label={`Post by ${p.author.name}`} className={cn(card, "p-4 sm:p-5")}>
      <header className="flex items-start gap-3">
        <Avatar name={p.author.name} image={p.author.image} className="h-10 w-10 text-xs" />
        <div className="min-w-0 flex-1">
          <Link href={`/${orgSlug}/people/${p.author.id}`} className="text-sm font-semibold text-ink hover:text-brand">{p.author.name}</Link>
          <p className="text-xs text-muted">{p.at} · {p.department ?? "Everyone"}</p>
        </div>
        {p.canDelete && <Delete label={`Delete post by ${p.author.name}`} pending={pending} onDelete={() => run(() => deleteFromFeed(orgSlug, "post", p.id))} />}
      </header>
      <p className="mt-3 whitespace-pre-line break-words text-[15px] leading-relaxed text-ink">{p.text}</p>

      <div className="mt-3 flex gap-2 border-t border-line pt-2">
        <button type="button" aria-pressed={p.liked} disabled={pending} onClick={() => run(() => likePost(orgSlug, p.id, !p.liked))} className={cn(quiet, p.liked && "text-brand")}>
          <ThumbsUp className={cn("h-4 w-4", p.liked && "fill-current")} aria-hidden /> Like{p.likes > 0 && ` (${p.likes})`}
        </button>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={quiet}>
          <MessageSquare className="h-4 w-4" aria-hidden /> Comment{n > 0 && ` (${n})`}
        </button>
      </div>
      <RunMessage message={message} onlyErrors />

      {open && (
        <div className="mt-2 space-y-3">
          <ul className="space-y-2">
            {p.comments.map((c) => (
              <li key={c.id} className="flex items-start gap-2.5 rounded-lg bg-page px-3 py-2">
                <Avatar name={c.author.name} image={c.author.image} className="h-7 w-7 bg-white text-[10px]" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted"><span className="font-semibold text-ink">{c.author.name}</span> · {c.at}</p>
                  <p className="whitespace-pre-line break-words text-sm text-ink">{c.text}</p>
                </div>
                {c.canDelete && <Delete label={`Delete comment by ${c.author.name}`} pending={pending} onDelete={() => run(() => deleteFromFeed(orgSlug, "comment", c.id))} />}
              </li>
            ))}
          </ul>
          <form onSubmit={comment} className="flex gap-2">
            <input aria-label="Your comment" maxLength={1000} required value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a comment" className={cn(area, "h-9")} />
            <button type="submit" disabled={pending || !text.trim()} className={primary}>Send</button>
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
      <button type="button" aria-label={label} title="Delete" onClick={() => setAsk(true)} className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-700">
        <Trash2 className="h-4 w-4" aria-hidden />
      </button>
    )
  return (
    <span role="group" aria-label={label} className="flex flex-shrink-0 gap-1.5">
      <button type="button" autoFocus disabled={pending} onClick={() => setAsk(false)} className="h-8 rounded-lg border border-gray-300 bg-white px-2.5 text-sm font-semibold text-ink">Keep</button>
      <button type="button" disabled={pending} onClick={onDelete} className="h-8 rounded-lg bg-red-600 px-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">Delete</button>
    </span>
  )
}
