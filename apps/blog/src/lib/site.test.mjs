import assert from 'node:assert/strict';
import test from 'node:test';
import { AUTHOR, getDevHubUrl } from './site.ts';

test('Portfolio points to the Korean portfolio', () => {
  assert.equal(AUTHOR.portfolio, 'https://youngwon.me/ko');
});

test('DevHub is absent unless explicitly enabled', () => {
  for (const value of [undefined, '', 'false', '1', 'TRUE', ' true ']) {
    assert.equal(getDevHubUrl(value), undefined);
  }
  assert.equal(getDevHubUrl('true'), 'https://devhub.youngwon.me/');
});
