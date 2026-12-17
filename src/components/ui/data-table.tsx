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
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronsUpDown } from 'lucide-react'
import React, { useState } from 'react'

import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './dropdown-menu'
import { PhoneToolbar } from './phone-toolbar'

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './table'

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars, no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Classes for the column's header and cells (width, alignment, hiding). */
    className?: string
    /** Cards: a full-width line at the foot of the card, without a caption. */
    footer?: boolean
    /** Cards: a field shown without its caption. */
    noCaption?: boolean
  }
}

/* eslint-disable no-unused-vars */
type Props<T> = {
  /** Phones: next to the sort button (e.g. the filter button). */
  toolbar?: React.ReactNode
  /** Phones: shown under the toolbar row (e.g. the opened filters). */
  toolbarBelow?: React.ReactNode
  /** Phones: leads the toolbar row (the sort/filter buttons sit at the other end). */
  toolbarStart?: React.ReactNode
  /** Phones: once the toolbar sticks (and `header`'s search box has scrolled away), a search button
      grows in at the head of its buttons; pressed, its box takes the whole row. */
  search?: { label: string; onChange: (value: string) => void; value: string }
  /** Sits above the toolbar, which on phones sticks to the top of the screen without it. */
  header?: React.ReactNode
  /** Phones: show these cards in place of the table (the table is still used from md up). */
  card?: (row: T) => React.ReactNode // eslint-disable-line no-unused-vars
  /** Phones: draws the whole list of cards itself (e.g. to let some be dragged), given the rows in order. */
  cardList?: (rows: T[]) => React.ReactNode // eslint-disable-line no-unused-vars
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
  toolbar,
  toolbarBelow,
  toolbarStart,
  header,
  search,
  card,
  cardList,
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
  const { dir, t } = useI18n()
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
  const columnsList = table.getAllLeafColumns()
  const roleOf = (index: number) =>
    index < titleAt
      ? 'lead'
      : index === titleAt
        ? 'title'
        : typeof headers[index] !== 'string'
          ? 'actions'
          : columnsList[index]?.columnDef.meta?.footer
            ? 'footer'
            : 'field'
  const sorted = table.getRowModel().rows
  const rows = pinned
    ? [...sorted].sort((a, b) => Number(pinned(b.original)) - Number(pinned(a.original)))
    : sorted

  // Phones hide the header row, so its sort buttons live in a small menu above the cards.
  const sortable = table
    .getAllLeafColumns()
    .filter((c) => c.getCanSort() && typeof c.columnDef.header === 'string')

  return (
    <div className="flex flex-col gap-2">
      {header}
      <PhoneToolbar
        below={toolbarBelow}
        rowClassName="md:hidden"
        search={search}
        start={toolbarStart}
      >
        {(sortable.length > 0 || toolbar) && (
          <>
            {sortable.length > 0 && (
              <DropdownMenu dir={dir}>
                <DropdownMenuTrigger
                  aria-label={t('list.sort')}
                  className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl border bg-card transition-colors hover:bg-muted"
                  title={t('list.sort')}
                  type="button"
                >
                  <ArrowUpDown aria-hidden className="size-4 text-muted-foreground" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  {sortable.map((column) => {
                    const direction = column.getIsSorted()
                    const Icon = direction === 'desc' ? ArrowDown : ArrowUp
                    return (
                      <DropdownMenuItem
                        key={column.id}
                        onSelect={() => column.toggleSorting(direction === 'asc')}
                      >
                        {direction ? (
                          <Icon aria-hidden />
                        ) : (
                          <Check aria-hidden className="opacity-0" />
                        )}
                        {column.columnDef.header as string}
                      </DropdownMenuItem>
                    )
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {toolbar}
          </>
        )}
      </PhoneToolbar>
      {cardList && (
        <div className="md:hidden">
          {rows.length ? (
            cardList(rows.map((r) => r.original))
          ) : (
            <p className="rounded-2xl border bg-card px-6 py-12 text-center text-sm text-muted-foreground">
              {empty}
            </p>
          )}
        </div>
      )}
      {card && (
        <ul className="flex flex-col gap-3 md:hidden">
          {rows.length ? (
            rows.map((row) => <li key={row.id}>{card(row.original)}</li>)
          ) : (
            <li className="rounded-2xl border bg-card px-6 py-12 text-center text-sm text-muted-foreground">
              {empty}
            </li>
          )}
        </ul>
      )}
      <div
        className={cn(
          'tb-cards overflow-hidden rounded-2xl border bg-card',
          (card || cardList) && 'max-md:hidden',
        )}
      >
        <Table aria-label={label}>
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id}>
                {group.headers.map((header) => {
                  const direction = header.column.getIsSorted()
                  const Icon =
                    direction === 'asc'
                      ? ArrowUp
                      : direction === 'desc'
                        ? ArrowDown
                        : ChevronsUpDown
                  const content = flexRender(header.column.columnDef.header, header.getContext())
                  return (
                    <TableHead
                      aria-sort={
                        direction ? (direction === 'asc' ? 'ascending' : 'descending') : undefined
                      }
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
                          <Icon
                            aria-hidden
                            className={cn('size-3.5 shrink-0', !direction && 'opacity-40')}
                          />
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
                        data-label={
                          role === 'field' &&
                          typeof header === 'string' &&
                          !cell.column.columnDef.meta?.noCaption
                            ? header
                            : undefined
                        }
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
                <td
                  className="px-6 py-12 text-center text-sm text-muted-foreground"
                  colSpan={columns.length}
                >
                  {empty}
                </td>
              </tr>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
