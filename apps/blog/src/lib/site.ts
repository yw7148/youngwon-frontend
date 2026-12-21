import { siteLinks } from '../../../../packages/site-dock/links.ts';

export const OG_DEFAULT_IMAGE_PATH = '/brand/flight/og-default.png';

export const SITE = {
  title: 'Youngwon Tech Blog',
  description:
    '완료 기준과 반드시 지켜야 할 조건을 세우고, 설계부터 운영까지 검증한 과정을 기록하는 백엔드 기술 블로그.',
  url: new URL(siteLinks.blog).origin,
  ogDefaultImage: new URL(OG_DEFAULT_IMAGE_PATH, siteLinks.blog).href,
  author: 'Youngwon Kim',
  locale: 'ko_KR',
} as const;

export const AUTHOR = {
  name: SITE.author,
  url: new URL('/about/', SITE.url).toString(),
  description:
    '완료의 기준을 스스로 세우고, 반드시 지켜야 할 조건이 실제로 충족되는지 끝까지 확인하는 백엔드 개발자입니다.',
  portfolio: new URL('/ko', siteLinks.portfolio).href,
  github: siteLinks.github,
  email: 'mailto:youngwon@youngwon.me',
} as const;

// Optional duplicate link in the footer. The shared dock always includes Workshop.
export function getDevHubUrl(enabled: string | undefined) {
  return enabled === 'true' ? siteLinks.workshop : undefined;
}
