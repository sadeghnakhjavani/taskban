import { ArrowLeft, Lock, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import React from 'react'

import { cn } from '@/utilities/cn'

export const PageHeader: React.FC<{
  actions?: React.ReactNode
  back?: { href: string; label: string }
  className?: string
  /** Phones: only the actions show, on one full-width row. */
  compactOnPhone?: boolean
  subtitle?: string
  title: string
}> = ({
  actions,
  back,
  className,
  compactOnPhone,
  subtitle,
  title,
}) => (
  <header
    className={cn(
      'tb-rise mb-8 flex flex-wrap items-end justify-between gap-4',
      // With no actions, the header is empty on phones (title/subtitle hidden too): drop its
      // margin so the next element sits right on the page's own top padding (pt-6).
      compactOnPhone && !actions && 'max-sm:mb-0',
      className,
    )}
  >
    <div className={cn(compactOnPhone && 'max-sm:hidden')}>
      {back && (
        <Link className="mb-1 flex min-h-8 w-fit items-center gap-1 text-sm text-muted-foreground hover:text-primary" href={back.href}>
          <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
          {back.label}
        </Link>
      )}
      <h1 className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">{title}</h1>
      {subtitle && <p className="mt-1.5 text-muted-foreground">{subtitle}</p>}
    </div>
    {actions}
  </header>
)

export const Card: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div
    className={cn(
      'rounded-3xl border bg-card text-card-foreground shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_24px_-12px_rgb(30_27_75/0.12)] dark:shadow-none',
      className,
    )}
    {...props}
  />
)

export const EmptyState: React.FC<{ icon: LucideIcon; text: string; title?: string }> = ({ icon: Icon, text, title }) => (
  <Card className="tb-rise flex flex-col items-center gap-3 px-6 py-14 text-center">
    <span className="tb-float grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-primary/15 to-violet-500/10 text-primary">
      <Icon aria-hidden className="size-6" />
    </span>
    {title && <p className="font-semibold">{title}</p>}
    <p className="max-w-sm leading-7 text-muted-foreground">{text}</p>
  </Card>
)

export const LockedState: React.FC<{ body: string; title: string }> = ({ body, title }) => (
  <Card className="tb-rise relative flex flex-col items-center gap-3 overflow-hidden px-6 py-16 text-center">
    <div
      aria-hidden
      className="absolute inset-0 -z-0 bg-[radial-gradient(50%_60%_at_50%_0%,color-mix(in_oklch,var(--warning)_18%,transparent),transparent)]"
    />
    <span className="relative grid size-14 place-items-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
      <Lock aria-hidden className="size-6" />
    </span>
    <p className="relative font-bold">{title}</p>
    <p className="relative max-w-sm leading-7 text-muted-foreground">{body}</p>
  </Card>
)
