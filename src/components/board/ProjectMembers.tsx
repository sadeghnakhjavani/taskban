'use client'

import type { ColumnDef } from '@tanstack/react-table'
import { Loader2, ShieldCheck, UserMinus, UserPlus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useMemo, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { type ProjectMemberRole, setProjectMember } from '@/app/(app)/projectMemberActions'
import { Avatar } from '@/components/shell/Avatar'
import { InviteDialog } from '@/components/shell/InviteDialog'
import { MultiFilter } from '@/components/board/MultiFilter'
import { DataTable } from '@/components/ui/data-table'
import { FilterBar, filterPill, useFilterFold } from '@/components/ui/filter-bar'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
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
  const { locale, t } = useI18n()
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
          <bdi className="whitespace-nowrap text-muted-foreground" dir="ltr">
            {localizeDigits(localMobile(p.mobile), locale)}
          </bdi>
        ),
        header: t('team.col.mobile'),
      },
      {
        accessorFn: (p) => p.projectRole ?? '',
        cell: ({ row: { original: p } }) => (
          <NativeSelect
            aria-label={t('team.col.role')}
            disabled={pending}
            onChange={(e) => change(p.id, e.target.value as ProjectMemberRole)}
            value={p.projectRole!}
          >
            <option value="admin">{t('role.admin')}</option>
            <option value="project_member">{t('role.project_member')}</option>
          </NativeSelect>
        ),
        header: t('team.col.role'),
        id: 'role',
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
    <div className="tb-rise flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          className="h-10 rounded-xl"
          onClick={() => setInviting(true)}
          type="button"
          variant="outline"
        >
          <UserPlus aria-hidden className="size-4" />
          {t('invite.title')}
        </Button>
        <span className="text-xs text-muted-foreground">{t('projectMembers.inviteHint')}</span>
      </div>
      <InviteDialog
        key={projectId}
        onOpenChange={setInviting}
        open={inviting}
        projects={[{ id: projectId, name: projectName }]}
      />
      {others.length > 0 ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (pick) change(Number(pick), 'project_member')
          }}
        >
          <NativeSelect
            aria-label={t('projectMembers.pick')}
            className="h-10 rounded-xl bg-card"
            onChange={(e) => setPick(e.target.value)}
            value={pick}
            wrapperClassName="w-full sm:w-64"
          >
            <option value="">{t('projectMembers.pick')}</option>
            {others.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name || localizeDigits(p.mobile, locale)}
              </option>
            ))}
          </NativeSelect>
          <Button className="h-10 rounded-xl" disabled={pending || !pick} type="submit">
            <UserPlus aria-hidden className="size-4" />
            {t('projectMembers.add')}
          </Button>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">{t('projectMembers.none')}</p>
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
