import assert from 'node:assert/strict';
import test from 'node:test';
import { getHomeTopicIds } from './home-topics.ts';

test('combines migration aliases and retains other matching topics', () => {
  assert.deepEqual(
    getHomeTopicIds(['Backend', 'Migration', ' Data Migration ', '마이그레이션', 'Payments', 'Idempotency']),
    ['idempotency', 'payments', 'migration'],
  );
});

test('only uses curated topics with matching tags', () => {
  assert.deepEqual(getHomeTopicIds(['Backend', 'System Design', 'Database']), []);
  assert.deepEqual(getHomeTopicIds(['랭킹', 'TRANSACTION']), ['transaction', 'ranking']);
});
