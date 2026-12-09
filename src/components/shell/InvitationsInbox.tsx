'use client'

import { Check, Loader2, MailOpen, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import type { InvitationView } from '@/lib/invitations'
import { useI18n } from '@/providers/I18n'

import { invitationRequest } from './invitationApi'

/**
 * Invitations waiting for the signed-in user's answer, above every page: accept (joins the
 * workspace, and the project when there is one) or reject.
 */
export const InvitationsInbox: React.FC<{ invitations: InvitationView[] }> = ({ invitations }) => {
  const { t } = useI18n()
  const router = useRouter()
  const [busy, setBusy] = useState<null | number>(null)
  if (!invitations.length) return null

  const answer = async (id: number, action: 'accept' | 'reject') => {
    setBusy(id)
    try {
      await invitationRequest(`${id}/${action}`, {}, t('common.error'))
      toast.success(t(action === 'accept' ? 'invitation.accepted' : 'invitation.rejected'))
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <section aria-label={t('invitation.inbox')} className="tb-rise mb-4 flex flex-col gap-2">
      {invitations.map((inv) => (
        <div
          key={inv.id}
          className="flex flex-col gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <MailOpen aria-hidden className="size-5" />
          </span>
          <p className="min-w-0 flex-1 text-sm leading-6">
            {inv.project
              ? t('invitation.toProject', {
                  by: inv.invitedBy ?? '—',
                  project: inv.project,
                  workspace: inv.workspace,
                })
              : t('invitation.toWorkspace', { by: inv.invitedBy ?? '—', workspace: inv.workspace })}
          </p>
          <div className="flex gap-2">
            <Button
              className="h-10 rounded-xl"
              disabled={busy !== null}
              onClick={() => void answer(inv.id, 'accept')}
              type="button"
            >
              {busy === inv.id ? (
                <Loader2 aria-hidden className="size-4 animate-spin" />
              ) : (
                <Check aria-hidden className="size-4" />
              )}
              {t('invitation.accept')}
            </Button>
            <Button
              className="h-10 rounded-xl"
              disabled={busy !== null}
              onClick={() => void answer(inv.id, 'reject')}
              type="button"
              variant="outline"
            >
              <X aria-hidden className="size-4" />
              {t('invitation.reject')}
            </Button>
          </div>
        </div>
      ))}
    </section>
  )
}
