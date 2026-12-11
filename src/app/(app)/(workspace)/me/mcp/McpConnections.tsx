'use client'

import { Bot, Check, Copy, KeyRound, Loader2, LogOut, Pencil, Plus, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'
import { toast } from 'sonner'

import {
  type ConnectionInput,
  createMcpApiKey,
  deleteMcpConnection,
  disconnectMcpApps,
  revokeMcpApiKey,
  saveMcpConnection,
} from '@/app/(app)/mcpActions'
import { blankConnection, ConnectionForm, type PlanCaps } from '@/components/mcp/ConnectionForm'
import { Card } from '@/components/shell/Page'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DEFAULT_LIMITS, MCP_RESOURCES } from '@/lib/mcp/permissions'
import { useI18n } from '@/providers/I18n'

export type ConnectionView = {
  expired: boolean
  expiresAt: null | string
  id: number
  input: ConnectionInput
  keyHint: null | string
  lastUsed: null | string
}

export const CopyField: React.FC<{ label: string; value: string }> = ({ label, value }) => {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-bold">{label}</span>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-xl bg-muted px-3 py-2 text-sm" dir="ltr">
          {value}
        </code>
        <Button
          onClick={() =>
            navigator.clipboard.writeText(value).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            })
          }
          size="sm"
          type="button"
          variant="outline"
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? t('mcp.copied') : t('mcp.copy')}
        </Button>
      </div>
    </div>
  )
}

const useAction = () => {
  const { t } = useI18n()
  const router = useRouter()
  const [busy, setBusy] = useState<null | string>(null)
  const [, start] = useTransition()
  const run = <R extends { error?: string }>(key: string, fn: () => Promise<R>, after?: (r: R) => void) => {
    setBusy(key)
    start(async () => {
      try {
        const result = await fn()
        if (result.error) toast.error(result.error)
        else after?.(result)
        router.refresh()
      } catch {
        toast.error(t('common.error'))
      } finally {
        setBusy(null)
      }
    })
  }
  return { busy, run }
}

export const McpConnections: React.FC<{
  activeWorkspace: number
  caps: PlanCaps
  connections: ConnectionView[]
  maxConnections: number
  workspaces: { id: number; name: string }[]
}> = ({ activeWorkspace, caps, connections, maxConnections, workspaces }) => {
  const { t } = useI18n()
  const { busy, run } = useAction()
  const [editing, setEditing] = useState<null | { id: null | number; value: ConnectionInput }>(null)
  const [newKey, setNewKey] = useState<null | string>(null)
  const [removing, setRemoving] = useState<ConnectionView | null>(null)

  const defaults = {
    perDay: Math.min(DEFAULT_LIMITS.perDay, caps.perDay),
    perMinute: Math.min(DEFAULT_LIMITS.perMinute, caps.perMinute),
    writesPerDay: Math.min(DEFAULT_LIMITS.writesPerDay, caps.writesPerDay),
  }
  const wsName = (id: number) => workspaces.find((w) => w.id === id)?.name

  return (
    <section aria-labelledby="mcp-connections" className="flex flex-col gap-2">
      <div className="flex items-end justify-between gap-3 px-1">
        <h2 className="font-bold" id="mcp-connections">
          {t('mcp.connections')}
        </h2>
        <Button
          disabled={connections.length >= maxConnections}
          onClick={() => setEditing({ id: null, value: blankConnection(activeWorkspace, defaults) })}
          size="sm"
          title={connections.length >= maxConnections ? t('mcp.error.quota') : undefined}
          type="button"
        >
          <Plus aria-hidden />
          {t('mcp.new')}
        </Button>
      </div>

      <Card className="divide-y overflow-hidden">
        {connections.length === 0 && <p className="p-5 text-sm text-muted-foreground sm:px-6">{t('mcp.empty')}</p>}
        {connections.map((c) => {
          const perms = MCP_RESOURCES.filter((r) => c.input.permissions[r]?.length)
          return (
            <article className="flex flex-col gap-3 p-5 sm:px-6" key={c.id}>
              <div className="flex flex-wrap items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-500/10 text-violet-500">
                  <Bot aria-hidden className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-bold">{c.input.name}</h3>
                  <p className="text-xs leading-5 text-muted-foreground">
                    {c.lastUsed ? t('mcp.lastUsed', { date: c.lastUsed }) : t('mcp.neverUsed')}
                    {c.expiresAt && ` · ${c.expired ? t('mcp.expired') : t('mcp.expiresAt', { date: c.expiresAt })}`}
                  </p>
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={c.input.enabled}
                    disabled={busy === `toggle-${c.id}`}
                    onCheckedChange={(on) =>
                      run(`toggle-${c.id}`, () => saveMcpConnection(c.id, { ...c.input, enabled: on === true }))
                    }
                  />
                  {c.input.enabled ? t('mcp.enabled') : t('mcp.off')}
                </label>
              </div>

              <div className="flex flex-wrap gap-1.5 text-xs">
                {perms.length === 0 && <span className="text-muted-foreground">—</span>}
                {perms.map((r) => (
                  <span className="rounded-full bg-muted px-2.5 py-1" key={r}>
                    {t(`mcp.resource.${r}`)}:{' '}
                    {c.input.permissions[r]!.map((a) => t(`mcp.action.${a}`)).join('، ')}
                  </span>
                ))}
                <span className="rounded-full bg-muted px-2.5 py-1 text-muted-foreground">
                  {c.input.allWorkspaces
                    ? t('mcp.allWorkspaces')
                    : c.input.workspaces.map(wsName).filter(Boolean).join('، ') || t('mcp.workspaces')}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  onClick={() => setEditing({ id: c.id, value: { ...c.input, expiresInDays: undefined } })}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  <Pencil aria-hidden />
                  {t('mcp.edit')}
                </Button>
                <Button
                  disabled={busy === `key-${c.id}`}
                  onClick={() => run(`key-${c.id}`, () => createMcpApiKey(c.id), (r) => setNewKey(r.key ?? null))}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  {busy === `key-${c.id}` ? <Loader2 aria-hidden className="animate-spin" /> : <KeyRound aria-hidden />}
                  {c.keyHint ? t('mcp.key.regenerate') : t('mcp.key.create')}
                </Button>
                {c.keyHint && (
                  <>
                    <span className="text-xs text-muted-foreground" dir="ltr">
                      {t('mcp.key.active', { hint: c.keyHint })}
                    </span>
                    <Button
                      disabled={busy === `revoke-${c.id}`}
                      onClick={() => run(`revoke-${c.id}`, () => revokeMcpApiKey(c.id))}
                      size="sm"
                      type="button"
                      variant="ghost"
                    >
                      {t('mcp.key.revoke')}
                    </Button>
                  </>
                )}
                <Button
                  disabled={busy === `out-${c.id}`}
                  onClick={() => run(`out-${c.id}`, () => disconnectMcpApps(c.id), () => toast.success(t('mcp.disconnect.done')))}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  <LogOut aria-hidden className="rtl:-scale-x-100" />
                  {t('mcp.disconnect')}
                </Button>
                <Button
                  className="ms-auto text-destructive hover:text-destructive"
                  onClick={() => setRemoving(c)}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  <Trash2 aria-hidden />
                  {t('mcp.remove')}
                </Button>
              </div>
            </article>
          )
        })}
      </Card>

      <Dialog onOpenChange={(open) => !open && setEditing(null)} open={editing !== null}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing?.id ? t('mcp.edit') : t('mcp.new')}</DialogTitle>
          </DialogHeader>
          {editing && (
            <form
              className="flex flex-col gap-6"
              onSubmit={(e) => {
                e.preventDefault()
                run('save', () => saveMcpConnection(editing.id, editing.value), () => setEditing(null))
              }}
            >
              <ConnectionForm
                caps={caps}
                editing={editing.id !== null}
                onChange={(value) => setEditing({ ...editing, value })}
                value={editing.value}
                workspaces={workspaces}
              />
              <div className="flex justify-end gap-2">
                <Button onClick={() => setEditing(null)} type="button" variant="ghost">
                  {t('common.cancel')}
                </Button>
                <Button disabled={busy === 'save'} type="submit">
                  {busy === 'save' && <Loader2 aria-hidden className="animate-spin" />}
                  {t('common.save')}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog onOpenChange={(open) => !open && setNewKey(null)} open={newKey !== null}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('mcp.key')}</DialogTitle>
            <DialogDescription>{t('mcp.key.shown')}</DialogDescription>
          </DialogHeader>
          {newKey && <CopyField label={t('mcp.key')} value={newKey} />}
        </DialogContent>
      </Dialog>

      <Dialog onOpenChange={(open) => !open && setRemoving(null)} open={removing !== null}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('mcp.remove')}</DialogTitle>
            <DialogDescription>{t('mcp.remove.confirm', { name: removing?.input.name ?? '' })}</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setRemoving(null)} type="button" variant="ghost">
              {t('common.cancel')}
            </Button>
            <Button
              disabled={busy === 'remove'}
              onClick={() => removing && run('remove', () => deleteMcpConnection(removing.id), () => setRemoving(null))}
              type="button"
              variant="destructive"
            >
              {t('mcp.remove')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}
