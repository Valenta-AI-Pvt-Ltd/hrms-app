import type { LucideIcon } from "lucide-react"

/** Title block at the top of each settings page. */
export function SettingsHeader({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon
  title: string
  description: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3.5">
        <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border border-line bg-white text-brand shadow-sm" aria-hidden>
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-xl font-bold leading-tight text-ink">{title}</h2>
          <div className="mt-1 max-w-3xl text-sm text-muted">{description}</div>
        </div>
      </div>
      {children}
    </div>
  )
}
