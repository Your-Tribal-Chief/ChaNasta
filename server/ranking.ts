import type { Redis } from '@upstash/redis';
import { LIMITS, RULES_VERSION, type Mode } from '../shared/rules.js';
import type { BoardRow, Period } from '../shared/schemas.js';
import { dhakaDate, dhakaWeek } from '../shared/time.js';

const P = 'cn';
export const NAMES = `${P}:names`;
export const runKey = (id: string) => `${P}:run:${id}`;
export const doneKey = (id: string) => `${P}:done:${id}`;
export const activeKey = (pid: string) => `${P}:active:${pid}`;
export const boardKey = (mode: Mode, period: Period, now: number, day?: string) => `${P}:lb:v${RULES_VERSION}:${mode}:${period === 'day' ? `d:${day ?? dhakaDate(now)}` : period === 'week' ? `w:${dhakaWeek(now)}` : 'all'}`;
/** The daily challenge has one board per calendar day; every other mode has three periods. */
export const periodsFor = (mode: Mode): Period[] => (mode === 'daily' ? ['day'] : ['day', 'week', 'all']);
export const TTL: Record<Period, number> = { day: 3 * 86400, week: 16 * 86400, all: 0 };

/**
 * Ties go to whoever got there first. The sorted-set score packs the points in the high part and
 * "how early" in the low part; both fit exactly in a double (max 5e15 < 2^53).
 */
const SLOTS = 50_000_000, EPOCH = Date.UTC(2026, 0, 1);
export const packScore = (points: number, now: number) => String(points * SLOTS + (SLOTS - 1 - Math.min(SLOTS - 1, Math.max(0, Math.floor((now - EPOCH) / 20_000)))));
export const unpackScore = (s: string | number) => Math.floor(Number(s) / SLOTS);
if (LIMITS.maxScore * SLOTS > Number.MAX_SAFE_INTEGER) throw new Error('score packing overflow');

/** Finalise a run exactly once and raise personal bests, all in one atomic step. */
const FINISH = `
local dup = redis.call('EXISTS', KEYS[1])
if dup == 0 then
  if redis.call('GET', KEYS[2]) ~= ARGV[1] then return {-1} end
  redis.call('SET', KEYS[1], ARGV[2], 'EX', 86400)
  redis.call('HSET', KEYS[3], ARGV[2], ARGV[4])
  for i = 4, #KEYS do
    redis.call('ZADD', KEYS[i], 'GT', ARGV[3], ARGV[2])
    local ttl = tonumber(ARGV[i + 1])
    if ttl > 0 then redis.call('EXPIRE', KEYS[i], ttl) end
  end
end
local out = {dup}
for i = 4, #KEYS do
  local r = redis.call('ZREVRANK', KEYS[i], ARGV[2])
  out[#out + 1] = r and tostring(r + 1) or ''
  out[#out + 1] = redis.call('ZSCORE', KEYS[i], ARGV[2]) or ''
end
return out`;
export async function finishRun(r: Redis, o: { runId: string; pid: string; name: string; mode: Mode; score: number; now: number; day: string }) {
  const periods = periodsFor(o.mode), keys = periods.map((p) => boardKey(o.mode, p, o.now, o.mode === 'daily' ? o.day : undefined));
  const res = await r.eval<string[], (string | number)[]>(FINISH, [doneKey(o.runId), activeKey(o.pid), NAMES, ...keys], [o.runId, o.pid, packScore(o.score, o.now), o.name, ...periods.map((p) => String(TTL[p]))]);
  if (Number(res[0]) < 0) return null;
  const rank: Record<Period, number | null> = { day: null, week: null, all: null }; let best = 0;
  periods.forEach((p, i) => { rank[p] = res[1 + i * 2] ? Number(res[1 + i * 2]) : null; best = Math.max(best, unpackScore(res[2 + i * 2] || 0)); });
  return { duplicate: Number(res[0]) === 1, rank, best };
}

/** Top rows with names, resolved inside Redis so a whole board costs a single command. */
const TOP = `
local z = redis.call('ZREVRANGE', KEYS[1], 0, tonumber(ARGV[1]) - 1, 'WITHSCORES')
local out = {tostring(redis.call('ZCARD', KEYS[1]))}
for i = 1, #z, 2 do
  out[#out + 1] = redis.call('HGET', KEYS[2], z[i]) or '?'
  out[#out + 1] = z[i + 1]
end
return out`;
export async function topBoard(r: Redis, mode: Mode, period: Period, limit: number, now: number): Promise<{ rows: BoardRow[]; total: number }> {
  const v = await r.eval<string[], string[]>(TOP, [boardKey(mode, period, now), NAMES], [String(limit)]), rows: BoardRow[] = [];
  for (let i = 1; i < v.length; i += 2) rows.push({ rank: rows.length + 1, name: v[i], score: unpackScore(v[i + 1]) });
  return { rows, total: Number(v[0]) };
}
const MINE = `
local out = {redis.call('HGET', KEYS[1], ARGV[1]) or ''}
for i = 2, #KEYS do
  local r = redis.call('ZREVRANK', KEYS[i], ARGV[1])
  out[#out + 1] = r and tostring(r + 1) or ''
  out[#out + 1] = redis.call('ZSCORE', KEYS[i], ARGV[1]) or ''
end
return out`;
export async function myRanks(r: Redis, pid: string, mode: Mode, now: number) {
  const ps = periodsFor(mode), v = await r.eval<string[], string[]>(MINE, [NAMES, ...ps.map((p) => boardKey(mode, p, now))], [pid]);
  const ranks: Record<Period, { rank: number; score: number } | null> = { day: null, week: null, all: null };
  ps.forEach((p, i) => { if (v[1 + i * 2]) ranks[p] = { rank: Number(v[1 + i * 2]), score: unpackScore(v[2 + i * 2]) }; });
  return { name: v[0] || null, ranks };
}
export const renamePlayer = (r: Redis, pid: string, name: string) => r.eval<string[], number>(`if redis.call('HEXISTS', KEYS[1], ARGV[1]) == 1 then redis.call('HSET', KEYS[1], ARGV[1], ARGV[2]) return 1 end return 0`, [NAMES], [pid, name]);
