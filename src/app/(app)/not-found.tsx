import Link from 'next/link'
import React from 'react'

import { Button } from '@/components/ui/button'
import { getI18n } from '@/lib/i18n/server'

export default async function NotFound() {
  const { locale } = await getI18n()
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="flex flex-col items-center gap-4">
        <p className="bg-gradient-to-b from-primary to-primary/40 bg-clip-text text-7xl font-black text-transparent">
          {locale === 'fa' ? '۴۰۴' : '404'}
        </p>
        <p className="text-muted-foreground">
          {locale === 'fa' ? 'این صفحه پیدا نشد.' : 'This page could not be found.'}
        </p>
        <Button asChild className="rounded-xl">
          <Link href="/">{locale === 'fa' ? 'بازگشت به داشبورد' : 'Back to dashboard'}</Link>
        </Button>
      </div>
    </div>
  )
}
