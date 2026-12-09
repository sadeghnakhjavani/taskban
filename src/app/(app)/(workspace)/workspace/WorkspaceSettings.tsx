'use client'

import { Crown, ImageUp, Loader2, LogOut, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useActionState, useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { deleteWorkspace, updateWorkspace } from '@/app/(app)/workspaceActions'
import { Card } from '@/components/shell/Page'
import { WorkspaceMark } from '@/components/shell/WorkspaceSwitcher'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { WorkspaceSummary } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'

type Member = { id: number; mobile: string; name: null | string }

const selectClass =
  'h-11 w-full cursor-pointer rounded-xl border border-input bg-background px-3 text-sm shadow-xs transition-shadow'

const ImageField: React.FC<{
  current: null | string
  disabled: boolean
  hint: string
  label: string
  name: 'avatar' | 'logo'
}> = ({ current, disabled, hint, label, name }) => {
  const { t } = useI18n()
  const [preview, setPreview] = useState<null | string>(current)
  const [cleared, setCleared] = useState(false)
  useEffect(() => setPreview(current), [current])
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`ws-${name}`}>{label}</Label>
      <div className="flex items-center gap-3">
        <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-2xl border bg-muted/40">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img alt="" className="size-full object-contain" src={preview} />
          ) : (
            <ImageUp aria-hidden className="size-5 text-muted-foreground" />
          )}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Input
            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
            className="cursor-pointer"
            disabled={disabled}
            id={`ws-${name}`}
            name={name}
            onChange={(e) => {
              const file = e.target.files?.[0]
              setCleared(false)
              setPreview(file ? URL.createObjectURL(file) : current)
            }}
            type="file"
          />
          <p className="text-xs text-muted-foreground">{hint}</p>
          {preview && !disabled && (
            <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <input
                checked={cleared}
                name={name === 'logo' ? 'clearLogo' : 'clearAvatar'}
                onChange={(e) => {
                  setCleared(e.target.checked)
                  if (e.target.checked) setPreview(null)
                }}
                type="checkbox"
                value="1"
              />
              {t('workspace.removeImage')}
            </label>
          )}
        </div>
      </div>
    </div>
  )
}

const post = async (url: string, body: unknown) => {
  const res = await fetch(url, {
    body: JSON.stringify(body ?? {}),
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  })
  const data = (await res.json().catch(() => ({}))) as { errors?: { message?: string }[] }
  if (!res.ok) throw new Error(data.errors?.[0]?.message || 'error')
}

export const WorkspaceSettings: React.FC<{
  canEdit: boolean
  hasProjects: boolean
  members: Member[]
  workspace: WorkspaceSummary
}> = ({ canEdit, hasProjects, members, workspace }) => {
  const { digits, t } = useI18n()
  const router = useRouter()
  const [state, action, saving] = useActionState(updateWorkspace, null)
  const [pending, start] = useTransition()
  const [heir, setHeir] = useState<string>(members[0] ? String(members[0].id) : '')
  const isOwner = workspace.role === 'owner'

  useEffect(() => {
    if (state?.ok) {
      toast.success(t('workspace.saved'))
      router.refresh()
    }
  }, [state, router, t])

  const run = (fn: () => Promise<void>, done: string, home = false) =>
    start(async () => {
      try {
        await fn()
        toast.success(done)
        if (home) router.push('/')
        router.refresh()
      } catch (err) {
        toast.error(err instanceof Error && err.message !== 'error' ? err.message : t('common.error'))
      }
    })

  return (
    <div className="tb-rise grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Card className="p-5 sm:p-6">
        <div className="mb-5 flex items-center gap-3">
          <WorkspaceMark className="size-12 text-sm" workspace={workspace} />
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold">{workspace.name}</h2>
            <p className="text-sm text-muted-foreground">{t(`role.${workspace.role}`)}</p>
          </div>
        </div>
        <form action={action} className="flex flex-col gap-5">
          <input name="id" type="hidden" value={workspace.id} />
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
            <div className="flex flex-col gap-2">
              <Label htmlFor="ws-name">{t('workspace.name')}</Label>
              <Input defaultValue={workspace.name} disabled={!canEdit} id="ws-name" maxLength={80} name="name" required />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="ws-color">{t('workspace.color')}</Label>
              <Input
                className="h-11 cursor-pointer p-1"
                defaultValue={workspace.color ?? '#6366f1'}
                disabled={!canEdit}
                id="ws-color"
                name="color"
                type="color"
              />
            </div>
          </div>
          <ImageField current={workspace.logoUrl} disabled={!canEdit} hint={t('workspace.logoHint')} label={t('workspace.logo')} name="logo" />
          <ImageField
            current={workspace.avatarUrl}
            disabled={!canEdit}
            hint={t('workspace.avatarHint')}
            label={t('workspace.avatar')}
            name="avatar"
          />
          {state?.error && (
            <p className="text-sm text-destructive" role="alert">
              {state.error}
            </p>
          )}
          {canEdit ? (
            <Button className="h-11 w-fit px-6" disabled={saving} type="submit">
              {saving && <Loader2 aria-hidden className="size-4 animate-spin" />}
              {t('common.save')}
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">{t('workspace.readOnly')}</p>
          )}
        </form>
      </Card>

      <div className="flex flex-col gap-4">
        {isOwner && (
          <Card className="p-5">
            <h2 className="mb-1 flex items-center gap-2 font-bold">
              <Crown aria-hidden className="size-4 text-amber-500" />
              {t('workspace.transfer.title')}
            </h2>
            <p className="mb-4 text-sm leading-6 text-muted-foreground">{t('workspace.transfer.hint')}</p>
            {members.length ? (
              <div className="flex flex-col gap-3">
                <select aria-label={t('workspace.transfer.to')} className={selectClass} onChange={(e) => setHeir(e.target.value)} value={heir}>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name || digits(m.mobile.replace(/^\+98/, '0'))}
                    </option>
                  ))}
                </select>
                <Button
                  className="h-11"
                  disabled={pending || !heir}
                  onClick={() => {
                    if (!window.confirm(t('workspace.transfer.confirm'))) return
                    run(() => post(`/api/workspaces/${workspace.id}/transfer-ownership`, { to: Number(heir) }), t('workspace.transfer.done'))
                  }}
                  type="button"
                  variant="outline"
                >
                  {t('workspace.transfer.action')}
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{t('workspace.transfer.noMembers')}</p>
            )}
          </Card>
        )}

        {isOwner ? (
          <Card className="border-destructive/30 p-5">
            <h2 className="mb-1 flex items-center gap-2 font-bold text-destructive">
              <Trash2 aria-hidden className="size-4" />
              {t('workspace.delete.title')}
            </h2>
            <p className="mb-4 text-sm leading-6 text-muted-foreground">
              {hasProjects ? t('workspace.delete.hasProjects') : t('workspace.delete.hint')}
            </p>
            <Button
              className="h-11 w-full"
              disabled={pending || hasProjects}
              onClick={() => {
                if (!window.confirm(t('workspace.delete.confirm'))) return
                run(
                  async () => {
                    const result = await deleteWorkspace(workspace.id)
                    if (result.error) throw new Error(result.error)
                  },
                  t('workspace.delete.done'),
                  true,
                )
              }}
              type="button"
              variant="destructive"
            >
              {t('workspace.delete.action')}
            </Button>
          </Card>
        ) : (
          <Card className="p-5">
            <h2 className="mb-1 flex items-center gap-2 font-bold">
              <LogOut aria-hidden className="size-4 rtl:-scale-x-100" />
              {t('workspace.leave.title')}
            </h2>
            <p className="mb-4 text-sm leading-6 text-muted-foreground">{t('workspace.leave.hint')}</p>
            <Button
              className="h-11 w-full"
              disabled={pending}
              onClick={() => {
                if (!window.confirm(t('workspace.leave.confirm'))) return
                run(() => post(`/api/workspaces/${workspace.id}/leave`, {}), t('workspace.leave.done'), true)
              }}
              type="button"
              variant="outline"
            >
              {t('workspace.leave.action')}
            </Button>
          </Card>
        )}
      </div>
    </div>
  )
}
