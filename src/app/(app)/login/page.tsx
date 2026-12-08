import { CheckCircle2, KeyRound, LayoutGrid, UserPlus } from 'lucide-react'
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

/** Decorative board preview on the brand panel (not real data). */
const PreviewBoard = () => {
  const columns = [
    { cards: [72, 48, 60], tone: 'bg-amber-300/90' },
    { cards: [56, 80], tone: 'bg-sky-300/90' },
    { cards: [64, 40, 52], tone: 'bg-emerald-300/90' },
  ]
  return (
    <div aria-hidden className="grid grid-cols-3 gap-3 rounded-3xl border border-white/15 bg-white/[0.07] p-4 shadow-2xl shadow-black/30 backdrop-blur-md">
      {columns.map((column, i) => (
        <div key={i} className="flex flex-col gap-2.5">
          <div className="flex items-center gap-1.5">
            <span className={`size-2 rounded-full ${column.tone}`} />
            <span className="h-2 w-12 rounded-full bg-white/30" />
          </div>
          {column.cards.map((w, j) => (
            <div key={j} className="rounded-xl border border-white/10 bg-white/[0.12] p-2.5">
              <span className="block h-2 rounded-full bg-white/60" style={{ width: `${w}%` }} />
              <span className="mt-2 block h-1.5 w-1/3 rounded-full bg-white/25" />
              <div className="mt-2.5 flex -space-x-1.5 rtl:space-x-reverse">
                <span className="size-4 rounded-full bg-indigo-200 ring-2 ring-indigo-700/60" />
                {j % 2 === 0 && <span className="size-4 rounded-full bg-rose-200 ring-2 ring-indigo-700/60" />}
              </div>
            </div>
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
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_40%_at_50%_0%,color-mix(in_oklch,var(--primary)_12%,transparent),transparent)] lg:hidden"
        />
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BrandMark />
            <span className="text-lg font-extrabold tracking-tight">{t('appName')}</span>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitch compact />
            <ThemeSwitch />
          </div>
        </header>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <h1 className="text-[1.75rem] leading-tight font-extrabold tracking-tight">{t('login.title')}</h1>
          <p className="mt-2 mb-8 leading-7 text-muted-foreground">{t('login.subtitle')}</p>
          <Suspense fallback={null}>
            <LoginForm />
          </Suspense>
          <p className="mt-8 flex items-start gap-2 rounded-2xl bg-muted/70 p-3 text-xs leading-6 text-muted-foreground">
            <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            {t('login.terms')}
          </p>
        </div>
      </section>

      {/* Brand side. */}
      <aside className="relative hidden overflow-hidden bg-indigo-950 text-white lg:flex lg:flex-col lg:justify-center lg:p-12 xl:p-16">
        <div
          aria-hidden
          className="absolute inset-0 bg-[radial-gradient(70%_60%_at_20%_10%,oklch(55%_0.24_285/.75),transparent),radial-gradient(60%_50%_at_90%_90%,oklch(55%_0.2_250/.6),transparent),radial-gradient(40%_40%_at_70%_30%,oklch(60%_0.2_320/.35),transparent)]"
        />
        <div
          aria-hidden
          className="absolute inset-0 [background-image:linear-gradient(white_1px,transparent_1px),linear-gradient(90deg,white_1px,transparent_1px)] [background-size:44px_44px] opacity-[0.04]"
        />
        <div className="relative mx-auto flex w-full max-w-xl flex-col gap-10">
          <PreviewBoard />
          <div>
            <h2 className="text-3xl leading-snug font-extrabold text-balance">{t('login.hero.title')}</h2>
            <p className="mt-3 max-w-md leading-8 text-indigo-100/80">{t('login.hero.body')}</p>
            <ul className="mt-6 flex flex-col gap-3">
              {points.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3 text-indigo-50">
                  <span className="grid size-8 place-items-center rounded-lg bg-white/10 ring-1 ring-white/15">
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
