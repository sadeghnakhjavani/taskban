import { redirect } from 'next/navigation'

import { getCurrentUser } from '@/lib/auth/currentUser'
import { getI18n } from '@/lib/i18n/server'
import { getWorkspace } from '@/lib/workspace'

/** For workspace pages: the user (the layout already guards), their workspace and translations. */
export const pageContext = async () => {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const [workspace, i18n] = await Promise.all([getWorkspace(user), getI18n()])
  return { user, workspace, ...i18n }
}
