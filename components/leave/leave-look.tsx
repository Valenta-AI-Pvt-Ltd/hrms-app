import { Baby, CalendarDays, Coffee, Flower2, Gift, Palmtree, Stethoscope, Wallet, type LucideIcon } from "lucide-react"

// One colour per leave type, in the theme: the top edge, the bar and the soft tile.
// The balance cards and the apply form pick it by the type's place in the balance list, so they match.
export const TONES = [
  { bar: "#3a5a8c", soft: "#e8eef7", ink: "#2c4870" },
  { bar: "#1d6f7a", soft: "#e3f2f3", ink: "#155a63" },
  { bar: "#7a5ab8", soft: "#efeaf8", ink: "#5b3f94" },
  { bar: "#c27a2c", soft: "#fbf0e3", ink: "#8f5516" },
  { bar: "#0a2735", soft: "#e6ebee", ink: "#0a2735" },
  { bar: "#9db8e0", soft: "#eef3fa", ink: "#3a5a8c" },
]
export const toneAt = (i: number) => TONES[(i < 0 ? 0 : i) % TONES.length]

const TYPE_ICONS: [RegExp, LucideIcon][] = [
  [/sick|medical/i, Stethoscope],
  [/casual/i, Coffee],
  [/annual|earned|privilege|vacation/i, Palmtree],
  [/comp|extra/i, Gift],
  [/unpaid|loss/i, Wallet],
  [/matern|patern|parent/i, Baby],
  [/bereave/i, Flower2],
]

/** An icon that fits the leave type, from its name or code. */
export function TypeIcon({ code, name, className = "h-5 w-5" }: { code: string; name: string; className?: string }) {
  const Icon = TYPE_ICONS.find(([re]) => re.test(name) || re.test(code))?.[1] ?? CalendarDays
  return <Icon className={className} />
}
