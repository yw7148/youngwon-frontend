import { siteLinks } from './links';

export function bindDock(nav: HTMLElement, onPortfolio = false) {
  const menu = nav.querySelector('details')!;
  const system = nav.querySelector('button[data-theme-system]')!;
  const toggle = nav.querySelector('button[data-theme-toggle]')!;
  const language = nav.querySelector<HTMLAnchorElement>('a[hreflang]')!;
  const root = document.documentElement;

  function sync() {
    system.setAttribute('aria-pressed', String(root.dataset.themePreference === 'system'));
    // Single-language sites remember the return destination, never translate the page.
    if (onPortfolio) return;
    const english = root.dataset.portfolioLocale === 'en';
    for (const link of nav.querySelectorAll<HTMLAnchorElement>('a:not([hreflang])')) {
      if (link.href.startsWith(siteLinks.portfolio + '/')) {
        link.pathname = link.pathname.replace(/^\/(ko|en)(?=\/|$)/, english ? '/en' : '/ko');
      }
    }
    language.hreflang = english ? 'ko' : 'en';
    language.href = siteLinks.portfolio + '/' + language.hreflang;
    const label = language.querySelector('span')!;
    label.lang = language.hreflang;
    label.textContent = english ? '한국어 포트폴리오' : 'English portfolio';
  }

  const dismiss = (event: Event) => {
    if (menu.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
  };
  const escape = (event: KeyboardEvent) => {
    if (!menu.open || event.key !== 'Escape') return;
    event.preventDefault();
    menu.open = false;
    menu.querySelector('summary')?.focus({ preventScroll: true });
  };
  const change = (event: Event) => {
    const resolved = root.dataset.theme;
    const detail = event.currentTarget === toggle
      ? resolved === 'dark' ? 'light' : 'dark'
      : root.dataset.themePreference === 'system' ? resolved : 'system';
    window.dispatchEvent(new CustomEvent('site-theme', { detail }));
  };
  sync();
  const controller = new AbortController();
  const { signal } = controller;
  window.addEventListener('site-preferences', sync, { signal });
  document.addEventListener('pointerdown', dismiss, { signal });
  document.addEventListener('focusin', dismiss, { signal });
  document.addEventListener('keydown', escape, { signal });
  toggle.addEventListener('click', change, { signal });
  system.addEventListener('click', change, { signal });
  return () => controller.abort();
}
