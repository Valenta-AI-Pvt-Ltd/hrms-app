import { cn } from "@/lib/utils"
import type { ProjectNote } from "@/server/projects"

const BADGE: Partial<Record<ProjectNote["state"], { label: string; cls: string }>> = {
  waiting: { label: "Project not approved yet", cls: "bg-amber-100 text-amber-900" },
  rejected: { label: "Project not approved", cls: "bg-red-50 text-red-700" },
}

/** Under a project name: a mark when the project is not approved, and who added and approved it. */
export function ProjectNoteLine({ note }: { note: ProjectNote | null }) {
  if (!note) return null
  const badge = BADGE[note.state]
  return (
    <>
      {badge && <span className={cn("mt-1 inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold", badge.cls)}>{badge.label}</span>}
      {note.text && <span className="mt-0.5 block text-[11px] leading-snug text-muted">{note.text}</span>}
    </>
  )
}
