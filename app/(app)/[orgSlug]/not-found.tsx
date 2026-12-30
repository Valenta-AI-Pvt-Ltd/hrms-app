"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect } from "react"
import { sandboxClosedAction } from "@/server/actions/sandbox"

export default function NotFound() {
  // The first part of the address is the workspace name
  const slug = usePathname().split("/")[1]

  // Every page of a sandbox ends up here once somebody archived or reset it. The layout checks this too, but
  // it is not loaded again when only the page changes.
  useEffect(() => {
    if (!/-sandbox-[0-9a-f]{6}$/.test(slug ?? "")) return
    sandboxClosedAction().then((closed) => { if (closed) window.location.assign("/sandbox-closed") }).catch(() => {})
  }, [slug])

  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="mt-2 text-sm text-gray-500">
        This page does not exist, or you do not have access to it.
      </p>
      <Link
        href={slug ? `/${slug}` : "/login"}
        className="mt-5 inline-block rounded-lg border border-brand bg-brand-tint px-4 py-2 text-sm font-medium text-brand-dark"
      >
        Back to Home
      </Link>
    </div>
  )
}