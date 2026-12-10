import 'dotenv/config'
import { startRealtimeServer } from './server'
import { whiteboard } from './modules/whiteboard'

const secret = process.env.REALTIME_SECRET
if (!secret) {
  console.error('[realtime] REALTIME_SECRET is not set')
  process.exit(1)
}

const port = Number(process.env.REALTIME_PORT || 3001)
// Behind nginx, keep it on loopback; set REALTIME_HOST=0.0.0.0 to expose it directly.
const host = process.env.REALTIME_HOST || '127.0.0.1'

const server = await startRealtimeServer({
  secret,
  port,
  host,
  modules: [whiteboard],
  log: process.env.REALTIME_DEBUG ? (m) => console.log(`[realtime] ${m}`) : undefined,
})
console.log(`[realtime] listening on ws://${host}:${server.port}`)

let stopping = false
const shutdown = async (signal: string) => {
  if (stopping) return
  stopping = true
  console.log(`[realtime] ${signal}: closing`)
  await server.close()
  process.exit(0)
}
process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
