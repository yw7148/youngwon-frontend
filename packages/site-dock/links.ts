export const siteLinks = {
  portfolio: 'https://youngwon.me',
  blog: 'https://blog.youngwon.me/',
  workshop: 'https://devhub.youngwon.me/',
  github: 'https://github.com/yw7148',
} as const;

type Locale = 'ko' | 'en';
type Page = 'home' | 'blog' | 'workshop' | 'about' | 'author' | 'hiro' | 'account' | 'admin';
export type DockOptions = {
  site: 'portfolio' | 'blog' | 'workshop';
  current?: Page | 'workshop-section' | 'blog-section';
  locale?: Locale;
  workshop?: string;
};

type Link = {
  icon: 'home' | 'blog' | 'workshop' | 'github' | 'about' | 'hiro' | 'rss' | 'language' | 'admin';
  label: string;
  href: string;
  current?: 'page' | 'location';
  lang?: Locale;
  externalLabel?: string;
};

export function siteMenu({ site, current, locale = 'ko', workshop = siteLinks.workshop }: DockOptions) {
  const ko = locale === 'ko';
  const portfolio = site === 'portfolio' ? '' : siteLinks.portfolio;
  const blog = site === 'blog' ? '/' : siteLinks.blog;
  const active = (page: Page) => current === page ? 'page' : current === page + '-section' ? 'location' : undefined;
  const subpath = current === 'about' || current === 'hiro' ? '/' + current : '';
  const top: Link[] = [
    { icon: 'home', label: ko ? '홈' : 'Home', href: portfolio + '/' + locale, current: active('home') },
    { icon: 'blog', label: ko ? '블로그' : 'Blog', href: blog, current: active('blog') },
    { icon: 'workshop', label: ko ? '작업실' : 'Workshop', href: site === 'workshop' ? '/' : workshop, current: active('workshop') },
    { icon: 'github', label: 'GitHub', href: siteLinks.github, externalLabel: ko ? 'GitHub (새 창)' : 'GitHub (new tab)' },
  ];
  const links: Link[] = [
    { icon: 'about', label: ko ? '소개' : 'About', href: portfolio + '/' + locale + '/about', current: active('about') },
    { icon: 'blog', label: ko ? '블로그 소개' : 'About the blog', href: blog + 'about/', current: active('author') },
    { icon: 'hiro', label: 'HIRO', href: portfolio + '/' + locale + '/hiro', current: active('hiro') },
    { icon: 'rss', label: ko ? 'RSS 구독' : 'Subscribe via RSS', href: blog + 'rss.xml' },
    {
      icon: 'language', lang: ko ? 'en' : 'ko',
      label: portfolio ? 'English portfolio' : ko ? 'English' : '한국어',
      href: portfolio + (ko ? '/en' : '/ko') + subpath,
    },
  ];
  const account: Link[] = [
    { icon: 'about', label: ko ? '내 계정' : 'Your account', href: portfolio + '/account', current: active('account') },
  ];
  if (site === 'workshop' || current === 'admin') {
    account.push({ icon: 'admin', label: ko ? '관리자' : 'Admin', href: '/admin', current: active('admin') });
  }
  return {
    top, links, account,
    label: ko ? '사이트 메뉴' : 'Site navigation',
    more: ko ? '더보기' : 'More',
    theme: ko ? '테마 전환' : 'Toggle theme',
    system: ko ? '기기 테마 사용' : 'Use system theme',
  };
}
