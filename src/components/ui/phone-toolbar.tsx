'use client'

import { Search, X } from 'lucide-react'
import React, { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

// A toolbar part that shrinks to nothing while the search is open.
const FOLD =
  'flex max-w-96 shrink-0 items-center overflow-hidden transition-all duration-300 motion-reduce:transition-none'
const FOLDED = 'max-sm:max-w-0 max-sm:ps-0 max-sm:opacity-0'

/**
 * A list's toolbar row, which on phones sticks to the top of the screen (under a page's sticky tabs
 * where it has them, `--tabs-h`). With `search`: once the row sticks (and the page's own search box
 * has scrolled away), a search button grows in at the head of the buttons; pressed, its box takes
 * the whole row. Renders straight into the list's column, which is what keeps it stuck.
 */
export const PhoneToolbar: React.FC<{
  /** Shown under the row (e.g. the opened filters); phones only. */
  below?: React.ReactNode
  children?: React.ReactNode
  /** On the sticky box, e.g. to tighten the space around it. */
  className?: string
  /** On the row, e.g. the width from which it is hidden. */
  rowClassName?: string
  search?: {
    label: string
    onChange: (value: string) => void // eslint-disable-line no-unused-vars
    value: string
  }
  /** Leads the row; the buttons sit at the other end. */
  start?: React.ReactNode
}> = ({ below, children, className, rowClassName, search, start }) => {
  const { t } = useI18n()
  const [searchOpen, setSearchOpen] = useState(false)
  const searchInput = useRef<HTMLInputElement>(null)
  const closeSearch = () => {
    search?.onChange('')
    setSearchOpen(false)
  }
  // Phones: the row has reached the top of the screen.
  const [stuck, setStuck] = useState(false)
  const bar = useRef<HTMLDivElement>(null)
  const hasSearch = Boolean(search)
  useEffect(() => {
    if (!hasSearch) return
    const phone = window.matchMedia('(width < 40rem)')
    const check = () => {
      const el = bar.current
      if (!el) return
      const box = el.getBoundingClientRect()
      const top = parseFloat(getComputedStyle(el).top) || 0
      setStuck(phone.matches && box.height > 0 && box.top <= top + 0.5)
    }
    check()
    document.addEventListener('scroll', check, { capture: true, passive: true })
    window.addEventListener('resize', check)
    return () => {
      document.removeEventListener('scroll', check, { capture: true })
      window.removeEventListener('resize', check)
    }
  }, [hasSearch])
  // Stays open while in use even if the filtered list gets too short to stick.
  const searching = Boolean(search && (searchOpen || (stuck && search.value)))
  const searchShown = stuck || searching

  return (
    <div
      className={cn(
        'flex flex-col gap-2 max-sm:sticky max-sm:top-[var(--tabs-h,0px)] max-sm:z-20 max-sm:-my-2 max-sm:bg-background max-sm:py-2 sm:contents',
        className,
      )}
      ref={bar}
    >
      {(children || search) && (
        <div className={cn('flex items-center', !search && 'gap-2', rowClassName)}>
          {search ? (
            // Folds away (as does the spacer) while the search box takes the row.
            <>
              {start && (
                <div className={cn(FOLD, searching && FOLDED)} inert={searching}>
                  {start}
                </div>
              )}
              <div
                aria-hidden
                className={cn(
                  'transition-[flex-grow] duration-300 motion-reduce:transition-none',
                  start && !searching ? 'grow' : 'grow-0',
                )}
              />
            </>
          ) : (
            start
          )}
          <div
            className={cn(
              'flex items-center',
              search
                ? cn(
                    'min-w-0 transition-[flex-grow] duration-300 motion-reduce:transition-none',
                    searching ? 'grow' : 'grow-0',
                  )
                : cn('gap-2', start && 'ms-auto'),
            )}
          >
            {search && (
              <div
                className={cn(
                  'relative h-9 transition-all duration-300 motion-reduce:transition-none sm:hidden',
                  searchShown ? 'min-w-9 basis-9' : 'min-w-0 basis-0 scale-50 opacity-0',
                  searching ? 'grow' : 'grow-0',
                )}
                inert={!searchShown}
              >
                <button
                  aria-expanded={searching}
                  aria-label={search.label}
                  className={cn(
                    'absolute inset-0 grid cursor-pointer place-items-center rounded-xl border bg-card transition-opacity hover:bg-muted',
                    searching && 'pointer-events-none opacity-0',
                  )}
                  onClick={() => {
                    // Focus within the tap, so phones bring up the keyboard.
                    flushSync(() => setSearchOpen(true))
                    searchInput.current?.focus()
                  }}
                  tabIndex={searching ? -1 : undefined}
                  title={search.label}
                  type="button"
                >
                  <Search aria-hidden className="size-4 text-muted-foreground" />
                </button>
                <div
                  className={cn(
                    'absolute inset-0 overflow-hidden rounded-xl border bg-card transition-opacity duration-200 focus-within:border-ring',
                    !searching && 'pointer-events-none opacity-0',
                  )}
                  inert={!searching}
                >
                  <Search
                    aria-hidden
                    className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    aria-label={search.label}
                    className="h-full w-full bg-transparent ps-9 pe-9 text-base outline-none placeholder:text-sm placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
                    enterKeyHint="search"
                    onBlur={(e) => {
                      if (!e.currentTarget.parentElement?.contains(e.relatedTarget))
                        setSearchOpen(false)
                    }}
                    onChange={(e) => search.onChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') closeSearch()
                    }}
                    placeholder={search.label}
                    ref={searchInput}
                    type="search"
                    value={search.value}
                  />
                  <button
                    aria-label={t('common.cancel')}
                    className="absolute end-0 top-0 grid h-full w-9 cursor-pointer place-items-center text-muted-foreground"
                    onClick={closeSearch}
                    type="button"
                  >
                    <X aria-hidden className="size-4" />
                  </button>
                </div>
              </div>
            )}
            <div
              className={
                search
                  ? cn(FOLD, 'gap-2', searchShown ? 'ps-2' : 'sm:ps-2', searching && FOLDED)
                  : 'contents'
              }
              inert={searching}
            >
              {children}
            </div>
          </div>
        </div>
      )}
      {below && !searching && <div className="sm:hidden">{below}</div>}
    </div>
  )
}
