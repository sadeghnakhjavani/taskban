'use client'

import React, { useEffect, useRef } from 'react'

const DELAY_MS = 350
const GAP = 8

/**
 * Draws every `title` in the app as our own tooltip, in the app's font: the browser's native one
 * always uses the system font. While an element is hovered or keyboard-focused its `title` is moved
 * aside (so the native one stays quiet) and put back on leave, so pages keep using plain `title`.
 * Where a `title` attribute does not exist (SVG), use `data-tip`. A `data-tip-sub` adds a dimmer
 * second line under it (e.g. a calendar item's project).
 */
export const Tooltips: React.FC = () => {
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const tip = box.current
    if (!tip?.showPopover) return // old browsers keep their native tooltips

    let target: Element | null = null
    let taken: null | string = null // the `title` we removed
    let labelled = false // we added an `aria-label` in its place
    let timer = 0
    let x = 0
    let y = 0
    const watcher = new MutationObserver(() => take()) // React may write the title again

    /** The tip's text, and the target's `data-tip-sub` as a dimmer line under it. */
    const fill = (text: string) => {
      tip.textContent = text
      const sub = target?.getAttribute('data-tip-sub')
      if (!sub) return
      const line = document.createElement('span')
      line.className = 'block text-[11px] font-normal opacity-65'
      line.textContent = sub
      tip.append(line)
    }

    const take = () => {
      const title = target?.getAttribute('title')
      if (title == null) return
      taken = title
      target!.removeAttribute('title')
      // An icon-only control is named by its title: keep it named while the title is away.
      if (!target!.hasAttribute('aria-label') && !target!.textContent?.trim()) {
        target!.setAttribute('aria-label', title)
        labelled = true
      }
      if (tip.matches(':popover-open')) fill(title)
    }

    const hide = () => {
      window.clearTimeout(timer)
      if (tip.matches(':popover-open')) tip.hidePopover()
    }

    const leave = () => {
      hide()
      watcher.disconnect()
      if (target && taken !== null && !target.hasAttribute('title'))
        target.setAttribute('title', taken)
      if (labelled) target?.removeAttribute('aria-label')
      target = null
      taken = null
      labelled = false
    }

    const show = (byPointer: boolean) => {
      const text = taken ?? target?.getAttribute('data-tip')
      if (!target?.isConnected || !text) return
      fill(text)
      tip.showPopover() // the top layer, so dialogs and menus never cover it
      const rect = target.getBoundingClientRect()
      const { offsetHeight: h, offsetWidth: w } = tip
      const left = (byPointer ? x : rect.left + rect.width / 2) - w / 2
      let top = byPointer ? y + GAP * 2 : rect.bottom + GAP
      if (top + h > window.innerHeight - GAP) top = (byPointer ? y : rect.top) - h - GAP
      tip.style.left = `${Math.max(GAP, Math.min(left, window.innerWidth - w - GAP))}px`
      tip.style.top = `${Math.max(GAP, top)}px`
    }

    const enter = (el: Element | null, byPointer: boolean) => {
      if (el === target) return
      leave()
      if (!el) return
      target = el
      take()
      watcher.observe(el, { attributeFilter: ['title'] })
      timer = window.setTimeout(() => show(byPointer), DELAY_MS)
    }

    const closest = (node: EventTarget | null) => {
      if (!(node instanceof Element)) return null
      // The element we stripped has no `title` right now, but still owns its subtree.
      const found = node.closest('[title], [data-tip]')
      if (target?.contains(node) && (!found || found.contains(target))) return target
      return found
    }

    const over = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.buttons) return // not while dragging
      x = e.clientX
      y = e.clientY
      enter(closest(e.target), true)
    }
    const move = (e: PointerEvent) => {
      x = e.clientX
      y = e.clientY
    }
    const out = (e: PointerEvent) => {
      if (!e.relatedTarget) leave() // the pointer left the window
    }
    const focus = (e: FocusEvent) => {
      if (e.target instanceof Element && e.target.matches(':focus-visible'))
        enter(closest(e.target), false)
    }

    document.addEventListener('pointerover', over)
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerout', out)
    document.addEventListener('focusin', focus)
    document.addEventListener('focusout', leave)
    // A click, a key or a scroll puts it away; the title stays aside until the pointer leaves.
    document.addEventListener('pointerdown', hide, true)
    document.addEventListener('keydown', hide, true)
    document.addEventListener('scroll', hide, true)
    return () => {
      leave()
      document.removeEventListener('pointerover', over)
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerout', out)
      document.removeEventListener('focusin', focus)
      document.removeEventListener('focusout', leave)
      document.removeEventListener('pointerdown', hide, true)
      document.removeEventListener('keydown', hide, true)
      document.removeEventListener('scroll', hide, true)
    }
  }, [])

  return (
    <div
      ref={box}
      className="pointer-events-none fixed m-0 w-max overflow-hidden border-0 max-w-72 rounded-lg bg-foreground px-2.5 py-1.5 font-sans text-xs leading-5 font-medium whitespace-pre-line text-background shadow-lg"
      dir="auto"
      popover="manual"
      role="tooltip"
      style={{ inset: 'auto' }}
    />
  )
}
