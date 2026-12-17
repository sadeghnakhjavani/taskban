import type { LucideIcon } from 'lucide-react'
import React from 'react'

/** Placeholder for a project tab or tool that is not built yet. */
export const ComingSoon: React.FC<{ body: string; icon: LucideIcon; title: string }> = ({ body, icon: Icon, title }) => (
  <section className="tb-rise flex flex-col items-center gap-3 rounded-3xl border border-dashed px-6 py-16 text-center">
    <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
      <Icon aria-hidden className="size-6" />
    </span>
    <h2 className="text-lg font-semibold">{title}</h2>
    <p className="max-w-md text-sm leading-6 text-muted-foreground">{body}</p>
  </section>
)
