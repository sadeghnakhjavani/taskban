'use client'

import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useEffect, useId, useState } from 'react'
import { toast } from 'sonner'

import { reorderPinnedProjects } from '@/app/(app)/actions'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

/** The grip of the sortable card being drawn; a card places it with `useDragHandle()`. */
const DragHandleContext = React.createContext<React.ReactNode>(null)
export const useDragHandle = () => React.useContext(DragHandleContext)

export type PinItem = {
  id: number
  /** The card; it places the grip itself (`useDragHandle()`). */
  card: React.ReactNode
}

const Item: React.FC<{ item: PinItem; sortable: boolean }> = ({ item, sortable }) => {
  const { t } = useI18n()
  const { attributes, isDragging, listeners, setActivatorNodeRef, setNodeRef, transform, transition } =
    useSortable({ id: item.id })
  const handle = sortable ? (
    <button
      aria-label={t('card.reorder')}
      className="relative z-10 grid size-9 shrink-0 cursor-grab touch-none place-items-center rounded-xl text-muted-foreground/70 transition-colors hover:bg-muted hover:text-foreground active:cursor-grabbing"
      ref={setActivatorNodeRef}
      title={t('card.reorder')}
      type="button"
      {...attributes}
      {...listeners}
    >
      <GripVertical aria-hidden className="size-4" />
    </button>
  ) : null
  return (
    <div
      className={cn('relative', isDragging && 'z-30 opacity-80 shadow-2xl')}
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <DragHandleContext.Provider value={handle}>{item.card}</DragHandleContext.Provider>
    </div>
  )
}

/**
 * The user's pinned projects as cards they can put in any order: drag a card by its grip (touch
 * works too). The new order is saved on the account at once.
 */
export const SortablePins: React.FC<{ className?: string; items: PinItem[] }> = ({
  className,
  items,
}) => {
  const { t } = useI18n()
  const router = useRouter()
  // A stable id: dnd-kit's own counter differs between server and browser.
  const dndId = useId()
  const incoming = items.map((i) => i.id).join(',')
  const [order, setOrder] = useState(() => items.map((i) => i.id))
  useEffect(() => setOrder(incoming ? incoming.split(',').map(Number) : []), [incoming])
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const byId = new Map(items.map((i) => [i.id, i]))

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const before = order
    const next = arrayMove(order, order.indexOf(Number(active.id)), order.indexOf(Number(over.id)))
    setOrder(next)
    reorderPinnedProjects(next)
      .then(() => router.refresh())
      .catch(() => {
        setOrder(before)
        toast.error(t('common.error'))
      })
  }

  return (
    <DndContext collisionDetection={closestCenter} id={dndId} onDragEnd={onDragEnd} sensors={sensors}>
      <SortableContext items={order} strategy={rectSortingStrategy}>
        <div className={className}>
          {order.flatMap((id) => {
            const item = byId.get(id)
            return item ? [<Item item={item} key={id} sortable={order.length > 1} />] : []
          })}
        </div>
      </SortableContext>
    </DndContext>
  )
}
