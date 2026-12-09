/** `pnpm seed:taskban` — TaskBan demo data only; deletes nothing. */
import config from '@payload-config'
import { getPayload } from 'payload'

import { seedTaskban } from './taskban'

if (process.env.NODE_ENV === 'production') throw new Error('Demo data is not for production.')

await seedTaskban(await getPayload({ config }))
process.exit(0)
