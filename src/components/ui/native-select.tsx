import { ChevronDown } from 'lucide-react'
import * as React from 'react'

import { cn } from '@/utilities/cn'

/**
 * The browser's `<select>` with our own arrow: the native one sits against the edge and cannot be
 * padded. `className` styles the box, `wrapperClassName` sets its width in the layout.
 */
function NativeSelect({
  className,
  wrapperClassName,
  ...props
}: React.ComponentProps<'select'> & { wrapperClassName?: string }) {
  return (
    <span className={cn('relative inline-flex', wrapperClassName)}>
      <select
        data-slot="native-select"
        {...props}
        className={cn(
          'border-input bg-background h-9 w-full cursor-pointer appearance-none rounded-lg border ps-3 pe-9 text-sm',
          className,
        )}
      />
      <ChevronDown
        aria-hidden
        className="text-muted-foreground pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2"
      />
    </span>
  )
}

export { NativeSelect }
