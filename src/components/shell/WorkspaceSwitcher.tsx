'use client'

import { Check, ChevronsUpDown, Loader2, Plus, Settings2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { createWorkspace, switchWorkspace } from '@/app/(app)/workspaceActions'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { WorkspaceSummary } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

const initials = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  return parts.length === 1 ? parts[0]!.slice(0, 2) : `${parts[0]![0]}${parts[1]![0]}`
}

/** A workspace's avatar (or logo), else its initials on its colour. */
export const WorkspaceMark: React.FC<{
  className?: string
  workspace: Pick<WorkspaceSummary, 'avatarUrl' | 'color' | 'id' | 'logoUrl' | 'name'>
}> = ({ className, workspace }) => {
  const src = workspace.avatarUrl ?? workspace.logoUrl
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt="" className={cn('size-9 shrink-0 rounded-xl object-cover ring-1 ring-border', className)} src={src} />
  ) : (
    <span
      aria-hidden
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-slate-500 to-slate-700 text-xs font-bold text-white uppercase',
        className,
      )}
      style={workspace.color ? { background: workspace.color } : undefined}
    >
      {initials(workspace.name)}
    </span>
  )
}

const CreateWorkspaceDialog: React.FC<{ onOpenChange: (open: boolean) => void; open: boolean }> = ({
  onOpenChange,
  open,
}) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const [name, setName] = useState('')
  const [error, setError] = useState<null | string>(null)
  const [pending, start] = useTransition()

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    start(async () => {
      const result = await createWorkspace(name)
      if (result.error) return setError(result.error)
      toast.success(t('workspace.created'))
      setName('')
      onOpenChange(false)
      router.push('/')
      router.refresh()
    })
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent dir={dir}>
        <DialogHeader>
          <DialogTitle>{t('workspace.new')}</DialogTitle>
          <DialogDescription>{t('workspace.newHint')}</DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <div className="flex flex-col gap-2">
            <Label htmlFor="ws-name">{t('workspace.name')}</Label>
            <Input
              autoFocus
              id="ws-name"
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
              required
              value={name}
            />
          </div>
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          <Button className="h-11" disabled={pending || name.trim().length < 2} type="submit">
            {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
            {t('workspace.create')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** The workspace drawer under the TaskBan logo: shows the active workspace and switches it. */
export const WorkspaceSwitcher: React.FC<{
  active: WorkspaceSummary
  canCreate: boolean
  onNavigate?: () => void
  workspaces: WorkspaceSummary[]
}> = ({ active, canCreate, onNavigate, workspaces }) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const [creating, setCreating] = useState(false)
  const [pending, start] = useTransition()

  const choose = (id: number) => {
    if (id === active.id) return
    start(async () => {
      const result = await switchWorkspace(id)
      if (result.error) return void toast.error(t('common.error'))
      onNavigate?.()
      // Pages of the old workspace (a project, its tasks) make no sense in the new one.
      router.push('/')
      router.refresh()
    })
  }

  return (
    <>
      <DropdownMenu dir={dir}>
        <DropdownMenuTrigger asChild>
          <button
            aria-label={t('workspace.switch')}
            className="group flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-sidebar-border bg-sidebar-accent/40 p-2 text-start transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            type="button"
          >
            <WorkspaceMark workspace={active} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-sidebar-accent-foreground">{active.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{t(`role.${active.role}`)}</span>
            </span>
            {pending ? (
              <Loader2 aria-hidden className="size-4 animate-spin text-muted-foreground" />
            ) : (
              <ChevronsUpDown aria-hidden className="size-4 text-muted-foreground" />
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-60">
          <DropdownMenuLabel className="text-xs text-muted-foreground">{t('workspace.list')}</DropdownMenuLabel>
          {workspaces.map((ws) => (
            <DropdownMenuItem className="gap-3 py-2" key={ws.id} onSelect={() => choose(ws.id)}>
              <WorkspaceMark className="size-7 rounded-lg text-[0.6rem]" workspace={ws} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{ws.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{t(`role.${ws.role}`)}</span>
              </span>
              {ws.id === active.id && <Check aria-hidden className="size-4 text-primary" />}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild className="gap-3">
            <Link href="/workspace" onClick={onNavigate}>
              <Settings2 aria-hidden className="size-4" />
              {t('workspace.settings')}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            className="gap-3"
            disabled={!canCreate}
            onSelect={() => setCreating(true)}
            title={canCreate ? undefined : t('workspace.limit')}
          >
            <Plus aria-hidden className="size-4" />
            {t('workspace.new')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CreateWorkspaceDialog onOpenChange={setCreating} open={creating} />
    </>
  )
}
