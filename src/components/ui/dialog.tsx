'use client'

import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { XIcon } from 'lucide-react'

import { cn } from '@/utilities/cn'
import { useHistoryLayer } from '@/utilities/useHistoryLayer'

/** Closes the dialog the way Back does (a form with unsaved changes asks first). */
const DialogDismiss = React.createContext<() => void>(() => undefined)

/**
 * Like Radix's root, plus a browser-history layer while open: Back (or the phone's back gesture)
 * closes this overlay and leaves you on the page behind it, instead of going to the previous page.
 */
function Dialog({
  defaultOpen,
  onBack,
  onOpenChange,
  open,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root> & {
  /** What Back does, when that differs from closing (a form that asks about unsaved changes). */
  onBack?: () => void
}) {
  const [own, setOwn] = React.useState(defaultOpen ?? false)
  const isOpen = open ?? own
  const change = (next: boolean) => {
    setOwn(next)
    onOpenChange?.(next)
  }
  const dismiss = () => (onBack ? onBack() : change(false))
  useHistoryLayer(`tbDialog${React.useId()}`, isOpen, dismiss)
  return (
    <DialogDismiss.Provider value={dismiss}>
      <DialogPrimitive.Root data-slot="dialog" onOpenChange={change} open={isOpen} {...props} />
    </DialogDismiss.Provider>
  )
}

/**
 * Keeps `--kb` at the height the on-screen keyboard covers, while a sheet is open: phones lay the
 * keyboard over the page, so a sheet at the bottom has to move up by that much.
 */
const useKeyboardInset = () =>
  React.useEffect(() => {
    const view = window.visualViewport
    if (!view) return
    const root = document.documentElement
    const update = () => {
      // Pinch zoom shrinks the visible part too; that is not a keyboard.
      const hidden = view.scale > 1.01 ? 0 : window.innerHeight - view.height - view.offsetTop
      const open = hidden > 60
      root.style.setProperty('--kb', `${open ? Math.round(hidden) : 0}px`)
      // Room for a sheet: the visible area above the keyboard (the layout viewport stays full height).
      root.style.setProperty(
        '--sheet-h',
        open ? `${Math.round(Math.min(window.innerHeight * 0.92, view.height - 12))}px` : '92dvh',
      )
    }
    update()
    view.addEventListener('resize', update)
    view.addEventListener('scroll', update)
    return () => {
      view.removeEventListener('resize', update)
      view.removeEventListener('scroll', update)
    }
  }, [])

/** The bar at the top of a phone's bottom sheet: drag it down to close the sheet. */
function SheetHandle({ onDismiss }: { onDismiss?: () => void }) {
  const fromDialog = React.useContext(DialogDismiss)
  const dismiss = onDismiss ?? fromDialog
  useKeyboardInset()
  const drag = React.useRef<{ at: number; sheet: HTMLElement; y: number } | null>(null)

  const settle = (sheet: HTMLElement) => {
    sheet.style.transition = 'translate 200ms ease-out'
    sheet.style.translate = ''
    window.setTimeout(() => (sheet.style.transition = ''), 200)
  }
  const end = (e: React.PointerEvent, cancelled = false) => {
    const from = drag.current
    drag.current = null
    if (!from) return
    const moved = e.clientY - from.y
    const flick = moved > 30 && moved / Math.max(1, e.timeStamp - from.at) > 0.5
    if (cancelled || (moved < 110 && !flick)) return settle(from.sheet)
    dismiss()
    // Still open (it asked about unsaved changes, or is busy saving): back into place.
    window.setTimeout(() => {
      if (from.sheet.isConnected && from.sheet.dataset.state !== 'closed') settle(from.sheet)
    }, 50)
  }

  return (
    <div
      aria-hidden
      className="absolute inset-x-14 top-0 z-20 flex h-5 touch-none justify-center pt-2 sm:hidden"
      onPointerCancel={(e) => end(e, true)}
      onPointerDown={(e) => {
        const sheet = e.currentTarget.closest<HTMLElement>('[role="dialog"]')
        if (!sheet) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { at: e.timeStamp, sheet, y: e.clientY }
      }}
      onPointerMove={(e) => {
        if (!drag.current) return
        drag.current.sheet.style.translate = `0 ${Math.max(0, e.clientY - drag.current.y)}px`
      }}
      onPointerUp={end}
    >
      <span className="h-1 w-10 rounded-full bg-muted-foreground/35" />
    </div>
  )
}

/**
 * For dialogs that lay out their own edges (`p-0`): on phones only the room for the sheet's handle
 * is kept, and the dialog's own footer pads for the safe area.
 */
const DIALOG_FLUSH = 'p-0 max-sm:p-0 max-sm:pt-5'

function DialogTrigger({ ...props }: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/50',
        className,
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
}) {
  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          'bg-background max-h-[90vh] lg:max-h-[95vh] overflow-y-auto data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 sm:data-[state=closed]:zoom-out-95 sm:data-[state=open]:zoom-in-95 fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border p-6 shadow-lg duration-200 sm:max-w-lg',
          // Phones: every dialog is a bottom sheet, as tall as its content, over the tab bar.
          'max-sm:inset-x-0 max-sm:top-auto max-sm:bottom-[var(--kb,0px)] max-sm:max-h-[var(--sheet-h,92dvh)] max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:content-start max-sm:overscroll-contain max-sm:rounded-t-3xl max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 max-sm:p-5 max-sm:pt-7 max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] max-sm:duration-300 max-sm:data-[state=closed]:slide-out-to-bottom max-sm:data-[state=open]:slide-in-from-bottom',
          className,
        )}
        {...props}
      >
        <SheetHandle />
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            className="ring-offset-background focus:ring-ring data-[state=open]:bg-accent data-[state=open]:text-muted-foreground absolute top-4 end-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-header"
      className={cn('flex flex-col gap-2 text-center sm:text-start', className)}
      {...props}
    />
  )
}

function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)}
      {...props}
    />
  )
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn('text-lg leading-none font-semibold', className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn('text-muted-foreground text-sm', className)}
      {...props}
    />
  )
}

export {
  DIALOG_FLUSH,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
  SheetHandle,
}
