// Runs in <head> in all three apps. Keep this standalone and synchronous.
(() => {
  const root = document.documentElement;
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const shared = ['https://youngwon.me', 'https://blog.youngwon.me', 'https://devhub.youngwon.me'].includes(location.origin);
  const validTheme = value => ['light', 'dark', 'system'].includes(value);
  let unsaved;

  function readCookie(name) {
    if (!shared) return;
    try {
      return document.cookie.split('; ').find(pair => pair.startsWith(name + '='))?.slice(name.length + 1);
    } catch { /* Cookies disabled. */ }
  }

  function writeCookie(name, value) {
    if (!shared) return;
    try {
      document.cookie = name + '=' + value + '; Domain=youngwon.me; Path=/; Max-Age=31536000; SameSite=Lax; Secure';
    } catch { /* Local storage or this page can still retain the choice. */ }
  }

  function localTheme() {
    try {
      return localStorage.getItem('theme');
    } catch { /* Storage disabled. */ }
  }

  function cacheTheme(value) {
    try {
      localStorage.setItem('theme', value);
      unsaved = undefined;
    } catch {
      // Some browsers still expose the previous value after rejecting writes.
      unsaved = value;
    }
  }

  function apply(value) {
    const dark = value === 'dark' || (value === 'system' && media.matches);
    root.classList.toggle('dark', dark);
    root.classList.toggle('light', !dark);
    root.dataset.theme = dark ? 'dark' : 'light';
    root.style.colorScheme = root.dataset.theme;
    root.dataset.themePreference = value;
    const locale = readCookie('yw_locale');
    root.dataset.portfolioLocale = locale === 'en' ? 'en' : 'ko';
    window.dispatchEvent(new Event('site-preferences'));
  }

  function refresh() {
    const common = readCookie('yw_theme');
    const local = unsaved ?? localTheme();
    if (validTheme(common)) {
      if (common !== local) cacheTheme(common);
      apply(common);
    } else if (validTheme(local)) {
      // Never let a fresh origin's implicit default overwrite an older choice.
      writeCookie('yw_theme', local);
      apply(local);
    } else {
      apply('system');
    }
  }

  const locale = location.pathname.split('/')[1];
  if (location.origin === 'https://youngwon.me' && (locale === 'ko' || locale === 'en') && readCookie('yw_locale') !== locale) {
    writeCookie('yw_locale', locale);
  }
  refresh();
  window.addEventListener('site-theme', event => {
    if (!validTheme(event.detail)) return;
    writeCookie('yw_theme', event.detail);
    cacheTheme(event.detail);
    apply(event.detail);
  });
  if (shared && window.cookieStore) {
    window.cookieStore.addEventListener('change', event => {
      if (event.changed.some(cookie => cookie.name === 'yw_theme' || cookie.name === 'yw_locale')) refresh();
    });
  }
  media.addEventListener('change', refresh);
  window.addEventListener('pageshow', refresh);
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
  window.addEventListener('storage', event => {
    if (event.key === 'theme' || event.key === null) refresh();
  });
})();
