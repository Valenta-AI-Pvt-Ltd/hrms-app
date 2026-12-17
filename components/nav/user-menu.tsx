"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ChevronDown, Lock, LogOut, SlidersHorizontal, User } from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"
import { signOutAction } from "@/server/actions/signout"

type Props = { orgSlug: string; userName: string; userImage: string | null; role: string }

const LINKS = [
  { href: "/me", label: "My profile", Icon: User },
  { href: "/settings/preferences", label: "Personal preferences", Icon: SlidersHorizontal },
  { href: "/settings/security", label: "Password and security", Icon: Lock },
]
const itemClass = "flex h-11 w-full items-center gap-2.5 rounded-lg px-3 text-sm text-ink hover:bg-page focus:bg-page focus:outline-none lg:h-10"

/**
 * The signed-in person, next to the bell. A button that opens a plain list of links: Escape and a
 * click outside close it, and Escape returns the focus to the button. On a phone only the photo shows.
 */
export function UserMenu({ orgSlug, userName, userImage, role }: Props) {
  const [open, setOpen] = useState(false)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const roleName = role.replace(/_/g, " ").toLowerCase()

  useEffect(() => {
    if (!open) return
    function onMouseDown(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) setOpen(false)
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener("mousedown", onMouseDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onMouseDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="user-menu"
        aria-label={`Your account: ${userName}, ${roleName}`}
        className="flex h-11 items-center gap-2.5 rounded-lg px-1.5 text-left hover:bg-page focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        <Avatar name={userName} image={userImage} className="h-9 w-9 text-xs font-bold" />
        <span className="hidden min-w-0 max-w-40 sm:block">
          <span className="block truncate text-sm font-semibold leading-tight text-ink">{userName}</span>
          <span className="block truncate text-xs capitalize text-muted">{roleName}</span>
        </span>
        <ChevronDown aria-hidden className={cn("hidden h-4 w-4 flex-shrink-0 text-muted transition-transform sm:block", open && "rotate-180")} />
      </button>

      {open && (
        <div id="user-menu" className="absolute right-0 top-full mt-1.5 w-60 rounded-xl border border-line bg-white p-1 shadow-lg">
          <p className="border-b border-line px-3 py-2 sm:hidden">
            <span className="block truncate text-sm font-semibold text-ink">{userName}</span>
            <span className="block text-xs capitalize text-muted">{roleName}</span>
          </p>
          <ul aria-label="Your account">
            {LINKS.map(({ href, label, Icon }) => (
              <li key={href}>
                <Link href={`/${orgSlug}${href}`} onClick={() => setOpen(false)} className={itemClass}>
                  <Icon className="h-4 w-4 flex-shrink-0 text-muted" aria-hidden />
                  {label}
                </Link>
              </li>
            ))}
            <li className="mt-1 border-t border-line pt-1">
              {/* Server action sign-out: goes straight to the login page */}
              <form action={signOutAction}>
                <button type="submit" className={itemClass}>
                  <LogOut className="h-4 w-4 flex-shrink-0 text-muted" aria-hidden />
                  Sign out
                </button>
              </form>
            </li>
          </ul>
        </div>
      )}
    </div>
  )
}
