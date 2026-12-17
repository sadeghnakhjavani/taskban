'use client'

import type { ColumnDef } from '@tanstack/react-table'
import { Loader2, Phone, Plus, ShieldCheck, UserMinus, UserPlus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useMemo, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { type ProjectMemberRole, setProjectMember } from '@/app/(app)/projectMemberActions'
import { Avatar } from '@/components/shell/Avatar'
import { InviteDialog } from '@/components/shell/InviteDialog'
import { MultiFilter } from '@/components/board/MultiFilter'
import {
  CREATE_DIALOG,
  CREATE_FORM,
  CreateFooter,
  CreateHeader,
} from '@/components/shell/CreateForm'
import { DataTable } from '@/components/ui/data-table'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { FilterBar, filterPill, useFilterFold } from '@/components/ui/filter-bar'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { localizeDigits, toAsciiDigits } from '@/lib/i18n/digits'
import { normalize } from '@/lib/search'
import type { Teammate } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'

/** "+989121234567" as people write it. */
const localMobile = (mobile: string) => mobile.replace(/^\+98/, '0')

export type ProjectPerson = Pick<
  Teammate,
  'avatarUrl' | 'id' | 'mobile' | 'name' | 'online' | 'you'
> & {
  /** Null: in the workspace but not in this project. */
  projectRole: null | ProjectMemberRole
}

/** Who is in a project: project admins and the workspace owner add, re-role and remove people. */
export const ProjectMembers: React.FC<{
  people: ProjectPerson[]
  projectId: number
  projectName: string
}> = ({ people, projectId, projectName }) => {
  const [inviting, setInviting] = useState(false)
  const [adding, setAdding] = useState(false)
  const { dir, locale, t } = useI18n()
  const filterFold = useFilterFold()
  const router = useRouter()
  const [pending, start] = useTransition()
  const [busy, setBusy] = useState<null | number>(null)
  const [pick, setPick] = useState('')
  const [q, setQ] = useState('')
  const [roles, setRoles] = useState<string[]>([])
  const members = people.filter((p) => p.projectRole)
  const query = normalize(q)
  const shown = members.filter(
    (p) =>
      (!query ||
        normalize(`${p.name ?? ''} ${localMobile(p.mobile)} ${p.mobile}`).includes(
          toAsciiDigits(query),
        )) &&
      (!roles.length || roles.includes(p.projectRole!)),
  )
  const others = people.filter((p) => !p.projectRole)

  const change = (id: number, role: null | ProjectMemberRole) => {
    if (role === null && !window.confirm(t('projectMembers.removeConfirm'))) return
    setBusy(id)
    start(async () => {
      const result = await setProjectMember(projectId, id, role)
      setBusy(null)
      if (result.error) return void toast.error(result.error)
      toast.success(t('projectMembers.updated'))
      setPick('')
      setAdding(false)
      router.refresh()
    })
  }

  const columns = useMemo<ColumnDef<ProjectPerson>[]>(
    () => [
      {
        accessorFn: (p) => p.name ?? '',
        cell: ({ row: { original: p } }) => (
          <span className="flex min-w-48 items-center gap-3">
            <Avatar
              id={p.id}
              name={p.name}
              online={p.online}
              onlineRing="ring-card"
              src={p.avatarUrl}
            />
            <span className="min-w-0 font-semibold">
              <span dir="auto">{p.name || t('team.noName')}</span>
              {p.you && (
                <span className="ms-2 text-xs font-medium text-primary">({t('team.you')})</span>
              )}
            </span>
          </span>
        ),
        header: t('team.col.person'),
        id: 'person',
        sortingFn: (a, b) => (a.original.name ?? '').localeCompare(b.original.name ?? '', locale),
      },
      {
        accessorKey: 'mobile',
        cell: ({ row: { original: p } }) => (
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-muted px-3 text-xs font-semibold whitespace-nowrap text-muted-foreground max-sm:h-7 max-sm:px-2.5 max-sm:text-[0.7rem]">
            <Phone aria-hidden className="size-3.5" />
            <bdi dir="ltr">{localizeDigits(localMobile(p.mobile), locale)}</bdi>
          </span>
        ),
        header: t('team.col.mobile'),
        meta: { noCaption: true },
      },
      {
        accessorFn: (p) => p.projectRole ?? '',
        cell: ({ row: { original: p } }) => (
          // A chip that opens the role list when pressed, like the time chips on a card.
          <Select
            dir={dir}
            disabled={pending}
            onValueChange={(v) => change(p.id, v as ProjectMemberRole)}
            value={p.projectRole!}
          >
            <SelectTrigger
              aria-label={t('team.col.role')}
              className="mb-0 h-8 w-fit min-w-32 gap-1.5 rounded-full bg-muted text-xs font-semibold max-sm:h-7 max-sm:text-[0.7rem]"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent dir={dir}>
              <SelectItem value="admin">{t('role.admin')}</SelectItem>
              <SelectItem value="project_member">{t('role.project_member')}</SelectItem>
            </SelectContent>
          </Select>
        ),
        header: t('team.col.role'),
        id: 'role',
        meta: { noCaption: true },
      },
      {
        cell: ({ row: { original: p } }) => (
          <span className="flex justify-end">
            <button
              aria-label={t('projectMembers.remove')}
              className="grid size-9 cursor-pointer place-items-center rounded-xl text-muted-foreground hover:bg-destructive/10 hover:text-destructive-foreground disabled:opacity-40"
              disabled={pending}
              onClick={() => change(p.id, null)}
              title={t('projectMembers.remove')}
              type="button"
            >
              {busy === p.id ? (
                <Loader2 aria-hidden className="size-4 animate-spin" />
              ) : (
                <UserMinus aria-hidden className="size-4" />
              )}
            </button>
          </span>
        ),
        enableSorting: false,
        header: () => <span className="block text-end">{t('team.col.actions')}</span>,
        id: 'actions',
        meta: { className: 'w-24' },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busy, locale, pending, t],
  )

  const addButton = (
    <Button
      className="h-9 rounded-xl px-4 shadow-sm sm:h-11"
      onClick={() => setAdding(true)}
      type="button"
    >
      <Plus aria-hidden className="size-4" />
      {t('projectMembers.add')}
    </Button>
  )

  const pills = (
    <>
      <MultiFilter
        allIcon={<ShieldCheck aria-hidden className="size-4" />}
        allLabel={t('team.role.all')}
        className={filterPill}
        label={t('team.col.role')}
        onChange={setRoles}
        options={(['admin', 'project_member'] as const).map((r) => ({
          label: t(`role.${r}`),
          value: r,
        }))}
        value={roles}
      />
    </>
  )

  return (
    <div className="tb-rise flex flex-col gap-4 max-sm:pt-2">
      {/* The same header as the other lists: a primary button (here: add), then search and filters. */}
      <div className="max-sm:hidden">{addButton}</div>
      <InviteDialog
        key={projectId}
        onOpenChange={setInviting}
        open={inviting}
        projects={[{ id: projectId, name: projectName }]}
      />
      {adding && (
        <Dialog onOpenChange={(open) => !open && !pending && setAdding(false)} open>
          <DialogContent aria-describedby={undefined} className={CREATE_DIALOG} dir={dir}>
            <form
              className={CREATE_FORM}
              onSubmit={(e) => {
                e.preventDefault()
                if (pick) change(Number(pick), 'project_member')
              }}
            >
              <DialogTitle className="sr-only">{t('projectMembers.add')}</DialogTitle>
              <CreateHeader>
                <p className="text-sm font-medium">{t('projectMembers.add')}</p>
                {others.length > 0 ? (
                  <NativeSelect
                    aria-label={t('projectMembers.pick')}
                    className="h-12 rounded-xl bg-card"
                    onChange={(e) => setPick(e.target.value)}
                    value={pick}
                  >
                    <option value="">{t('projectMembers.pick')}</option>
                    {others.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name || localizeDigits(p.mobile, locale)}
                      </option>
                    ))}
                  </NativeSelect>
                ) : (
                  <p className="text-sm text-muted-foreground">{t('projectMembers.none')}</p>
                )}
                <button
                  className="flex min-h-9 w-fit cursor-pointer items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                  onClick={() => {
                    setAdding(false)
                    setInviting(true)
                  }}
                  type="button"
                >
                  <UserPlus aria-hidden className="size-4" />
                  {t('invite.title')}
                </button>
                <p className="text-xs leading-6 text-muted-foreground">
                  {t('projectMembers.inviteHint')}
                </p>
              </CreateHeader>
              <CreateFooter
                disabled={!pick}
                onCancel={() => setAdding(false)}
                pending={pending}
                submit={t('projectMembers.add')}
              />
            </form>
          </DialogContent>
        </Dialog>
      )}
      <FilterBar
        {...filterFold.bar}
        active={Boolean(q || roles.length)}
        count={t('team.count', { n: shown.length })}
        onClear={() => {
          setQ('')
          setRoles([])
        }}
        onSearch={setQ}
        search={t('team.search')}
        value={q}
      >
        {pills}
      </FilterBar>
      <DataTable
        toolbarStart={<span className="sm:hidden">{addButton}</span>}
        toolbar={filterFold.toggle(Boolean(q || roles.length))}
        toolbarBelow={filterFold.below(pills, Boolean(q || roles.length), () => {
          setQ('')
          setRoles([])
        })}
        columns={columns}
        data={shown}
        empty={t('team.noMatch')}
        getRowId={(p) => String(p.id)}
        label={t('project.tab.members')}
      />
    </div>
  )
}
