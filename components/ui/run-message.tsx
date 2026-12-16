/** The result of useRun(), read out by screen readers. */
export function RunMessage({ message, onlyErrors = false }: { message: { ok: boolean; text: string } | null; onlyErrors?: boolean }) {
  if (!message || (onlyErrors && message.ok)) return null
  return (
    <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-emerald-700" : "text-red-600"}`}>
      {message.text}
    </p>
  )
}
