import { Redis } from '@upstash/redis';

type Env = Record<string, string | undefined>;
/**
 * Finds the REST credentials under any name the Vercel Marketplace may use:
 * KV_REST_API_* (current Upstash integration), UPSTASH_REDIS_REST_* (Upstash console),
 * or either of those behind a custom prefix chosen while connecting the store.
 */
export function redisCredentials(env: Env = process.env): { url: string; token: string } | null {
  const pairs = [['KV_REST_API_URL', 'KV_REST_API_TOKEN'], ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']] as const;
  for (const [u, t] of pairs) if (env[u] && env[t]) return { url: env[u], token: env[t] };
  for (const [u, t] of pairs) for (const k of Object.keys(env)) if (k.endsWith(`_${u}`)) { const tok = env[k.slice(0, -u.length) + t]; if (env[k] && tok) return { url: env[k], token: tok }; }
  return null;
}
let client: Redis | null | undefined;
/** One client per warm function instance; null when the store has not been connected yet. */
export function getRedis(): Redis | null {
  if (client === undefined) { const c = redisCredentials(); client = c ? new Redis({ ...c, automaticDeserialization: false, enableTelemetry: false, retry: { retries: 1, backoff: () => 150 }, signal: () => AbortSignal.timeout(4000) }) : null; }
  return client;
}
