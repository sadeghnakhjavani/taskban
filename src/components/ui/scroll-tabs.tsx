'use client'

import React, { useEffect, useRef } from 'react'

import { cn } from '@/utilities/cn'

/**
 * A horizontally scrollable tab row with no visible scrollbar. The active tab (the child with
 * `aria-current`) and any tab that is tapped slide to the middle, so the tabs beside it come into
 * view too. It works for links (navigation updates `aria-current` after a render) and for buttons.
 */
export const ScrollTabs: React.FC<React.ComponentProps<'div'>> = ({ children, className, onClick, ...props }) => {
  const ref = useRef<HTMLDivElement>(null)

  const reveal = (el: Element | null | undefined, smooth: boolean) => {
    const box = ref.current
    if (!box || !el) return
    const mine = box.getBoundingClientRect()
    const tab = el.getBoundingClientRect()
    const target = box.scrollLeft + (tab.left - mine.left) - (mine.width - tab.width) / 2
    box.scrollTo({ behavior: smooth ? 'smooth' : 'auto', left: target })
  }

  // After every render: the active tab may have changed (route change, back button).
  useEffect(() => {
    reveal(ref.current?.querySelector('[aria-current],[aria-selected="true"]'), true)
  })

  // The box itself may change width (the project's mark joining the row on a phone).
  useEffect(() => {
    const box = ref.current
    if (!box) return
    const ro = new ResizeObserver(() =>
      reveal(box.querySelector('[aria-current],[aria-selected="true"]'), false),
    )
    ro.observe(box)
    return () => ro.disconnect()
  }, [])

  return (
    <div
      {...props}
      className={cn('overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', className)}
      onClick={(e) => {
        onClick?.(e)
        reveal((e.target as HTMLElement).closest('a,button'), true)
      }}
      ref={ref}
    >
      {children}
    </div>
  )
}
