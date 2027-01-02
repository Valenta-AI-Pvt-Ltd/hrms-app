const box = "animate-pulse rounded-2xl border border-line bg-white motion-reduce:animate-none"

export default function Loading() {
  return (
    <div className="space-y-5" role="status">
      <span className="sr-only">Loading forecasts</span>
      <div className="h-12 w-56 animate-pulse rounded-2xl bg-line/60 motion-reduce:animate-none" />
      <div className="h-11 border-b border-line" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className={`${box} h-32`} />)}</div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className={`${box} h-80`} />)}</div>
    </div>
  )
}
