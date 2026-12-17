import type { LucideIcon } from 'lucide-react'
import React from 'react'

/** A feature that is planned but not built: visible, plainly not usable yet. */
export const ComingSoon: React.FC<{
  badge: string
  hint: string
  icon: LucideIcon
  title: string
}> = ({ badge, hint, icon: Icon, title }) => (
  <div aria-disabled className="flex items-center gap-3 p-5 sm:px-6">
    <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-dashed text-muted-foreground">
      <Icon aria-hidden className="size-4" />
    </span>
    <div className="min-w-0 flex-1">
      <h3 className="text-sm font-semibold text-muted-foreground">{title}</h3>
      <p className="mt-0.5 text-sm leading-6 text-muted-foreground">{hint}</p>
    </div>
    <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
      {badge}
    </span>
  </div>
)
