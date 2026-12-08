'use client'

import { Loader2 } from 'lucide-react'
import React, { useActionState } from 'react'

import { saveName } from '@/app/(app)/actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/providers/I18n'

export const NameForm: React.FC = () => {
  const { t } = useI18n()
  const [state, action, pending] = useActionState(saveName, {})
  return (
    <form action={action} className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <label className="flex flex-1 flex-col gap-2 text-sm font-medium" htmlFor="profile-name">
        {t('dash.name.label')}
        <Input
          aria-invalid={state.error === 'invalid' || undefined}
          autoComplete="name"
          className="h-11 rounded-xl text-base"
          id="profile-name"
          maxLength={100}
          minLength={2}
          name="name"
          placeholder={t('dash.name.placeholder')}
          required
        />
      </label>
      <Button className="h-11 rounded-xl px-6" disabled={pending} type="submit">
        {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
        {pending ? t('common.saving') : t('common.save')}
      </Button>
    </form>
  )
}
