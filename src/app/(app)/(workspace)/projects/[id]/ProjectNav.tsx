'use client'

import {
  CalendarDays,
  ChartGantt,
  ChartPie,
  ImageIcon,
  ImageOff,
  Copy,
  EllipsisVertical,
  Files,
  ListTodo,
  Loader2,
  Settings,
  SquareKanban,
  Tag,
  Tags,
  Trash2,
  Users,
  type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import React, { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { copyProject, deleteProject } from '@/app/(app)/actions'
import { useShowCovers, useShowProgress, useShowTagNames } from '@/components/board/boardPrefs'
import { COLORS, ColorPicker } from '@/components/shell/CreateDialogs'
import { ProjectAvatar } from '@/components/shell/ProjectAvatar'
import { type AvatarValue, ProjectAvatarField } from '@/components/shell/ProjectAvatarField'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ScrollTabs } from '@/components/ui/scroll-tabs'
import { Textarea } from '@/components/ui/textarea'
import type { MessageKey } from '@/lib/i18n/messages'
import { isFolded, resetFolded, setFolded } from '@/lib/projectFold'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'


export type NavProject = {
  avatarUrl: null | string
  color: null | string
  description: null | string
  id: number
  name: string
}

const toolButton =
  'flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground'

/** Name, description, colour and picture; project admins only (the server checks too). */
export const SettingsDialog: React.FC<{
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  open: boolean
  project: NavProject
}> = ({ onOpenChange, open, project }) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const [name, setName] = useState(project.name)
  const [description, setDescription] = useState(project.description ?? '')
  const [color, setColor] = useState(project.color ?? COLORS[0]!)
  const [avatar, setAvatar] = useState<AvatarValue>({ url: project.avatarUrl })
  const [uploading, setUploading] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<null | string>(null)

  useEffect(() => {
    if (!open) return
    setName(project.name)
    setDescription(project.description ?? '')
    setColor(project.color ?? COLORS[0]!)
    setAvatar({ url: project.avatarUrl })
    setError(null)
  }, [open, project])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!name.trim() || pending || uploading) return
    setPending(true)
    setError(null)
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        // `avatar.id` stays undefined (left as it is) unless it was changed here.
        body: JSON.stringify({
          avatar: avatar.id,
          color,
          description: description.trim(),
          name: name.trim(),
        }),
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        method: 'PATCH',
      })
      const body = (await res.json().catch(() => ({}))) as { errors?: { message?: string }[] }
      if (!res.ok) throw new Error(body.errors?.[0]?.message || t('common.error'))
      toast.success(t('project.settings.saved'))
      onOpenChange(false)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="rounded-3xl sm:max-w-md" dir={dir}>
        <DialogHeader>
          <span className="mb-1 grid size-11 place-items-center rounded-2xl bg-primary/10 text-primary">
            <Settings aria-hidden className="size-5" />
          </span>
          <DialogTitle className="text-start">{t('project.settings.title')}</DialogTitle>
        </DialogHeader>
        <form className="flex flex-col gap-4" noValidate onSubmit={submit}>
          <div className="flex flex-col gap-2">
            <Label htmlFor="settings-name">{t('project.name')}</Label>
            <Input
              className="h-11 rounded-xl text-base"
              id="settings-name"
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
              value={name}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="settings-description">{t('project.description')}</Label>
            <Textarea
              className="min-h-20 rounded-xl"
              id="settings-description"
              onChange={(e) => setDescription(e.target.value)}
              value={description}
            />
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-foreground/80">{t('project.color')}</span>
            <ColorPicker onChange={setColor} value={color} />
          </div>
          <ProjectAvatarField
            color={color}
            name={name}
            onChange={setAvatar}
            onUploading={setUploading}
            value={avatar}
          />
          {error && (
            <p
              className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
              role="alert"
            >
              {error}
            </p>
          )}
          <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              className="h-11 rounded-xl"
              onClick={() => onOpenChange(false)}
              type="button"
              variant="ghost"
            >
              {t('common.cancel')}
            </Button>
            <Button
              className="h-11 rounded-xl px-5"
              disabled={!name.trim() || pending || uploading}
              type="submit"
            >
              {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
              {pending ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Asks before moving the project to the trash; then leaves for the project list. */
export const DeleteDialog: React.FC<{
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  open: boolean
  project: NavProject
}> = ({ onOpenChange, open, project }) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const [pending, startDelete] = useTransition()
  const [error, setError] = useState<null | string>(null)

  useEffect(() => {
    if (open) setError(null)
  }, [open])

  const remove = () =>
    startDelete(async () => {
      setError(null)
      const result = await deleteProject(project.id)
      if (result.error || !result.ok) {
        setError(result.error || t('common.error'))
        return
      }
      toast.success(t('project.delete.done'))
      // Leave first: refreshing this (now missing) project would render a 404.
      router.replace('/projects')
    })

  return (
    <Dialog onOpenChange={(next) => !pending && onOpenChange(next)} open={open}>
      <DialogContent className="rounded-3xl sm:max-w-md" dir={dir}>
        <DialogHeader>
          <span className="mb-1 grid size-11 place-items-center rounded-2xl bg-destructive/10 text-destructive">
            <Trash2 aria-hidden className="size-5" />
          </span>
          <DialogTitle className="text-start">{t('project.delete.title')}</DialogTitle>
        </DialogHeader>
        <p className="text-sm leading-7 text-muted-foreground">
          {t('project.delete.body', { name: project.name })}
        </p>
        {error && (
          <p
            className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
            role="alert"
          >
            {error}
          </p>
        )}
        <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            className="h-11 rounded-xl"
            disabled={pending}
            onClick={() => onOpenChange(false)}
            type="button"
            variant="ghost"
          >
            {t('common.cancel')}
          </Button>
          <Button
            className="h-11 rounded-xl px-5"
            disabled={pending}
            onClick={remove}
            type="button"
            variant="destructive"
          >
            {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
            {pending ? t('project.deleting') : t('project.delete.yes')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/**
 * The project's tab bar: Board, Tasks, Calendar, Gantt, Files and (admins) Labels tabs, then the list progress-bar toggle
 * (board only) and the project menu (settings, copy, delete).
 */
export const ProjectNav: React.FC<{
  canCopy: boolean
  canDelete: boolean
  canEdit: boolean
  project: NavProject
}> = ({ canCopy, canDelete, canEdit, project }) => {
  const { dir, t } = useI18n()
  const pathname = usePathname()
  const router = useRouter()
  const base = `/projects/${project.id}`
  const [showProgress, setShowProgress] = useShowProgress(project.id)
  const [showCovers, setShowCovers] = useShowCovers()
  const [showTagNames, setShowTagNames] = useShowTagNames(project.id)
  const [settings, setSettings] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [copying, startCopy] = useTransition()
  // Phones: the project's mark takes the first place in the tab row once the title row is out
  // (a tap on it brings the row back; switching projects stays in the row itself)
  // of the way: scrolled off with the page, or folded (`data-tb-compact`) by a box that scrolls
  // inside the page, such as a board list or the Gantt chart.
  const [titleGone, setTitleGone] = useState(false)

  useEffect(() => {
    const head = document.querySelector('.tb-project-head')
    if (!head) return
    const io = new IntersectionObserver(([entry]) => setTitleGone(entry!.intersectionRatio < 0.6), {
      threshold: [0, 0.6],
    })
    io.observe(head)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    const onScroll = ({ target }: Event) => {
      // Sideways scrollers (tabs, board columns) have nothing to say. Those marked
      // `data-sideways` are skipped before any measuring: reading sizes here forces a layout,
      // on every frame of the tab row's own scrolling while the mark slides in.
      if (!(target instanceof Element) || target.hasAttribute('data-sideways')) return
      if (!target.closest('main')) return
      const range = target.scrollHeight - target.clientHeight
      if (range <= 8) return
      // A box that only just overflows would fit once the row is gone, and bounce it back.
      if (target.scrollTop > 8 && range > 64) setFolded(true)
      else if (target.scrollTop <= 0) setFolded(false)
    }
    // A list that cannot scroll up any further (or at all, like a short board column) opens the
    // folded row when pulled down, as a page brings back a browser's address bar.
    let start: null | { box: Element | null; x: number; y: number } = null
    const onTouchStart = (e: TouchEvent) => {
      const touch = e.touches[0]
      const target = e.target
      start = null
      if (e.touches.length !== 1 || !touch || !(target instanceof Element)) return
      if (!isFolded() || !target.closest('main')) return
      // The nearest box that scrolls up and down, if any.
      let box: Element | null = target
      while (box && !(box.scrollHeight - box.clientHeight > 8 && /auto|scroll/.test(getComputedStyle(box).overflowY)))
        box = box.parentElement
      start = { box, x: touch.clientX, y: touch.clientY }
    }
    const onTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0]
      if (!start || !touch) return
      const dx = touch.clientX - start.x
      const dy = touch.clientY - start.y
      // A card being dragged keeps the layout still.
      if (document.querySelector('[aria-roledescription="sortable"][aria-pressed="true"]')) return
      if (dy > 24 && dy > Math.abs(dx) * 1.5 && (start.box?.scrollTop ?? 0) <= 0) {
        setFolded(false)
        start = null
      }
    }
    const onTouchEnd = () => (start = null)
    document.addEventListener('scroll', onScroll, true)
    document.addEventListener('touchstart', onTouchStart, { passive: true })
    document.addEventListener('touchmove', onTouchMove, { passive: true })
    document.addEventListener('touchend', onTouchEnd)
    document.addEventListener('touchcancel', onTouchEnd)
    return () => {
      document.removeEventListener('scroll', onScroll, true)
      document.removeEventListener('touchstart', onTouchStart)
      document.removeEventListener('touchmove', onTouchMove)
      document.removeEventListener('touchend', onTouchEnd)
      document.removeEventListener('touchcancel', onTouchEnd)
      resetFolded()
    }
  }, [pathname])

  // The mark in the tab row: a folded row opens in place; one scrolled off comes back into view.
  const showHead = () => {
    setFolded(false)
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ behavior: reduce ? 'auto' : 'smooth', top: 0 })
  }

  const tabs: { href: string; icon: LucideIcon; label: MessageKey }[] = [
    { href: base, icon: SquareKanban, label: 'project.tab.board' },
    { href: `${base}/tasks`, icon: ListTodo, label: 'project.tab.tasks' },
    { href: `${base}/calendar`, icon: CalendarDays, label: 'project.tab.calendar' },
    { href: `${base}/gantt`, icon: ChartGantt, label: 'project.tab.gantt' },
    { href: `${base}/files`, icon: Files, label: 'project.tab.files' },
    // Label management: project admins only (the page and the server check too).
    ...(canEdit
      ? [
          { href: `${base}/labels`, icon: Tags, label: 'project.tab.labels' as const },
          { href: `${base}/members`, icon: Users, label: 'project.tab.members' as const },
        ]
      : []),
    // Cards moved to the trash, for 30 days; their creator or a project admin restores them.
    { href: `${base}/trash`, icon: Trash2, label: 'project.tab.trash' },
  ]
  const onBoard = pathname === base

  const copy = () =>
    startCopy(async () => {
      if (!canCopy) {
        toast.info(t('project.copy.notAllowed'))
        return
      }
      const result = await copyProject(project.id)
      if (result.error || !result.id) {
        toast.error(result.error || t('common.error'))
        return
      }
      toast.success(t('project.copy.done'))
      router.push(`/projects/${result.id}`)
    })

  return (
    <nav
      aria-label={project.name}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b max-sm:sticky max-sm:top-0 max-sm:z-30 max-sm:-mx-4 max-sm:bg-background max-sm:px-4"
    >
      <div className="flex max-w-full min-w-0 items-end">
        <div className="tb-nav-project self-center sm:hidden" data-shown={titleGone || undefined}>
          {/* Brings the title row back: unfolds it, and scrolls the page up to it. */}
          <button
            aria-label={t('project.showHead')}
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl focus-visible:bg-muted focus-visible:outline-none"
            onClick={showHead}
            tabIndex={titleGone ? undefined : -1}
            title={t('project.showHead')}
            type="button"
          >
            <ProjectAvatar
              className="size-7 rounded-lg text-xs"
              color={project.color}
              name={project.name}
              src={project.avatarUrl}
            />
          </button>
        </div>
        <ScrollTabs className="tb-nav-tabs -mb-px flex max-w-full min-w-0 items-end gap-1 max-sm:snap-x max-sm:snap-mandatory">
          {tabs.map(({ href, icon: Icon, label }) => {
            const active = pathname === href
            return (
              <Link
                key={href}
                aria-current={active ? 'page' : undefined}
                data-shortcut="tab"
                className={cn(
                  'flex min-h-11 shrink-0 snap-start items-center gap-2 border-b-2 px-3 text-sm max-sm:min-h-10 max-sm:gap-1.5 max-sm:px-2.5 font-medium transition-colors',
                  active
                    ? 'border-foreground text-foreground'
                    : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground',
                )}
                href={href}
              >
                <Icon aria-hidden className="size-4" />
                {t(label)}
              </Link>
            )
          })}
        </ScrollTabs>
      </div>

      <div className="tb-nav-tools flex items-center gap-0.5 pb-1.5 max-sm:absolute max-sm:end-0 max-sm:-top-[2.625rem] max-sm:pb-0">
        {onBoard && (
          <button
            aria-label={t(showProgress ? 'board.progress.hide' : 'board.progress.show')}
            aria-pressed={showProgress}
            className={cn(
              toolButton,
              'size-9 justify-center px-0 max-sm:hidden',
              showProgress && 'bg-muted text-foreground',
            )}
            onClick={() => setShowProgress(!showProgress)}
            title={t(showProgress ? 'board.progress.hide' : 'board.progress.show')}
            type="button"
          >
            <ChartPie aria-hidden className="size-4" />
          </button>
        )}
        {onBoard && (
          <button
            aria-label={t(showCovers ? 'board.covers.hide' : 'board.covers.show')}
            aria-pressed={showCovers}
            className={cn(
              toolButton,
              'size-9 justify-center px-0 max-sm:hidden',
              showCovers && 'bg-muted text-foreground',
            )}
            onClick={() => setShowCovers(!showCovers)}
            title={t(showCovers ? 'board.covers.hide' : 'board.covers.show')}
            type="button"
          >
            {showCovers ? (
              <ImageIcon aria-hidden className="size-4" />
            ) : (
              <ImageOff aria-hidden className="size-4" />
            )}
          </button>
        )}
        {onBoard && (
          <button
            aria-label={t(showTagNames ? 'board.tagNames.hide' : 'board.tagNames.show')}
            aria-pressed={showTagNames}
            className={cn(
              toolButton,
              'size-9 justify-center px-0 max-sm:hidden',
              showTagNames && 'bg-muted text-foreground',
            )}
            onClick={() => setShowTagNames(!showTagNames)}
            title={t(showTagNames ? 'board.tagNames.hide' : 'board.tagNames.show')}
            type="button"
          >
            <Tag aria-hidden className="size-4" />
          </button>
        )}
        {/* Wide screens: the actions sit in the toolbar; phones keep them in the menu below. */}
        {canEdit && (
          <button
            aria-label={t('project.settings')}
            className={cn(toolButton, 'size-9 justify-center px-0 max-sm:hidden')}
            onClick={() => setSettings(true)}
            title={t('project.settings')}
            type="button"
          >
            <Settings aria-hidden className="size-4" />
          </button>
        )}
        <button
          aria-label={t(copying ? 'project.copying' : 'project.copy')}
          className={cn(toolButton, 'size-9 justify-center px-0 max-sm:hidden')}
          disabled={copying}
          onClick={copy}
          title={t(copying ? 'project.copying' : 'project.copy')}
          type="button"
        >
          {copying ? (
            <Loader2 aria-hidden className="size-4 animate-spin" />
          ) : (
            <Copy aria-hidden className="size-4" />
          )}
        </button>
        {canDelete && (
          <button
            aria-label={t('project.delete')}
            className={cn(
              toolButton,
              'size-9 justify-center px-0 hover:text-destructive max-sm:hidden',
            )}
            onClick={() => setDeleting(true)}
            title={t('project.delete')}
            type="button"
          >
            <Trash2 aria-hidden className="size-4" />
          </button>
        )}
        <DropdownMenu dir={dir} modal={false}>
          <DropdownMenuTrigger
            aria-label={t('project.menu')}
            className={cn(toolButton, 'size-9 justify-center px-0 sm:hidden')}
            title={t('project.menu')}
          >
            {copying ? (
              <Loader2 aria-hidden className="size-4 animate-spin" />
            ) : (
              <EllipsisVertical aria-hidden className="size-4" />
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {onBoard && (
              <>
                {/* Phones: the board's two view toggles live here instead of in the toolbar. */}
                <DropdownMenuCheckboxItem
                  checked={showProgress}
                  className="sm:hidden"
                  onCheckedChange={setShowProgress}
                >
                  <ChartPie aria-hidden />
                  {t(showProgress ? 'board.progress.hide' : 'board.progress.show')}
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={showCovers}
                  className="sm:hidden"
                  onCheckedChange={setShowCovers}
                >
                  <ImageIcon aria-hidden />
                  {t(showCovers ? 'board.covers.hide' : 'board.covers.show')}
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={showTagNames}
                  className="sm:hidden"
                  onCheckedChange={setShowTagNames}
                >
                  <Tag aria-hidden />
                  {t(showTagNames ? 'board.tagNames.hide' : 'board.tagNames.show')}
                </DropdownMenuCheckboxItem>
                <DropdownMenuSeparator className="sm:hidden" />
              </>
            )}
            {canEdit && (
              <DropdownMenuItem onSelect={() => setSettings(true)}>
                <Settings aria-hidden />
                {t('project.settings')}
              </DropdownMenuItem>
            )}
            {/* Always offered; without project-create rights it explains why instead. */}
            <DropdownMenuItem disabled={copying} onSelect={copy}>
              <Copy aria-hidden />
              {t(copying ? 'project.copying' : 'project.copy')}
            </DropdownMenuItem>
            {canDelete && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setDeleting(true)} variant="destructive">
                  <Trash2 aria-hidden className="text-destructive" />
                  {t('project.delete')}
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {canEdit && <SettingsDialog onOpenChange={setSettings} open={settings} project={project} />}
      {canDelete && <DeleteDialog onOpenChange={setDeleting} open={deleting} project={project} />}
    </nav>
  )
}
