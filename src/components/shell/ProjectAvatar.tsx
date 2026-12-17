import React from 'react'

import { cn } from '@/utilities/cn'

/** First letter of the first two words; ZWNJ keeps Persian letters from joining into one shape. */
const monogram = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('‌')

export const projectColor = (color: null | string) =>
  color && /^#[0-9a-f]{3,8}$/i.test(color) ? color : 'var(--primary)'

/** A project's picture, or its initials on its colour. Size and rounding come from `className`. */
export const ProjectAvatar: React.FC<{
  className?: string
  color: null | string
  name: string
  src?: null | string
}> = ({ className, color, name, src }) =>
  src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt="" className={cn('size-9 shrink-0 rounded-xl object-cover', className)} src={src} />
  ) : (
    <span
      aria-hidden
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-xl text-xs font-semibold text-white',
        className,
      )}
      style={{
        // A little darker than the colour itself, so white initials stay readable on light colours.
        background: `color-mix(in oklch, ${projectColor(color)} 82%, black)`,
      }}
    >
      {monogram(name)}
    </span>
  )

/** A project's logo and name on one line, as a dropdown option. */
export const ProjectLabel: React.FC<{ avatarUrl?: null | string; color?: null | string; name: string }> = ({
  avatarUrl,
  color,
  name,
}) => (
  <span className="flex min-w-0 items-center gap-2">
    <ProjectAvatar className="size-5 shrink-0 rounded-md text-[0.6rem]" color={color ?? null} name={name} src={avatarUrl} />
    <span className="truncate">{name}</span>
  </span>
)
