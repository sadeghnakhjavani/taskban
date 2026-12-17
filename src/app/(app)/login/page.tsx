import { CheckCircle2, CircleCheck, CircleDashed, CircleDot, KeyRound, LayoutGrid, UserPlus } from 'lucide-react'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import React, { Suspense } from 'react'

import { LoginForm } from '@/components/forms/LoginForm'
import { BrandMark } from '@/components/shell/BrandMark'
import { LanguageSwitch } from '@/components/shell/LanguageSwitch'
import { ThemeSwitch } from '@/components/shell/ThemeSwitch'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { getI18n } from '@/lib/i18n/server'

export const metadata: Metadata = { title: 'Login' }

/** A sample board on the brand panel, so it shows what the product looks like. */
const PreviewBoard = ({ t }: { t: Awaited<ReturnType<typeof getI18n>>['t'] }) => {
  const columns = [
    { cards: [t('login.preview.card1'), t('login.preview.card2')], icon: CircleDashed, title: t('status.todo') },
    { cards: [t('login.preview.card3'), t('login.preview.card4')], icon: CircleDot, title: t('status.doing') },
    { cards: [t('login.preview.card5')], icon: CircleCheck, title: t('status.done') },
  ]
  return (
    <div aria-hidden className="grid grid-cols-3 gap-3">
      {columns.map(({ cards, icon: Icon, title }, i) => (
        <div className="flex min-w-0 flex-col gap-2" key={title}>
          <p className="flex items-center gap-2 border-b border-white/10 pb-2 text-xs font-medium text-neutral-300">
            <Icon className="size-4 shrink-0" />
            <span className="truncate">{title}</span>
          </p>
          {cards.map((card) => (
            <p
              className={`rounded-xl border border-white/10 bg-white/5 p-3 text-xs leading-5 ${i === 2 ? 'text-neutral-400 line-through' : 'text-neutral-100'}`}
              key={card}
            >
              {card}
            </p>
          ))}
        </div>
      ))}
    </div>
  )
}

export default async function Login() {
  if (await getCurrentUser()) redirect('/')
  const { t } = await getI18n()

  const points = [
    { icon: LayoutGrid, text: t('login.hero.point1') },
    { icon: UserPlus, text: t('login.hero.point2') },
    { icon: KeyRound, text: t('login.hero.point3') },
  ]

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      {/* Form side (start: right in Persian, left in English). */}
      <section className="relative flex flex-col px-4 py-6 sm:px-8">
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BrandMark />
            <span className="text-lg font-semibold tracking-tight">{t('appName')}</span>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitch compact />
            <ThemeSwitch />
          </div>
        </header>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight">{t('login.title')}</h1>
          <p className="mt-2 mb-8 leading-7 text-muted-foreground">{t('login.subtitle')}</p>
          <Suspense fallback={null}>
            <LoginForm />
          </Suspense>
          <p className="mt-8 flex items-start gap-2 rounded-2xl bg-muted/70 p-3 text-xs leading-6 text-muted-foreground">
            <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            {t('login.terms')}
          </p>
        </div>
      </section>

      {/* Brand side. */}
      <aside className="relative hidden overflow-hidden bg-neutral-950 text-white lg:flex lg:flex-col lg:justify-center lg:p-12 xl:p-16">
        <div className="relative mx-auto flex w-full max-w-xl flex-col gap-10">
          <PreviewBoard t={t} />
          <div>
            <h2 className="text-3xl leading-snug font-semibold text-balance">{t('login.hero.title')}</h2>
            <p className="mt-3 max-w-md leading-8 text-neutral-300">{t('login.hero.body')}</p>
            <ul className="mt-6 flex flex-col gap-3">
              {points.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3 text-neutral-100">
                  <span className="grid size-8 place-items-center rounded-lg bg-white/10">
                    <Icon aria-hidden className="size-4" />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </aside>
    </div>
  )
}
