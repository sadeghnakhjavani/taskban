'use client'

import { Moon, Sun } from 'lucide-react'
import React, { useEffect, useState } from 'react'

import { useI18n } from '@/providers/I18n'
import { useTheme } from '@/providers/Theme'
import { cn } from '@/utilities/cn'

export const ThemeSwitch: React.FC<{ className?: string }> = ({ className }) => {
  const { setTheme, theme } = useTheme()
  const { t } = useI18n()
  // The theme is only known in the browser: render the same markup as the server until mounted.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const dark = mounted && theme === 'dark'
  return (
    <button
      aria-label={`${t('user.theme')}: ${t(dark ? 'user.theme.dark' : 'user.theme.light')}`}
      className={cn(
        'grid size-9 cursor-pointer place-items-center rounded-full border bg-background/60 text-muted-foreground backdrop-blur transition-colors hover:text-foreground',
        className,
      )}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      type="button"
    >
      {dark ? <Sun aria-hidden className="size-4" /> : <Moon aria-hidden className="size-4" />}
    </button>
  )
}
