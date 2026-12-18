import React from 'react'

import { Avatar } from './Avatar'

const MAX = 4

/** Overlapping faces of a few people, then "+N" for the rest; names show on hover. */
export const AvatarStack: React.FC<{ people: Array<{ avatarUrl: null | string; id: number; name: null | string }> }> = ({
  people,
}) => {
  if (!people.length) return null
  const rest = people.slice(MAX)
  return (
    <span className="flex items-center -space-x-1.5 rtl:space-x-reverse">
      {people.slice(0, MAX).map((p, i, all) => (
        <span className="flex rounded-full ring-2 ring-card" key={p.id} title={p.name ?? undefined}>
          <Avatar className="size-7" id={p.id} name={p.name} src={p.avatarUrl} tone={[i, all.length]} />
        </span>
      ))}
      {rest.length > 0 && (
        <span
          className="grid size-7 place-items-center rounded-full bg-muted text-[0.7rem] font-medium ring-2 ring-card"
          dir="ltr"
          title={rest.map((p) => p.name).filter(Boolean).join('، ')}
        >
          +{rest.length}
        </span>
      )}
    </span>
  )
}
