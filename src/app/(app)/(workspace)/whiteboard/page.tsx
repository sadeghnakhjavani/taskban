import { PenTool } from 'lucide-react'
import type { Metadata } from 'next'
import React from 'react'

import { PageHeader } from '@/components/shell/Page'

import { ComingSoon } from '../projects/[id]/ComingSoon'
import { pageContext } from '../session'

export const metadata: Metadata = { title: 'Whiteboard' }

/** The workspace's whiteboard: only the entry point for now. */
export default async function WhiteboardPage() {
  const { t, workspace } = await pageContext()
  return (
    <>
      <PageHeader subtitle={workspace.active.name} title={t('nav.whiteboard')} />
      <ComingSoon body={t('whiteboard.body')} icon={PenTool} title={t('common.soon')} />
    </>
  )
}
