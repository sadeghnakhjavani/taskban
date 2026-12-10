import { UserRound } from 'lucide-react'
import React from 'react'

import { cn } from '@/utilities/cn'

const TONES = [
  'from-indigo-400 to-indigo-600',
  'from-rose-400 to-rose-600',
  'from-amber-400 to-orange-500',
  'from-emerald-400 to-emerald-600',
  'from-sky-400 to-sky-600',
  'from-fuchsia-400 to-purple-600',
  'from-teal-400 to-cyan-600',
]

const initials = (name: null | string) => {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return null
  return parts.length === 1 ? parts[0]!.slice(0, 2) : `${parts[0]![0]}${parts[parts.length - 1]![0]}`
}

/** Photo, or initials on a colour picked from the id (stable per person). */
export const Avatar: React.FC<{
  className?: string
  id: number | string
  name: null | string
  online?: boolean
  /** Ring around the online dot: the colour of what the avatar sits on. */
  onlineRing?: string
  src?: null | string
}> = ({ className, id, name, online, onlineRing = 'ring-sidebar', src }) => (
  <span className={cn('relative inline-flex size-9 shrink-0 rounded-full', className)}>
    {src ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img alt="" className="size-full rounded-full object-cover" src={src} />
    ) : (
      <span
        aria-hidden
        className={cn(
          'grid size-full place-items-center rounded-full bg-gradient-to-br text-[0.7rem] font-bold text-white uppercase',
          TONES[Number(String(id).replace(/\D/g, '') || 0) % TONES.length],
        )}
      >
        {initials(name) ?? <UserRound className="size-[55%]" strokeWidth={2.2} />}
      </span>
    )}
    {online && (
      <span
        className={cn(
          'tb-online absolute -end-0.5 -bottom-0.5 size-3 rounded-full bg-emerald-500 shadow-[0_0_6px_1px_rgb(16_185_129/0.7)] ring-2',
          onlineRing,
        )}
      />
    )}
  </span>
)
