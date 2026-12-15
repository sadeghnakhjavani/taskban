import configPromise from '@payload-config'
import {
  ArrowUpRight,
  Bell,
  Blocks,
  Bot,
  Building2,
  CalendarCog,
  CalendarRange,
  Download,
  type LucideIcon,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TriangleAlert,
  UserRound,
  WalletCards,
} from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getPayload } from 'payload'
import React from 'react'

import { FREE_PLAN, freePlanUsage } from '@/access/taskban/freePlan'
import { Avatar } from '@/components/shell/Avatar'
import { LanguageSwitch } from '@/components/shell/LanguageSwitch'
import { Card, PageHeader } from '@/components/shell/Page'
import { ThemeSwitch } from '@/components/shell/ThemeSwitch'
import { ScrollTabs } from '@/components/ui/scroll-tabs'
import { cn } from '@/utilities/cn'
import { localizeDigits } from '@/lib/i18n/digits'
import { userReq } from '@/lib/auth/userReq'
import { getMemberships } from '@/lib/workspace'

import { pageContext } from '../session'
import { ComingSoon } from './ComingSoon'
import { Devices, Sessions, Workspaces } from './MeLists'
import { ProfileForm } from './ProfileForm'

export const metadata: Metadata = { title: 'My account' }

const SECTIONS = [
  'profile',
  'plan',
  'workspaces',
  'preferences',
  'notifications',
  'security',
  'apps',
  'danger',
] as const

type SectionId = (typeof SECTIONS)[number]

const TAB_ICONS: Record<SectionId, LucideIcon> = {
  apps: Blocks,
  danger: TriangleAlert,
  notifications: Bell,
  plan: WalletCards,
  preferences: SlidersHorizontal,
  profile: UserRound,
  security: ShieldCheck,
  workspaces: Building2,
}

const Section: React.FC<{
  children: React.ReactNode
  hint?: string
  id: SectionId
  title: string
}> = ({ children, hint, id, title }) => (
  <section aria-labelledby={`${id}-title`} className="flex scroll-mt-20 flex-col gap-2" id={id}>
    <div className="px-1">
      <h2 className="font-bold" id={`${id}-title`}>
        {title}
      </h2>
      {hint && <p className="text-sm leading-6 text-muted-foreground">{hint}</p>}
    </div>
    <Card className="divide-y overflow-hidden">{children}</Card>
  </section>
)

const Meter: React.FC<{ label: string; text: string; value: number }> = ({
  label,
  text,
  value,
}) => (
  <div>
    <div className="mb-1.5 flex justify-between gap-2 text-sm">
      <span>{label}</span>
      <span className="text-muted-foreground tabular-nums">{text}</span>
    </div>
    <div className="h-2 overflow-hidden rounded-full bg-muted">
      <div
        className="h-full rounded-full bg-primary"
        style={{ width: `${Math.min(100, value * 100)}%` }}
      />
    </div>
  </div>
)

/** The signed-in person's own account: profile, plan, workspaces, preferences and security. */
export default async function MePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>
}) {
  const requested = (await searchParams).tab
  const tab: SectionId = SECTIONS.find((id) => id === requested) ?? 'profile'
  const { locale, t, user, workspace } = await pageContext()
  const payload = await getPayload({ config: configPromise })
  const memberships = await getMemberships(user)
  const owned = memberships.filter((w) => w.role === 'owner')
  const free = (user.plan ?? 'free') === 'free'

  const [account, usage, devices] = await Promise.all([
    // Sessions are hidden from the user's own reads: only the fields below leave the server.
    payload.findByID({ collection: 'users', id: user.id, depth: 1, overrideAccess: true }),
    freePlanUsage(await userReq(user), owned[0]?.id ?? null),
    payload.find({
      collection: 'device-tokens',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      sort: '-updatedAt',
      user,
      where: { user: { equals: user.id } },
    }),
  ])

  const date = (value: Date | string) =>
    new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', {
      dateStyle: 'medium',
      timeZone: 'Asia/Tehran',
    }).format(new Date(value))
  const day = (value: Date | string) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(new Date(value))

  const avatarUrl =
    typeof account.avatar === 'object' && account.avatar ? (account.avatar.url ?? null) : null
  const name = account.name ?? ''
  const mobile = localizeDigits(account.mobile.replace(/^\+98/, '0'), locale)
  const sid = (user as { _sid?: string })._sid
  const now = new Date()
  const sessions = (account.sessions ?? [])
    .filter((s) => new Date(s.expiresAt) > now)
    .map((s) => ({
      app: Boolean(s.refreshHash),
      current: s.id === sid,
      id: s.id!,
      since: date(s.createdAt),
      until: date(s.expiresAt),
    }))
    // This browser first, then the newest.
    .reverse()
    .sort((a, b) => Number(b.current) - Number(a.current))

  const meter = (label: string, used: number, limit: number) => (
    <Meter
      label={label}
      text={
        free
          ? t('plan.usage', { limit, used: Math.min(used, limit) })
          : t('me.plan.unlimited', { used })
      }
      value={free ? used / limit : 0}
    />
  )
  const soon = t('common.soon')

  return (
    <>
      <PageHeader subtitle={t('me.subtitle')} title={t('me.title')} />
      {/* The header, tabs and content take 60% of the width from the start side (the right in Farsi) on wide screens. */}
      <div className="flex w-full flex-col gap-6 lg:w-3/5">
        <div className="tb-stagger flex min-w-0 flex-col gap-6">
          <Card className="flex flex-wrap items-center gap-4 bg-gradient-to-br from-primary/10 to-transparent p-5 sm:p-6">
            <Avatar
              className="size-16 text-lg"
              id={account.id}
              name={name || null}
              src={avatarUrl}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-bold">{name || t('team.noName')}</p>
              <p className="text-sm leading-6 text-muted-foreground tabular-nums" dir="ltr">
                {mobile}
              </p>
              <p className="text-sm leading-6 text-muted-foreground">
                {t('me.since', { date: date(account.createdAt) })}
                {account.lastLoginAt &&
                  ` · ${t('me.lastLogin', { date: date(account.lastLoginAt) })}`}
              </p>
            </div>
            <a
              className="rounded-full bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-700 dark:text-amber-300"
              href="/me?tab=plan"
            >
              {t(free ? 'plan.free' : 'plan.pro')}
            </a>
          </Card>

          <nav aria-label={t('me.title')} className="border-b">
            <ScrollTabs className="-mb-px flex items-end gap-1">
              {SECTIONS.map((id) => {
                const Icon = TAB_ICONS[id]
                const active = id === tab
                return (
                  <Link
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition-colors',
                      active
                        ? 'border-primary text-primary'
                        : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground',
                    )}
                    href={id === 'profile' ? '/me' : `/me?tab=${id}`}
                    key={id}
                    replace
                    scroll={false}
                  >
                    <Icon aria-hidden className="size-4" />
                    {t(`me.nav.${id}`)}
                  </Link>
                )
              })}
            </ScrollTabs>
          </nav>

          {tab === 'profile' && (
            <Section id="profile" title={t('me.nav.profile')}>
              {/* Remounts when the language changes: its date fields are in that calendar. */}
              <ProfileForm
                key={`${locale}:${account.birthDate ?? ''}`}
                profile={{
                  avatarUrl,
                  birthDate: account.birthDate ? day(account.birthDate) : null,
                  email: account.email ?? '',
                  id: account.id,
                  name,
                }}
                thisYear={Number(day(now).slice(0, 4))}
              />
            </Section>
          )}

          {tab === 'plan' && (
            <Section id="plan" title={t('me.nav.plan')}>
              <div className="flex flex-col gap-4 p-5 sm:p-6">
                <p className="font-bold">{t(free ? 'plan.free' : 'plan.pro')}</p>
                {meter(t('me.plan.workspaces'), owned.length, FREE_PLAN.workspaces)}
                {owned.length > 0 && meter(t('nav.projects'), usage.projects, FREE_PLAN.projects)}
                {meter(t('nav.notes'), usage.notes, FREE_PLAN.notes)}
              </div>
              {free && (
                <ComingSoon
                  badge={soon}
                  hint={t('me.upgrade.hint')}
                  icon={Sparkles}
                  title={t('me.upgrade')}
                />
              )}
            </Section>
          )}

          {tab === 'workspaces' && (
            <Section id="workspaces" title={t('me.nav.workspaces')}>
              <Workspaces activeId={workspace.active.id} workspaces={memberships} />
            </Section>
          )}

          {tab === 'preferences' && (
            <Section id="preferences" title={t('me.nav.preferences')}>
              <div className="flex items-center justify-between gap-3 p-5 sm:px-6">
                <span className="text-sm font-bold">{t('user.language')}</span>
                <LanguageSwitch />
              </div>
              <div className="flex items-center justify-between gap-3 p-5 sm:px-6">
                <span className="text-sm font-bold">{t('user.theme')}</span>
                <ThemeSwitch />
              </div>
              <ComingSoon
                badge={soon}
                hint={t('me.calendarPrefs.hint')}
                icon={CalendarCog}
                title={t('me.calendarPrefs')}
              />
            </Section>
          )}

          {tab === 'notifications' && (
            <Section
              hint={t('me.devices.hint')}
              id="notifications"
              title={t('me.nav.notifications')}
            >
              <Devices
                devices={devices.docs.map((d) => ({
                  id: d.id,
                  label: [d.platform, d.provider].filter(Boolean).join(' · '),
                  seen: date(d.updatedAt),
                }))}
              />
              <ComingSoon
                badge={soon}
                hint={t('me.notifyPrefs.hint')}
                icon={Bell}
                title={t('me.notifyPrefs')}
              />
            </Section>
          )}

          {tab === 'security' && (
            <Section hint={t('me.session.hint')} id="security" title={t('me.nav.security')}>
              <Sessions sessions={sessions} />
            </Section>
          )}

          {tab === 'apps' && (
            <Section id="apps" title={t('me.nav.apps')}>
              <Link
                className="group flex items-center gap-3 p-5 hover:bg-muted/50 sm:px-6"
                href="/calendar"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-500/10 text-sky-500">
                  <CalendarRange aria-hidden className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">{t('me.google')}</span>
                  <span className="block text-sm leading-6 text-muted-foreground">
                    {t('me.google.hint')}
                  </span>
                </span>
                <ArrowUpRight
                  aria-hidden
                  className="size-4 text-muted-foreground rtl:-scale-x-100"
                />
              </Link>
              <Link
                className="group flex items-center gap-3 p-5 hover:bg-muted/50 sm:px-6"
                href="/me/mcp"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-500/10 text-violet-500">
                  <Bot aria-hidden className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">{t('me.mcp')}</span>
                  <span className="block text-sm leading-6 text-muted-foreground">
                    {t('me.mcp.hint')}
                  </span>
                </span>
                <ArrowUpRight
                  aria-hidden
                  className="size-4 text-muted-foreground rtl:-scale-x-100"
                />
              </Link>
            </Section>
          )}

          {tab === 'danger' && (
            <Section id="danger" title={t('me.nav.danger')}>
              <ComingSoon
                badge={soon}
                hint={t('me.export.hint')}
                icon={Download}
                title={t('me.export')}
              />
              <ComingSoon
                badge={soon}
                hint={t('me.delete.hint')}
                icon={Trash2}
                title={t('me.delete')}
              />
            </Section>
          )}
        </div>
      </div>
    </>
  )
}
