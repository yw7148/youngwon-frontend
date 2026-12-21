// Synthetic browser contexts only. Every application request goes to a local server.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, webkit } from 'playwright';
import { siteLinks } from './links.ts';

const home = siteLinks.portfolio + '/ko';
const { blog, workshop } = siteLinks;
const servers = new Map([
  [siteLinks.portfolio, process.env.PORTFOLIO_PORT || 3000],
  [new URL(blog).origin, process.env.BLOG_PORT || 4321],
  [new URL(workshop).origin, process.env.DEVHUB_PORT || 4173],
  ['https://preview.youngwon.me', process.env.BLOG_PORT || 4321],
]);
const capture = process.env.CAPTURE_DIR;
if (capture) await mkdir(capture, { recursive: true });
const picnom = 'https://portfolio-api.youngwon.me/picnom-play/';
const notes = [{ id: '9c69c2dc-2594-45fe-b9a1-d797f74a0937', title: 'Picnom', memo: '모바일 테스트', link: null, publishedAt: '2026-12-20' }];
const images = new Map();

async function intercept(route) {
  const url = new URL(route.request().url());
  if (url.pathname === '/api/public/notes') return route.fulfill({ json: notes });
  if (url.hostname === 'assets.youngwon.me' && route.request().resourceType() === 'image') {
    // Fetch public images without forwarding cookies or browser headers.
    if (!images.has(url.href)) images.set(url.href, fetch(url).then(async response => {
      assert.ok(response.ok);
      return { body: Buffer.from(await response.arrayBuffer()), contentType: response.headers.get('content-type') };
    }));
    return route.fulfill(await images.get(url.href));
  }
  const port = servers.get(url.origin);
  if (!port || url.pathname.startsWith('/api/')) return route.abort();
  const host = '127.0.0.1:' + port;
  const response = await route.fetch({ url: 'http://' + host + url.pathname + url.search, headers: { host }, maxRedirects: 0 });
  return route.fulfill({ response });
}

async function verify(browser, name, colorScheme) {
  const context = await browser.newContext({ colorScheme, viewport: { width: 1280, height: 940 }, hasTouch: true, serviceWorkers: 'block' });
  await context.route('**/*', intercept);
  await context.addInitScript(() => {
    // Sample as soon as the parser creates the body, before hydration or any user interaction.
    const observer = new MutationObserver(() => {
      if (!document.body) return;
      window.initialTheme = document.documentElement.dataset.theme;
      observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true });
    if (location.hostname === 'blog.youngwon.me' && !localStorage.getItem('theme')) {
      localStorage.setItem('theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const dock = page.locator('.site-dock');
  const trigger = dock.locator('summary');
  const panel = dock.locator('.dock-panel');
  const toggle = dock.locator('[data-theme-toggle]');
  const system = dock.locator('[data-theme-system]');
  const alternate = colorScheme === 'dark' ? 'light' : 'dark';
  async function check(url, theme) {
    await page.waitForURL(url);
    await system.waitFor({ state: 'attached' });
    await page.waitForSelector('[data-theme-system][aria-pressed]', { state: 'attached' });
    assert.deepEqual(await page.evaluate(() => [window.initialTheme, document.documentElement.dataset.theme]), [theme, theme], url);
    assert.deepEqual(await dock.locator('.dock-item span').allTextContents(), ['홈', '블로그', '작업실', 'GitHub', '더보기']);
    assert.equal(await dock.locator('a[aria-current]').evaluate(a => a.href), url);
    assert.deepEqual(await dock.locator('a[target]').evaluateAll(as => as.map(a => [a.href, a.target, a.rel])),
      [[siteLinks.github, '_blank', 'noopener noreferrer']]);
    assert.equal(await dock.locator('a[href$="rss.xml"]').evaluate(a => a.href), blog + 'rss.xml');
  }
  async function move(url, theme) {
    await dock.locator('.dock-item').nth([home, blog, workshop].indexOf(url)).click();
    await check(url, theme);
  }
  async function shot(label) {
    if (capture && name === 'chromium') await page.screenshot({ path: capture + '/after-' + label + '-' + alternate + '.png' });
  }
  async function rows() {
    const result = await page.locator('.post-card:visible').evaluateAll(async cards => {
      await document.fonts.ready;
      return Promise.all(cards.map(async card => {
        const image = card.querySelector('img');
        if (image) await image.decode();
        const title = card.querySelector('h2, h3').getBoundingClientRect();
        const meta = card.querySelector('.post-card-meta');
        const box = meta.getBoundingClientRect();
        return box.y >= title.bottom && Math.abs(title.x - box.x) < 1 && /\d+분/.test(meta.textContent)
          && (!image || (image.naturalWidth && box.right < image.getBoundingClientRect().left + 1))
          && card.scrollWidth <= card.clientWidth + 1;
      }));
    });
    assert.ok(result.length && result.every(Boolean), JSON.stringify(result));
  }
  async function layout(label) {
    await page.evaluate(() => document.fonts.ready);
    if (label === 'blog') await rows();
    await shot(label);
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : width === 390 ? 844 : 940 });
      if (label === 'blog') await rows();
      const sizes = await dock.locator('.dock-item').evaluateAll(items => items.map(item => {
        const { width, height } = item.getBoundingClientRect();
        return [Math.round(width), Math.round(height)];
      }));
      assert.deepEqual(sizes, Array(5).fill([width === 320 ? 56 : width === 390 ? 68 : 100, width === 1280 ? 46 : 55]));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (width === 390 && label === 'blog') await shot('mobile');
      if (width === 320 && label === 'blog') {
        const title = page.locator('.post-card h2 a').first();
        const text = await title.textContent();
        await title.evaluate(link => { link.textContent += ' 매우 긴 제목 ' + 'LongWord'.repeat(10); });
        await rows();
        await title.evaluate((link, original) => { link.textContent = original; }, text);
      }
      await trigger.tap();
      const box = await panel.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width && box.y + box.height <= page.viewportSize().height);
      await page.touchscreen.tap(5, 10);
      assert.ok(await panel.isHidden());
    }
    await page.setViewportSize({ width: 1280, height: 940 });
    // On macOS, Option+Tab includes links in Safari's keyboard navigation.
    const tabKey = name === 'webkit' ? 'Alt+Tab' : 'Tab';
    await dock.locator('a[target]').focus();
    await page.keyboard.press(tabKey);
    assert.ok(await trigger.evaluate(element => element === document.activeElement));
    await trigger.press('Enter');
    await panel.waitFor();
    await page.keyboard.press(tabKey);
    await panel.locator('a:focus').waitFor();
    await page.keyboard.press('Escape');
    assert.ok(await panel.isHidden() && await trigger.evaluate(element => element === document.activeElement));
    await trigger.press('Space');
    if (label === 'blog') await shot('menu');
    await dock.locator('a').first().focus();
    assert.ok(await panel.isHidden());
  }

  await page.goto(home);
  await check(home, colorScheme);
  assert.equal(await system.getAttribute('aria-pressed'), 'true');
  await trigger.click();
  await toggle.press('Enter');
  assert.equal(await system.getAttribute('aria-pressed'), 'false');
  await page.keyboard.press('Escape');
  await layout('home');
  await move(blog, alternate);
  assert.equal(await page.evaluate(() => localStorage.getItem('theme')), alternate);
  await layout('blog');
  await page.locator('[data-home-topic="payments"]').click();
  await rows();
  await shot('payments');
  await page.goBack();
  await rows();
  await move(workshop, alternate);
  await page.locator('.note-play').waitFor();
  assert.equal(await page.locator('.note-play').getAttribute('href'), picnom);
  await page.locator('.note-intro').click();
  assert.equal(await page.locator('dialog a').getAttribute('href'), picnom);
  await page.keyboard.press('Escape');
  await layout('workshop');
  await move(home, alternate);
  await page.reload();
  await check(home, alternate);
  await move(workshop, alternate);
  await move(blog, alternate);
  await move(home, alternate);

  const tab = await context.newPage();
  await tab.goto(blog);
  await tab.locator('[data-theme-system][aria-pressed]').waitFor({ state: 'attached' });
  await tab.locator('.dock-more summary').click();
  await tab.locator('[data-theme-toggle]').click();
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  assert.equal(await page.locator('html').getAttribute('data-theme'), colorScheme);
  await tab.close();
  await move(workshop, colorScheme);
  await trigger.click();
  await system.click();
  await page.emulateMedia({ colorScheme: alternate });
  await page.waitForSelector('html.' + alternate, { state: 'attached' });
  await page.goBack();
  await page.waitForSelector('html.' + alternate, { state: 'attached' });
  await page.goto(blog + 'tags/payments/');
  await rows();
  assert.equal(await dock.locator('a[aria-current="location"]').getAttribute('href'), '/');
  await trigger.click();
  await dock.locator('a[hreflang="en"]').click();
  await page.waitForURL(siteLinks.portfolio + '/en');
  await dock.locator('.dock-item').nth(1).click();
  await page.waitForURL(blog);
  await dock.locator('a[hreflang="ko"]').waitFor({ state: 'attached' });
  assert.equal(await page.locator('html').getAttribute('lang'), 'ko');
  assert.equal(await dock.locator('a').first().getAttribute('href'), siteLinks.portfolio + '/en');
  await trigger.click();
  await dock.locator('a[href$="/en/about"]').click();
  await page.waitForURL(siteLinks.portfolio + '/en/about');
  await trigger.click();
  await dock.locator('a[hreflang="ko"]').click();
  await page.waitForURL(siteLinks.portfolio + '/ko/about');
  assert.equal(await dock.locator('[aria-current]').getAttribute('href'), '/ko/about');
  assert.deepEqual(errors, []);
  await context.close();
  console.log(name, colorScheme, 'round trips, first paint, system, preferences, menu, locale, filters, images and Picnom passed');
}


async function storageChecks(browser) {
  const context = await browser.newContext({ colorScheme: 'light', serviceWorkers: 'block' });
  await context.route('**/*', intercept);
  const page = await context.newPage();
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const change = async () => {
    await page.waitForSelector('[data-theme-system][aria-pressed]', { state: 'attached' });
    await page.locator('.dock-more summary').click();
    await page.locator('[data-theme-toggle]').click();
  };
  await context.addInitScript(() => {
    if (location.hostname === 'youngwon.me') localStorage.setItem('theme', 'dark');
    if (location.hostname === 'devhub.youngwon.me') {
      Object.defineProperty(window, 'localStorage', { get() { throw new Error('Disabled'); } });
    }
    if (location.hostname === 'blog.youngwon.me') {
      Object.defineProperty(document, 'cookie', { get() { throw new Error('Disabled'); }, set() { throw new Error('Disabled'); } });
      Object.defineProperty(window, 'localStorage', { get() { throw new Error('Disabled'); } });
    }
  });
  await context.addCookies([{ name: 'yw_theme', value: 'invalid', domain: '.youngwon.me', path: '/', secure: true }]);
  await page.goto(home);
  assert.equal(await theme(), 'dark');
  const common = (await context.cookies()).filter(cookie => cookie.domain === '.youngwon.me');
  assert.deepEqual(common.map(cookie => cookie.name).sort(), ['yw_locale', 'yw_theme']);
  assert.ok(common.every(cookie => cookie.secure && cookie.sameSite === 'Lax' && cookie.path === '/'));
  await page.goto(workshop);
  assert.equal(await theme(), 'dark');
  await change();
  await page.reload();
  assert.equal(await theme(), 'light');
  await change();
  await page.goto('https://preview.youngwon.me/');
  assert.equal(await theme(), 'light');
  await change();
  await page.reload();
  assert.equal(await theme(), 'dark');
  await change();
  await page.goto(workshop);
  assert.equal(await theme(), 'dark');
  await page.goto(blog);
  assert.equal(await theme(), 'light');
  await change();
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  assert.equal(await theme(), 'dark');
  await context.close();
}

for (const engine of [webkit, chromium]) {
  const browser = await engine.launch();
  try {
    await storageChecks(browser);
    console.log(engine.name(), 'legacy migration, preview isolation and blocked storage passed');
    for (const scheme of ['light', 'dark']) await verify(browser, engine.name(), scheme);
  } finally {
    await browser.close();
  }
}
