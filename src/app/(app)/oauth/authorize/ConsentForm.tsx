'use client'

import { Loader2 } from 'lucide-react'
import React, { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { decideMcpAuthorization } from '@/app/(app)/mcpActions'
import { blankConnection, ConnectionForm, type PlanCaps } from '@/components/mcp/ConnectionForm'
import { Button } from '@/components/ui/button'
import type { McpLimits } from '@/lib/mcp/permissions'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

export const ConsentForm: React.FC<{
  activeWorkspace: number
  canCreate: boolean
  caps: PlanCaps
  clientName: string
  connections: { id: number; name: string }[]
  defaults: McpLimits
  query: string
  workspaces: { id: number; name: string }[]
}> = ({ activeWorkspace, canCreate, caps, clientName, connections, defaults, query, workspaces }) => {
  const { t } = useI18n()
  const [choice, setChoice] = useState<'new' | number>(connections[0]?.id ?? 'new')
  const [draft, setDraft] = useState(() => ({ ...blankConnection(activeWorkspace, defaults), name: clientName.slice(0, 60) }))
  const [busy, setBusy] = useState<null | 'allow' | 'deny'>(null)
  const [, start] = useTransition()

  const decide = (allow: boolean) => {
    setBusy(allow ? 'allow' : 'deny')
    start(async () => {
      try {
        const result = await decideMcpAuthorization(
          query,
          !allow ? null : choice === 'new' ? { create: draft } : { connection: choice },
        )
        if (result.redirect) {
          window.location.assign(result.redirect)
          return
        }
        toast.error(result.error ?? t('common.error'))
      } catch {
        toast.error(t('common.error'))
      }
      setBusy(null)
    })
  }

  const option = (value: 'new' | number, label: string) => (
    <label
      className={cn(
        'flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 text-sm',
        choice === value && 'border-primary bg-primary/5',
      )}
      key={value}
    >
      <input checked={choice === value} name="connection" onChange={() => setChoice(value)} type="radio" />
      {label}
    </label>
  )

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        decide(true)
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{t('mcp.consent.pick')}</legend>
        {connections.map((c) => option(c.id, c.name))}
        {canCreate && option('new', t('mcp.consent.new'))}
      </fieldset>

      {choice === 'new' && (
        <div className="rounded-2xl border p-4">
          <ConnectionForm caps={caps} onChange={setDraft} value={draft} workspaces={workspaces} />
        </div>
      )}

      <div className="flex gap-2">
        <Button className="flex-1" disabled={busy !== null || (choice === 'new' && !canCreate)} type="submit">
          {busy === 'allow' && <Loader2 aria-hidden className="animate-spin" />}
          {t('mcp.consent.allow')}
        </Button>
        <Button className="flex-1" disabled={busy !== null} onClick={() => decide(false)} type="button" variant="outline">
          {busy === 'deny' && <Loader2 aria-hidden className="animate-spin" />}
          {t('mcp.consent.deny')}
        </Button>
      </div>
    </form>
  )
}
