import assert from 'node:assert/strict';
import test from 'node:test';
import { getKoreanDayWindow, readPostMetrics } from './post-metrics.ts';

test('reads metric totals without writing to Redis', async () => {
  const calls = [];
  const redis = {
    async hgetall(key) {
      calls.push(key);
      return { views: 6, likes: 1 };
    },
  };
  assert.deepEqual(await readPostMetrics('hello-world', redis), { views: 6, likes: 1 });
  assert.deepEqual(calls, ['blog:post:hello-world:metrics']);
});

test('uses zero for absent totals without creating a key', async () => {
  assert.deepEqual(await readPostMetrics('hello-world', { hgetall: async () => null }),
    { views: 0, likes: 0 });
  assert.deepEqual(await readPostMetrics('hello-world', { hgetall: async () => ({ views: 3 }) }),
    { views: 3, likes: 0 });
});

test('uses the Asia/Seoul calendar day before midnight', () => {
  const result = getKoreanDayWindow(new Date('2026-09-12T14:59:59.000Z'));

  assert.deepEqual(result, {
    day: '2026-09-12',
    expiresAt: Date.parse('2026-09-12T15:00:00.000Z') / 1000,
  });
});

test('moves to the next day at Korean midnight', () => {
  const result = getKoreanDayWindow(new Date('2026-09-12T15:00:00.000Z'));

  assert.deepEqual(result, {
    day: '2026-09-13',
    expiresAt: Date.parse('2026-09-13T15:00:00.000Z') / 1000,
  });
});
