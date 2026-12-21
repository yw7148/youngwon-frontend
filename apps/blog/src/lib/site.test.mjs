import assert from 'node:assert/strict';
import test from 'node:test';
import { siteMenu } from '../../../../packages/site-dock/links.ts';
import { AUTHOR, getDevHubUrl } from './site.ts';

test('Portfolio points to the Korean portfolio', () => {
  assert.equal(AUTHOR.portfolio, 'https://youngwon.me/ko');
});

test('The additional DevHub footer link is opt-in', () => {
  for (const value of [undefined, '', 'false', '1', 'TRUE', ' true ']) {
    assert.equal(getDevHubUrl(value), undefined);
  }
  assert.equal(getDevHubUrl('true'), 'https://devhub.youngwon.me/');
});

test('The three docks expose the same primary and secondary destinations', () => {
  const destinations = [
    ['portfolio', 'https://youngwon.me', 'home'],
    ['blog', 'https://blog.youngwon.me', 'blog'],
    ['workshop', 'https://devhub.youngwon.me', 'workshop'],
  ];
  for (const [site, origin, current] of destinations) {
    const { top, links, account } = siteMenu({ site, current });
    assert.deepEqual(top.map(link => link.label), ['홈', '블로그', '작업실', 'GitHub']);
    assert.deepEqual(top.map(link => new URL(link.href, origin).href), [
      'https://youngwon.me/ko', 'https://blog.youngwon.me/', 'https://devhub.youngwon.me/', 'https://github.com/yw7148',
    ]);
    assert.deepEqual(top.filter(link => link.current === 'page').map(link => link.icon), [current]);
    assert.deepEqual([...links, account[0]].map(link => new URL(link.href, origin).href), [
      'https://youngwon.me/ko/about', 'https://blog.youngwon.me/about/', 'https://youngwon.me/ko/hiro',
      'https://blog.youngwon.me/rss.xml', 'https://youngwon.me/en', 'https://youngwon.me/account',
    ]);
  }
});

test('Language links preserve the Portfolio subpath and never imply a translated blog', () => {
  const menu = siteMenu({ site: 'portfolio', locale: 'en', current: 'hiro' });
  assert.equal(menu.links.find(link => link.lang === 'ko').href, '/ko/hiro');
  assert.equal(menu.links.find(link => link.current).label, 'HIRO');
  const blog = siteMenu({ site: 'blog', current: 'blog-section' });
  assert.equal(blog.top.find(link => link.current === 'location').href, '/');
  assert.equal(blog.links.find(link => link.lang === 'en').label, 'English portfolio');
});
