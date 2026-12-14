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
    <div className="flex flex-col gap-4 rounded-xl border border-line bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-4">
        <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden>
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold leading-tight text-ink">{title}</h2>
          <p className="mt-1 max-w-3xl text-sm text-muted">{description}</p>
        </div>
      </div>
      {children}
    </div>
  )
}
