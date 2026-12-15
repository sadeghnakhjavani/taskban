'use client'

import { Check, Loader2, Plus, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { removeMember } from '@/app/(app)/workspaceActions'
import { invitationRequest } from '@/components/shell/invitationApi'
import { CREATE_DIALOG, CREATE_FORM, CreateFooter, CreateHeader } from '@/components/shell/CreateForm'
import { Card, PageHeader } from '@/components/shell/Page'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { toAsciiDigits } from '@/lib/i18n/digits'
import type { InvitationView } from '@/lib/invitations'
import type { Teammate, WorkspaceProject } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { TeamTable } from './TeamTable'

/**
 * The active workspace's people. The owner invites by mobile (the person accepts or rejects),
 * approves or turns down invitations sent by project admins, and removes members.
 */
export const TeamManager: React.FC<{
  invitations: InvitationView[]
  manage: boolean
  people: Teammate[]
  projects: WorkspaceProject[]
  subtitle: string
  title: string
  workspaceId: number
}> = ({ invitations, manage, people, projects, subtitle, title, workspaceId }) => {
  const { dir, digits, t } = useI18n()
  const [inviting, setInviting] = useState(false)
  const router = useRouter()
  const [mobile, setMobile] = useState('')
  const [pending, start] = useTransition()
  const [busy, setBusy] = useState<null | string>(null)
  const valid = /^(?:\+?98|0)?9\d{9}$/.test(mobile)

  const invite = (event: React.FormEvent) => {
    event.preventDefault()
    if (!valid) return
    setBusy('invite')
    start(async () => {
      try {
        await invitationRequest('send', { mobile, workspace: workspaceId }, t('invite.error'))
        toast.success(t('invite.sent'))
        setMobile('')
        setInviting(false)
        router.refresh()
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t('invite.error'))
      } finally {
        setBusy(null)
      }
    })
  }

  const act = (id: number, action: 'approve' | 'cancel') => {
    setBusy(`inv-${id}`)
    start(async () => {
      try {
        await invitationRequest(`${id}/${action}`, {}, t('common.error'))
        toast.success(t(action === 'approve' ? 'invitation.approved' : 'invitation.cancelled'))
        router.refresh()
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t('common.error'))
      } finally {
        setBusy(null)
      }
    })
  }

  const remove = (id: number) => {
    if (!window.confirm(t('team.removeConfirm'))) return
    setBusy(`person-${id}`)
    start(async () => {
      const result = await removeMember(workspaceId, id)
      setBusy(null)
      if (result.error) return void toast.error(result.error)
      toast.success(t('team.updated'))
      router.refresh()
    })
  }

  const inviteButton = manage ? (
    <Button
      className="h-9 rounded-xl px-4 shadow-md shadow-primary/20 sm:h-11"
      data-shortcut="new"
      onClick={() => setInviting(true)}
      type="button"
    >
      <Plus aria-hidden className="size-4" />
      {t('team.add')}
    </Button>
  ) : null

  return (
    <>
      {/* Phones: no title; the invite button leads the toolbar row (as on meetings). */}
      <PageHeader actions={inviteButton} className="max-sm:hidden" subtitle={subtitle} title={title} />
      <div className="flex flex-col gap-4">
      {manage && invitations.length > 0 && (
        <Card className="tb-rise flex flex-col gap-1 rounded-2xl px-4 py-3">
          <h2 className="text-sm font-bold">{t('invitation.open')}</h2>
          <ul className="flex flex-col divide-y">
            {invitations.map((inv) => (
              <li key={inv.id} className="flex items-center gap-2 py-2">
                <div className="min-w-0 flex-1 text-sm leading-6">
                  <bdi className="font-semibold tabular-nums" dir="ltr">
                    {digits(inv.mobile)}
                  </bdi>
                  <span className="ms-2 text-muted-foreground">
                    {inv.project
                      ? t('invitation.forProject', { by: inv.invitedBy ?? '—', project: inv.project })
                      : t('invitation.forWorkspace')}
                  </span>
                  <span
                    className={cn(
                      'ms-2 inline-block rounded-md px-2 py-0.5 text-xs font-medium',
                      inv.status === 'pending_owner'
                        ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {t(`invitation.status.${inv.status}`)}
                  </span>
                </div>
                <div className="flex gap-1">
                  {inv.status === 'pending_owner' && (
                    <Button
                      aria-label={t('invitation.approve')}
                      className="size-9 rounded-lg px-0"
                      disabled={pending}
                      onClick={() => act(inv.id, 'approve')}
                      title={t('invitation.approve')}
                      type="button"
                    >
                      {busy === `inv-${inv.id}` ? (
                        <Loader2 aria-hidden className="size-4 animate-spin" />
                      ) : (
                        <Check aria-hidden className="size-4" />
                      )}
                    </Button>
                  )}
                  <Button
                    aria-label={t(inv.status === 'pending_owner' ? 'invitation.deny' : 'invitation.cancel')}
                    className="size-9 rounded-lg px-0"
                    disabled={pending}
                    onClick={() => act(inv.id, 'cancel')}
                    title={t(inv.status === 'pending_owner' ? 'invitation.deny' : 'invitation.cancel')}
                    type="button"
                    variant="outline"
                  >
                    <X aria-hidden className="size-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <TeamTable
        busy={busy}
        manage={manage}
        mobileStart={inviteButton && <span className="sm:hidden">{inviteButton}</span>}
        onRemove={remove}
        pending={pending}
        people={people}
        projects={projects}
      />
      </div>

      {inviting && (
        <Dialog onOpenChange={(open) => !open && !pending && setInviting(false)} open>
          <DialogContent aria-describedby={undefined} className={CREATE_DIALOG} dir={dir}>
            <form className={CREATE_FORM} noValidate onSubmit={invite}>
              <DialogTitle className="sr-only">{t('team.addTitle')}</DialogTitle>
              <CreateHeader>
                <p className="text-sm font-bold">{t('team.addTitle')}</p>
                <input
                  aria-label={t('team.addTitle')}
                  autoComplete="off"
                  autoFocus
                  className="h-12 w-full rounded-xl border bg-card px-4 text-lg font-bold tracking-wide outline-none placeholder:font-normal placeholder:text-muted-foreground/45 focus:border-primary"
                  dir="ltr"
                  inputMode="tel"
                  onChange={(e) => setMobile(toAsciiDigits(e.target.value).replace(/[^\d+]/g, ''))}
                  placeholder="09121234567"
                  value={mobile}
                />
                <p className="text-xs leading-6 text-muted-foreground">{t('team.addHint')}</p>
              </CreateHeader>
              <CreateFooter
                disabled={!valid}
                onCancel={() => setInviting(false)}
                pending={pending && busy === 'invite'}
                submit={t('team.add')}
              />
            </form>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
