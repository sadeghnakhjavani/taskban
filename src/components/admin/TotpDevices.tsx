'use client'

import { useAuth, useDocumentInfo, useTranslation } from '@payloadcms/ui'
import React, { useCallback, useEffect, useState } from 'react'

import { localizeDigits, toAsciiDigits } from '@/lib/i18n/digits'

/**
 * Two-step sign-in in the panel (`/api/admins/totp/*`): on your own account, your authenticator
 * apps (add with a QR code or link, remove) and, for a super-admin, recovery codes; on another
 * admin's page, a super-admin's reset. `TotpSetup` is also the first-sign-in step (`TwoFactorView`).
 */

type Device = { createdAt?: string; id: number; lastUsedAt?: string; name: string }

const API = '/api/admins/totp'

export const post = async (path: string, body: unknown) => {
  const res = await fetch(`${API}/${path}`, {
    body: JSON.stringify(body),
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  })
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  return { data, ok: res.ok, message: typeof data.message === 'string' ? data.message : `Error ${res.status}` }
}

export const useFa = () => useTranslation().i18n.language === 'fa'

export const RecoveryCodes: React.FC<{ codes: string[] }> = ({ codes }) => {
  const fa = useFa()
  const [copied, setCopied] = useState(false)
  const text = codes.join('\n')
  return (
    <div className="recovery-codes">
      <strong>{fa ? 'کدهای بازیابی' : 'Recovery codes'}</strong>
      <p>
        {fa
          ? 'فقط همین یک بار نمایش داده می‌شوند. هر کد یک بار به‌جای کد اپ کار می‌کند. آن‌ها را چاپ کنید یا جایی آفلاین و امن نگه دارید.'
          : 'Shown only this once. Each works once instead of an app code. Print them or keep them somewhere safe and offline.'}
      </p>
      <ol dir="ltr">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ol>
      <div className="recovery-codes__actions">
        <button onClick={() => void navigator.clipboard?.writeText(text).then(() => setCopied(true))} type="button">
          {copied ? (fa ? 'کپی شد' : 'Copied') : fa ? 'کپی همه' : 'Copy all'}
        </button>
        <a download="recovery-codes.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(text + '\n')}`}>
          {fa ? 'دانلود فایل' : 'Download'}
        </a>
      </div>
    </div>
  )
}

/** Six code boxes over an invisible input (as on the sign-in code page); `onComplete` fires on the sixth digit. */
export const CodeBoxes: React.FC<{
  busy?: boolean
  id: string
  onChange: (value: string) => void
  onComplete?: (value: string) => void
  status?: 'error' | 'idle' | 'success'
  value: string
}> = ({ busy, id, onChange, onComplete, status = 'idle', value }) => {
  const fa = useFa()
  return (
    <div className={`two-factor__code two-factor__code--${status}`} dir="ltr">
      <div aria-hidden className="two-factor__boxes">
        {Array.from({ length: 6 }, (_, index) => (
          <span data-active={!busy && value.length === index} data-filled={index < value.length} key={index}>
            {localizeDigits(value[index] ?? '', fa ? 'fa' : 'en')}
          </span>
        ))}
      </div>
      <input
        autoComplete="one-time-code"
        id={id}
        inputMode="numeric"
        onChange={(event) => {
          const next = toAsciiDigits(event.target.value).replace(/\D/g, '').slice(0, 6)
          onChange(next)
          if (next.length === 6) onComplete?.(next)
        }}
        readOnly={busy}
        value={value}
      />
    </div>
  )
}

/** Link an app: name → QR code / link / key → a code from the app. `ownCode`: a current code when you already have an app. */
export const TotpSetup: React.FC<{ needsOwnCode: boolean; onDone: (recoveryCodes?: string[]) => void }> = ({ needsOwnCode, onDone }) => {
  const fa = useFa()
  const [name, setName] = useState('')
  const [ownCode, setOwnCode] = useState('')
  const [setup, setSetup] = useState<null | { id: number; qr: string; secret: string; uri: string }>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<'error' | 'idle' | 'success'>('idle')
  const [copied, setCopied] = useState(false)
  const num = (n: number) => localizeDigits(String(n), fa ? 'fa' : 'en')

  const start = async () => {
    setBusy(true)
    setError('')
    const res = await post('setup', { code: ownCode, name: name.trim() || (fa ? 'گوشی من' : 'My phone') })
    setBusy(false)
    if (!res.ok) return setError(res.message)
    setSetup(res.data as never)
  }
  const confirm = async (value = code) => {
    if (!setup || busy || value.length !== 6) return
    setBusy(true)
    setError('')
    const res = await post('confirm', { code: value, id: setup.id })
    if (res.ok) {
      setStatus('success')
      return onDone(res.data.recoveryCodes as string[] | undefined)
    }
    setBusy(false)
    setError(res.message)
    setStatus('error')
    setTimeout(() => (setCode(''), setStatus('idle')), 450)
  }
  const key = setup?.secret.replace(/(.{4})/g, '$1 ').trim()

  return (
    <div className="totp-setup">
      {!setup ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (!busy) void start()
          }}
        >
          <label htmlFor="totp-device-name">{fa ? 'نام دستگاه' : 'Device name'}</label>
          <input
            autoFocus
            className="totp-setup__input"
            id="totp-device-name"
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            placeholder={fa ? 'مثلاً گوشی شخصی' : 'e.g. Personal phone'}
            value={name}
          />
          {needsOwnCode && (
            <>
              <label htmlFor="totp-own-code">{fa ? 'کد فعلی یکی از اپ‌های وصل‌شده' : 'A current code from one of your linked apps'}</label>
              <CodeBoxes busy={busy} id="totp-own-code" onChange={setOwnCode} value={ownCode} />
            </>
          )}
          {error && <p className="two-factor__status two-factor__status--error">{error}</p>}
          <button className="two-factor__submit" disabled={busy || (needsOwnCode && ownCode.length !== 6)} type="submit">
            {fa ? 'ادامه' : 'Continue'}
          </button>
        </form>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void confirm()
          }}
        >
          <p className="totp-setup__step">
            <span className="totp-setup__num">{num(1)}</span>
            {fa
              ? 'در Google Authenticator (یا اپ مشابه) این کد QR را اسکن کنید.'
              : 'Scan this QR code in Google Authenticator (or a similar app).'}
          </p>
          <div className="totp-setup__qr" dangerouslySetInnerHTML={{ __html: setup.qr }} />
          <a className="totp-setup__link" href={setup.uri}>
            {fa ? 'روی همین گوشی هستید؟ باز کردن در اپ' : 'On this phone? Open in app'}
          </a>
          <div className="totp-setup__key">
            <span>{fa ? 'یا این کلید را دستی وارد کنید' : 'Or type this key by hand'}</span>
            <code dir="ltr">{key}</code>
            <button
              onClick={() => void navigator.clipboard?.writeText(setup.secret).then(() => setCopied(true))}
              type="button"
            >
              {copied ? (fa ? 'کپی شد' : 'Copied') : fa ? 'کپی کلید' : 'Copy key'}
            </button>
          </div>
          <label className="totp-setup__step" htmlFor="totp-confirm-code">
            <span className="totp-setup__num">{num(2)}</span>
            {fa ? 'کد ۶ رقمی که اپ نشان می‌دهد' : 'The 6-digit code the app shows'}
          </label>
          <CodeBoxes busy={busy} id="totp-confirm-code" onChange={setCode} onComplete={confirm} status={status} value={code} />
          <p aria-live="polite" className={`two-factor__status${error ? ' two-factor__status--error' : ''}`}>
            {error || (status === 'success' ? (fa ? 'فعال شد' : 'Turned on') : busy ? (fa ? 'در حال بررسی…' : 'Checking…') : '')}
          </p>
          <button className="two-factor__submit" disabled={busy || code.length !== 6} type="submit">
            {fa ? 'فعال کردن' : 'Turn on'}
          </button>
        </form>
      )}
    </div>
  )
}

const when = (value: string | undefined, fa: boolean) =>
  value ? new Date(value).toLocaleString(fa ? 'fa-IR-u-ca-persian' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—'

const OwnDevices: React.FC = () => {
  const fa = useFa()
  const [devices, setDevices] = useState<Device[] | null>(null)
  const [recoveryLeft, setRecoveryLeft] = useState<null | number>(null)
  const [adding, setAdding] = useState(false)
  const [code, setCode] = useState('')
  const [codes, setCodes] = useState<string[]>()
  const [error, setError] = useState('')
  const ready = code.length === 6

  const load = useCallback(async () => {
    const res = await fetch(`${API}/devices`, { credentials: 'include' })
    const data = (await res.json().catch(() => ({}))) as { devices?: Device[]; recoveryLeft?: null | number }
    setDevices(data.devices ?? [])
    setRecoveryLeft(data.recoveryLeft ?? null)
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const act = async (path: string, body: Record<string, unknown>) => {
    setError('')
    const res = await post(path, { ...body, code })
    setCode('')
    if (!res.ok) return setError(res.message)
    if (Array.isArray(res.data.recoveryCodes)) setCodes(res.data.recoveryCodes as string[])
    await load()
  }

  if (!devices) return null
  return (
    <>
      {codes && <RecoveryCodes codes={codes} />}
      {devices.length === 0 ? (
        <p className="totp-panel__muted">{fa ? 'هنوز اپی وصل نشده.' : 'No app linked yet.'}</p>
      ) : (
        <ul className="totp-panel__devices">
          {devices.map((device) => (
            <li key={device.id}>
              <div>
                <strong>{device.name}</strong>
                <span className="totp-panel__muted">
                  {fa ? 'ثبت: ' : 'Added: '}
                  {when(device.createdAt, fa)}
                  {' · '}
                  {fa ? 'آخرین استفاده: ' : 'Last used: '}
                  {when(device.lastUsedAt, fa)}
                </span>
              </div>
              {devices.length > 1 && (
                <button
                  className="totp-panel__btn totp-panel__btn--danger"
                  disabled={!ready}
                  onClick={() => act('remove', { id: device.id })}
                  title={ready ? undefined : fa ? 'اول کد فعلی اپ را وارد کنید' : 'Enter a current app code first'}
                  type="button"
                >
                  {fa ? 'حذف' : 'Remove'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!adding && devices.length > 0 && (devices.length > 1 || recoveryLeft !== null) && (
        <div className="totp-panel__confirm">
          <label htmlFor="totp-action-code">
            {fa ? 'برای حذف اپ یا ساخت کدهای بازیابی جدید، کد فعلی اپ را وارد کنید' : 'To remove an app or make new recovery codes, enter a current app code'}
          </label>
          <CodeBoxes id="totp-action-code" onChange={setCode} value={code} />
        </div>
      )}
      {!adding && recoveryLeft !== null && (
        <div className="totp-panel__row">
          <span>
            {fa ? 'کدهای بازیابی باقی‌مانده: ' : 'Recovery codes left: '}
            <b className="totp-panel__pill">{localizeDigits(String(recoveryLeft), fa ? 'fa' : 'en')}</b>
          </span>
          <button className="totp-panel__btn" disabled={!ready} onClick={() => act('recovery', {})} type="button">
            {fa ? 'ساخت کدهای جدید' : 'New recovery codes'}
          </button>
        </div>
      )}
      {error && <p className="two-factor__status two-factor__status--error">{error}</p>}
      {adding ? (
        <TotpSetup
          needsOwnCode={devices.length > 0}
          onDone={async (recovery) => {
            setAdding(false)
            if (recovery) setCodes(recovery)
            await load()
          }}
        />
      ) : (
        <button className="totp-panel__btn totp-panel__btn--primary" onClick={() => setAdding(true)} type="button">
          {fa ? '+ افزودن اپ' : '+ Add an app'}
        </button>
      )}
    </>
  )
}

const ResetOther: React.FC<{ id: number | string }> = ({ id }) => {
  const fa = useFa()
  const [code, setCode] = useState('')
  const [message, setMessage] = useState('')
  const [ok, setOk] = useState(false)
  const reset = async () => {
    if (!window.confirm(fa ? 'همهٔ اپ‌های این مدیر حذف و از حسابش خارج می‌شود. ادامه؟' : 'All of this admin’s apps are removed and they are signed out. Continue?')) return
    const res = await post('reset', { admin: id, code })
    setOk(res.ok)
    setMessage(
      res.ok
        ? fa
          ? 'ریست شد. این مدیر ۲۴ ساعت فرصت دارد با رمز وارد شود و اپ جدید وصل کند. پیش از ریست، هویتش را تلفنی یا حضوری تأیید کرده باشید.'
          : 'Reset. This admin has 24 hours to sign in with the password and link a new app.'
        : res.message,
    )
    setCode('')
  }
  return (
    <div className="totp-panel__confirm">
      <p className="totp-panel__muted">
        {fa
          ? 'اگر این مدیر گوشی‌اش را گم کرده، ورود دومرحله‌ای‌اش را ریست کنید. کد فعلی اپ خودتان لازم است.'
          : 'If this admin lost their phone, reset their two-step sign-in. Needs a current code from your own app.'}
      </p>
      <CodeBoxes id="totp-reset-code" onChange={setCode} value={code} />
      <button className="totp-panel__btn totp-panel__btn--danger" disabled={code.length !== 6} onClick={reset} type="button">
        {fa ? 'ریست ورود دومرحله‌ای' : 'Reset two-step sign-in'}
      </button>
      {message && <p className={ok ? 'totp-panel__muted' : 'two-factor__status two-factor__status--error'}>{message}</p>}
    </div>
  )
}

export const TotpDevices: React.FC = () => {
  const fa = useFa()
  const { id } = useDocumentInfo()
  const { user } = useAuth()
  if (!id || !user) return null
  const own = String(id) === String(user.id)
  const superAdmin = (user as { role?: string }).role === 'super-admin'
  if (!own && !superAdmin) return null
  return (
    <section className="field-type totp-panel">
      <h3>{fa ? 'ورود دومرحله‌ای' : 'Two-step sign-in'}</h3>
      {own ? <OwnDevices /> : <ResetOther id={id} />}
    </section>
  )
}
