import { SiteDock } from '../../../packages/site-dock/SiteDock'

export function PublicDock({ admin = false, home = false }: { admin?: boolean; home?: boolean }) {
  return <SiteDock site="workshop" current={admin ? 'admin' : home ? 'workshop' : 'workshop-section'} />
}
