'use client'

import { Check, ChevronDown } from 'lucide-react'
import * as React from 'react'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/utilities/cn'

type Option = { disabled: boolean; label: React.ReactNode; value: string }

/** The `<option>`s among `children` (also inside fragments and arrays). */
const optionsOf = (children: React.ReactNode): Option[] => {
  const out: Option[] = []
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return
    const props = child.props as { children?: React.ReactNode; disabled?: boolean; value?: unknown }
    if (child.type === React.Fragment) return void out.push(...optionsOf(props.children))
    if (child.type !== 'option') return
    const label = props.children
    out.push({
      disabled: Boolean(props.disabled),
      label,
      value: props.value !== undefined ? String(props.value) : typeof label === 'string' ? label : '',
    })
  })
  return out
}

/**
 * A select with the app's own list: rounded, with the same highlight as our menus (the browser's
 * `<select>` popup cannot be styled). Keeps the `<select>` API: `<option>` children, `value`, and
 * `onChange` receiving an event whose `target.value` is the choice. `className` styles the box,
 * `wrapperClassName` sets its width in the layout.
 */
function NativeSelect({
  children,
  className,
  disabled,
  id,
  onChange,
  value,
  wrapperClassName,
  ...rest
}: Omit<React.ComponentProps<'select'>, 'onChange' | 'value'> & {
  onChange?: (event: { currentTarget: { value: string }; target: { value: string } }) => void // eslint-disable-line no-unused-vars
  value?: number | string | readonly string[]
  wrapperClassName?: string
}) {
  const [open, setOpen] = React.useState(false)
  const options = optionsOf(children)
  const current = String(value ?? '')
  const selected = options.find((o) => o.value === current)
  const ariaLabel = (rest as { 'aria-label'?: string })['aria-label']

  const choose = (next: string) => {
    setOpen(false)
    if (next !== current) onChange?.({ currentTarget: { value: next }, target: { value: next } })
  }

  // Arrow keys move through the enabled options without opening the list.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const enabled = options.filter((o) => !o.disabled)
    const index = enabled.findIndex((o) => o.value === current)
    const next = enabled[Math.min(enabled.length - 1, Math.max(0, index + (e.key === 'ArrowDown' ? 1 : -1)))]
    if (next) choose(next.value)
  }

  return (
    <span className={cn('relative inline-flex', wrapperClassName)}>
      <Popover onOpenChange={setOpen} open={open}>
        <PopoverTrigger
          aria-label={ariaLabel}
          className={cn(
            'border-input bg-background flex h-9 w-full cursor-pointer items-center rounded-lg border ps-3 pe-9 text-start text-sm disabled:cursor-default disabled:opacity-50',
            className,
          )}
          data-slot="native-select"
          disabled={disabled}
          id={id}
          onKeyDown={onKeyDown}
          type="button"
        >
          <span className={cn('truncate', !selected && 'text-muted-foreground')}>{selected?.label ?? ''}</span>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="max-h-72 w-(--radix-popover-trigger-width) min-w-40 rounded-2xl p-1.5"
          role="listbox"
        >
          {options.map((o) => (
            <button
              key={o.value}
              aria-selected={o.value === current}
              className={cn(
                'flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 text-start text-sm transition-colors outline-none hover:bg-primary/10 hover:text-primary focus-visible:bg-primary/10 focus-visible:text-primary disabled:pointer-events-none disabled:opacity-40',
                o.value === current && 'bg-primary/10 font-semibold text-primary',
              )}
              disabled={o.disabled}
              onClick={() => choose(o.value)}
              role="option"
              type="button"
            >
              <span className="min-w-0 flex-1 truncate">{o.label}</span>
              {o.value === current && <Check aria-hidden className="size-4 shrink-0" />}
            </button>
          ))}
        </PopoverContent>
      </Popover>
      <ChevronDown
        aria-hidden
        className="text-muted-foreground pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2"
      />
    </span>
  )
}

export { NativeSelect }
