import React from 'react'

/** Remounts on each section change, so a new page fades in (`tb-page` in globals.css). */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="tb-page">{children}</div>
}
