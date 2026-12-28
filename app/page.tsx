import Link from "next/link"
import { ArrowRight, Sparkles, Check, Bot } from "lucide-react"
import { BrandMark } from "@/components/auth/auth-shell"

/*
  One screen, no scrolling, white page. Three brand colours, combined per tile:
  navy (ink) tile with light-steel text, steel-blue (brand) tile with white text, white tiles with light-steel lines.
  Every animation is behind motion-safe:, so people who turn motion off get a still page.
*/

const SAMPLE_OUT = [
  { initials: "RK", name: "Rahul Kumar", note: "Annual leave · back 4 Dec" },
  { initials: "SN", name: "Sara Nair", note: "Sick leave · back tomorrow" },
  { initials: "AR", name: "Arjun Rao", note: "Business travel · back 2 Dec" },
]

const MODULES = [
  "People", "Leave", "Attendance", "Timesheets", "Compensation", "Performance", "Recruitment",
  "Onboarding", "Offboarding", "Help desk", "Documents", "Travel", "Learning", "IT assets", "Analytics",
]

const BARS = [38, 52, 44, 66, 58, 80, 94]

const rise = "motion-safe:animate-rise"
const delay = (ms: number) => ({ animationDelay: `${ms}ms` })

/** Navy tile: the assistant answers a question. Sample content, not real data. */
function ChatTile() {
  return (
    <div className="relative h-full overflow-hidden rounded-3xl bg-ink p-4 text-white sm:p-5">
      {/* decorative rings in light steel */}
      <svg aria-hidden viewBox="0 0 200 200" className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 text-brand-light/15 motion-safe:animate-float">
        <circle cx="100" cy="100" r="60" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="100" cy="100" r="85" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>

      <div className="relative flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-brand-light">
          <Sparkles className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold leading-tight">HR assistant</p>
          <p className="text-xs text-brand-light">Answers from your company data</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-light/30 px-2.5 py-1 text-[11px] font-medium text-brand-light">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full rounded-full bg-brand-light motion-safe:animate-ping" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-brand-light" />
          </span>
          Live
        </span>
      </div>

      <div className="relative mt-4 flex justify-end">
        <p className={`rounded-2xl rounded-tr-sm bg-brand px-4 py-2 text-sm ${rise}`} style={delay(500)}>
          Who is on leave today?
        </p>
      </div>

      <div className="relative mt-3 flex gap-3">
        <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-white/10 text-brand-light">
          <Bot className="h-4 w-4" />
        </span>
        <div className="relative flex-1">
          {/* typing dots, only when motion is allowed; they leave before the answer arrives */}
          <span className="absolute left-0 top-1 hidden items-center gap-1 rounded-2xl rounded-tl-sm bg-white/10 px-3 py-2.5 motion-safe:flex motion-safe:animate-typing" style={delay(900)}>
            {[0, 150, 300].map((d) => (
              <span key={d} className="h-1.5 w-1.5 rounded-full bg-brand-light motion-safe:animate-dot" style={delay(d)} />
            ))}
          </span>
          <div className={`rounded-2xl rounded-tl-sm border border-white/10 bg-white/5 px-4 py-3 ${rise}`} style={delay(2200)}>
            <p className="text-sm">3 people are out today:</p>
            <ul className="mt-2.5 space-y-2">
              {SAMPLE_OUT.map((p, i) => (
                <li key={p.name} className={`items-center gap-3 ${i === 2 ? "hidden sm:flex" : "flex"} ${rise}`} style={delay(2350 + i * 150)}>
                  <span className="flex h-8 w-8 items-center justify-center rounded-full border border-brand-light/40 text-[11px] font-bold text-brand-light">
                    {p.initials}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold leading-tight">{p.name}</span>
                    <span className="block text-xs text-brand-light">{p.note}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}

/** White tile: attendance ring that fills in. */
function AttendanceTile() {
  const pct = 92
  return (
    <div className="flex h-full flex-col justify-between gap-3 rounded-3xl border border-brand-light/60 bg-white p-4 transition duration-300 hover:-translate-y-1 hover:shadow-[0_16px_40px_rgba(10,39,53,0.10)]">
      <div className="relative h-14 w-14 flex-shrink-0">
        <svg viewBox="0 0 36 36" className="h-14 w-14 -rotate-90" aria-hidden>
          <circle cx="18" cy="18" r="15.5" fill="none" strokeWidth="3.5" className="stroke-brand-light/35" />
          <circle cx="18" cy="18" r="15.5" fill="none" strokeWidth="3.5" strokeLinecap="round" pathLength={100}
            strokeDasharray="100" strokeDashoffset={100 - pct} className="stroke-brand motion-safe:animate-ring" style={delay(700)} />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-sm font-bold">{pct}%</span>
      </div>
      <div className="min-w-0">
        <p className="text-sm font-semibold leading-tight">Checked in</p>
        <p className="mt-0.5 text-xs text-ink/60">46 of 50 people today</p>
      </div>
    </div>
  )
}

/** Steel-blue tile: an approval lands. */
function ApprovalTile() {
  return (
    <div className="flex h-full flex-col justify-between rounded-3xl bg-brand p-4 text-white transition duration-300 hover:-translate-y-1 hover:shadow-[0_16px_40px_rgba(58,90,140,0.35)]">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-brand motion-safe:animate-pop" style={delay(1300)}>
        <Check className="h-5 w-5" strokeWidth={2.5} />
      </span>
      <div className="mt-3">
        <p className="text-sm font-semibold leading-tight">Leave approved</p>
        <p className="mt-0.5 text-xs text-white/75">Rahul Kumar · 3 days</p>
      </div>
    </div>
  )
}

/** White tile: hiring bars grow in. */
function HiringTile() {
  return (
    <div className="flex h-full items-end justify-between gap-6 rounded-3xl border border-brand-light/60 bg-white px-5 py-4 transition duration-300 hover:-translate-y-1 hover:shadow-[0_16px_40px_rgba(10,39,53,0.10)]">
      <div>
        <p className="text-xs font-medium text-ink/60">Hiring pipeline</p>
        <p className="mt-1 text-2xl font-bold leading-none">12 <span className="text-sm font-semibold text-ink/60">open roles</span></p>
        <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand">
          <ArrowRight className="h-3 w-3 -rotate-45" /> 4 offers this week
        </p>
      </div>
      <div className="flex h-16 items-end gap-1.5" aria-hidden>
        {BARS.map((h, i) => (
          <span key={i} className={`w-3 origin-bottom rounded-full motion-safe:animate-grow ${i === BARS.length - 1 ? "bg-ink" : i >= 4 ? "bg-brand" : "bg-brand-light/70"}`}
            style={{ height: `${h}%`, ...delay(900 + i * 90) }} />
        ))}
      </div>
    </div>
  )
}

export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-white text-ink sm:h-dvh sm:overflow-hidden">
      <header className={`shrink-0 border-b border-brand-light/40 ${rise}`}>
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:px-6">
          <BrandMark />
          <nav className="ml-auto flex items-center gap-1 sm:gap-2">
            <Link href="/login" className="inline-flex h-10 items-center whitespace-nowrap rounded-lg px-3 text-sm font-semibold text-ink transition-colors hover:text-brand sm:px-4">
              Sign in
            </Link>
            <Link href="/signup" className="inline-flex h-10 items-center whitespace-nowrap rounded-lg bg-ink px-3 text-sm font-semibold text-white transition-colors hover:bg-brand sm:px-4">
              <span className="sm:hidden">Free trial</span>
              <span className="hidden sm:inline">Start free trial</span>
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto grid min-h-0 w-full max-w-6xl flex-1 content-center items-center gap-6 px-5 sm:gap-8 py-5 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] xl:gap-14">
        {/* Text */}
        <div className="mx-auto max-w-xl text-center lg:mx-0 lg:text-left">
          <span className={`inline-flex items-center gap-2 rounded-full border border-brand-light px-3 py-1.5 text-[13px] font-medium text-brand ${rise}`} style={delay(100)}>
            <Sparkles className="h-4 w-4" aria-hidden />
            AI-powered HR for growing companies
          </span>

          <h1 className={`mt-5 text-[clamp(2rem,min(4.4vw,7vh),3.6rem)] font-bold leading-[1.08] tracking-tight ${rise}`} style={delay(200)}>
            Your entire HR workflow,{" "}
            <span className="relative inline-block whitespace-nowrap text-brand">
              handled by AI.
              <svg aria-hidden viewBox="0 0 200 12" preserveAspectRatio="none" className="absolute -bottom-1.5 left-0 h-3 w-full">
                <path d="M3 9 C 55 2, 140 2, 197 7" fill="none" strokeWidth="4" strokeLinecap="round" pathLength={1}
                  strokeDasharray="1" className="stroke-brand-light motion-safe:animate-draw" style={delay(800)} />
              </svg>
            </span>
          </h1>

          <p className={`mt-5 text-base leading-relaxed text-ink/70 sm:text-lg ${rise}`} style={delay(320)}>
            People, leave, attendance and performance in one simple workspace. Just ask, and get answers in seconds.
          </p>

          <div className={`mt-7 flex justify-center gap-3 lg:justify-start ${rise}`} style={delay(440)}>
            <Link href="/signup" className="group inline-flex h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-brand px-4 text-[15px] font-semibold text-white shadow-[0_10px_24px_rgba(58,90,140,0.30)] transition hover:bg-brand-dark sm:flex-none sm:px-6 sm:text-base">
              Start free trial
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden />
            </Link>
            <Link href="/login" className="inline-flex h-12 flex-1 items-center justify-center whitespace-nowrap rounded-xl border border-ink/15 px-4 text-[15px] font-semibold text-ink transition hover:border-brand hover:text-brand sm:flex-none sm:px-6 sm:text-base">
              Sign in
            </Link>
          </div>

          <ul className={`mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-ink/65 lg:justify-start ${rise}`} style={delay(560)}>
            {["14-day free trial", "No credit card required"].map((t) => (
              <li key={t} className="inline-flex items-center gap-1.5">
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-brand text-white">
                  <Check className="h-2.5 w-2.5" strokeWidth={3} aria-hidden />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </div>

        {/* Bento of product tiles. Phones show the chat only, and only when tall enough. */}
        <div aria-hidden className="mx-auto hidden w-full max-w-md grid-cols-6 gap-3 [@media(min-height:760px)]:grid sm:max-w-xl md:grid lg:max-w-none [@media(max-height:560px)]:hidden">
          <div className={`col-span-6 sm:col-span-4 sm:row-span-2 ${rise}`} style={delay(350)}>
            <ChatTile />
          </div>
          <div className={`col-span-2 hidden sm:block ${rise}`} style={delay(500)}>
            <AttendanceTile />
          </div>
          <div className={`col-span-2 hidden sm:block ${rise}`} style={delay(650)}>
            <ApprovalTile />
          </div>
          <div className={`col-span-6 hidden lg:block [@media(max-height:700px)]:hidden ${rise}`} style={delay(800)}>
            <HiringTile />
          </div>
        </div>
      </main>

      {/* Modules strip: scrolls sideways, pauses on hover */}
      <div className={`shrink-0 border-t border-brand-light/40 ${rise}`} style={delay(700)}>
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-3.5 sm:px-6">
          <p className="hidden shrink-0 text-xs font-semibold uppercase tracking-[0.14em] text-brand md:block">One workspace</p>
          <div className="relative flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
            <ul className="flex w-max gap-8 motion-safe:animate-marquee hover:[animation-play-state:paused]">
              {[...MODULES, ...MODULES].map((m, i) => (
                <li key={i} aria-hidden={i >= MODULES.length} className="inline-flex items-center gap-2 whitespace-nowrap text-sm font-medium text-ink/70">
                  <span className="h-1.5 w-1.5 rounded-full bg-brand-light" />
                  {m}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}
