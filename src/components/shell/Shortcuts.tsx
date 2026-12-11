'use client'

import { Keyboard } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import React, { useEffect, useRef, useState } from 'react'

import { setLocale } from '@/app/(app)/actions'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { commandFor } from '@/lib/shortcuts'
import { useI18n } from '@/providers/I18n'
import { useTheme } from '@/providers/Theme'

import { ShortcutList } from './ShortcutList'

/** Opens the `?` window from a button (the sidebar's). */
export const SHORTCUTS_EVENT = 'taskban:shortcuts'

/** How long after `G` the second key still counts. */
const GO_MS = 1500

/** The whiteboard and mind-map editors have shortcuts of their own on the same keys. */
const OWN_KEYS = /^\/(?:whiteboards|mindmaps)\/[^/]+/

const TYPING = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])'

const visible = (el: Element) => el.getClientRects().length > 0

/** The window on top (dialogs, drawers, pickers), if one is open. */
const topDialog = () =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]')]
    .filter(visible)
    .at(-1) ?? null

const marked = (root: ParentNode, action: string) =>
  [...root.querySelectorAll<HTMLElement>(`[data-shortcut="${action}"]`)].filter(visible)

/** Presses a button or link; a text field is focused instead. */
const use = (el: HTMLElement) => {
  if (!el.matches(TYPING)) return el.click()
  el.scrollIntoView({ block: 'nearest' })
  el.focus()
}

export const Shortcuts: React.FC<{ onInvite?: () => void }> = ({ onInvite }) => {
  const { dir, locale, t } = useI18n()
  const { setTheme, theme } = useTheme()
  const router = useRouter()
  const pathname = usePathname()
  const [help, setHelp] = useState(false)
  const goingUntil = useRef(0)

  useEffect(() => setHelp(false), [pathname])

  useEffect(() => {
    const open = () => setHelp(true)
    window.addEventListener(SHORTCUTS_EVENT, open)
    return () => window.removeEventListener(SHORTCUTS_EVENT, open)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A component that handled the key itself wins; Persian input composes with Enter.
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return
      if (OWN_KEYS.test(pathname)) return
      const target = e.target instanceof Element ? e.target : document.body
      const dialog = topDialog()

      // Ctrl/⌘ + Enter or S: save the open form.
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (e.code !== 'Enter' && e.code !== 'NumpadEnter' && e.code !== 'KeyS') return
        const form = dialog ?? target.closest('form')
        if (!form) return
        e.preventDefault()
        form.querySelector<HTMLButtonElement>('button[type="submit"]:not(:disabled)')?.click()
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return

      if (target.closest(TYPING)) {
        // Escape leaves a search box, so the other keys work again.
        if (
          e.key === 'Escape' &&
          !dialog &&
          target instanceof HTMLInputElement &&
          target.type === 'search'
        )
          target.blur()
        return
      }
      if (document.querySelector('[role="menu"], [role="listbox"][data-state="open"]')) return

      const command = commandFor(e, {
        going: Date.now() < goingUntil.current,
        inDialog: dialog !== null,
        rtl: dir === 'rtl',
      })
      goingUntil.current = 0
      if (!command) return
      const root = dialog ?? document

      // Returns false when there is nothing to act on, so the key keeps its usual meaning.
      const run = (): boolean => {
        switch (command.type) {
          case 'goPrefix':
            goingUntil.current = Date.now() + GO_MS
            return true
          case 'go':
            router.push(command.href)
            return true
          case 'help':
            setHelp(true)
            return true
          case 'theme':
            setTheme(theme === 'dark' ? 'light' : 'dark')
            return true
          case 'language':
            void setLocale(locale === 'fa' ? 'en' : 'fa').then(() => router.refresh())
            return true
          case 'invite':
            if (!onInvite) return false
            onInvite()
            return true
          case 'tab': {
            const tab = marked(root, 'tab')[command.index]
            if (tab) use(tab)
            return Boolean(tab)
          }
          case 'view': {
            const views = marked(root, 'view')
            const now = views.findIndex((v) => v.getAttribute('aria-pressed') === 'true')
            const next = views[(now + 1) % views.length]
            if (next) use(next)
            return Boolean(next)
          }
          case 'period': {
            const button = marked(root, command.step < 0 ? 'prev' : 'next')[0]
            if (button) use(button)
            return Boolean(button)
          }
          case 'item': {
            const items = marked(root, 'item')
            if (!items.length) return false
            const now = items.indexOf(document.activeElement as HTMLElement)
            const at = now < 0 ? 0 : Math.min(items.length - 1, Math.max(0, now + command.step))
            items[at]!.focus()
            items[at]!.scrollIntoView({ block: 'nearest', inline: 'nearest' })
            return true
          }
          case 'target': {
            const el =
              marked(root, command.action)[0] ??
              // Every search box counts, marked or not.
              (command.action === 'search'
                ? [...root.querySelectorAll<HTMLElement>('input[type="search"]')].find(visible)
                : undefined)
            if (el) use(el)
            return Boolean(el)
          }
        }
      }
      // Also keeps the letter out of a field that has just been focused.
      if (run()) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dir, locale, onInvite, pathname, router, setTheme, theme])

  return (
    <Dialog onOpenChange={setHelp} open={help}>
      <DialogContent className="rounded-3xl sm:max-w-3xl" dir={dir}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-start">
            <Keyboard aria-hidden className="size-5 text-primary" />
            {t('shortcuts.title')}
          </DialogTitle>
          <DialogDescription className="text-start">{t('shortcuts.hint')}</DialogDescription>
        </DialogHeader>
        <ShortcutList />
        <Link
          className="justify-self-start text-sm font-semibold text-primary hover:underline"
          href="/help"
        >
          {t('shortcuts.allFeatures')}
        </Link>
      </DialogContent>
    </Dialog>
  )
}
