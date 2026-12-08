import type { Metadata } from 'next'
import React from 'react'

import { LogoutPage } from './LogoutPage'

export default function Logout() {
  return <LogoutPage />
}

export const metadata: Metadata = { title: 'Logout' }
