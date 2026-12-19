import { SiteDock } from '../../../packages/site-dock/SiteDock'
import { siteLinks } from '../../../packages/site-dock/links'

export function PublicDock({ admin = false, home = false }: { admin?: boolean; home?: boolean }) {
  const portfolio = siteLinks.portfolio
  return <SiteDock
    locale="ko"
    home={`${portfolio}/ko`}
    about={`${portfolio}/ko/about`}
    workshop="/"
    hiro={`${portfolio}/ko/hiro`}
    account={`${portfolio}/account`}
    admin="/admin"
    current={admin ? 'admin' : home ? 'workshop' : 'workshop-section'}
    language={{ href: `${portfolio}/en`, label: 'English portfolio', locale: 'en' }}
  />
}
