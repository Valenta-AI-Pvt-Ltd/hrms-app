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
    <div className="relative flex flex-col gap-4 overflow-hidden rounded-2xl bg-gradient-to-br from-ink via-[#123446] to-brand p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <span aria-hidden className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-white/5" />
      <div className="relative flex items-start gap-4">
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/15" aria-hidden>
          <Icon className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold leading-tight sm:text-xl">{title}</h2>
          <p className="mt-1 max-w-3xl text-sm text-brand-light">{description}</p>
        </div>
      </div>
      {children}
    </div>
  )
}
