'use client'

import { Loader2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useEffect } from 'react'

import { useAuth } from '@/providers/Auth'

/** Ends the session, then back to the sign-in page (the only public page). */
export const LogoutPage: React.FC = () => {
  const { logout } = useAuth()
  const router = useRouter()

  useEffect(() => {
    void logout()
      .catch(() => {})
      .finally(() => {
        router.replace('/login')
        router.refresh()
      })
  }, [logout, router])

  return (
    <div className="grid min-h-dvh place-items-center">
      <Loader2 aria-hidden className="size-6 animate-spin text-muted-foreground" />
    </div>
  )
}
