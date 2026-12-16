import { cn, getInitials } from "@/lib/utils"

/**
 * A person's photo, or their initials when there is none. The initials stay underneath, so they
 * also show while the photo loads or if it cannot be loaded. Size, shape and colours come from
 * className. Decorative: always put the person's name next to it.
 */
export function Avatar({
  name,
  initials,
  image,
  className,
  children,
}: {
  name: string
  initials?: string
  image?: string | null
  className?: string
  children?: React.ReactNode // for example a status dot
}) {
  return (
    <span
      aria-hidden
      className={cn("relative flex flex-shrink-0 select-none items-center justify-center rounded-full bg-brand-tint font-semibold text-brand", className)}
    >
      {initials ?? getInitials(name)}
      {image && (
        // A plain img: the photo is behind a login and already small, so the image optimiser cannot and need not help
        // eslint-disable-next-line @next/next/no-img-element
        <img key={image} src={image} alt="" loading="lazy" decoding="async" draggable={false} className="absolute inset-0 h-full w-full rounded-[inherit] object-cover" />
      )}
      {children}
    </span>
  )
}
