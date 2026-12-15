import React from 'react'

import { ProjectAvatar } from '@/components/shell/ProjectAvatar'
import { cn } from '@/utilities/cn'

/** A small rounded badge (a date, a time) as on the task cards. */
export const InfoBadge: React.FC<{
  children: React.ReactNode
  className?: string
  icon?: React.ReactNode
}> = ({ children, className, icon }) => (
  <span
    className={cn(
      'inline-flex h-6 items-center gap-1 rounded-full bg-muted px-2 text-xs font-semibold whitespace-nowrap text-muted-foreground tabular-nums [&_svg]:size-3.5',
      className,
    )}
  >
    {icon}
    {children}
  </span>
)

/** The project's logo and name at the foot of a card, as on the task cards. */
export const ProjectFoot: React.FC<{
  className?: string
  project: { avatarUrl?: null | string; color?: null | string; name: string }
}> = ({ className, project }) => (
  <span
    className={cn('flex min-w-0 items-center gap-2 text-xs font-medium text-muted-foreground', className)}
    title={project.name}
  >
    <ProjectAvatar
      className="size-5 rounded-md text-[0.55rem]"
      color={project.color ?? null}
      name={project.name}
      src={project.avatarUrl}
    />
    <span className="truncate" dir="auto">
      {project.name}
    </span>
  </span>
)
