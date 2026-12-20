import { Redis } from '@upstash/redis';

let redis: Redis | undefined;

type RedisEnvironment = {
  BLOG_REDIS_REST_URL?: string;
  BLOG_REDIS_REST_TOKEN?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
};

export function resolveRedisCredentials(env: RedisEnvironment) {
  // Keep each URL/token pair together. A partially configured replacement
  // must fail rather than silently sending credentials to another database.
  const replacement = env.BLOG_REDIS_REST_URL || env.BLOG_REDIS_REST_TOKEN;
  const url = replacement ? env.BLOG_REDIS_REST_URL : env.UPSTASH_REDIS_REST_URL;
  const token = replacement ? env.BLOG_REDIS_REST_TOKEN : env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error('Upstash Redis environment variables are not configured.');
  return { url, token };
}

export function getRedis() {
  if (!redis) {
    redis = new Redis(resolveRedisCredentials({
      BLOG_REDIS_REST_URL: import.meta.env.BLOG_REDIS_REST_URL,
      BLOG_REDIS_REST_TOKEN: import.meta.env.BLOG_REDIS_REST_TOKEN,
      UPSTASH_REDIS_REST_URL: import.meta.env.UPSTASH_REDIS_REST_URL,
      UPSTASH_REDIS_REST_TOKEN: import.meta.env.UPSTASH_REDIS_REST_TOKEN,
    }));
  }

  return redis;
}
