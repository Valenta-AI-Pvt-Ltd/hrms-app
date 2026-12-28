import Link from "next/link"
import { ArrowLeft, Sparkles } from "lucide-react"

/** The page of a module that is not built yet. */
export function ComingSoon({ orgSlug, title, about, group, icon: Icon }: { orgSlug: string; title: string; about: string; group: string; icon: React.ComponentType<{ className?: string }> }) {
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden>
          <Icon className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm text-muted">{group}</p>
          <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">{title}</h1>
        </div>
      </div>

      <section className="relative overflow-hidden rounded-2xl border border-line bg-white px-6 py-14 text-center sm:py-16">
        <span className="pointer-events-none absolute -left-16 -top-16 h-48 w-48 rounded-full bg-brand-tint/60" aria-hidden />
        <span className="pointer-events-none absolute -bottom-20 -right-10 h-56 w-56 rounded-full bg-page" aria-hidden />
        <div className="relative">
          <span className="relative mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-ink to-brand text-white shadow-lg shadow-brand/20 motion-safe:animate-pop" aria-hidden>
            <Icon className="h-9 w-9" />
            <span className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full bg-amber-400 text-ink ring-4 ring-white">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
          </span>
          <span className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden /> Coming soon
          </span>
          <h2 className="mt-3 text-lg font-semibold text-ink sm:text-xl">{title} is on its way</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-muted">{about} This module is being built. Check back soon.</p>
          <Link href={`/${orgSlug}`} className="mt-6 inline-flex h-10 items-center gap-2 rounded-full border border-line bg-white px-5 text-sm font-semibold text-ink hover:border-brand-light hover:text-brand">
            <ArrowLeft className="h-4 w-4" aria-hidden /> Back to home
          </Link>
        </div>
      </section>
    </div>
  )
}
