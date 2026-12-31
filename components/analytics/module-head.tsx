import Link from "next/link"
import { RoleBadge } from "@/components/analytics/role-badge"
import { cn } from "@/lib/utils"

/* The head of Analytics, Forecasting and My analytics: the module name, whose data it is, its buttons and its tabs. */

export const headBtn = "inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-[10px] border border-gray-300 bg-white px-3.5 text-sm font-semibold text-ink hover:border-brand hover:text-brand disabled:opacity-60 [&>svg]:h-4 [&>svg]:w-4"
export const headMain = "inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-[10px] bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60 [&>svg]:h-4 [&>svg]:w-4"

export type HeadTab = { href: string; label: string; on: boolean; off?: string } // off: why it cannot be opened yet

export function ModuleHead({ title, role, scope, actions, tabs, label }: { title: string; role?: string; scope: string; actions?: React.ReactNode; tabs?: HeadTab[]; label: string }) {
  return (
    <header className="-mx-4 -mt-5 border-b border-line bg-white px-4 pt-5 sm:-mx-6 sm:px-6 sm:pt-7 lg:-mx-8 lg:-mt-6 lg:px-8 print:mx-0 print:mt-0 print:border-0 print:px-0">
      <div className="flex flex-wrap items-start justify-between gap-3.5 pb-4">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-ink sm:text-[30px]">{title}</h1>
            {role && <RoleBadge role={role} />}
          </div>
          <p className="text-sm text-muted">{scope}</p>
        </div>
        {actions && <div className="flex flex-wrap gap-2 print:hidden">{actions}</div>}
      </div>
      {tabs && tabs.length > 0 && (
        <nav aria-label={label} className="print:hidden">
          <ul className="flex flex-wrap gap-x-5">
            {tabs.map((t) => (
              <li key={t.href}>
                {t.off ? (
                  <span aria-disabled="true" title={t.off} className="-mb-px inline-flex min-h-11 cursor-not-allowed select-none items-center gap-1.5 border-b-[3px] border-transparent px-0.5 text-sm font-medium text-gray-400">{t.label}<span className="rounded-full bg-gray-100 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-gray-500">Soon</span><span className="sr-only">. {t.off}</span></span>
                ) : <Link href={t.href} aria-current={t.on ? "page" : undefined} className={cn("-mb-px inline-flex min-h-11 items-center border-b-[3px] px-0.5 text-sm", t.on ? "border-brand font-bold text-ink" : "border-transparent font-medium text-muted hover:text-ink")}>{t.label}</Link>}
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  )
}
