import { slugifyTag } from './tags.ts';

export const HOME_TOPICS = [
  { id: 'idempotency', label: '멱등성', tags: ['idempotency', '멱등성'] },
  { id: 'payments', label: '결제', tags: ['payment', 'payments', '결제'] },
  { id: 'migration', label: '마이그레이션', tags: ['migration', 'data-migration', '마이그레이션'] },
  { id: 'transaction', label: '트랜잭션', tags: ['transaction', 'transactions', '트랜잭션'] },
  { id: 'ranking', label: '랭킹', tags: ['ranking', '랭킹'] },
];

export function getHomeTopicIds(tags: string[]) {
  const slugs = new Set(tags.map(slugifyTag));
  return HOME_TOPICS.filter((topic) => topic.tags.some((tag) => slugs.has(tag))).map(({ id }) => id);
}
