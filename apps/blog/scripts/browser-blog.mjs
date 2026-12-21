// Run against the local dev server with the public collection. Never write to Redis.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const baseURL = process.env.BLOG_BASE_URL || 'http://127.0.0.1:4321';
const site = 'https://blog.youngwon.me';
const post = '/posts/payment-migration/';
const browser = await chromium.launch();

async function checkPage(width, height, colorScheme) {
  const page = await browser.newPage({ baseURL, viewport: { width, height }, colorScheme });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text) => { window.copied = text; } },
    });
  });
  const actions = [];
  await page.route('**/api/posts/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    assert.equal(url.origin, baseURL);
    if (url.pathname.endsWith('/metrics')) {
      const { action, visitorId } = request.postDataJSON();
      actions.push({ action, visitorId });
      const likedToday = action === 'like';
      return route.fulfill({ json: { views: 12, likes: Number(likedToday), accepted: true, likedToday } });
    }
    assert.ok(url.pathname.endsWith('/comments'));
    if (request.method() === 'GET') {
      return route.fulfill({ json: { comments: [], hasMore: false, nextOffset: 0 } });
    }
    const comment = { ...request.postDataJSON(), id: 'test', createdAt: '2026-01-01T00:00:00Z' };
    return route.fulfill({ status: 201, json: { comment } });
  });

  const noOverflow = async () => {
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.url());
  };
  assert.equal((await page.goto('/')).status(), 200);
  assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), site + '/');
  await noOverflow();
  await page.keyboard.press('Tab');
  assert.equal(await page.locator(':focus').getAttribute('href'), '#content');
  const root = page.locator('html');
  const navigation = page.getByRole('navigation', { name: '사이트 메뉴' });
  const menu = navigation.locator('.dock-more');
  const trigger = menu.locator('summary');
  const panel = menu.locator('.dock-panel');
  const theme = menu.locator('[data-theme-toggle]');
  assert.equal(await root.getAttribute('data-theme'), colorScheme);
  assert.equal(await navigation.locator('[aria-current]').getAttribute('href'), '/');
  assert.equal(await navigation.getByRole('link', { name: '전체 글', exact: true }).count(), 0);
  const items = await navigation.locator(':scope > .dock-item, :scope > .dock-more > summary').all();
  assert.equal(items.length, 5);
  const dock = await navigation.boundingBox();
  const targets = await Promise.all(items.map((item) => item.boundingBox()));
  const firstTarget = targets[0];
  const moreTarget = targets.at(-1);
  const right = (box) => box.x + box.width;
  const near = (actual, expected, label) =>
    assert.ok(Math.abs(actual - expected) < 1, `${label}: ${actual} vs ${expected} at ${width}px`);
  near(dock.x, width - right(dock), 'dock side margins');
  near(firstTarget.x - dock.x, right(dock) - right(moreTarget), 'inner side margins');
  for (const [index, target] of targets.entries()) {
    assert.ok(target.width >= 44 && target.height >= 44);
    near(target.width, firstTarget.width, 'equal column widths');
    near(target.x, firstTarget.x + index * firstTarget.width, 'adjacent columns');
    await page.keyboard.press('Tab');
    assert.ok(await items[index].evaluate((item) => item === document.activeElement));
  }
  assert.equal(await panel.isVisible(), false);
  await trigger.press('Enter');
  assert.ok(await panel.isVisible());
  const popup = await panel.boundingBox();
  near(right(popup), right(moreTarget), 'popup right edge');
  assert.ok(popup.x >= 0 && right(popup) <= width && popup.y > moreTarget.y + moreTarget.height);
  assert.ok(popup.y + popup.height <= height);
  await page.keyboard.press('Tab');
  assert.equal(await menu.locator('a:focus').count(), 1);
  await page.keyboard.press('Escape');
  assert.equal(await menu.evaluate((el) => el.open), false);
  assert.equal(await panel.isVisible(), false);
  assert.equal(await trigger.evaluate((el) => el === document.activeElement), true);
  await trigger.click();
  assert.ok(await panel.isVisible());
  await page.mouse.click(dock.x / 2, moreTarget.y + moreTarget.height / 2);
  assert.equal(await panel.isVisible(), false);
  await trigger.press('Space');
  await theme.press('Enter');
  const opposite = colorScheme === 'light' ? 'dark' : 'light';
  assert.equal(await root.getAttribute('data-theme'), opposite);
  await noOverflow();
  const rows = page.locator('[data-post-topics]');
  const postTitle = page.locator(`h2 a[href="${post}"]`);
  const postRow = rows.filter({ has: postTitle });
  const cover = postRow.locator('.post-card-image');
  const coverUrl = await cover.getAttribute('src');
  assert.equal(await cover.getAttribute('alt'), '');
  assert.equal(await cover.getAttribute('loading'), 'lazy');
  assert.equal(await cover.getAttribute('aria-hidden'), 'true');
  assert.equal(await cover.evaluate((image) => getComputedStyle(image).opacity), width > 630 ? '0.18' : '0.12');
  await cover.evaluate((image) => image.decode());
  const all = await rows.count();
  assert.ok(all > 0);
  assert.ok(await page.locator('[data-home-topic="payments"]').count());
  for (const filter of await page.locator('[data-home-topic]:not([data-home-topic=""])').all()) {
    const topic = await filter.getAttribute('data-home-topic');
    await filter.press('Enter');
    assert.equal(new URL(page.url()).searchParams.get('topic'), topic);
    assert.equal(await filter.getAttribute('aria-current'), 'true');
    const visible = page.locator('[data-post-topics]:visible');
    const expected = await page.locator('[data-post-topics~="' + topic + '"]').count();
    assert.ok(expected > 0);
    assert.equal(await visible.count(), expected);
    assert.equal(await page.locator('[data-home-count]').textContent(), String(expected));
  }
  await page.locator('[data-home-topic="payments"]').click();
  assert.equal(await cover.getAttribute('src'), coverUrl);
  assert.ok(await cover.isVisible());
  await page.locator('[data-home-topic=""]').click();
  await page.goBack();
  assert.equal(new URL(page.url()).searchParams.get('topic'), 'payments');
  assert.equal(await page.locator('[data-home-topic="payments"]').getAttribute('aria-current'), 'true');
  assert.ok(await cover.isVisible());
  await page.goForward();
  assert.equal(await page.locator('[data-post-topics]:visible').count(), all);

  await postRow.locator('h2 a').press('Enter');
  await page.locator('[data-comments-empty]').waitFor();
  await page.locator('[data-post-view-count]').getByText('12').waitFor();
  assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), site + post);
  assert.equal(await page.locator('meta[property="og:type"]').getAttribute('content'), 'article');
  const article = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  assert.equal(article.headline, await page.locator('.post-header h1').textContent());
  assert.equal(article.mainEntityOfPage, site + post);
  assert.ok(await page.locator('.post-content table').count());
  await page.locator('.post-content img').first().evaluate((image) => image.decode());
  await noOverflow();
  assert.equal(await root.getAttribute('data-theme'), opposite);
  assert.equal(await page.locator('.site-dock [aria-current="location"]').getAttribute('href'), '/');
  await trigger.press('Enter');
  await theme.press('Enter');
  assert.equal(await root.getAttribute('data-theme'), colorScheme);
  const toc = page.locator('.toc');
  assert.equal(await toc.evaluate((el) => el.open), width > 1040);
  if (width <= 1040) await toc.locator('summary').press('Enter');
  assert.ok(await toc.locator('a').evaluateAll((anchors) =>
    anchors.length > 0 && anchors.every((a) => document.getElementById(decodeURIComponent(a.hash.slice(1))))));
  await toc.locator('a').first().press('Enter');
  await page.waitForURL((url) => url.hash.length > 1);
  await noOverflow();
  const first = page.locator('.post-content .code-block').first();
  const text = await first.locator('pre').evaluate((pre) => (pre.querySelector('code') ?? pre).textContent);
  await first.locator('.copy-code-button').press('Enter');
  assert.ok(text.trim());
  assert.equal(await page.evaluate(() => window.copied), text);
  await page.locator('[data-like-button]').click();
  await page.locator('[data-like-button][aria-pressed=true]').waitFor();
  assert.deepEqual(actions.map(({ action }) => action), ['view', 'like']);
  assert.ok(actions[0].visitorId && actions[0].visitorId === actions[1].visitorId);
  await page.locator('#comment-author').fill('테스트');
  await page.locator('#comment-content').fill('<b>본문</b>');
  await page.locator('[data-comment-submit]').click();
  await page.locator('.comment-item').waitFor();
  assert.equal(await page.locator('.comment-item p').textContent(), '<b>본문</b>');
  assert.equal(await page.locator('.comment-item b').count(), 0);
  assert.deepEqual(errors, []);
  console.log(colorScheme, width, 'px,', all, 'posts. Dock layout, keyboard, filters, history, article, SEO, media, likes and comments passed.');
  await page.close();
}

async function checkDeepLinkAndImageFailure() {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();

  try {
    assert.equal((await page.goto('/?topic=payments')).status(), 200);
    const visibleRows = page.locator('[data-post-topics]:visible');
    const expected = await page.locator('[data-post-topics~="payments"]').count();
    assert.equal(await page.locator('[data-home-topic="payments"]').getAttribute('aria-current'), 'true');
    assert.equal(await visibleRows.count(), expected);
    assert.equal(await page.locator('[data-home-count]').textContent(), String(expected));

    const row = visibleRows.filter({ has: page.locator(`a[href="${post}"]`) });
    const cover = row.locator('.post-card-image');
    const coverUrl = await cover.getAttribute('src');
    await cover.evaluate((image) => image.decode());
    await page.evaluate(() => document.fonts.ready);
    const rowBeforeFailure = await row.boundingBox();

    let attempts = 0;
    await page.route(coverUrl, (route) => ++attempts === 2 ? route.continue() : route.abort());
    await page.reload();
    await row.locator('.post-card-image[loading="eager"]:visible').waitFor();
    assert.equal(attempts, 2);
    await cover.evaluate((image) => image.decode());

    await page.reload();
    await row.locator('.post-card-image[loading="eager"][hidden]').waitFor({ state: 'attached' });
    await page.waitForFunction(() => document.querySelector('.post-card-image[loading="eager"]')?.complete);
    assert.equal(attempts, 4);
    await page.evaluate(() => document.fonts.ready);
    assert.deepEqual(await row.boundingBox(), rowBeforeFailure);
    assert.ok(await row.locator('h2 a').isVisible());
    assert.ok(await row.locator('time').isVisible());
    console.log('Direct filter URL, one retry and persistent image failure passed.');
  } finally {
    await context.close();
  }
}

try {
  for (const theme of ['light', 'dark']) {
    await checkPage(1280, 900, theme);
    await checkPage(390, 844, theme);
    await checkPage(320, 568, theme);
  }
  await checkDeepLinkAndImageFailure();
  const page = await browser.newPage({ baseURL });
  for (const path of ['/rss.xml', '/sitemap.xml']) {
    const response = await page.request.get(path);
    assert.equal(response.status(), 200);
    assert.match(response.headers()['cache-control'], /s-maxage=60/);
    const xml = await response.text();
    assert.ok(xml.includes(site + post));
    assert.ok(!xml.includes(site + '/posts/</'));
  }
  console.log('RSS and sitemap passed.');
  for (const path of ['/posts', '/posts/']) {
    for (const method of ['GET', 'HEAD']) {
      const response = await page.request.fetch(path, { method, maxRedirects: 0 });
      assert.equal(response.status(), 308, path);
      assert.equal(response.headers().location, '/', path);
    }
    assert.equal((await page.goto(path)).url(), baseURL + '/');
  }
  assert.equal((await page.goto('/tags/payments/')).status(), 200);
  assert.equal(await page.locator('.site-dock [aria-current="location"]').getAttribute('href'), '/');
  assert.ok(await page.locator(`.post-card a[href="${post}"]`).count());
  console.log('Legacy redirects and tag route passed.');
  // The loader rejects this slug before making a remote request.
  for (const path of ['/posts/invalid!/', '/posts/invalid!/extra', '/posts-old/', '/po%73ts', '/api/posts/invalid!/comments', '/api/posts/invalid!/metrics']) {
    assert.equal((await page.request.get(path)).status(), 404, path);
  }
  assert.equal((await page.goto('/posts/invalid!/')).status(), 404);
  assert.equal(await page.getByRole('link', { name: '글 목록' }).getAttribute('href'), '/');
  console.log('Missing article and API routes passed.');
} finally {
  await browser.close();
}
