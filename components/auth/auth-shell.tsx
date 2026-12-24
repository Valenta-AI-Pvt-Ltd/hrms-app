import Link from "next/link"
import { ShieldCheck, Users, Sparkles, ArrowLeft, Check } from "lucide-react"

const POINTS = [
  { icon: Sparkles, title: "AI HR assistant", text: "Answers from your live company data" },
  { icon: Users, title: "Role-based access", text: "Admin, HR, manager and employee views" },
  { icon: ShieldCheck, title: "Separate workspace", text: "Each company's data is kept apart" },
]

const rise = "motion-safe:animate-rise"
const delay = (ms: number) => ({ animationDelay: `${ms}ms` })

export function BrandMark({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2 sm:gap-2.5 flex-shrink-0">
      <span className="h-9 w-9 sm:h-10 sm:w-10 rounded-lg bg-brand text-white flex items-center justify-center font-bold text-base sm:text-lg">
        V
      </span>
      <span className={`whitespace-nowrap font-semibold text-base sm:text-lg ${light ? "text-white" : "text-ink"}`}>
        Valenta HRMS
      </span>
    </Link>
  )
}

/** Navy brand tile on the left: same colour pairs and motion as the landing page. */
function BrandPanel() {
  const pct = 92
  return (
    <section className="relative hidden overflow-hidden rounded-3xl bg-ink text-white lg:m-3 lg:flex lg:w-[44%] xl:w-[40%] flex-col justify-between px-10 py-9 xl:px-12">
      {/* decorative rings in light steel */}
      <svg aria-hidden viewBox="0 0 200 200" className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 text-brand-light/15 motion-safe:animate-float">
        <circle cx="100" cy="100" r="60" fill="none" stroke="currentColor" strokeWidth="1" />
        <circle cx="100" cy="100" r="85" fill="none" stroke="currentColor" strokeWidth="1" />
      </svg>
      <svg aria-hidden viewBox="0 0 200 200" className="pointer-events-none absolute -bottom-28 -left-20 h-72 w-72 text-brand-light/10">
        <circle cx="100" cy="100" r="70" fill="none" stroke="currentColor" strokeWidth="1" />
      </svg>

      <div className={`relative ${rise}`}>
        <BrandMark light />
      </div>

      <div className="relative max-w-md">
        <h1 className={`text-[clamp(1.9rem,min(3vw,5.4vh),2.6rem)] font-bold leading-[1.12] tracking-tight ${rise}`} style={delay(120)}>
          Your whole workforce,{" "}
          <span className="relative inline-block whitespace-nowrap text-brand-light">
            in one place.
            <svg aria-hidden viewBox="0 0 200 12" preserveAspectRatio="none" className="absolute -bottom-1.5 left-0 h-3 w-full">
              <path d="M3 9 C 55 2, 140 2, 197 7" fill="none" strokeWidth="4" strokeLinecap="round" pathLength={1}
                strokeDasharray="1" className="stroke-brand motion-safe:animate-draw" style={delay(700)} />
            </svg>
          </span>
        </h1>
        <p className={`mt-4 text-base leading-relaxed text-brand-light ${rise}`} style={delay(220)}>
          People, leave, attendance and performance for every team.
        </p>

        {/* Mini bento: the two tile styles from the landing page */}
        <div className="mt-7 grid grid-cols-2 gap-3" aria-hidden>
          <div className={`flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3.5 ${rise}`} style={delay(340)}>
            <div className="relative h-12 w-12 flex-shrink-0">
              <svg viewBox="0 0 36 36" className="h-12 w-12 -rotate-90">
                <circle cx="18" cy="18" r="15.5" fill="none" strokeWidth="3.5" className="stroke-white/10" />
                <circle cx="18" cy="18" r="15.5" fill="none" strokeWidth="3.5" strokeLinecap="round" pathLength={100}
                  strokeDasharray="100" strokeDashoffset={100 - pct} className="stroke-brand-light motion-safe:animate-ring" style={delay(700)} />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-xs font-bold">{pct}%</span>
            </div>
            <span className="min-w-0">
              <span className="block text-sm font-semibold leading-tight">Checked in</span>
              <span className="block text-xs text-brand-light">46 of 50 today</span>
            </span>
          </div>
          <div className={`flex items-center gap-3 rounded-2xl bg-brand p-3.5 ${rise}`} style={delay(440)}>
            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-white text-brand motion-safe:animate-pop" style={delay(1100)}>
              <Check className="h-5 w-5" strokeWidth={2.5} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold leading-tight">Leave approved</span>
              <span className="block text-xs text-white/75">Rahul · 3 days</span>
            </span>
          </div>
        </div>

        {/* The three points need height; short screens keep the tiles only */}
        <ul className="mt-7 space-y-4 [@media(max-height:820px)]:hidden">
          {POINTS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className={`flex items-start gap-3.5 ${rise}`} style={delay(540 + i * 100)}>
              <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-white/10 text-brand-light">
                <Icon className="h-[18px] w-[18px]" aria-hidden />
              </span>
              <span>
                <span className="block text-[15px] font-semibold leading-tight">{title}</span>
                <span className="mt-0.5 block text-sm text-brand-light">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <p className="relative text-sm text-brand-light/70">© {new Date().getFullYear()} Valenta HRMS</p>
    </section>
  )
}

/** Frame for the sign-in and sign-up pages: one screen, navy brand tile left, form right on a white page. */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh bg-white lg:h-dvh lg:overflow-hidden">
      <BrandPanel />

      <section className="flex min-h-0 flex-1 flex-col">
        <div className={`flex h-16 [@media(max-height:760px)]:h-12 shrink-0 items-center justify-between px-5 sm:px-10 ${rise}`}>
          <div className="lg:hidden">
            <BrandMark />
          </div>
          <Link href="/" className="ml-auto inline-flex items-center gap-1.5 text-sm font-medium text-ink/65 transition-colors hover:text-brand">
            <ArrowLeft className="h-4 w-4" aria-hidden /> Back to home
          </Link>
        </div>
        {/* m-auto centres the form, and unlike items-center never pushes its top out of reach on a short window */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pb-4 sm:px-6">
          <div className={`m-auto w-full max-w-[400px] py-2 ${rise}`} style={delay(150)}>
            {children}
          </div>
        </div>
      </section>
    </div>
  )
}

/** Shared input styling so every auth field looks the same. Leaves room for a leading icon. */
export const inputClass =
  "h-11 [@media(max-height:760px)]:h-10 w-full px-3.5 rounded-xl border border-ink/15 bg-white text-[15px] text-ink placeholder:text-ink/40 transition-colors focus:outline-none focus:border-brand focus:ring-4 focus:ring-brand-light/30"

export const labelClass = "block mb-1.5 text-sm font-semibold text-ink"

export const primaryButtonClass =
  "w-full h-12 [@media(max-height:760px)]:h-11 rounded-xl bg-brand text-white text-base font-semibold shadow-[0_10px_24px_rgba(58,90,140,0.30)] transition hover:bg-brand-dark disabled:opacity-60 disabled:shadow-none"
