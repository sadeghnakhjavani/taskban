'use client'

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'

type Reorder = (id: number, pinned: boolean) => void // eslint-disable-line no-unused-vars

const Context = createContext<null | Reorder>(null)

/** For a pin button: tells the grid around it (if any) to re-order at once. */
export const usePinOrder = () => useContext(Context)

/** A grid whose pinned cards move to the front the moment they are pinned. */
export const PinnedFirst: React.FC<{
  className?: string
  items: { id: number; node: React.ReactNode; pinned: boolean }[]
}> = ({ className, items }) => {
  const [pins, setPins] = useState<Record<number, boolean>>({})
  // Fresh data from the server replaces what was flipped here.
  useEffect(() => setPins({}), [items])
  const reorder = useCallback<Reorder>((id, pinned) => setPins((all) => ({ ...all, [id]: pinned })), [])
  const sorted = [...items].sort((a, b) => Number(pins[b.id] ?? b.pinned) - Number(pins[a.id] ?? a.pinned))
  return (
    <Context.Provider value={reorder}>
      <div className={className}>
        {sorted.map((item) => (
          <React.Fragment key={item.id}>{item.node}</React.Fragment>
        ))}
      </div>
    </Context.Provider>
  )
}
