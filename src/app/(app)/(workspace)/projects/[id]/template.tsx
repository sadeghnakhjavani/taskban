import React from 'react'

/** Remounts on each project tab change, so board, list, calendar and Gantt fade in too. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="tb-page">{children}</div>
}
