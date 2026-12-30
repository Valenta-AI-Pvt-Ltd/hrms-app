"use client"

import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { Sidebar } from "@/components/nav/sidebar"
import { Topbar } from "@/components/nav/topbar"

type Props = {
  orgSlug: string
  orgName: string
  plan: string
  userName: string
  userEmail: string
  userImage: string | null
  role: string
  unread: number
  /** Inside a sandbox: marked in the menu, and with a banner above every page. */
  sandbox?: boolean
  banner?: React.ReactNode
  children: React.ReactNode
}

/**
 * The frame around every signed-in page.
 * Desktop (lg+): fixed sidebar on the left, always open.
 * Phone / tablet: sidebar hidden, opened from the menu button in the top bar.
 */
export function AppShell({ children, unread, sandbox = false, banner, ...user }: Props) {
  const pathname = usePathname()
  // The menu is opened "for" the page it was opened on, so it closes by itself
  // as soon as the user moves to another page (link, back or forward).
  const [openOnPath, setOpenOnPath] = useState<string | null>(null)
  const menuOpen = openOnPath === pathname
  const setMenuOpen = (open: boolean) => setOpenOnPath(open ? pathname : null)

  // Close with Escape, and stop the page behind from scrolling while open
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenOnPath(null)
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    window.addEventListener("keydown", onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener("keydown", onKey)
    }
  }, [menuOpen])

  return (
    <div className="min-h-screen bg-page">
      <Sidebar orgSlug={user.orgSlug} orgName={user.orgName} plan={user.plan} role={user.role} sandbox={sandbox} open={menuOpen} onClose={() => setMenuOpen(false)} />

      {menuOpen && (
        <div
          aria-hidden
          onClick={() => setMenuOpen(false)}
          className="fixed inset-0 z-30 bg-ink/50 lg:hidden"
        />
      )}

      <Topbar
        orgSlug={user.orgSlug}
        orgName={user.orgName}
        userName={user.userName}
        userImage={user.userImage}
        role={user.role}
        unread={unread}
        menuOpen={menuOpen}
        onMenu={() => setMenuOpen(true)}
      />

      <main className="lg:pl-60 3xl:pl-72 pt-14 print:p-0">
        {banner}
        <div className="mx-auto w-full max-w-[1920px] px-4 py-5 sm:px-6 lg:px-8 lg:py-6 print:p-0">
          {children}
        </div>
      </main>
    </div>
  )
}
