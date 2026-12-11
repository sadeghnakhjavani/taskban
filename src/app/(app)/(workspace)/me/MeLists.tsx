'use client'

import { Loader2, LogOut, Monitor, Smartphone, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { endOtherSessions, endSession, removeDevice } from '@/app/(app)/meActions'
import { switchWorkspace } from '@/app/(app)/workspaceActions'
import { WorkspaceMark } from '@/components/shell/WorkspaceSwitcher'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { WorkspaceSummary } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'

/** Runs one change at a time, reports a failure and refreshes the page. */
const useChange = () => {
  const { t } = useI18n()
  const router = useRouter()
  const [busy, setBusy] = useState<null | string>(null)
  const [, start] = useTransition()
  const change = (key: string, fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(key)
    start(async () => {
      try {
        const result = (await fn()) as undefined | { error?: string }
        if (result?.error) toast.error(result.error)
        else after?.()
        router.refresh()
      } catch {
        toast.error(t('common.error'))
      } finally {
        setBusy(null)
      }
    })
  }
  return { busy, change }
}

const Spinner = () => <Loader2 aria-hidden className="size-4 animate-spin" />

export const Workspaces: React.FC<{ activeId: number; workspaces: WorkspaceSummary[] }> = ({
  activeId,
  workspaces,
}) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const { busy, change } = useChange()
  const [leaving, setLeaving] = useState<null | WorkspaceSummary>(null)

  const leave = (id: number) =>
    change(
      `leave-${id}`,
      async () => {
        const res = await fetch(`/api/workspaces/${id}/leave`, {
          body: '{}',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          method: 'POST',
        })
        if (!res.ok) return { error: t('common.error') }
      },
      () => {
        setLeaving(null)
        toast.success(t('workspace.leave.done'))
      },
    )

  return (
    <>
      <ul className="divide-y">
        {workspaces.map((ws) => (
          <li className="flex flex-wrap items-center gap-3 p-5 sm:px-6" key={ws.id}>
            <WorkspaceMark className="size-11 rounded-xl" workspace={ws} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{ws.name}</p>
              <p className="text-sm text-muted-foreground">{t(`role.${ws.role}`)}</p>
            </div>
            {ws.id === activeId ? (
              <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                {t('me.workspace.active')}
              </span>
            ) : (
              <Button
                className="h-10 rounded-xl"
                disabled={busy !== null}
                onClick={() => change(`switch-${ws.id}`, () => switchWorkspace(ws.id))}
                type="button"
                variant="ghost"
              >
                {busy === `switch-${ws.id}` && <Spinner />}
                {t('me.workspace.switch')}
              </Button>
            )}
            {ws.role === 'owner' ? (
              // The settings page acts on the active workspace, so switch to this one first.
              <Button
                className="h-10 rounded-xl"
                disabled={busy !== null}
                onClick={() =>
                  change(
                    `manage-${ws.id}`,
                    () => switchWorkspace(ws.id),
                    () => router.push('/workspace'),
                  )
                }
                type="button"
                variant="outline"
              >
                {busy === `manage-${ws.id}` && <Spinner />}
                {t('me.workspace.manage')}
              </Button>
            ) : (
              <Button
                className="h-10 rounded-xl"
                disabled={busy !== null}
                onClick={() => setLeaving(ws)}
                type="button"
                variant="outline"
              >
                {t('workspace.leave.action')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Dialog
        onOpenChange={(open) => !open && busy === null && setLeaving(null)}
        open={Boolean(leaving)}
      >
        {leaving && (
          <DialogContent className="rounded-3xl sm:max-w-md" dir={dir}>
            <DialogHeader>
              <DialogTitle className="text-start">
                {t('workspace.leave.title')}: {leaving.name}
              </DialogTitle>
              <DialogDescription className="text-start leading-6">
                {t('workspace.leave.hint')}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                className="h-11 rounded-xl"
                disabled={busy !== null}
                onClick={() => setLeaving(null)}
                type="button"
                variant="ghost"
              >
                {t('common.cancel')}
              </Button>
              <Button
                className="h-11 rounded-xl px-5"
                disabled={busy !== null}
                onClick={() => leave(leaving.id)}
                type="button"
                variant="destructive"
              >
                {busy !== null && <Spinner />}
                {t('workspace.leave.action')}
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  )
}

export type SessionRow = {
  app: boolean
  current: boolean
  id: string
  since: string
  until: string
}

export const Sessions: React.FC<{ sessions: SessionRow[] }> = ({ sessions }) => {
  const { t } = useI18n()
  const { busy, change } = useChange()
  const others = sessions.filter((s) => !s.current).length
  return (
    <>
      <ul className="divide-y">
        {sessions.map((s) => {
          const Icon = s.app ? Smartphone : Monitor
          return (
            <li className="flex items-center gap-3 p-5 sm:px-6" key={s.id}>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted">
                <Icon aria-hidden className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-bold">
                  {t(s.app ? 'me.session.app' : 'me.session.web')}
                  {s.current && (
                    <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                      {t('me.session.current')}
                    </span>
                  )}
                </p>
                <p className="mt-0.5 text-sm leading-6 text-muted-foreground">
                  {t('me.session.dates', { since: s.since, until: s.until })}
                </p>
              </div>
              {!s.current && (
                <Button
                  className="h-10 rounded-xl"
                  disabled={busy !== null}
                  onClick={() => change(s.id, () => endSession(s.id))}
                  type="button"
                  variant="outline"
                >
                  {busy === s.id && <Spinner />}
                  {t('me.session.end')}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      <div className="flex flex-col gap-2 border-t p-5 sm:flex-row sm:justify-end sm:px-6">
        {others > 0 && (
          <Button
            className="h-11 rounded-xl"
            disabled={busy !== null}
            onClick={() => change('others', endOtherSessions)}
            type="button"
            variant="outline"
          >
            {busy === 'others' && <Spinner />}
            {t('me.session.endOthers')}
          </Button>
        )}
        <Button asChild className="h-11 rounded-xl" variant="destructive">
          <Link href="/logout" prefetch={false}>
            <LogOut aria-hidden className="size-4 rtl:-scale-x-100" />
            {t('user.logout')}
          </Link>
        </Button>
      </div>
    </>
  )
}

export const Devices: React.FC<{ devices: { id: number; label: string; seen: string }[] }> = ({
  devices,
}) => {
  const { t } = useI18n()
  const { busy, change } = useChange()
  if (!devices.length)
    return (
      <p className="p-5 text-sm leading-6 text-muted-foreground sm:px-6">{t('me.devices.empty')}</p>
    )
  return (
    <ul className="divide-y">
      {devices.map((d) => (
        <li className="flex items-center gap-3 p-5 sm:px-6" key={d.id}>
          <Smartphone aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">{d.label}</p>
            <p className="text-sm text-muted-foreground">{d.seen}</p>
          </div>
          <Button
            aria-label={`${t('me.devices.remove')}: ${d.label}`}
            className="size-10 rounded-xl"
            disabled={busy !== null}
            onClick={() => change(String(d.id), () => removeDevice(d.id))}
            size="icon"
            type="button"
            variant="ghost"
          >
            {busy === String(d.id) ? <Spinner /> : <X aria-hidden className="size-4" />}
          </Button>
        </li>
      ))}
    </ul>
  )
}
