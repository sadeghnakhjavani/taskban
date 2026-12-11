'use client'

import { ChevronDown, ImageUp, Loader2, X } from 'lucide-react'
import { jalaaliMonthLength, toGregorian, toJalaali } from 'jalaali-js'
import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { saveProfile } from '@/app/(app)/meActions'
import { uploadMedia } from '@/components/board/mediaUpload'
import { Avatar } from '@/components/shell/Avatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useI18n } from '@/providers/I18n'

type Parts = { d: string; m: string; y: string }

export type Profile = {
  avatarUrl: null | string
  /** Gregorian `YYYY-MM-DD` (Tehran day). */
  birthDate: null | string
  email: string
  id: number
  mobile: string
  name: string
}

const pad = (n: number) => String(n).padStart(2, '0')

export const ProfileForm: React.FC<{ profile: Profile; thisYear: number }> = ({
  profile,
  thisYear,
}) => {
  const { digits, locale, t } = useI18n()
  const router = useRouter()
  const fa = locale === 'fa'

  /** The stored day in the calendar the interface uses. */
  const toParts = (iso: null | string): Parts => {
    if (!iso) return { d: '', m: '', y: '' }
    const [y, m, d] = iso.split('-').map(Number) as [number, number, number]
    if (!fa) return { d: String(d), m: String(m), y: String(y) }
    const j = toJalaali(y, m, d)
    return { d: String(j.jd), m: String(j.jm), y: String(j.jy) }
  }

  const [name, setName] = useState(profile.name)
  const [email, setEmail] = useState(profile.email)
  const [birth, setBirth] = useState<Parts>(() => toParts(profile.birthDate))
  const [avatar, setAvatar] = useState<{ id?: null | number; url: null | string }>({
    url: profile.avatarUrl,
  })
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [saving, start] = useTransition()

  const monthLength = (y: number, m: number) =>
    fa ? jalaaliMonthLength(y || 1399, m || 1) : new Date(y || 2000, m || 1, 0).getDate()

  const filled = [birth.y, birth.m, birth.d].filter(Boolean).length
  const toIso = (): null | string => {
    if (filled < 3) return null
    const [y, m] = [Number(birth.y), Number(birth.m)]
    const d = Math.min(Number(birth.d), monthLength(y, m))
    if (!fa) return `${y}-${pad(m)}-${pad(d)}`
    const g = toGregorian(y, m, d)
    return `${g.gy}-${pad(g.gm)}-${pad(g.gd)}`
  }

  const original = toParts(profile.birthDate)
  const dirty =
    name.trim() !== profile.name ||
    email.trim() !== profile.email ||
    birth.y !== original.y ||
    birth.m !== original.m ||
    birth.d !== original.d ||
    avatar.id !== undefined

  const pick = async (file: File) => {
    setUploading(true)
    try {
      const { attachment } = await uploadMedia(file, 'avatar', () => t('common.error'))
      setAvatar({ id: attachment.id, url: attachment.url })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setUploading(false)
    }
  }

  const save = (event: React.FormEvent) => {
    event.preventDefault()
    if (uploading || saving) return
    if (filled && filled < 3) return setError(t('me.birthDate.invalid'))
    start(async () => {
      const result = await saveProfile({ avatar: avatar.id, birthDate: toIso(), email, name })
      setError(result.error ?? null)
      if (result.error) return
      setAvatar((a) => ({ url: a.url }))
      toast.success(t('me.saved'))
      router.refresh()
    })
  }

  const months = Array.from({ length: 12 }, (_, i) => ({
    label: new Intl.DateTimeFormat(fa ? 'fa-IR-u-ca-persian' : 'en-US', {
      month: 'long',
      timeZone: 'UTC',
    }).format(
      // A mid-month day of the i-th month of the calendar shown.
      fa ? new Date(Date.UTC(2023, 2, 26 + i * 30.5)) : new Date(Date.UTC(2023, i, 15)),
    ),
    value: String(i + 1),
  }))
  const lastYear = fa ? thisYear - 621 : thisYear
  const options = {
    d: Array.from({ length: monthLength(Number(birth.y), Number(birth.m)) }, (_, i) => ({
      label: digits(String(i + 1)),
      value: String(i + 1),
    })),
    m: months,
    y: Array.from({ length: 100 }, (_, i) => ({
      label: digits(String(lastYear - i)),
      value: String(lastYear - i),
    })),
  }

  return (
    <form className="flex flex-col gap-5 p-5 sm:p-6" onSubmit={save}>
      <div className="flex flex-wrap items-center gap-4">
        <Avatar className="size-20 text-xl" id={profile.id} name={name || null} src={avatar.url} />
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild className="h-10 rounded-xl" variant="outline">
            <label className="cursor-pointer focus-within:ring-2 focus-within:ring-ring">
              {uploading ? (
                <Loader2 aria-hidden className="size-4 animate-spin" />
              ) : (
                <ImageUp aria-hidden className="size-4" />
              )}
              {t('me.avatar.pick')}
              <input
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="sr-only"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void pick(file)
                }}
                type="file"
              />
            </label>
          </Button>
          {avatar.url && (
            <Button
              className="h-10 rounded-xl text-muted-foreground"
              onClick={() => setAvatar({ id: null, url: null })}
              type="button"
              variant="ghost"
            >
              <X aria-hidden className="size-4" />
              {t('workspace.removeImage')}
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="me-name">{t('dash.name.label')}</Label>
          <Input
            autoComplete="name"
            className="h-11 rounded-xl"
            id="me-name"
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('dash.name.placeholder')}
            required
            value={name}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="me-email">{t('me.email')}</Label>
          <Input
            autoComplete="email"
            className="h-11 rounded-xl text-start"
            dir="ltr"
            id="me-email"
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            type="email"
            value={email}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="me-mobile">{t('me.mobile')}</Label>
          <Input
            aria-describedby="me-mobile-hint"
            className="h-11 rounded-xl text-start"
            dir="ltr"
            id="me-mobile"
            readOnly
            value={digits(profile.mobile.replace(/^\+98/, '0'))}
          />
          <p className="text-xs leading-5 text-muted-foreground" id="me-mobile-hint">
            {t('me.mobile.hint')}
          </p>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">{t('me.birthDate')}</legend>
          <div className="grid grid-cols-3 gap-2">
            {(['d', 'm', 'y'] as const).map((part) => (
              <div className="relative" key={part}>
                <select
                  aria-label={t(`me.birthDate.${part}`)}
                  className="h-11 w-full cursor-pointer appearance-none rounded-xl border bg-background ps-3 pe-9 text-sm"
                  onChange={(e) => setBirth((b) => ({ ...b, [part]: e.target.value }))}
                  value={birth[part]}
                >
                  <option value="">{t(`me.birthDate.${part}`)}</option>
                  {options[part].map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden
                  className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
              </div>
            ))}
          </div>
        </fieldset>
      </div>

      {error && (
        <p
          className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive-foreground"
          role="alert"
        >
          {error}
        </p>
      )}
      <div className="flex justify-end border-t pt-4">
        <Button
          className="h-11 w-full rounded-xl px-6 sm:w-auto"
          disabled={!dirty || saving || uploading}
          type="submit"
        >
          {saving && <Loader2 aria-hidden className="size-4 animate-spin" />}
          {t('common.save')}
        </Button>
      </div>
    </form>
  )
}
