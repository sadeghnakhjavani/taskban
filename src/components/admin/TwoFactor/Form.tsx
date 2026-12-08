'use client'

import React, { useRef, useState } from 'react'

import { post, RecoveryCodes, TotpSetup, useFa } from '@/components/admin/TotpDevices'
import { localizeDigits, toAsciiDigits } from '@/lib/i18n/digits'

/** The second sign-in step: a code from the app, a super-admin's recovery code, or linking a first app. */
export const TwoFactorForm: React.FC<{ email: string; mode: 'blocked' | 'code' | 'enroll'; next: string; superAdmin: boolean }> = ({
  email,
  mode,
  next,
  superAdmin,
}) => {
  const fa = useFa()
  const [code, setCode] = useState('')
  const [recovery, setRecovery] = useState(false)
  const [codes, setCodes] = useState<string[]>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<'error' | 'idle' | 'success'>('idle')
  const inputRef = useRef<HTMLInputElement>(null)
  const digits = (text: string) => localizeDigits(text, fa ? 'fa' : 'en')
  // A full page load, so the panel starts with the signed-in user.
  const go = () => window.location.assign(next)

  const send = async (value: string) => {
    setBusy(true)
    setError('')
    const res = await post('verify', { code: value, recovery })
    if (res.ok) {
      setStatus('success')
      return go()
    }
    setBusy(false)
    setError(res.message)
    setStatus('error')
    // Shake the wrong code briefly, then clear it for another try (as the customer sign-in does).
    setTimeout(() => {
      setCode('')
      setStatus('idle')
      inputRef.current?.focus()
    }, 450)
  }

  // Sign in as soon as the sixth digit arrives; a recovery code is sent with the button.
  const enter = (raw: string) => {
    if (busy || status !== 'idle') return
    setError('')
    if (recovery) return setCode(raw)
    const value = toAsciiDigits(raw).replace(/\D/g, '').slice(0, 6)
    setCode(value)
    if (value.length === 6) void send(value)
  }
  const complete = recovery ? code.trim() !== '' : code.length === 6

  return (
    <div className="two-factor" dir={fa ? 'rtl' : 'ltr'}>
      <h2>{fa ? 'ورود دومرحله‌ای' : 'Two-step sign-in'}</h2>
      <p className="two-factor__email" dir="ltr">
        {email}
      </p>
      {codes ? (
        <>
          <RecoveryCodes codes={codes} />
          <button className="two-factor__submit" onClick={go} type="button">
            {fa ? 'آن‌ها را نگه داشتم؛ ادامه' : 'I saved them; continue'}
          </button>
        </>
      ) : mode === 'enroll' ? (
        <>
          <p>
            {fa
              ? 'ورود به پنل بدون ورود دومرحله‌ای ممکن نیست. یک اپ احراز هویت (مثل Google Authenticator) روی گوشی‌تان وصل کنید. بعداً از پروفایل می‌توانید اپ‌های دیگری هم اضافه کنید.'
              : 'The panel needs two-step sign-in. Link an authenticator app (such as Google Authenticator) on your phone. You can add more apps later from your profile.'}
          </p>
          <TotpSetup needsOwnCode={false} onDone={(recoveryCodes) => (recoveryCodes ? setCodes(recoveryCodes) : go())} />
        </>
      ) : mode === 'blocked' ? (
        <p>{fa ? 'برای این حساب اپی وصل نیست. از مدیر کل بخواهید ورود دومرحله‌ای شما را ریست کند.' : 'No app is linked to this account. Ask a super-admin to reset your two-step sign-in.'}</p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (complete && !busy && status === 'idle') void send(code)
          }}
        >
          <label htmlFor="two-factor-code">
            {recovery
              ? fa
                ? 'یکی از کدهای بازیابی'
                : 'One of your recovery codes'
              : fa
                ? 'کد ۶ رقمی اپ احراز هویت'
                : 'The 6-digit code from your authenticator app'}
          </label>
          {/* Codes read left to right, also on a right-to-left page. */}
          <div className={`two-factor__code two-factor__code--${status}${recovery ? ' two-factor__code--recovery' : ''}`} dir="ltr">
            {!recovery && (
              <div aria-hidden className="two-factor__boxes">
                {Array.from({ length: 6 }, (_, index) => (
                  <span data-active={!busy && code.length === index} data-filled={index < code.length} key={index}>
                    {digits(code[index] ?? '')}
                  </span>
                ))}
              </div>
            )}
            <input
              autoComplete="one-time-code"
              autoFocus
              id="two-factor-code"
              inputMode={recovery ? 'text' : 'numeric'}
              key={String(recovery)}
              onChange={(event) => enter(event.target.value)}
              placeholder={recovery ? 'xxxxx-xxxxx' : '123456'}
              readOnly={busy}
              ref={inputRef}
              value={code}
            />
          </div>
          <p aria-live="polite" className={`two-factor__status${error ? ' two-factor__status--error' : ''}`}>
            {error || (status === 'success' ? (fa ? 'تأیید شد' : 'Verified') : busy ? (fa ? 'در حال بررسی…' : 'Checking…') : '')}
          </p>
          <button className="two-factor__submit" disabled={busy || !complete} type="submit">
            {fa ? 'ورود' : 'Sign in'}
          </button>
          {superAdmin && (
            <button
              className="two-factor__switch"
              disabled={busy}
              onClick={() => (setRecovery(!recovery), setCode(''), setError(''), setStatus('idle'))}
              type="button"
            >
              {recovery ? (fa ? 'ورود با کد اپ' : 'Use the app code') : fa ? 'ورود با کد بازیابی' : 'Use a recovery code'}
            </button>
          )}
        </form>
      )}
    </div>
  )
}
