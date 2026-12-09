'use client'

import { Check, Loader2, UserMinus, UserPlus, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'
import { toast } from 'sonner'

import type { WorkspaceRole } from '@/access/taskban/roles'
import { removeMember } from '@/app/(app)/workspaceActions'
import { Avatar } from '@/components/shell/Avatar'
import { invitationRequest } from '@/components/shell/invitationApi'
import { Card } from '@/components/shell/Page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toAsciiDigits } from '@/lib/i18n/digits'
import type { InvitationView } from '@/lib/invitations'
import type { Teammate } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

const ROLE_TONE: Record<WorkspaceRole, string> = {
  owner: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  workspace_member: 'bg-muted text-muted-foreground',
}

/**
 * The active workspace's people. The owner invites by mobile (the person accepts or rejects),
 * approves or turns down invitations sent by project admins, and removes members.
 */
export const TeamManager: React.FC<{
  invitations: InvitationView[]
  manage: boolean
  people: Teammate[]
  workspaceId: number
}> = ({ invitations, manage, people, workspaceId }) => {
  const { digits, t } = useI18n()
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

  return (
    <div className="flex flex-col gap-4">
      {manage && (
        <Card className="tb-rise p-5">
          <form className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={invite}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="team-mobile">{t('team.addTitle')}</Label>
              <Input
                autoComplete="off"
                dir="ltr"
                id="team-mobile"
                inputMode="tel"
                onChange={(e) => setMobile(toAsciiDigits(e.target.value).replace(/[^\d+]/g, ''))}
                placeholder="09121234567"
                value={mobile}
              />
            </div>
            <Button className="h-11" disabled={pending || !valid} type="submit">
              {busy === 'invite' ? (
                <Loader2 aria-hidden className="size-4 animate-spin" />
              ) : (
                <UserPlus aria-hidden className="size-4" />
              )}
              {t('team.add')}
            </Button>
          </form>
          <p className="mt-3 text-xs leading-5 text-muted-foreground">{t('team.addHint')}</p>
        </Card>
      )}

      {manage && invitations.length > 0 && (
        <Card className="tb-rise flex flex-col gap-3 p-5">
          <h2 className="text-sm font-bold">{t('invitation.open')}</h2>
          <ul className="flex flex-col divide-y">
            {invitations.map((inv) => (
              <li key={inv.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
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
                <div className="flex gap-2">
                  {inv.status === 'pending_owner' && (
                    <Button
                      className="h-9 rounded-lg"
                      disabled={pending}
                      onClick={() => act(inv.id, 'approve')}
                      size="sm"
                      type="button"
                    >
                      {busy === `inv-${inv.id}` ? (
                        <Loader2 aria-hidden className="size-4 animate-spin" />
                      ) : (
                        <Check aria-hidden className="size-4" />
                      )}
                      {t('invitation.approve')}
                    </Button>
                  )}
                  <Button
                    className="h-9 rounded-lg"
                    disabled={pending}
                    onClick={() => act(inv.id, 'cancel')}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    <X aria-hidden className="size-4" />
                    {t(inv.status === 'pending_owner' ? 'invitation.deny' : 'invitation.cancel')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <ul className="tb-rise grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {people.map((person) => {
          const removable = manage && !person.you && person.role !== 'owner'
          return (
            <li key={person.id} className="flex items-center gap-4 rounded-3xl border bg-card p-4">
              <Avatar className="size-12" id={person.id} name={person.name} src={person.avatarUrl} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {person.name || t('team.noName')}
                  {person.you && <span className="ms-2 text-xs font-medium text-primary">({t('team.you')})</span>}
                </p>
                <bdi className="text-sm text-muted-foreground tabular-nums" dir="ltr">
                  {digits(person.mobile.replace(/^\+98/, '0'))}
                </bdi>
                {person.role && (
                  <span
                    className={cn('mt-1.5 inline-block rounded-md px-2 py-0.5 text-xs font-medium', ROLE_TONE[person.role])}
                  >
                    {t(`role.${person.role}`)}
                  </span>
                )}
              </div>
              {removable && (
                <button
                  aria-label={t('team.remove')}
                  className="grid size-10 cursor-pointer place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                  disabled={pending}
                  onClick={() => remove(person.id)}
                  title={t('team.remove')}
                  type="button"
                >
                  {busy === `person-${person.id}` ? (
                    <Loader2 aria-hidden className="size-4 animate-spin" />
                  ) : (
                    <UserMinus aria-hidden className="size-4" />
                  )}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
