import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import React from 'react'

import { loadMeeting } from '@/app/(app)/meetingView'
import { MeetingDetail } from '@/components/meetings/MeetingDetail'

import { pageContext } from '../../session'

export const metadata: Metadata = { title: 'Meeting' }

/** One meeting, read as the viewer (404 when they may not see it). */
export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id)
  if (!Number.isInteger(id)) notFound()
  const { user } = await pageContext()
  const meeting = await loadMeeting(user, id)
  if (!meeting) notFound()
  return <MeetingDetail {...meeting} />
}
