'use client'

import React from 'react'

import type { ConnectionInput } from '@/app/(app)/mcpActions'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { NumberInput } from '@/components/ui/number-input'
import {
  MCP_ACTIONS,
  MCP_RESOURCES,
  type McpAction,
  type McpLimits,
  type McpPlanCaps,
  type McpResource,
  READ_ONLY_PRESET,
  WORKSPACE_RESOURCES,
} from '@/lib/mcp/permissions'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

export type PlanCaps = Omit<McpPlanCaps, 'connections'>

export const EXPIRY_CHOICES = [7, 30, 90, 365] as const

/** A new connection: read-only on projects and tasks of the active workspace, valid 90 days. */
export const blankConnection = (activeWorkspace: null | number, limits: McpLimits): ConnectionInput => ({
  allWorkspaces: false,
  enabled: true,
  expiresInDays: 90,
  limits,
  name: '',
  permissions: READ_ONLY_PRESET,
  workspaces: activeWorkspace ? [activeWorkspace] : [],
})

const Field: React.FC<{ children: React.ReactNode; hint?: string; label: string }> = ({ children, hint, label }) => (
  <fieldset className="flex flex-col gap-2">
    <legend className="mb-1 text-sm font-medium">{label}</legend>
    {hint && <p className="-mt-1 text-xs leading-5 text-muted-foreground">{hint}</p>}
    {children}
  </fieldset>
)

/**
 * The switches of one MCP connection: which workspaces, which actions on which part of the data,
 * how often and for how long. Controlled: the parent saves it.
 */
export const ConnectionForm: React.FC<{
  caps: PlanCaps
  /** Editing an existing connection: offer "unchanged" for the expiry. */
  editing?: boolean
  onChange: (value: ConnectionInput) => void
  value: ConnectionInput
  workspaces: { id: number; name: string }[]
}> = ({ caps, editing, onChange, value, workspaces }) => {
  const { locale, t } = useI18n()
  const num = (n: null | number) => (n ?? 0).toLocaleString(locale === 'fa' ? 'fa-IR' : 'en-US')
  const set = (patch: Partial<ConnectionInput>) => onChange({ ...value, ...patch })

  const has = (r: McpResource, a: McpAction) => Boolean(value.permissions[r]?.includes(a))
  const toggle = (r: McpResource, a: McpAction, on: boolean) => {
    let actions = new Set(value.permissions[r] ?? [])
    if (on) {
      actions.add(a)
      actions.add('read')
    } else if (a === 'read') actions = new Set()
    else actions.delete(a)
    const ordered = MCP_ACTIONS.filter((x) => actions.has(x))
    set({ permissions: { ...value.permissions, [r]: ordered.length ? ordered : undefined } })
  }

  const needsWorkspace =
    !value.allWorkspaces && !value.workspaces.length && WORKSPACE_RESOURCES.some((r) => value.permissions[r]?.length)

  /** Pro: no usage quota, so nothing to set. */
  const unlimited = caps.perDay === null

  const limitInput = (key: keyof McpLimits, label: string) => (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <NumberInput
        max={caps[key] ?? Number.MAX_SAFE_INTEGER}
        min={1}
        onValueChange={(n) => set({ limits: { ...value.limits, [key]: n } })}
        value={value.limits[key] ?? 1}
      />
    </label>
  )

  return (
    <div className="flex flex-col gap-6">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {t('mcp.name')}
        <Input
          maxLength={60}
          onChange={(e) => set({ name: e.target.value })}
          placeholder={t('mcp.name.placeholder')}
          value={value.name}
        />
      </label>

      <Field hint={t('mcp.permissions.hint')} label={t('mcp.permissions')}>
        <div className="overflow-x-auto rounded-2xl border">
          <table className="w-full min-w-[26rem] text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="p-2.5 text-start font-medium" scope="col" />
                {MCP_ACTIONS.map((a) => (
                  <th
                    className={cn('p-2.5 text-center font-medium', a === 'delete' && 'text-destructive')}
                    key={a}
                    scope="col"
                  >
                    {t(`mcp.action.${a}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {MCP_RESOURCES.map((r) => (
                <tr key={r}>
                  <th className="p-2.5 text-start font-medium" scope="row">
                    {t(`mcp.resource.${r}`)}
                  </th>
                  {MCP_ACTIONS.map((a) => (
                    <td className="p-2.5 text-center" key={a}>
                      <Checkbox
                        aria-label={`${t(`mcp.resource.${r}`)} · ${t(`mcp.action.${a}`)}`}
                        checked={has(r, a)}
                        className={cn(a === 'delete' && 'data-[state=checked]:border-destructive data-[state=checked]:bg-destructive')}
                        onCheckedChange={(on) => toggle(r, a, on === true)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs leading-5 text-muted-foreground">{t('mcp.delete.hint')}</p>
      </Field>

      <Field label={t('mcp.workspaces')}>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={value.allWorkspaces} onCheckedChange={(on) => set({ allWorkspaces: on === true })} />
          {t('mcp.allWorkspaces')}
        </label>
        {!value.allWorkspaces && (
          <div className="flex flex-wrap gap-2">
            {workspaces.map((w) => {
              const on = value.workspaces.includes(w.id)
              return (
                <button
                  aria-pressed={on}
                  className={cn(
                    'min-h-9 rounded-full border px-3 text-sm transition-colors',
                    on ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted',
                  )}
                  key={w.id}
                  onClick={() =>
                    set({ workspaces: on ? value.workspaces.filter((x) => x !== w.id) : [...value.workspaces, w.id] })
                  }
                  type="button"
                >
                  {w.name}
                </button>
              )
            })}
          </div>
        )}
        {needsWorkspace && <p className="text-xs leading-5 text-amber-600 dark:text-amber-400">{t('mcp.workspaces.none')}</p>}
      </Field>

      <Field
        hint={
          unlimited
            ? t('mcp.limits.unlimited', { perMinute: num(caps.perMinute) })
            : t('mcp.limits.hint', {
                deletesPerDay: num(caps.deletesPerDay),
                perDay: num(caps.perDay),
                perMinute: num(caps.perMinute),
                writesPerDay: num(caps.writesPerDay),
              })
        }
        label={t('mcp.limits')}
      >
        {!unlimited && (
          <div className="grid gap-3 sm:grid-cols-3">
            {limitInput('perMinute', t('mcp.limit.perMinute'))}
            {limitInput('perDay', t('mcp.limit.perDay'))}
            {limitInput('writesPerDay', t('mcp.limit.writesPerDay'))}
          </div>
        )}
      </Field>

      <Field label={t('mcp.expiry')}>
        <NativeSelect
          wrapperClassName="w-full sm:w-56"
          onChange={(e) => {
            const v = e.target.value
            set({ expiresInDays: v === 'keep' ? undefined : v === 'never' ? null : Number(v) })
          }}
          value={value.expiresInDays === undefined ? 'keep' : value.expiresInDays === null ? 'never' : String(value.expiresInDays)}
        >
          {editing && <option value="keep">{t('mcp.expiry.keep')}</option>}
          {EXPIRY_CHOICES.map((d) => (
            <option key={d} value={d}>
              {t('mcp.expiry.days', { days: num(d) })}
            </option>
          ))}
          <option value="never">{t('mcp.expiry.never')}</option>
        </NativeSelect>
      </Field>
    </div>
  )
}
