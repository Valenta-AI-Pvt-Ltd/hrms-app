/** What the forms show about the chosen person, so the right one is picked. */
export function PersonCard({ person }: { person: { department: string | null; manager: string | null; joined: string | null; line: string | null } }) {
  const items: [string, string | null][] = [
    ["Department", person.department],
    ["Reporting to", person.manager],
    ["Date of joining", person.joined],
    ["Service line", person.line],
  ]
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="text-sm font-semibold text-ink">{value || "Not set"}</dd>
        </div>
      ))}
    </dl>
  )
}
