import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { createLocalReq, type PayloadRequest } from 'payload'

import { clientIpFromHeaders } from '@/lib/http/clientIp'

import { mcpCaller, type McpCaller } from './auth'
import { checkCallLimits, failedAuthLimit, logCall, requestLimit } from './limits'
import { appOrigin } from './oauth'
import { makeScope, ToolError, toolsFor } from './tools'

const MAX_RESULT_CHARS = 60_000

const INSTRUCTIONS =
  'TaskBan is a Persian task and project manager. Call get_context first: it says which workspaces ' +
  'and actions this connection allows. Dates are ISO 8601; users are in Asia/Tehran. Ask the user ' +
  'before deleting anything. Calls are rate-limited; prefer one precise search over many.'

const noStore = { 'Cache-Control': 'no-store' }

/** 401 with the header OAuth clients use to find the authorization server (RFC 9728). */
const unauthorized = () =>
  Response.json(
    { error: 'invalid_token', error_description: 'Missing, expired or revoked MCP token.' },
    {
      headers: {
        ...noStore,
        'WWW-Authenticate': `Bearer resource_metadata="${appOrigin()}/.well-known/oauth-protected-resource"`,
      },
      status: 401,
    },
  )

const tooMany = (retryAfter: number) =>
  Response.json(
    { error: 'rate_limited', error_description: 'Too many requests.' },
    { headers: { ...noStore, 'Retry-After': String(retryAfter) }, status: 429 },
  )

const errorText = (error: unknown) => {
  if (error instanceof ToolError) return error.message
  const status = (error as { status?: number })?.status
  const message = (error as Error)?.message ?? 'Unknown error'
  if (status === 403) return `Not allowed: ${message}`
  if (status && status < 500) return message
  return 'Internal error; the action may not have been saved.'
}

const buildServer = async (caller: McpCaller, req: PayloadRequest) => {
  const server = new McpServer({ name: 'taskban', title: 'TaskBan', version: '1.0.0' }, { instructions: INSTRUCTIONS })
  // One Local API request as the owner for the whole MCP request: role lookups are cached on it.
  const scopeReq = await createLocalReq({ user: caller.user as PayloadRequest['user'] & object }, req.payload)
  const ctx = { caller, payload: req.payload, req: scopeReq, scope: makeScope(caller, scopeReq) }

  for (const tool of toolsFor(caller)) {
    server.registerTool(
      tool.name,
      {
        annotations: {
          destructiveHint: Boolean(tool.destructive),
          idempotentHint: tool.kind === 'read',
          openWorldHint: false,
          readOnlyHint: tool.kind === 'read',
          title: tool.title,
        },
        description: tool.description,
        inputSchema: tool.input,
        title: tool.title,
      },
      async (args: Record<string, unknown>) => {
        const verdict = await checkCallLimits(req.payload, caller, tool.kind)
        if (!verdict.ok) return { content: [{ text: verdict.message, type: 'text' as const }], isError: true }
        const started = Date.now()
        try {
          const { images, result, target } = await tool.run(args, ctx)
          await logCall(req.payload, caller, { durationMs: Date.now() - started, kind: tool.kind, ok: true, target, tool: tool.name })
          let text = JSON.stringify(result)
          if (text.length > MAX_RESULT_CHARS)
            text = `${text.slice(0, MAX_RESULT_CHARS)}… [truncated: narrow the search or use a smaller limit]`
          return {
            content: [
              { text, type: 'text' as const },
              ...(images ?? []).map((i) => ({ data: i.data, mimeType: i.mimeType, type: 'image' as const })),
            ],
          }
        } catch (error) {
          const message = errorText(error)
          const status = (error as { status?: number })?.status ?? 500
          if (!(error instanceof ToolError) && status >= 500)
            req.payload.logger.error({ err: error, msg: `[mcp] ${tool.name} failed` })
          await logCall(req.payload, caller, { durationMs: Date.now() - started, error: message, kind: tool.kind, ok: false, tool: tool.name })
          return { content: [{ text: message, type: 'text' as const }], isError: true }
        }
      },
    )
  }
  return server
}

/**
 * `/api/mcp`: Streamable HTTP, stateless (a fresh server per request, JSON responses). The caller
 * is re-checked every time, so switching a connection off or changing its permissions applies to
 * the very next call.
 */
export const handleMcp = async (req: PayloadRequest): Promise<Response> => {
  const caller = await mcpCaller(req)
  if (!caller) {
    const verdict = await failedAuthLimit(clientIpFromHeaders(req.headers) ?? 'unknown')
    if (!verdict.allowed) return tooMany(verdict.retryAfterSeconds)
    return unauthorized()
  }
  const flood = await requestLimit(caller.connection.id)
  if (!flood.allowed) return tooMany(flood.retryAfterSeconds)

  if (req.method !== 'POST')
    return Response.json({ error: 'method_not_allowed' }, { headers: { ...noStore, Allow: 'POST' }, status: 405 })

  let body: unknown
  try {
    body = await req.json?.()
  } catch {
    return Response.json({ error: { code: -32700, message: 'Parse error' }, id: null, jsonrpc: '2.0' }, { status: 400 })
  }

  // At most once a minute, so the settings page can say when a connection was last used.
  const last = caller.connection.lastUsedAt ? new Date(caller.connection.lastUsedAt).getTime() : 0
  if (Date.now() - last > 60_000) {
    void req.payload
      .update({ collection: 'mcp-connections', data: { lastUsedAt: new Date().toISOString() }, id: caller.connection.id, overrideAccess: true })
      .catch(() => undefined)
  }

  const server = await buildServer(caller, req)
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true, sessionIdGenerator: undefined })
  await server.connect(transport)
  const url = new URL(req.url ?? `${appOrigin()}/api/mcp`)
  const response = await transport.handleRequest(
    new Request(url, { headers: req.headers, method: 'POST' }),
    { parsedBody: body },
  )
  void server.close()
  return response
}
