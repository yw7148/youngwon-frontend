'use client';

import { BookOpen, Ellipsis, FlaskConical, House, Languages, Moon, ScanText, Shield, Sun, UserRound } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useRef } from 'react';
import { siteLinks } from './links';

function GitHubMark() {
  return <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor">
    <path d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656" />
  </svg>;
}

type SiteDockProps = {
  locale: 'ko' | 'en';
  home: string;
  about: string;
  workshop: string;
  hiro: string;
  account: string;
  admin?: string;
  current?: 'home' | 'about' | 'workshop' | 'workshop-section' | 'hiro' | 'account' | 'admin';
  language: { href: string; label: string; locale: 'ko' | 'en' };
};

export function SiteDock({ locale, home, about, workshop, hiro, account, admin, current, language }: SiteDockProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const disclosure = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const ko = locale === 'ko';

  useEffect(() => {
    const details = disclosure.current;
    if (!details) return;
    const dismiss = (event: PointerEvent | FocusEvent) => {
      if (details.open && event.target instanceof Node && !details.contains(event.target)) details.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (!details.open || event.key !== 'Escape') return;
      event.preventDefault();
      details.open = false;
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    details.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      details.removeEventListener('keydown', escape);
    };
  }, []);

  return <header className="site-header">
    <nav className="site-dock" aria-label={ko ? '사이트 메뉴' : 'Site navigation'}>
      <a className="dock-item" href={home} aria-current={current === 'home' ? 'page' : undefined}>
        {current === 'home' ? <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
          <path d="m2.5 10.2 7.9-7.2a2.3 2.3 0 0 1 3.2 0l7.9 7.2V19a2.5 2.5 0 0 1-2.5 2.5h-4V15a1.4 1.4 0 0 0-1.5-1.4h-3A1.4 1.4 0 0 0 9 15v6.5H5A2.5 2.5 0 0 1 2.5 19Z" />
        </svg> : <House aria-hidden="true" />}<span>{ko ? '홈' : 'Home'}</span>
      </a>
      <a className="dock-item" href={about} aria-current={current === 'about' ? 'page' : undefined}>
        <UserRound aria-hidden="true" /><span>{ko ? '소개' : 'About'}</span>
      </a>
      <a className="dock-item" href={workshop} aria-current={current === 'workshop' ? 'page' : current === 'workshop-section' ? 'location' : undefined}>
        <FlaskConical aria-hidden="true" /><span>{ko ? '작업실' : 'Workshop'}</span>
      </a>
      <a className="dock-item" href={siteLinks.github} target="_blank" rel="noopener noreferrer" aria-label={ko ? 'GitHub (새 창)' : 'GitHub (new tab)'}>
        <GitHubMark /><span>GitHub</span>
      </a>
      <details className="dock-more" ref={disclosure}>
        <summary className="dock-item" ref={trigger}>
          <Ellipsis aria-hidden="true" /><span>{ko ? '더보기' : 'More'}</span>
        </summary>
        <ul className="dock-panel">
          <li><a href={siteLinks.blog}><BookOpen aria-hidden="true" />Blog</a></li>
          <li><a href={hiro} aria-current={current === 'hiro' ? 'page' : undefined}><ScanText aria-hidden="true" />HIRO</a></li>
          <li><a href={language.href} hrefLang={language.locale}>
            <Languages aria-hidden="true" /><span lang={language.locale}>{language.label}</span>
          </a></li>
          <li><button type="button" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
            <Moon className="theme-icon-moon" aria-hidden="true" />
            <Sun className="theme-icon-sun" aria-hidden="true" />
            {ko ? '테마 전환' : 'Toggle theme'}
          </button></li>
          <li><a href={account} aria-current={current === 'account' ? 'page' : undefined}>
            <UserRound aria-hidden="true" />{ko ? '내 계정' : 'Your account'}
          </a></li>
          {admin && <li><a href={admin} aria-current={current === 'admin' ? 'page' : undefined}>
            <Shield aria-hidden="true" />{ko ? '관리자' : 'Admin'}
          </a></li>}
        </ul>
      </details>
    </nav>
  </header>;
}
