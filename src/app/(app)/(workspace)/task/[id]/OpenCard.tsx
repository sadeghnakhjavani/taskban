'use client'

import { Loader2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useEffect } from 'react'

/** Goes to the board with the card open, keeping the #comment-N anchor (the server never sees it). */
export const OpenCard: React.FC<{ href: string }> = ({ href }) => {
  const router = useRouter()
  useEffect(() => {
    router.replace(`${href}${window.location.hash}`)
  }, [href, router])
  return (
    <div className="grid min-h-40 place-items-center">
      <Loader2 aria-hidden className="size-6 animate-spin text-muted-foreground" />
    </div>
  )
}
