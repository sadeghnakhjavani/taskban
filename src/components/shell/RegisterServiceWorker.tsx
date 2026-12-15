'use client'

import { useEffect } from 'react'

/** Registers the service worker that makes the site installable (see `public/sw.js`). */
export const RegisterServiceWorker: React.FC = () => {
  useEffect(() => {
    if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  }, [])
  return null
}
