"use client"

import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { Sidebar } from "@/components/nav/sidebar"
import { SIDEBAR_COOKIE } from "@/components/nav/sidebar-cookie"
import { Topbar } from "@/components/nav/topbar"
import { cn } from "@/lib/utils"

type Props = {
  orgSlug: string
  orgName: string
  plan: string
  userName: string
  userEmail: string
  userImage: string | null
  role: string
  unread: number
  sidebarClosed: boolean // how this person left it, from the cookie
  children: React.ReactNode
}

/**
 * The frame around every signed-in page.
 * Desktop (lg+): fixed sidebar on the left, which the button in the top bar closes and opens.
 * Phone / tablet: sidebar hidden, opened from the menu button in the top bar.
 */
export function AppShell({ children, unread, sidebarClosed, ...user }: Props) {
  const pathname = usePathname()
  // The menu is opened "for" the page it was opened on, so it closes by itself
  // as soon as the user moves to another page (link, back or forward).
  const [openOnPath, setOpenOnPath] = useState<string | null>(null)
  const menuOpen = openOnPath === pathname
  const [closed, setClosed] = useState(sidebarClosed)
  function toggleSidebar() {
    // A cookie, so the server already draws the next page the same way and nothing jumps
    document.cookie = `${SIDEBAR_COOKIE}=${closed ? "open" : "closed"}; path=/; max-age=31536000; samesite=lax`
    setClosed(!closed)
  }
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
    <div className="min-h-screen bg-white">
      <Sidebar orgSlug={user.orgSlug} orgName={user.orgName} plan={user.plan} role={user.role} open={menuOpen} closed={closed} onClose={() => setMenuOpen(false)} />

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
        sidebarClosed={closed}
        onSidebar={toggleSidebar}
      />

      <main className={cn("pt-14 transition-[padding] duration-200 ease-out motion-reduce:transition-none print:p-0", !closed && "lg:pl-60")}>
        <div className="w-full max-w-[1600px] px-4 py-5 sm:px-6 lg:px-8 lg:py-6 print:p-0">
          {children}
        </div>
      </main>
    </div>
  )
}
