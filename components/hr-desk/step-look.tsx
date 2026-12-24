import { FileSignature, Handshake, KeyRound, Laptop, Wallet } from "lucide-react"
import type { StepKey } from "@/lib/clearance"

/** How each clearance sign-off looks: its icon and colours. */
export const STEP_LOOK: Record<StepKey, { icon: React.ComponentType<{ className?: string }>; tile: string; ring: string }> = {
  manager: { icon: Handshake, tile: "bg-brand-tint text-brand", ring: "ring-brand-light" },
  it: { icon: Laptop, tile: "bg-sky-50 text-sky-700", ring: "ring-sky-200" },
  admin: { icon: KeyRound, tile: "bg-violet-50 text-violet-700", ring: "ring-violet-200" },
  finance: { icon: Wallet, tile: "bg-amber-50 text-amber-700", ring: "ring-amber-200" },
  hr: { icon: FileSignature, tile: "bg-emerald-50 text-emerald-700", ring: "ring-emerald-200" },
}
