'use client'

import { Loader2, UserPlus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { toAsciiDigits } from '@/lib/i18n/digits'
import { useI18n } from '@/providers/I18n'

const ROLES = ['project_member', 'admin'] as const

const selectClass =
  'h-11 rounded-xl shadow-xs transition-shadow'

/**
 * Invite by mobile into one of the projects the caller administers (`POST /api/invitations/send`).
 * Someone outside the workspace waits for the owner's approval first; then they accept or reject.
 * Unknown numbers get a free account they sign in to with a code.
 */
export const InviteDialog: React.FC<{
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  open: boolean
  projects: { id: number; name: string }[]
}> = ({ onOpenChange, open, projects }) => {
  const { digits, dir, t } = useI18n()
  const router = useRouter()
  const [mobile, setMobile] = useState('')
  const [projectId, setProjectId] = useState<string>(projects[0] ? String(projects[0].id) : '')
  const [role, setRole] = useState<(typeof ROLES)[number]>('project_member')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<null | string>(null)

  const valid = /^(?:\+?98|0)?9\d{9}$/.test(mobile) && projectId

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!valid || pending) return
    setPending(true)
    setError(null)
    try {
      const res = await fetch('/api/invitations/send', {
        body: JSON.stringify({ mobile, project: Number(projectId), role }),
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      })
      const data = (await res.json().catch(() => ({}))) as {
        errors?: { message?: string }[]
        invitation?: { status?: string }
      }
      if (!res.ok) throw new Error(data.errors?.[0]?.message || t('invite.error'))
      toast.success(t(data.invitation?.status === 'pending_owner' ? 'invite.sentToOwner' : 'invite.sent'))
      setMobile('')
      onOpenChange(false)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('invite.error'))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="rounded-3xl sm:max-w-md" dir={dir}>
        <DialogHeader>
          <span className="mb-1 grid size-11 place-items-center rounded-2xl bg-primary/10 text-primary">
            <UserPlus aria-hidden className="size-5" />
          </span>
          <DialogTitle className="text-start">{t('invite.title')}</DialogTitle>
          <DialogDescription className="text-start leading-6">{t('invite.description')}</DialogDescription>
        </DialogHeader>

        {projects.length === 0 ? (
          <p className="rounded-2xl bg-muted p-4 text-sm text-muted-foreground">{t('invite.noProjects')}</p>
        ) : (
          <form className="flex flex-col gap-4" noValidate onSubmit={submit}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="invite-mobile">{t('invite.mobile')}</Label>
              <Input
                autoComplete="off"
                autoFocus
                className="h-11 rounded-xl text-base"
                dir="ltr"
                id="invite-mobile"
                inputMode="numeric"
                onChange={(e) => setMobile(toAsciiDigits(e.target.value).replace(/[^\d+]/g, '').slice(0, 14))}
                placeholder={digits('09121234567')}
                type="tel"
                value={digits(mobile)}
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1.4fr_1fr]">
              <div className="flex flex-col gap-2">
                <Label htmlFor="invite-project">{t('invite.project')}</Label>
                <NativeSelect
                  className={selectClass}
                  id="invite-project"
                  onChange={(e) => setProjectId(e.target.value)}
                  value={projectId}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="invite-role">{t('invite.role')}</Label>
                <NativeSelect
                  className={selectClass}
                  id="invite-role"
                  onChange={(e) => setRole(e.target.value as (typeof ROLES)[number])}
                  value={role}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {t(`invite.role.${r}`)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>
            {error && (
              <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
            <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button className="h-11 rounded-xl" onClick={() => onOpenChange(false)} type="button" variant="ghost">
                {t('common.cancel')}
              </Button>
              <Button className="h-11 rounded-xl px-5" disabled={!valid || pending} type="submit">
                {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
                {pending ? t('invite.sending') : t('invite.submit')}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
