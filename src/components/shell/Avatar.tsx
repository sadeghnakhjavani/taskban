import { UserRound } from 'lucide-react'
import React from 'react'

import { cn } from '@/utilities/cn'

/**
 * Initials tile for one avatar among `count` shown together: a run from the foreground colour
 * (first) to a light grey (last), so neighbours differ. Alone, it is the plain foreground tile.
 */
const toneStyle = ([index, count]: readonly [number, number]): React.CSSProperties => {
  const t = count > 1 ? Math.min(1, index / (count - 1)) : 0
  const mix = Math.round(100 - t * 62)
  return {
    background: `color-mix(in oklab, var(--foreground) ${mix}%, var(--background))`,
    color: mix < 60 ? 'var(--foreground)' : 'var(--background)',
  }
}

const initials = (name: null | string) => {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return null
  return parts.length === 1 ? parts[0]!.slice(0, 2) : `${parts[0]![0]}${parts[parts.length - 1]![0]}`
}

/** Photo, or initials on a neutral tile; `tone` (index, count) spreads a group over black to grey. */
export const Avatar: React.FC<{
  className?: string
  id: number | string
  name: null | string
  online?: boolean
  /** Position among the avatars shown side by side: `[index, count]`. */
  tone?: readonly [index: number, count: number]
  /** Ring around the online dot: the colour of what the avatar sits on. */
  onlineRing?: string
  src?: null | string
}> = ({ className, name, online, onlineRing = 'ring-sidebar', src, tone }) => (
  <span className={cn('relative inline-flex size-9 shrink-0 rounded-full', className)}>
    {src ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img alt="" className="size-full rounded-full object-cover" src={src} />
    ) : (
      <span
        aria-hidden
        className={cn(
          'grid size-full place-items-center rounded-full bg-foreground text-[0.7rem] font-medium text-background uppercase',
        )}
        style={tone ? toneStyle(tone) : undefined}
      >
        {initials(name) ?? <UserRound className="size-[55%]" strokeWidth={2.2} />}
      </span>
    )}
    {online && (
      <span
        className={cn(
          'absolute -end-0.5 -bottom-0.5 size-3 rounded-full bg-success ring-2',
          onlineRing,
        )}
      />
    )}
  </span>
)
