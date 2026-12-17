'use client'

import Link from 'next/link'
import React, { useEffect, useState } from 'react'

/** To «تقویم من» with only one kind shown: its week, or its day on phones. */
export const CalendarLink: React.FC<
  Omit<React.ComponentProps<typeof Link>, 'href'> & { kind: 'meeting' | 'reminder' }
> = ({ kind, ...props }) => {
  const [view, setView] = useState<'d' | 'w'>('w')
  // Same width as the calendar's own phone default.
  useEffect(() => {
    if (window.matchMedia('(max-width: 767px)').matches) setView('d')
  }, [])
  return <Link {...props} href={`/calendar?view=${view}&type=${kind}`} />
}
