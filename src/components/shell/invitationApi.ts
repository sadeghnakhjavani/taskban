/** POST /api/invitations/... as the signed-in user; Payload's own error message on failure. */
export const invitationRequest = async (path: string, body: Record<string, unknown>, fallback: string) => {
  const res = await fetch(`/api/invitations/${path}`, {
    body: JSON.stringify(body),
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  })
  const data = (await res.json().catch(() => ({}))) as {
    errors?: { message?: string }[]
    invitation?: { status?: string }
  }
  if (!res.ok) throw new Error(data.errors?.[0]?.message || fallback)
  return data
}
