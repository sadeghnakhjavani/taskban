'use client'

import { Languages } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useTransition } from 'react'

import { setLocale } from '@/app/(app)/actions'
import type { Locale } from '@/lib/i18n/messages'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

const OPTIONS: { label: string; value: Locale }[] = [
  { label: 'فارسی', value: 'fa' },
  { label: 'English', value: 'en' },
]

/** Segmented fa / en control. The choice is a cookie (and the account's `locale` when signed in). */
export const LanguageSwitch: React.FC<{ className?: string; compact?: boolean }> = ({ className, compact }) => {
  const { locale, t } = useI18n()
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  return (
    <div
      aria-label={t('user.language')}
      className={cn(
        'inline-flex items-center gap-1 rounded-[10px] bg-muted p-1 text-xs',
        pending && 'opacity-70',
        className,
      )}
      role="radiogroup"
    >
      {!compact && <Languages aria-hidden className="ms-1.5 me-0.5 size-3.5 text-muted-foreground" />}
      {OPTIONS.map((option) => {
        const active = option.value === locale
        return (
          <button
            key={option.value}
            aria-checked={active}
            className={cn(
              'min-h-7 cursor-pointer rounded-md px-3 font-medium transition-colors duration-200',
              active
                ? 'bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08)] dark:bg-input'
                : 'text-muted-foreground hover:text-foreground',
            )}
            disabled={pending}
            lang={option.value}
            onClick={() => {
              if (active) return
              startTransition(async () => {
                await setLocale(option.value)
                router.refresh()
              })
            }}
            role="radio"
            type="button"
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
