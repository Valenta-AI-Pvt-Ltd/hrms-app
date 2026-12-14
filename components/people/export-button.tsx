import { Download } from "lucide-react"

// A plain link, not a Next link, so the browser downloads the file.
export function ExportButton({ href }: { href: string }) {
  return (
    <a
      href={href}
      download
      className="h-10 px-4 inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white text-sm font-semibold text-ink hover:bg-page"
    >
      <Download className="h-4 w-4" aria-hidden /> Download CSV
    </a>
  )
}