'use client'

import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type OnChangeFn,
  type RowData,
  type SortingState,
  useReactTable,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react'
import React, { useState } from 'react'

import { cn } from '@/utilities/cn'

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './table'

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars, no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Classes for the column's header and cells (width, alignment, hiding). */
    className?: string
  }
}

/* eslint-disable no-unused-vars */
type Props<T> = {
  columns: ColumnDef<T, any>[] // eslint-disable-line @typescript-eslint/no-explicit-any
  data: T[]
  /** Shown instead of the rows when there are none. */
  empty: React.ReactNode
  getRowId: (row: T) => string
  initialSorting?: SortingState
  label: string
  /** Mouse shortcut only: the row must also hold a link or button that does the same. */
  onRowClick?: (row: T) => void
  onSortingChange?: OnChangeFn<SortingState>
  /** These rows stay on top however the table is sorted. */
  pinned?: (row: T) => boolean
  sorting?: SortingState
}
/* eslint-enable no-unused-vars */

/** shadcn data table: click a header to sort. Scrolls sideways when the screen is too narrow. */
export function DataTable<T>({
  columns,
  data,
  empty,
  getRowId,
  initialSorting = [],
  label,
  onRowClick,
  onSortingChange,
  pinned,
  sorting,
}: Props<T>) {
  const [own, setOwn] = useState<SortingState>(initialSorting)
  const table = useReactTable({
    columns,
    data,
    getCoreRowModel: getCoreRowModel(),
    getRowId,
    getSortedRowModel: getSortedRowModel(),
    onSortingChange: onSortingChange ?? setOwn,
    // A first click sorts upwards unless the column says otherwise.
    sortDescFirst: false,
    state: { sorting: sorting ?? own },
  })
  // Below md the table is laid out as cards (see .tb-cards in globals.css): the first labelled
  // column is the card's title, the unlabelled columns before it are leading controls (tick, pin),
  // unlabelled ones after it are actions, and the rest are label/value fields.
  const headers = table.getAllLeafColumns().map((c) => c.columnDef.header)
  const titleAt = headers.findIndex((h) => typeof h === 'string')
  const roleOf = (index: number) =>
    index < titleAt ? 'lead' : index === titleAt ? 'title' : typeof headers[index] !== 'string' ? 'actions' : 'field'
  const sorted = table.getRowModel().rows
  const rows = pinned
    ? [...sorted].sort((a, b) => Number(pinned(b.original)) - Number(pinned(a.original)))
    : sorted

  return (
    <div className="tb-cards overflow-hidden rounded-2xl border bg-card">
      <Table aria-label={label}>
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => {
                const direction = header.column.getIsSorted()
                const Icon = direction === 'asc' ? ArrowUp : direction === 'desc' ? ArrowDown : ChevronsUpDown
                const content = flexRender(header.column.columnDef.header, header.getContext())
                return (
                  <TableHead
                    aria-sort={direction ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={header.column.columnDef.meta?.className}
                    key={header.id}
                  >
                    {header.column.getCanSort() ? (
                      <button
                        className={cn(
                          '-mx-2 flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2 transition-colors hover:bg-muted hover:text-foreground focus-visible:bg-muted',
                          direction && 'text-foreground',
                        )}
                        onClick={header.column.getToggleSortingHandler()}
                        type="button"
                      >
                        {content}
                        <Icon aria-hidden className={cn('size-3.5 shrink-0', !direction && 'opacity-40')} />
                      </button>
                    ) : (
                      content
                    )}
                  </TableHead>
                )
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {rows.length ? (
            rows.map((row) => (
              <TableRow
                className={cn('hover:bg-muted/50', onRowClick && 'cursor-pointer')}
                key={row.id}
                onClick={
                  onRowClick
                    ? (e) => {
                        // Controls inside the row (and menus portalled out of it) act on their own.
                        const target = e.target as HTMLElement
                        if (e.currentTarget.contains(target) && !target.closest('a,button,input'))
                          onRowClick(row.original)
                      }
                    : undefined
                }
              >
                {row.getVisibleCells().map((cell, index) => {
                  const role = roleOf(index)
                  const header = cell.column.columnDef.header
                  return (
                    <TableCell
                      className={cell.column.columnDef.meta?.className}
                      data-label={role === 'field' && typeof header === 'string' ? header : undefined}
                      data-role={role}
                      key={cell.id}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  )
                })}
              </TableRow>
            ))
          ) : (
            <tr>
              <td className="px-6 py-12 text-center text-sm text-muted-foreground" colSpan={columns.length}>
                {empty}
              </td>
            </tr>
          )}
        </TableBody>
      </Table>
    </div>
  )
}
