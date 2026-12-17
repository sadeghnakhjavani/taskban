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
      <h1 className="text-2xl font-semibold sm:text-[1.75rem]">{title}</h1>
      {subtitle && <p className="mt-1.5 text-muted-foreground">{subtitle}</p>}
    </div>
    {actions}
  </header>
)

export const Card: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div
    className={cn(
      'rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:shadow-none',
      className,
    )}
    {...props}
  />
)

export const EmptyState: React.FC<{ icon: LucideIcon; text: string; title?: string }> = ({ icon: Icon, text, title }) => (
  <Card className="tb-rise flex flex-col items-center gap-3 px-6 py-14 text-center">
    <span className="grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground">
      <Icon aria-hidden className="size-5" strokeWidth={1.5} />
    </span>
    {title && <p className="font-semibold">{title}</p>}
    <p className="max-w-sm leading-7 text-muted-foreground">{text}</p>
  </Card>
)

export const LockedState: React.FC<{ body: string; title: string }> = ({ body, title }) => (
  <Card className="tb-rise flex flex-col items-center gap-3 px-6 py-16 text-center">
    <span className="grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground">
      <Lock aria-hidden className="size-5" strokeWidth={1.5} />
    </span>
    <p className="font-semibold">{title}</p>
    <p className="max-w-sm leading-7 text-muted-foreground">{body}</p>
  </Card>
)
