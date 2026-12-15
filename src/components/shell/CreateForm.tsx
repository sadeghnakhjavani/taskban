'use client'

import { Loader2 } from 'lucide-react'
import React from 'react'

import { Button } from '@/components/ui/button'
import { DIALOG_FLUSH } from '@/components/ui/dialog'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'
import { textDir } from '@/utilities/textDir'

/**
 * The parts of the new-card form, shared by the other "new …" dialogs (meeting, reminder,
 * whiteboard, mind map) so they all look and work alike: a big borderless title on a soft wash,
 * properties as chips under small captions, and a footer with the create button at the end.
 */
export const CREATE_DIALOG = cn('gap-0 overflow-hidden rounded-3xl sm:max-w-lg', DIALOG_FLUSH)

/** On phones the form scrolls inside the bottom sheet (92dvh, less the handle's row). */
export const CREATE_FORM = 'flex flex-col max-sm:max-h-[calc(92dvh-1.25rem-var(--kb,0px))] max-sm:overflow-y-auto'

/** A chip-shaped control, as on the card form. */
export const CREATE_CHIP =
  'flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-muted px-3 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:cursor-default max-sm:h-7 max-sm:gap-1 max-sm:px-2.5 max-sm:text-[0.7rem] max-sm:[&_svg]:size-3.5'

/** One property under a small caption. */
export const CreateField: React.FC<{
  children: React.ReactNode
  className?: string
  label: string
}> = ({ children, className, label }) => (
  <div className={cn('flex min-w-0 flex-col gap-1', className)}>
    <span className="px-1 text-[0.7rem] font-semibold text-muted-foreground">{label}</span>
    <div className="flex min-h-8 items-center">{children}</div>
  </div>
)

/** The title and the properties under it, on the form's soft wash. */
export const CreateHeader: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div
    className="flex flex-col gap-3 px-6 pt-6 pb-4 max-sm:px-4 max-sm:pt-2"
  >
    {children}
  </div>
)

/** The big title field (the dialog's own title stays for screen readers). */
export const CreateTitle: React.FC<{
  autoFocus?: boolean
  label: string
  maxLength?: number
  onChange: (value: string) => void // eslint-disable-line no-unused-vars
  placeholder: string
  readOnly?: boolean
  value: string
}> = ({ autoFocus = true, label, maxLength = 200, onChange, placeholder, readOnly, value }) => {
  const { dir } = useI18n()
  return (
    <textarea
      aria-label={label}
      autoFocus={autoFocus}
      className="field-sizing-content min-h-9 w-full resize-none border-none bg-transparent text-xl leading-8 font-extrabold tracking-tight outline-none placeholder:text-muted-foreground/45"
      dir={textDir(value) ?? dir}
      maxLength={maxLength}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => {
        // Enter creates, like on the card form (the form's submit handles it).
        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault()
          e.currentTarget.form?.requestSubmit()
        }
      }}
      placeholder={placeholder}
      readOnly={readOnly}
      rows={1}
      value={value}
    />
  )
}

/** The rest of the form, under the header. */
export const CreateBody: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className,
}) => <div className={cn('flex flex-col gap-3.5 px-6 pt-1 pb-5 max-sm:px-4', className)}>{children}</div>

/** Cancel, then the create button at the end (full width beside Cancel on phones). */
export const CreateFooter: React.FC<{
  children?: React.ReactNode
  disabled?: boolean
  onCancel: () => void
  pending?: boolean
  submit: string
}> = ({ children, disabled, onCancel, pending, submit }) => {
  const { t } = useI18n()
  return (
    <footer className="mt-auto flex items-center gap-2 border-t bg-muted/20 px-6 py-3.5 sm:justify-end max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:flex-row max-sm:bg-background max-sm:px-3 max-sm:pt-2.5 max-sm:pb-[max(0.625rem,env(safe-area-inset-bottom))]">
      {children}
      <Button
        className="h-11 rounded-xl max-sm:hidden"
        onClick={onCancel}
        type="button"
        variant="ghost"
      >
        {t('common.cancel')}
      </Button>
      <Button
        className="h-11 rounded-xl px-6 shadow-md shadow-primary/20 max-sm:h-12 max-sm:flex-1"
        disabled={disabled || pending}
        type="submit"
      >
        {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
        {submit}
      </Button>
    </footer>
  )
}
