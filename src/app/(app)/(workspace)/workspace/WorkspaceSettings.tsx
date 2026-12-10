'use client'

import { Check, Crown, Loader2, LogOut, Search, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { deleteWorkspace, updateWorkspace } from '@/app/(app)/workspaceActions'
import { Avatar } from '@/components/shell/Avatar'
import { ColorPicker, COLORS } from '@/components/shell/CreateDialogs'
import { Card } from '@/components/shell/Page'
import { type LogoValue, WorkspaceLogoField } from '@/components/shell/WorkspaceLogoField'
import { WorkspaceMark } from '@/components/shell/WorkspaceSwitcher'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { normalize } from '@/lib/search'
import type { WorkspaceSummary } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'

type Member = { avatarUrl: null | string; id: number; mobile: string; name: null | string }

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

/** One row of the danger zone: what it does on one side, its button on the other. */
const Row: React.FC<{ action: React.ReactNode; hint: string; icon: React.ReactNode; title: string }> = ({
  action,
  hint,
  icon,
  title,
}) => (
  <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6">
    <div className="min-w-0">
      <h3 className="flex items-center gap-2 text-sm font-bold">
        {icon}
        {title}
      </h3>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">{hint}</p>
    </div>
    <div className="shrink-0">{action}</div>
  </div>
)

export const WorkspaceSettings: React.FC<{
  hasProjects: boolean
  members: Member[]
  workspace: WorkspaceSummary
}> = ({ hasProjects, members, workspace }) => {
  const { digits, dir, t } = useI18n()
  const router = useRouter()
  const [name, setName] = useState(workspace.name)
  const [color, setColor] = useState(workspace.color ?? COLORS[0]!)
  const [logo, setLogo] = useState<LogoValue>({ url: workspace.logoUrl })
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [dialog, setDialog] = useState<'delete' | 'leave' | 'transfer' | null>(null)
  const [query, setQuery] = useState('')
  const [heir, setHeir] = useState<null | number>(null)
  const [pending, start] = useTransition()
  const [saving, startSave] = useTransition()
  const isOwner = workspace.role === 'owner'
  const dirty =
    name.trim() !== workspace.name || color !== (workspace.color ?? COLORS[0]) || logo.id !== undefined

  const phone = (m: Member) => digits(m.mobile.replace(/^\+98/, '0'))
  const q = normalize(query)
  const found = members.filter((m) => normalize(`${m.name ?? ''} ${m.mobile.replace(/^\+98/, '0')}`).includes(q))

  const save = (event: React.FormEvent) => {
    event.preventDefault()
    if (uploading || saving) return
    startSave(async () => {
      const result = await updateWorkspace(workspace.id, { color, logo: logo.id, name })
      setError(result.error ?? null)
      if (result.error) return
      setLogo((l) => ({ url: l.url }))
      toast.success(t('workspace.saved'))
      router.refresh()
    })
  }

  const run = (fn: () => Promise<void>, done: string, home = false) =>
    start(async () => {
      try {
        await fn()
        toast.success(done)
        setDialog(null)
        if (home) router.push('/')
        router.refresh()
      } catch (err) {
        toast.error(err instanceof Error && err.message !== 'error' ? err.message : t('common.error'))
      }
    })

  const confirm = {
    delete: {
      action: t('workspace.delete.action'),
      destructive: true,
      hint: t('workspace.delete.confirm'),
      run: () =>
        run(
          async () => {
            const result = await deleteWorkspace(workspace.id)
            if (result.error) throw new Error(result.error)
          },
          t('workspace.delete.done'),
          true,
        ),
      title: t('workspace.delete.title'),
    },
    leave: {
      action: t('workspace.leave.action'),
      destructive: true,
      hint: t('workspace.leave.confirm'),
      run: () => run(() => post(`/api/workspaces/${workspace.id}/leave`, {}), t('workspace.leave.done'), true),
      title: t('workspace.leave.title'),
    },
    transfer: {
      action: t('workspace.transfer.action'),
      destructive: false,
      hint: t('workspace.transfer.hint'),
      run: () =>
        run(
          () => post(`/api/workspaces/${workspace.id}/transfer-ownership`, { to: heir }),
          t('workspace.transfer.done'),
        ),
      title: t('workspace.transfer.title'),
    },
  }
  const current = dialog ? confirm[dialog] : null

  return (
    <div className="tb-stagger mx-auto flex w-full max-w-3xl flex-col gap-5">
      {isOwner ? (
        <>
          <Card className="overflow-hidden">
            <div
              className="flex items-center gap-4 border-b p-5 sm:px-6"
              style={{ background: `color-mix(in oklch, ${color} 14%, transparent)` }}
            >
              <WorkspaceMark className="size-14 rounded-2xl text-lg" workspace={{ color, logoUrl: logo.url, name }} />
              <div className="min-w-0">
                <h2 className="truncate text-lg font-bold">{name || t('workspace.name')}</h2>
                <p className="text-sm text-muted-foreground">{t(`role.${workspace.role}`)}</p>
              </div>
            </div>
            <form className="flex flex-col gap-6 p-5 sm:p-6" onSubmit={save}>
              <h2 className="font-bold">{t('workspace.general')}</h2>
              <div className="flex flex-col gap-2">
                <Label htmlFor="ws-name">{t('workspace.name')}</Label>
                <Input
                  className="h-11 rounded-xl"
                  id="ws-name"
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                  required
                  value={name}
                />
              </div>
              <WorkspaceLogoField onChange={setLogo} onUploading={setUploading} value={logo} />
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-foreground/80">{t('workspace.color')}</span>
                <ColorPicker onChange={setColor} value={color} />
              </div>
              {error && (
                <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive-foreground" role="alert">
                  {error}
                </p>
              )}
              <div className="flex justify-end border-t pt-4">
                <Button
                  className="h-11 w-full rounded-xl px-6 sm:w-auto"
                  disabled={!dirty || saving || uploading || name.trim().length < 2}
                  type="submit"
                >
                  {saving && <Loader2 aria-hidden className="size-4 animate-spin" />}
                  {t('common.save')}
                </Button>
              </div>
            </form>
          </Card>

          <section className="flex flex-col gap-2">
            <h2 className="px-1 text-sm font-bold text-muted-foreground">{t('workspace.danger')}</h2>
            <Card className="divide-y">
              <Row
                action={
                  <Button
                    className="h-10 w-full rounded-xl sm:w-auto"
                    disabled={!members.length}
                    onClick={() => {
                      setHeir(null)
                      setQuery('')
                      setDialog('transfer')
                    }}
                    type="button"
                    variant="outline"
                  >
                    {t('workspace.transfer.action')}
                  </Button>
                }
                hint={members.length ? t('workspace.transfer.hint') : t('workspace.transfer.noMembers')}
                icon={<Crown aria-hidden className="size-4 text-amber-500" />}
                title={t('workspace.transfer.title')}
              />
              <Row
                action={
                  <Button
                    className="h-10 w-full rounded-xl sm:w-auto"
                    disabled={hasProjects}
                    onClick={() => setDialog('delete')}
                    type="button"
                    variant="destructive"
                  >
                    {t('workspace.delete.action')}
                  </Button>
                }
                hint={hasProjects ? t('workspace.delete.hasProjects') : t('workspace.delete.hint')}
                icon={<Trash2 aria-hidden className="size-4 text-destructive-foreground" />}
                title={t('workspace.delete.title')}
              />
            </Card>
          </section>
        </>
      ) : (
        <Card>
          <div className="flex items-center gap-4 border-b p-5 sm:px-6">
            <WorkspaceMark className="size-14 rounded-2xl text-lg" workspace={workspace} />
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold">{workspace.name}</h2>
              <p className="text-sm text-muted-foreground">{t(`role.${workspace.role}`)}</p>
            </div>
          </div>
          <Row
            action={
              <Button
                className="h-10 w-full rounded-xl sm:w-auto"
                onClick={() => setDialog('leave')}
                type="button"
                variant="outline"
              >
                {t('workspace.leave.action')}
              </Button>
            }
            hint={t('workspace.leave.hint')}
            icon={<LogOut aria-hidden className="size-4 rtl:-scale-x-100" />}
            title={t('workspace.leave.title')}
          />
        </Card>
      )}

      <Dialog onOpenChange={(open) => !open && !pending && setDialog(null)} open={Boolean(current)}>
        {current && (
          <DialogContent className="rounded-3xl sm:max-w-md" dir={dir}>
            <DialogHeader>
              <DialogTitle className="text-start">{current.title}</DialogTitle>
              <DialogDescription className="text-start leading-6">{current.hint}</DialogDescription>
            </DialogHeader>
            {dialog === 'transfer' && (
              <div className="flex flex-col gap-2">
                <div className="relative">
                  <Search aria-hidden className="absolute start-3 top-3.5 size-4 text-muted-foreground" />
                  <Input
                    aria-label={t('workspace.transfer.search')}
                    className="h-11 rounded-xl ps-9"
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('workspace.transfer.search')}
                    value={query}
                  />
                </div>
                <ul aria-label={t('workspace.transfer.to')} className="flex max-h-64 flex-col gap-1 overflow-y-auto" role="listbox">
                  {found.map((m) => (
                    <li key={m.id}>
                      <button
                        aria-selected={heir === m.id}
                        className="flex w-full cursor-pointer items-center gap-3 rounded-xl p-2 text-start hover:bg-accent aria-selected:bg-accent"
                        onClick={() => setHeir(m.id)}
                        role="option"
                        type="button"
                      >
                        <Avatar id={m.id} name={m.name || phone(m)} src={m.avatarUrl} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{m.name || phone(m)}</span>
                          {m.name && (
                            <span className="block truncate text-xs text-muted-foreground">
                              <bdi dir="ltr">{phone(m)}</bdi>
                            </span>
                          )}
                        </span>
                        {heir === m.id && <Check aria-hidden className="size-4 text-primary" />}
                      </button>
                    </li>
                  ))}
                </ul>
                {!found.length && <p className="text-sm text-muted-foreground">{t('workspace.transfer.noMatch')}</p>}
              </div>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button className="h-11 rounded-xl" disabled={pending} onClick={() => setDialog(null)} type="button" variant="ghost">
                {t('common.cancel')}
              </Button>
              <Button
                className="h-11 rounded-xl px-5"
                disabled={pending || (dialog === 'transfer' && heir === null)}
                onClick={current.run}
                type="button"
                variant={current.destructive ? 'destructive' : 'default'}
              >
                {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
                {current.action}
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  )
}
