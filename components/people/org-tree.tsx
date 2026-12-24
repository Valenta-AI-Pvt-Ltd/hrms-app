"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, Maximize, Minimize, Minus, Plus, ScanSearch, Search, Users, X } from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"
import type { OrgNode } from "@/server/employees-people"
import { displayName } from "./person-card"
import { STATUS_DOT, STATUS_PILL } from "./org-status"

const MIN_ZOOM = 0.4
const MAX_ZOOM = 1.5
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z * 100) / 100))

// Short words for the pill on a card; the full status stays in the avatar tooltip
const SHORT: Record<string, string> = { office: "In office", wfh: "WFH", leave: "On leave", pending: "Not in yet", off: "Off today", exited: "Left" }

/** Every person in the tree, with who they report to. */
function flatten(nodes: OrgNode[], parent: string | null, out: Map<string, { node: OrgNode; parent: string | null }>) {
  for (const n of nodes) {
    out.set(n.id, { node: n, parent })
    flatten(n.children, n.id, out)
  }
  return out
}

/** The whole organisation as a tree, top people first. Open and close teams, zoom, and find a person. */
export function OrgTree({ tree, orgSlug }: { tree: OrgNode[]; orgSlug: string }) {
  const all = useMemo(() => flatten(tree, null, new Map()), [tree])
  // The top two levels start open
  const [open, setOpen] = useState<Set<string>>(() => new Set(tree.flatMap((r) => [r.id, ...r.children.map((c) => c.id)])))
  const [zoom, setZoom] = useState(1)
  const [query, setQuery] = useState("")
  const [full, setFull] = useState(false)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const box = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)

  // Start with the top of the tree in the middle, so a narrow screen shows the top person first
  const centre = () => {
    const el = canvas.current
    if (el) el.scrollTo({ left: (el.scrollWidth - el.clientWidth) / 2, top: 0, behavior: "smooth" })
  }
  useEffect(() => {
    const el = canvas.current
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
  }, [])

  // The tree is drawn at full size and scaled; its unscaled size sets how much room the scaled tree takes
  useEffect(() => {
    const el = inner.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.offsetWidth, h: el.offsetHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Shrink the whole tree to fit the visible area (never bigger than 100%)
  const fit = () => {
    const el = canvas.current
    if (!el || !size.w) return
    setZoom(clampZoom(Math.min(1, (el.clientWidth - 16) / size.w, (el.clientHeight - 16) / size.h)))
    requestAnimationFrame(centre)
  }

  // Full screen: the browser one where it works, otherwise the tree covers the whole window
  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === box.current)
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.fullscreenElement && setFull(false)
    document.addEventListener("fullscreenchange", onChange)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("fullscreenchange", onChange)
      document.removeEventListener("keydown", onKey)
    }
  }, [])
  const toggleFull = async () => {
    if (document.fullscreenElement) return void (await document.exitFullscreen())
    if (full) return setFull(false)
    try {
      if (!box.current?.requestFullscreen) throw new Error("no fullscreen")
      await box.current.requestFullscreen()
    } catch {
      setFull(true)
    }
    requestAnimationFrame(centre)
  }

  // Hand tool: press and drag anywhere on the canvas to move around. A drag never opens a card or a team.
  const pan = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null)
  const [grabbing, setGrabbing] = useState(false)
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.pointerType === "touch") return // touch already scrolls natively
    const el = canvas.current!
    pan.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, moved: false }
  }
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = pan.current
    if (!p) return
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    if (!p.moved && Math.abs(dx) + Math.abs(dy) < 5) return
    if (!p.moved) {
      p.moved = true
      setGrabbing(true)
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    canvas.current!.scrollTo({ left: p.left - dx, top: p.top - dy })
  }
  const endPan = () => {
    setGrabbing(false)
    // Keep "moved" until the click that follows the drag has been swallowed
    setTimeout(() => (pan.current = null), 0)
  }

  // Ctrl/⌘ + wheel or a trackpad pinch zooms the tree instead of the page
  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      setZoom((z) => clampZoom(z - e.deltaY * 0.002))
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [])

  const q = query.trim().toLowerCase()
  const matches = useMemo(() => {
    if (q.length < 2) return new Set<string>()
    return new Set(
      [...all.values()]
        .filter(({ node }) => [node.name, node.designation, node.department].some((v) => v.toLowerCase().includes(q)))
        .map(({ node }) => node.id)
    )
  }, [all, q])

  // While searching, the teams above each match open so it can be seen
  const shownOpen = useMemo(() => {
    if (matches.size === 0) return open
    const next = new Set(open)
    for (const id of matches) {
      let p = all.get(id)?.parent ?? null
      while (p) {
        next.add(p)
        p = all.get(p)?.parent ?? null
      }
    }
    return next
  }, [open, matches, all])

  const withTeams = [...all.values()].filter(({ node }) => node.children.length > 0).map(({ node }) => node.id)
  const allOpen = withTeams.every((id) => shownOpen.has(id))
  const toggle = (id: string) =>
    setOpen((o) => {
      const next = new Set(shownOpen.size > o.size ? shownOpen : o)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const tool = "flex h-9 w-9 items-center justify-center rounded-lg text-ink transition-colors hover:bg-brand-tint disabled:opacity-40 disabled:hover:bg-transparent"

  return (
    <section
      ref={box}
      aria-label="Organisation tree"
      className={cn("flex flex-col overflow-hidden bg-white", full ? "fixed inset-0 z-[70] h-full w-full" : "rounded-3xl border border-brand-light/40")}
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-3 sm:px-4">
        <label className="relative w-full min-w-0 sm:w-auto sm:max-w-xs sm:flex-1">
          <span className="sr-only">Find a person</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a person, role or department"
            className="h-10 w-full rounded-xl border border-line bg-white pl-9 pr-9 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:bg-page">
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
        </label>
        {q.length >= 2 && (
          <span className="text-xs font-medium text-muted" aria-live="polite">
            {matches.size === 0 ? "Nobody found" : `${matches.size} found`}
          </span>
        )}
        <span className="hidden flex-1 sm:block" />
        <button
          type="button"
          onClick={() => setOpen(allOpen ? new Set(tree.map((r) => r.id)) : new Set(withTeams))}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-sm font-semibold text-ink hover:border-brand-light hover:bg-brand-tint/40"
        >
          {allOpen ? <ChevronsDownUp className="h-4 w-4" aria-hidden /> : <ChevronsUpDown className="h-4 w-4" aria-hidden />}
          {allOpen ? "Collapse all" : "Expand all"}
        </button>
        <div className="flex items-center rounded-xl border border-line bg-white p-0.5" role="group" aria-label="Zoom">
          <button type="button" onClick={() => setZoom((z) => clampZoom(z - 0.1))} disabled={zoom <= MIN_ZOOM} aria-label="Zoom out" title="Zoom out" className={tool}><Minus className="h-4 w-4" aria-hidden /></button>
          <button type="button" onClick={() => { setZoom(1); requestAnimationFrame(centre) }} title="Back to 100%" aria-label={`Zoom ${Math.round(zoom * 100)}%, back to 100%`} className="h-9 w-14 rounded-lg text-center text-xs font-semibold tabular-nums text-muted hover:bg-brand-tint hover:text-ink">{Math.round(zoom * 100)}%</button>
          <button type="button" onClick={() => setZoom((z) => clampZoom(z + 0.1))} disabled={zoom >= MAX_ZOOM} aria-label="Zoom in" title="Zoom in" className={tool}><Plus className="h-4 w-4" aria-hidden /></button>
          <span className="mx-0.5 h-5 w-px bg-line" aria-hidden />
          <button type="button" onClick={fit} aria-label="Fit to screen" title="Fit to screen" className={tool}><ScanSearch className="h-4 w-4" aria-hidden /></button>
        </div>
        <button
          type="button"
          onClick={toggleFull}
          aria-pressed={full}
          title={full ? "Exit full screen (Esc)" : "Full screen"}
          className={cn("inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition-colors", full ? "bg-ink text-white hover:bg-ink/90" : "bg-brand text-white hover:bg-brand-dark")}
        >
          {full ? <Minimize className="h-4 w-4" aria-hidden /> : <Maximize className="h-4 w-4" aria-hidden />}
          <span className="hidden sm:inline">{full ? "Exit full screen" : "Full screen"}</span>
          <span className="sr-only sm:hidden">{full ? "Exit full screen" : "Full screen"}</span>
        </button>
      </div>

      <div
        ref={canvas}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        onClickCapture={(e) => {
          if (pan.current?.moved) {
            e.preventDefault()
            e.stopPropagation()
          }
        }}
        onDragStart={(e) => e.preventDefault()}
        className={cn(
          "select-none overflow-auto",
          grabbing ? "cursor-grabbing [&_*]:!cursor-grabbing" : "cursor-grab",
          "bg-[radial-gradient(circle,rgba(157,184,224,0.35)_1px,transparent_1px)] [background-size:18px_18px] [scrollbar-width:thin]",
          full ? "min-h-0 flex-1" : "max-h-[calc(100dvh-14rem)] min-h-[24rem]"
        )}
      >
        <div className="flex w-max min-w-full justify-center">
          {/* Takes the scaled size of the tree, so scrolling and centring follow the zoom */}
          <div className="relative" style={{ width: size.w ? size.w * zoom : undefined, height: size.h ? size.h * zoom : undefined }}>
            <div
              ref={inner}
              className="org-tree absolute left-0 top-0 w-max origin-top-left px-6 py-8 transition-transform duration-200 motion-reduce:transition-none"
              style={{ transform: `scale(${zoom})` }}
            >
              <ul>
                {tree.map((n) => (
                  <Branch key={n.id} node={n} level={0} open={shownOpen} matches={matches} searching={matches.size > 0} toggle={toggle} orgSlug={orgSlug} />
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

function Branch({ node: n, level, open, matches, searching, toggle, orgSlug }: { node: OrgNode; level: number; open: Set<string>; matches: Set<string>; searching: boolean; toggle: (id: string) => void; orgSlug: string }) {
  const isOpen = open.has(n.id) && n.children.length > 0
  const hit = matches.has(n.id)
  const top = level === 0
  return (
    <li>
      <div
        className={cn(
          "org-node relative w-60 rounded-2xl border bg-white text-left shadow-sm transition-all",
          top ? "border-ink shadow-ink/20" : "border-brand-light/60 shadow-ink/[0.04] hover:-translate-y-0.5 hover:border-brand-light hover:shadow-md",
          hit && "ring-2 ring-brand ring-offset-2",
          searching && !hit && "opacity-55"
        )}
      >
        <Link href={`/${orgSlug}/people/${n.id}`} className={cn("group flex items-center gap-3 rounded-t-2xl px-3.5 pb-2.5 pt-3.5", top && "bg-ink text-white", n.children.length === 0 && "rounded-b-2xl pb-3.5")}>
          <span className="relative flex-shrink-0" title={n.statusLabel}>
            <Avatar name={n.name} image={n.image} className={cn("h-11 w-11 text-sm", top && "ring-2 ring-white/20")} />
            <span className={cn("absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2", top ? "ring-ink" : "ring-white", STATUS_DOT[n.status] ?? "bg-gray-300")} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className={cn("block truncate text-sm font-semibold", top ? "text-white" : "text-ink group-hover:text-brand")}>{displayName(n.name)}</span>
            <span className={cn("block truncate text-xs", top ? "text-brand-light" : "text-muted")}>{n.designation}</span>
            <span className="mt-1 flex items-center gap-1">
              {n.department && (
                <span className={cn("truncate rounded-full px-1.5 py-px text-[10px] font-semibold", top ? "bg-white/10 text-white/80" : "bg-page text-muted")}>{n.department}</span>
              )}
              <span className={cn("inline-flex flex-shrink-0 items-center gap-1 rounded-full px-1.5 py-px text-[10px] font-semibold ring-1 ring-inset", STATUS_PILL[n.status] ?? STATUS_PILL.off)}>
                <span className={cn("h-1.5 w-1.5 rounded-full", STATUS_DOT[n.status] ?? "bg-gray-300")} aria-hidden />
                <span className="sr-only">{n.statusLabel}</span>
                <span aria-hidden>{SHORT[n.status] ?? n.statusLabel}</span>
              </span>
            </span>
          </span>
        </Link>
        {n.children.length > 0 && (
          <button
            type="button"
            onClick={() => toggle(n.id)}
            aria-expanded={isOpen}
            aria-label={`${isOpen ? "Hide" : "Show"} ${displayName(n.name)}'s team`}
            className={cn(
              "flex w-full items-center justify-center gap-1.5 rounded-b-2xl border-t py-1.5 text-xs font-semibold transition-colors",
              top ? "border-white/10 bg-ink text-white/80 hover:text-white" : "border-line text-brand hover:bg-brand-tint/50"
            )}
          >
            <Users className="h-3.5 w-3.5" aria-hidden />
            {n.direct} direct{n.size > n.direct && ` · ${n.size} total`}
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", isOpen && "rotate-180")} aria-hidden />
          </button>
        )}
      </div>
      {isOpen && (
        <ul>
          {n.children.map((c) => (
            <Branch key={c.id} node={c} level={level + 1} open={open} matches={matches} searching={searching} toggle={toggle} orgSlug={orgSlug} />
          ))}
        </ul>
      )}
    </li>
  )
}
