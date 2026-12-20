import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveRedisCredentials } from './redis.ts';

const original = {
  UPSTASH_REDIS_REST_URL: 'https://original.example',
  UPSTASH_REDIS_REST_TOKEN: 'original-test-token',
};

test('selects the replacement URL and token as a pair', () => {
  assert.deepEqual(resolveRedisCredentials({
    ...original,
    BLOG_REDIS_REST_URL: 'https://restored.example',
    BLOG_REDIS_REST_TOKEN: 'restored-test-token',
  }), { url: 'https://restored.example', token: 'restored-test-token' });
});

test('preserves the original pair without a replacement', () => {
  assert.deepEqual(resolveRedisCredentials(original), {
    url: 'https://original.example', token: 'original-test-token',
  });
});

test('rejects incomplete replacement pairs instead of mixing credentials', () => {
  assert.throws(() => resolveRedisCredentials({
    ...original, BLOG_REDIS_REST_URL: 'https://restored.example',
  }), /not configured/);
  assert.throws(() => resolveRedisCredentials({
    ...original, BLOG_REDIS_REST_TOKEN: 'restored-test-token',
  }), /not configured/);
  assert.throws(() => resolveRedisCredentials({}), /not configured/);
});
