import { permanentRedirect } from 'next/navigation'

/** Monitoring is now Radar. */
export default function MonitoringRedirect() {
  permanentRedirect('/radar')
}
