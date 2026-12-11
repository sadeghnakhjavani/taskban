import configPromise from '@payload-config'
import { CalendarClock, CheckCircle2, Circle, ExternalLink, FileText, FolderKanban, Globe, ListChecks, ListTodo, MapPin } from 'lucide-react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import React, { cache } from 'react'

import { relId } from '@/access/taskban/roles'
import { Avatar } from '@/components/shell/Avatar'
import { BrandMark } from '@/components/shell/BrandMark'
import { getI18n } from '@/lib/i18n/server'
import { formatNumber } from '@/lib/i18n/messages'
import { toMeetingRow } from '@/lib/meetings'
import { cn } from '@/utilities/cn'

/** A token as `setMeetingShare` makes it: 24 URL-safe characters. */
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/

/** The shared meeting, or null when the link is wrong or was turned off. */
const loadShared = cache(async (token: string) => {
  if (!TOKEN.test(token)) return null
  const payload = await getPayload({ config: configPromise })
  const { docs } = await payload.find({
    collection: 'meetings',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: { and: [{ shareToken: { equals: token } }, { trashedAt: { exists: false } }] },
  })
  const doc = docs[0]
  if (!doc) return null
  const meeting = toMeetingRow(doc)
  // Names only: no phone numbers, photos or ids beyond what the page needs.
  const ids = [...new Set([...meeting.attendees.map((a) => a.user), ...meeting.actionItems.flatMap((a) => (a.assignee ? [a.assignee] : []))])]
  const [users, workspace, project] = await Promise.all([
    ids.length
      ? payload.find({ collection: 'users', depth: 0, overrideAccess: true, pagination: false, select: { name: true }, where: { id: { in: ids } } })
      : { docs: [] },
    payload.findByID({ collection: 'workspaces', depth: 0, id: meeting.workspace, overrideAccess: true, select: { name: true } }),
    meeting.project
      ? payload.findByID({ collection: 'projects', depth: 0, disableErrors: true, id: meeting.project, overrideAccess: true, select: { name: true } })
      : null,
  ])
  return {
    meeting,
    names: new Map(users.docs.map((u) => [u.id, u.name?.trim() || null])),
    project: project?.name ?? null,
    workspace: workspace.name,
  }
})

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const shared = await loadShared((await params).token)
  return { robots: { follow: false, index: false }, title: shared?.meeting.title ?? 'Meeting' }
}

/** A meeting anyone with its public link may read; no sign-in, nothing editable. */
export default async function PublicMeetingPage({ params }: { params: Promise<{ token: string }> }) {
  const shared = await loadShared((await params).token)
  if (!shared) notFound()
  const { meeting, names, project, workspace } = shared
  const { locale, t } = await getI18n()
  const tag = locale === 'fa' ? 'fa-IR' : 'en-US'
  const zone = { timeZone: 'Asia/Tehran' } as const
  // Weekday, then the date: "چهارشنبه ۱۸ آذر ۱۴۰۵".
  const weekday = new Intl.DateTimeFormat(tag, { ...zone, weekday: 'long' })
  const date = new Intl.DateTimeFormat(tag, { ...zone, day: 'numeric', month: 'long', year: 'numeric' })
  const day = { format: (d: Date) => `${weekday.format(d)} ${date.format(d)}` }
  const clock = new Intl.DateTimeFormat(tag, { ...zone, hour: '2-digit', hour12: false, minute: '2-digit' })
  const start = new Date(meeting.start)
  const end = meeting.end ? new Date(meeting.end) : null
  const held = (end ?? start).getTime() < Date.now()
  const nameOf = (id: null | number) => (id ? (names.get(id) ?? t('meetings.public.member')) : null)
  const isUrl = /^https?:\/\/\S+$/i.test(meeting.location.trim())
  const done = meeting.actionItems.filter((a) => a.done).length
  const num = (n: number) => formatNumber(n, locale)

  const card = 'flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:p-5'
  const heading = (Icon: React.ElementType, title: string, extra?: React.ReactNode) => (
    <h2 className="flex items-center gap-2 text-base font-bold">
      <span className="grid size-8 place-items-center rounded-lg bg-orange-500/12 text-orange-600 dark:text-orange-300">
        <Icon aria-hidden className="size-4" />
      </span>
      {title}
      {extra}
    </h2>
  )
  const text = (body: string) =>
    body.trim() ? (
      <p className="leading-8 whitespace-pre-wrap" dir="auto">
        {body}
      </p>
    ) : (
      <p className="text-sm text-muted-foreground">{t('meetings.public.none')}</p>
    )

  return (
    <div className="tb-page min-h-dvh bg-background">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-6 sm:px-6 sm:py-10">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 font-extrabold">
            <BrandMark className="size-8" />
            {t('appName')}
          </span>
          <span className="flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
            <Globe aria-hidden className="size-3.5" />
            {t('meetings.public.badge')}
          </span>
        </div>

        <header className="tb-rise relative overflow-hidden rounded-3xl bg-indigo-950 px-5 py-6 text-white sm:px-7">
          <div
            aria-hidden
            className="absolute inset-0 bg-[radial-gradient(50%_120%_at_0%_0%,oklch(60%_0.19_50/.55),transparent),radial-gradient(40%_120%_at_100%_100%,oklch(55%_0.2_285/.6),transparent)]"
          />
          <div className="relative flex flex-col gap-3">
            <span className="w-fit rounded-full bg-white/10 px-3 py-1 text-xs font-semibold ring-1 ring-white/15">
              {t(held ? 'meetings.status.done' : 'meetings.status.upcoming')}
            </span>
            <h1 className="text-2xl font-extrabold sm:text-3xl" dir="auto">
              {meeting.title}
            </h1>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-indigo-100/90">
              <span className="flex items-center gap-1.5">
                <CalendarClock aria-hidden className="size-4" />
                {day.format(start)}، <span className="tabular-nums">{clock.format(start)}{end ? ` – ${clock.format(end)}` : ''}</span>
              </span>
              {meeting.location &&
                (isUrl ? (
                  <a className="flex items-center gap-1.5 font-semibold text-white underline-offset-4 hover:underline" href={meeting.location} rel="noreferrer noopener" target="_blank">
                    <ExternalLink aria-hidden className="size-4" />
                    {t('meetings.join')}
                  </a>
                ) : (
                  <span className="flex items-center gap-1.5" dir="auto">
                    <MapPin aria-hidden className="size-4" />
                    {meeting.location}
                  </span>
                ))}
              <span className="flex items-center gap-1.5">
                <FolderKanban aria-hidden className="size-4" />
                {project ? `${workspace} · ${project}` : workspace}
              </span>
            </div>
          </div>
        </header>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="tb-stagger flex min-w-0 flex-col gap-4">
            {held && <section className={cn(card, 'border-emerald-500/30')}>{heading(FileText, t('meetings.minutes'))}{text(meeting.minutes)}</section>}
            <section className={card}>{heading(ListTodo, t('meetings.agenda'))}{text(meeting.agenda)}</section>
            {meeting.actionItems.length > 0 && (
              <section className={card}>
                {heading(
                  ListChecks,
                  t('meetings.actions'),
                  <span className="ms-auto text-sm font-medium text-muted-foreground tabular-nums">
                    {num(done)}/{num(meeting.actionItems.length)}
                  </span>,
                )}
                <ul className="flex flex-col gap-1.5">
                  {meeting.actionItems.map((item, i) => (
                    <li className="flex items-center gap-2.5 rounded-xl border bg-background/60 px-3 py-2" key={item.id ?? i}>
                      {item.done ? (
                        <CheckCircle2 aria-hidden className="size-4 shrink-0 text-emerald-500" />
                      ) : (
                        <Circle aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                      )}
                      <span className={cn('min-w-0 flex-1 text-sm', item.done && 'text-muted-foreground line-through')} dir="auto">
                        {item.text}
                      </span>
                      {item.assignee && <span className="shrink-0 text-xs text-muted-foreground">{nameOf(item.assignee)}</span>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {!held && meeting.minutes.trim() && <section className={card}>{heading(FileText, t('meetings.minutes'))}{text(meeting.minutes)}</section>}
          </div>

          <aside className="tb-stagger flex flex-col gap-4">
            <section className={card}>
              <h2 className="flex items-center justify-between text-base font-bold">
                {t('meetings.attendees')}
                <span className="text-sm font-medium text-muted-foreground">{num(meeting.attendees.length)}</span>
              </h2>
              <ul className="flex flex-col gap-1">
                {meeting.attendees.map(({ present, user }) => (
                  <li className="flex items-center gap-2.5 py-1" key={user}>
                    <Avatar className={cn('size-8', held && !present && 'opacity-50')} id={user} name={names.get(user) ?? null} />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium" dir="auto">
                      {nameOf(user)}
                    </span>
                    {held && (
                      <span className={cn('text-xs', present ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground')}>
                        {t(present ? 'meetings.present' : 'meetings.absent')}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
            {meeting.guests.length > 0 && (
              <section className={card}>
                <h2 className="text-base font-bold">{t('meetings.guests')}</h2>
                <ul className="flex flex-wrap gap-1.5">
                  {meeting.guests.map((name, i) => (
                    <li className="rounded-full bg-muted px-3 py-1 text-sm" dir="auto" key={`${name}${i}`}>
                      {name}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        </div>

        <p className="pt-4 text-center text-xs text-muted-foreground">{t('meetings.public.footer')}</p>
      </div>
    </div>
  )
}
