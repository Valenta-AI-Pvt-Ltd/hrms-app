"use client"

import { useState, useTransition } from "react"
import { signIn } from "next-auth/react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, Building2, ChevronRight, Mail, Lock } from "lucide-react"
import { findWorkspaces, type WorkspaceMatch } from "@/server/actions/login"
import { AuthShell, primaryButtonClass } from "@/components/auth/auth-shell"
import { IconField, PasswordField } from "@/components/auth/fields"

export default function LoginPage() {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [locked, setLocked] = useState<number | null>(null)
  const [form, setForm] = useState({ email: "", password: "" })
  const [choices, setChoices] = useState<WorkspaceMatch[] | null>(null)

  async function enter(slug: string, email: string) {
    const result = await signIn("credentials", {
      email,
      password: form.password,
      orgSlug: slug,
      redirect: false,
    })
    if (result?.error) {
      setError("Invalid email or password")
      setChoices(null)
      return
    }
    router.push(`/${slug}`)
  }

  function handleSignIn(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLocked(null)
    startTransition(async () => {
      const { matches, locked } = await findWorkspaces(form.email, form.password)
      if (locked) {
        setLocked(locked)
      } else if (matches.length === 0) {
        setError("Invalid email or password")
      } else if (matches.length === 1) {
        await enter(matches[0].slug, matches[0].email)
      } else {
        setChoices(matches)
      }
    })
  }

  return (
    <AuthShell>
      <div className="mb-6 [@media(max-height:760px)]:mb-4">
        <h2 className="text-[28px] [@media(max-height:760px)]:text-2xl font-bold leading-tight tracking-tight text-ink">
          {choices ? "Choose your workspace" : "Welcome back"}
        </h2>
        <p className="text-[15px] text-ink/65 mt-1.5">
          {choices
            ? "Your email belongs to more than one company. Pick one to open."
            : "Sign in with your work email to open your company workspace."}
        </p>
      </div>

      {error && (
        <div role="alert" className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
          {error}
        </div>
      )}
      {locked && (
        <div role="alert" className="mb-5 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <Lock className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />
          <p><b className="font-semibold">Too many wrong tries.</b> For your safety, signing in is paused for {locked} {locked === 1 ? "minute" : "minutes"}. Forgot your password? <Link href="/forgot-password" className="font-semibold underline underline-offset-2">Reset it</Link> to sign in at once.</p>
        </div>
      )}

      {!choices && (
        <form onSubmit={handleSignIn} className="space-y-4 [@media(max-height:760px)]:space-y-3">
          <IconField
            id="email"
            label="Work email"
            icon={Mail}
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
            required
            placeholder="you@company.com"
          />
          <PasswordField
            id="password"
            label="Password"
            icon={Lock}
            autoComplete="current-password"
            value={form.password}
            onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
            required
            placeholder="Enter your password"
            labelAction={
              <Link
                href="/forgot-password"
                className="text-sm font-semibold text-brand hover:text-brand-dark"
              >
                Forgot password?
              </Link>
            }
          />
          <button type="submit" disabled={isPending} className={`${primaryButtonClass} !mt-6 [@media(max-height:760px)]:!mt-4`}>
            {isPending ? "Signing in…" : "Sign in"}
          </button>
          <p className="text-center text-sm text-muted pt-1">
            New company?{" "}
            <Link href="/signup" className="font-semibold text-brand hover:text-brand-dark">
              Create a workspace
            </Link>
          </p>
        </form>
      )}

      {choices && (
        <div className="space-y-3">
          {choices.map((c) => (
            <button
              key={c.slug}
              disabled={isPending}
              onClick={() => {
                setError(null)
                startTransition(async () => { await enter(c.slug, c.email) })
              }}
              className="w-full flex items-center gap-3 rounded-xl border border-gray-300 bg-white px-4 py-3.5 text-left hover:border-brand hover:bg-brand-tint transition-colors disabled:opacity-60"
            >
              <span className="h-10 w-10 rounded-lg bg-brand-tint text-brand flex items-center justify-center flex-shrink-0">
                <Building2 className="h-5 w-5" aria-hidden />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block font-semibold text-ink truncate">{c.name}</span>
                <span className="block text-xs text-muted truncate">{c.slug}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-muted" aria-hidden />
            </button>
          ))}
          <button
            type="button"
            onClick={() => setChoices(null)}
            className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:text-brand-dark"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden /> Back
          </button>
        </div>
      )}
    </AuthShell>
  )
}
