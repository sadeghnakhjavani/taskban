'use client'

import { Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toAsciiDigits } from '@/lib/i18n/digits'
import { useI18n } from '@/providers/I18n'
import { AuthRequestError, useAuth } from '@/providers/Auth'
import { cn } from '@/utilities/cn'
import { Check, Copy, Loader2 } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { getSafeRedirect } from 'payload/shared'
import React, { useEffect, useMemo, useRef, useState } from 'react'

/** The national number (9xxxxxxxxx) from what was typed: with or without 0, 98 or 0098. */
const nationalDigits = (value: string) => {
  let digits = toAsciiDigits(value).replace(/\D/g, '')
  if (digits.startsWith('0098')) digits = digits.slice(4)
  else if (digits.startsWith('98') && digits.length > 10) digits = digits.slice(2)
  if (digits.startsWith('0')) digits = digits.slice(1)
  return digits
}

/**
 * Mobile + one-time code sign-in and sign-up in one (ported from Shopedia's OtpLoginForm): a new
 * number's first code creates a free-plan account. Validation here is UX only; the server checks again.
 */
export const LoginForm: React.FC = () => {
  const { requestOtp, verifyOtp } = useAuth()
  const { digits, dir, t } = useI18n()
  const errorText = (error: unknown) =>
    error instanceof AuthRequestError ? error.message : t('login.error')
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirectTo = useMemo(
    () =>
      getSafeRedirect({
        fallbackTo: '/',
        redirectTo: searchParams.get('next') ?? searchParams.get('redirect') ?? '',
      }),
    [searchParams],
  )

  const [step, setStep] = useState<'code' | 'mobile'>('mobile')
  const [mobileInput, setMobileInput] = useState('')
  const national = nationalDigits(mobileInput)
  const [code, setCode] = useState('')
  const [status, setStatus] = useState<'error' | 'idle' | 'success'>('idle')
  const [devCode, setDevCode] = useState<string>()
  const [copied, setCopied] = useState(false)
  // Dev only: puts the printed one-time code on the clipboard (ASCII digits, ready to paste).
  const copyDevCode = async () => {
    if (!devCode) return
    try {
      await navigator.clipboard.writeText(toAsciiDigits(devCode))
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // No clipboard (insecure context): the code is still on screen.
    }
  }
  const [channel, setChannel] = useState<'bale' | 'sms'>()
  const [error, setError] = useState<null | string>(null)
  const [pending, setPending] = useState(false)
  const [resendIn, setResendIn] = useState(0)
  const codeInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (resendIn <= 0) return
    const timer = setTimeout(() => setResendIn((seconds) => seconds - 1), 1000)
    return () => clearTimeout(timer)
  }, [resendIn])

  const mobileValid = /^9\d{9}$/.test(national)

  const sendCode = async () => {
    setPending(true)
    setError(null)
    try {
      const result = await requestOtp(`+98${national}`)
      setStep('code')
      setCode('')
      setStatus('idle')
      setResendIn(result.resendInSeconds)
      setDevCode(result.devCode)
      setChannel(result.channel)
    } catch (err) {
      setError(errorText(err))
      if (err instanceof AuthRequestError && err.retryAfterSeconds)
        setResendIn(err.retryAfterSeconds)
    } finally {
      setPending(false)
    }
  }

  const submitCode = async (value: string) => {
    setPending(true)
    setError(null)
    try {
      await verifyOtp({ code: value, mobile: `+98${national}` })
      setStatus('success')
      router.push(redirectTo)
      router.refresh()
    } catch (err) {
      setError(errorText(err))
      setStatus('error')
      // Shake the wrong code briefly, then clear it so it can be typed again.
      setTimeout(() => {
        setCode('')
        setStatus('idle')
        codeInputRef.current?.focus()
      }, 450)
    } finally {
      setPending(false)
    }
  }

  // Sign in as soon as the sixth digit arrives (typed, pasted or filled by Web OTP).
  const enterCode = (raw: string) => {
    const value = toAsciiDigits(raw).replace(/\D/g, '').slice(0, 6)
    setCode(value)
    if (value.length === 6) void submitCode(value)
  }

  // Web OTP (Chrome on Android): the browser hands over the code from the SMS.
  useEffect(() => {
    if (step !== 'code' || !('OTPCredential' in window)) return
    const controller = new AbortController()
    navigator.credentials
      .get({ otp: { transport: ['sms'] }, signal: controller.signal } as CredentialRequestOptions)
      .then((credential) => {
        const received = (credential as null | { code?: string })?.code
        if (received) enterCode(received)
      })
      .catch(() => {})
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per code step
  }, [step])

  return (
    <form
      className="flex flex-col gap-6"
      dir={dir}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        if (pending) return
        if (step === 'mobile' && mobileValid) void sendCode()
        if (step === 'code' && code.length === 6 && status === 'idle') void submitCode(code)
      }}
    >
      <Message className="my-0" error={error} />

      {step === 'mobile' ? (
        <div className="flex flex-col gap-3">
          <Label className="text-sm font-medium" htmlFor="mobile">
            {t('login.mobile')}
          </Label>
          <div
            className="flex h-13 items-stretch overflow-hidden rounded-2xl border border-input bg-background shadow-xs transition-shadow"
            dir="ltr"
          >
            <span
              aria-hidden
              className="flex items-center border-e px-3.5 text-sm text-muted-foreground tabular-nums"
            >
              {digits('+98')}
            </span>
            <Input
              autoComplete="tel-national"
              autoFocus
              className="h-full rounded-none border-0 bg-transparent text-base tracking-wide shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
              dir="ltr"
              id="mobile"
              inputMode="numeric"
              name="mobile"
              onChange={(event) =>
                setMobileInput(toAsciiDigits(event.target.value).replace(/\D/g, '').slice(0, 14))
              }
              placeholder={digits('09121234567')}
              type="tel"
              value={digits(mobileInput)}
            />
          </div>
          <p className="text-sm text-muted-foreground">{t('login.mobileHint')}</p>
          <Button
            className="mt-1 h-13 rounded-2xl text-base font-semibold shadow-lg shadow-primary/25"
            disabled={!mobileValid || pending}
            size="lg"
            type="submit"
          >
            {pending ? (
              <>
                <Loader2 aria-hidden className="size-4 animate-spin" />
                {t('login.sending')}
              </>
            ) : (
              t('login.send')
            )}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <Label className="text-sm font-medium" htmlFor="code">
            {t(channel === 'bale' ? 'login.codeTo.bale' : 'login.codeTo.sms')}{' '}
            <bdi dir="ltr">{digits(`0${national}`)}</bdi>
          </Label>

          {/* Codes read left to right, also on a right-to-left page. */}
          <div className="relative" dir="ltr">
            <div
              aria-hidden
              className={cn(
                'pointer-events-none grid grid-cols-6 gap-2',
                status === 'error' && 'motion-safe:animate-[otp-shake_400ms_ease-in-out]',
              )}
            >
              {Array.from({ length: 6 }, (_, index) => {
                const digit = code[index]
                const focused = status === 'idle' && !pending && code.length === index
                return (
                  <div
                    key={index}
                    className={cn(
                      'flex h-13 items-center justify-center rounded-2xl border bg-background text-xl font-semibold tabular-nums transition-colors',
                      digit ? 'text-foreground' : 'border-input text-transparent',
                      focused && 'border-ring ring-2 ring-ring/50',
                      status === 'error' && 'border-destructive bg-destructive/10 text-destructive',
                      status === 'success' &&
                        'border-emerald-500 bg-emerald-500/10 text-emerald-500 motion-safe:animate-[otp-pop_300ms_ease-out_both]',
                    )}
                    style={status === 'success' ? { animationDelay: `${index * 40}ms` } : undefined}
                  >
                    {digits(digit ?? '0')}
                  </div>
                )
              })}
            </div>
            <Input
              ref={codeInputRef}
              autoComplete="one-time-code"
              autoFocus
              className="absolute inset-0 h-full cursor-text opacity-0"
              dir="ltr"
              id="code"
              inputMode="numeric"
              maxLength={6}
              name="code"
              onChange={(event) => {
                if (status !== 'idle' || pending) return
                setError(null)
                enterCode(event.target.value)
              }}
              readOnly={pending || status === 'success'}
              value={code}
            />
          </div>

          <p aria-live="polite" className="flex h-6 items-center justify-center gap-2 text-sm">
            {pending && (
              <>
                <Loader2 aria-hidden className="size-4 animate-spin text-muted-foreground" />
                <span className="text-muted-foreground">{t('login.checking')}</span>
              </>
            )}
            {status === 'success' && (
              <span className="flex items-center gap-2 font-medium text-emerald-500">
                <Check aria-hidden className="size-5" strokeWidth={3} />
                {t('login.verified')}
              </span>
            )}
          </p>

          {devCode && (
            <div className="flex items-center gap-2 rounded-xl border border-dashed py-1 ps-3 pe-1 text-sm text-muted-foreground">
              <p className="flex-1" data-testid="dev-otp">
                {t('login.devCode')} <bdi dir="ltr">{digits(devCode)}</bdi>
              </p>
              <button
                aria-label={t(copied ? 'login.devCopied' : 'login.devCopy')}
                className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg transition-colors hover:bg-muted hover:text-foreground"
                onClick={() => void copyDevCode()}
                title={t(copied ? 'login.devCopied' : 'login.devCopy')}
                type="button"
              >
                {copied ? (
                  <Check aria-hidden className="size-4 text-emerald-600" />
                ) : (
                  <Copy aria-hidden className="size-4" />
                )}
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-1 text-sm">
            <button
              className="min-h-11 px-1 text-muted-foreground hover:text-foreground hover:underline disabled:opacity-60"
              disabled={resendIn > 0 || pending}
              onClick={() => void sendCode()}
              type="button"
            >
              {resendIn > 0 ? t('login.resendIn', { s: resendIn }) : t('login.resend')}
            </button>
            <button
              className="min-h-11 px-1 text-muted-foreground hover:text-foreground hover:underline"
              onClick={() => {
                setStep('mobile')
                setCode('')
                setStatus('idle')
                setError(null)
              }}
              type="button"
            >
              {t('login.changeNumber')}
            </button>
          </div>
        </div>
      )}
    </form>
  )
}
