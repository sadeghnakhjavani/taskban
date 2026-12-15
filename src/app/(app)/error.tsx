'use client'

import { RotateCw } from 'lucide-react'
import React, { useEffect } from 'react'

import { Button } from '@/components/ui/button'
import { useI18n } from '@/providers/I18n'

/** What a page shows when it throws: a plain message in the user's language, and a retry. */
export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  const { locale } = useI18n()
  const fa = locale === 'fa'
  useEffect(() => {
    console.error(error)
  }, [error])
  return (
    <div className="grid min-h-[60dvh] place-items-center p-6 text-center">
      <div className="flex max-w-md flex-col items-center gap-3">
        <h2 className="text-xl font-extrabold">{fa ? 'مشکلی پیش آمد' : 'Something went wrong'}</h2>
        <p className="text-sm leading-7 text-muted-foreground">
          {fa
            ? 'این صفحه بارگذاری نشد. ممکن است موقتی باشد؛ دوباره امتحان کنید.'
            : 'This page failed to load. It may be temporary; please try again.'}
        </p>
        <Button className="mt-2 h-11 rounded-xl px-6" onClick={() => reset()} type="button">
          <RotateCw aria-hidden className="size-4" />
          {fa ? 'تلاش دوباره' : 'Try again'}
        </Button>
      </div>
    </div>
  )
}
