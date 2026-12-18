/**
 * Phones: a project page's title row (`.tb-project-head`) folds away while a box inside the page
 * scrolls (a board list, the Gantt chart), and its mark takes the first place in the tab row.
 * The state is `data-tb-compact` on <html>; globals.css styles it.
 *
 * The row leaves (or rejoins) the layout at once; the tab row and the page beneath it then slide
 * from where they were with a transform, while the row fades. Animating the row's height instead
 * re-laid out and repainted the whole board on every frame, which stuttered on phones.
 * It is an attribute, not a class: a class change on <html> restyles the whole page (the
 * typography plugin's `[class~='not-prose'] *`).
 */

const ATTR = 'data-tb-compact'
const DURATION = 220

let running: Animation[] = []
let restoreHead: (() => void) | null = null

export const isFolded = (): boolean => document.documentElement.hasAttribute(ATTR)

/** Folds (`true`) or opens the title row; nothing happens when it is already so. */
export const setFolded = (folded: boolean): void => {
  const root = document.documentElement
  if (root.hasAttribute(ATTR) === folded) return
  const head = document.querySelector<HTMLElement>('.tb-project-head')
  const nav = head?.nextElementSibling as HTMLElement | null | undefined
  const page = nav?.nextElementSibling as HTMLElement | null | undefined
  const animate =
    !!head &&
    !!nav &&
    window.matchMedia('(width < 40rem)').matches &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  // Where the tab row is drawn now, mid-slide included, so a reversal carries on from there.
  const before = animate ? nav.getBoundingClientRect().top : 0
  running.forEach((a) => a.cancel())
  running = []
  restoreHead?.()
  restoreHead = null

  if (folded) root.setAttribute(ATTR, '')
  else root.removeAttribute(ATTR)
  if (!animate) return

  const delta = before - nav.getBoundingClientRect().top
  if (Math.abs(delta) < 1) return
  const timing: KeyframeAnimationOptions = { duration: DURATION, easing: 'ease' }
  const slide = [{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }]
  running = [nav, page]
    .filter((el): el is HTMLElement => !!el)
    .map((el) => el.animate(slide, timing))
  // A folding row is out of the layout already; it stays drawn, fading, while the opaque tab
  // row slides up over it.
  head.style.overflow = 'visible'
  head.style.visibility = 'visible'
  running.push(head.animate([{ opacity: folded ? 1 : 0 }, { opacity: folded ? 0 : 1 }], timing))
  const restore = () => {
    head.style.overflow = ''
    head.style.visibility = ''
  }
  restoreHead = restore
  running[0]?.finished.then(
    () => {
      if (restoreHead !== restore) return
      restore()
      restoreHead = null
    },
    () => {},
  )
}

/** Opens the row at once, with no slide (leaving a page). */
export const resetFolded = (): void => {
  running.forEach((a) => a.cancel())
  running = []
  restoreHead?.()
  restoreHead = null
  document.documentElement.removeAttribute(ATTR)
}
