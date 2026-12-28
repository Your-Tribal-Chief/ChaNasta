import { Redis } from '@upstash/redis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bit, sec, type Mode } from '../../shared/rules';
import { replayLedger, type LedgerEvent } from '../../shared/scoring';
import { dailySetup } from '../../shared/daily';
import { cleanName } from '../../shared/schemas';
import { dhakaDate, dhakaWeek } from '../../shared/time';
import { leaderboard, me, startSession, submitScore } from '../../server/handlers';
import { packScore, unpackScore } from '../../server/ranking';
import { redisCredentials } from '../../server/redis';
// @ts-expect-error plain JS helper
import { startRedis } from '../helpers/upstash-shim.mjs';

/** All of this runs the production handlers, the real Upstash client and the real Lua scripts against redis-server. */
let srv: { url: string; token: string; state: { down: boolean; commands: number }; cmd: (...a: string[]) => Promise<unknown>; stop: () => void }, redis: Redis;
beforeAll(async () => { srv = await startRedis(); redis = new Redis({ url: srv.url, token: srv.token, automaticDeserialization: false, enableTelemetry: false, retry: { retries: 0 } }); });
afterAll(() => srv.stop()); beforeEach(async () => { srv.state.down = false; await srv.cmd('FLUSHALL'); });

const T0 = Date.UTC(2027, 0, 5, 6), RUN = 481_000, BASE = 'https://game.test';
class Player {
  cookie = ''; constructor(readonly name: string, readonly ip = '1.1.1.1') {}
  req(path: string, body?: unknown, h: Record<string, string> = {}) { return new Request(BASE + path, { method: body === undefined ? 'GET' : 'POST', headers: { host: 'game.test', 'x-real-ip': this.ip, ...(this.cookie ? { cookie: this.cookie } : {}), ...(body === undefined ? {} : { origin: BASE, 'content-type': 'application/json' }), ...h }, body: body === undefined ? undefined : JSON.stringify(body) }); }
  async start(now = T0, mode: Mode = 'classic', r: Redis | null = redis) { const x = await startSession(this.req('/api/session/start', { name: this.name, mode, map: 'gulistan', shift: 'day' }), r, now), c = x.headers.get('set-cookie'); if (c) { expect(c).toMatch(/HttpOnly; SameSite=Lax; Secure/); this.cookie = c.split(';')[0]; } return { status: x.status, ...(await x.json()) } as { status: number; runId: string; seed: number; map: string; shift: string; error?: string }; }
  async score(runId: string, ledger: LedgerEvent[], now: number, over: Record<string, unknown> = {}) { const x = await submitScore(this.req('/api/score', { runId, ledger, version: 1, score: replayLedger(ledger).score, ...over }), redis, now); return { status: x.status, ...(await x.json()) } as { status: number; rank: Record<string, number>; best: number; duplicate: boolean; error?: string; score: number }; }
  async play(n: number, now = T0, mode: Mode = 'classic') { const s = await this.start(now, mode); return this.score(s.runId, led(n), now + RUN); }
}
/** n isolated helmet cases: exactly n × 1,000 points */
const led = (n: number): LedgerEvent[] => Array.from({ length: n }, (_, i) => [sec(1) + i * sec(13), 'C', bit('HELMET'), -1]);
const board = async (mode: Mode = 'classic', period = 'day', now = T0 + RUN, q = '') => { const r = await leaderboard(new Request(`${BASE}/api/leaderboard?mode=${mode}&period=${period}${q}`), redis, now); return { status: r.status, cache: r.headers.get('cache-control'), ...(await r.json()) } as { status: number; cache: string; rows: { rank: number; name: string; score: number }[]; total: number }; };

describe('personal bests', () => {
  it('higher replaces lower, lower never replaces higher, one row per player', async () => { const a = new Player('মামা'); expect((await a.play(5)).best).toBe(5000); expect((await a.play(3, T0 + 1e6)).best).toBe(5000); expect((await a.play(9, T0 + 2e6)).best).toBe(9000); const b = await board('classic', 'day', T0 + 3e6); expect(b.rows).toEqual([{ rank: 1, name: 'মামা', score: 9000 }]); expect(b.total).toBe(1); });
  it('an equal score adds nothing', async () => { const a = new Player('A'); await a.play(4); await a.play(4, T0 + 1e6); expect((await board()).rows).toHaveLength(1); });
  it('duplicate submissions are idempotent', async () => { const a = new Player('A'), s = await a.start(), r1 = await a.score(s.runId, led(4), T0 + RUN), r2 = await a.score(s.runId, led(4), T0 + RUN + 9000); expect(r1).toMatchObject({ status: 200, duplicate: false }); expect(r2).toMatchObject({ status: 200, duplicate: true, best: 4000 }); expect((await board()).total).toBe(1); });
  it('two players with the same name stay separate', async () => { const a = new Player('রনি'), b = new Player('রনি'); await a.play(4); await b.play(6); expect((await board()).rows.map((r) => [r.name, r.score])).toEqual([['রনি', 6000], ['রনি', 4000]]); });
  it('renaming keeps the same entry', async () => { const a = new Player('পুরান'); await a.play(4); expect((await me(a.req('/api/me', { name: 'নতুন' }), redis, T0)).status).toBe(200); expect((await board()).rows).toEqual([{ rank: 1, name: 'নতুন', score: 4000 }]); });
  it('concurrent submissions keep the highest score', async () => { const ps = Array.from({ length: 12 }, (_, i) => new Player(`P${i}`, `9.9.9.${i}`)); const ss = await Promise.all(ps.map((p) => p.start())); await Promise.all(ps.map((p, i) => p.score(ss[i].runId, led(i + 1), T0 + RUN))); expect((await board()).rows.map((r) => r.score)).toEqual(Array.from({ length: 12 }, (_, i) => (12 - i) * 1000)); const s = await ps[0].start(T0 + 1e6), many = await Promise.all(Array.from({ length: 8 }, () => ps[0].score(s.runId, led(20), T0 + 1e6 + RUN))); expect(many.filter((m) => m.status === 200 && !m.duplicate)).toHaveLength(1); expect((await board('classic', 'day', T0 + 2e6)).rows[0]).toMatchObject({ name: 'P0', score: 20000 }); });
  it('ties go to whoever was first', async () => { await new Player('পরে').play(5, T0 + 3e6); await new Player('আগে').play(5, T0); expect((await board('classic', 'day', T0 + 5e6)).rows.map((r) => r.name)).toEqual(['আগে', 'পরে']); for (const n of [1, 999, 100_000_000]) expect(unpackScore(packScore(n, T0))).toBe(n); });
});
describe('boards', () => {
  const seed = async (n: number) => { const b = 'cn:lb:v1:classic:'; for (let i = 0; i < n; i++) for (const k of [`${b}d:${dhakaDate(T0)}`, `${b}all`]) { await srv.cmd('ZADD', k, packScore(100_000 + i * 10, T0), `x${i}`); await srv.cmd('HSET', 'cn:names', `x${i}`, `N${i}`); } };
  it('top 100 is sorted and capped; rank works far outside it', async () => { await seed(150); const a = new Player('আমি'); expect((await a.play(7)).rank.all).toBe(151); const b = await board('classic', 'all'); expect(b.rows).toHaveLength(100); expect(b.total).toBe(151); expect(b.rows.every((r, i) => r.rank === i + 1 && (!i || r.score <= b.rows[i - 1].score))).toBe(true); const m = await (await me(a.req('/api/me?mode=classic'), redis, T0 + RUN)).json(); expect(m.ranks.all).toEqual({ rank: 151, score: 7000 }); });
  it('days roll over at Dhaka midnight, weeks on Friday, all-time never', async () => {
    const thu = Date.UTC(2027, 0, 7, 17, 40), a = new Player('A'); expect(dhakaDate(thu)).toBe('2027-01-07'); await a.play(5, thu); const fri = Date.UTC(2027, 0, 7, 18, 0, 1); expect(dhakaDate(fri)).toBe('2027-01-08'); expect(dhakaWeek(fri)).toBe('2027-01-08'); expect(dhakaWeek(fri - 2000)).toBe('2027-01-01');
    expect((await board('classic', 'day', fri - 2000)).total).toBe(1); expect((await board('classic', 'day', fri)).total).toBe(0); expect((await board('classic', 'week', fri - 2000)).total).toBe(1); expect((await board('classic', 'week', fri)).total).toBe(0); expect((await board('classic', 'all', fri + 9e10)).total).toBe(1);
    expect(Number(await srv.cmd('TTL', `cn:lb:v1:classic:d:2027-01-07`))).toBeGreaterThan(86400); expect(await srv.cmd('TTL', 'cn:lb:v1:classic:all')).toBe(-1);
  });
  it('modes never mix', async () => { const a = new Player('A'); await a.play(5, T0, 'classic'); await a.play(8, T0 + 1e6, 'highway'); expect((await board('classic', 'all')).rows[0].score).toBe(5000); expect((await board('highway', 'all')).rows[0].score).toBe(8000); expect((await board('eid', 'all')).total).toBe(0); });
  it('daily challenge: one server-chosen setup, one board per date', async () => { const d = dhakaDate(T0), a = new Player('A'), s = await a.start(T0, 'daily'); expect(s).toMatchObject(dailySetup(d)); await a.score(s.runId, led(6), T0 + RUN); expect((await board('daily', 'day')).rows[0].score).toBe(6000); expect((await board('daily', 'day', T0 + 86_400_000)).total).toBe(0); expect((await board('daily', 'week')).status).toBe(400); });
  it('exposes only rank, name and score, with public caching; private answers are never cacheable', async () => { const a = new Player('A'); await a.play(5); const b = await board(); expect(Object.keys(b.rows[0]).sort()).toEqual(['name', 'rank', 'score']); expect(b.cache).toBe('public, max-age=0, must-revalidate'); /* 2.0 also sent s-maxage=20, stale-while-revalidate=60 here, which let Chrome show a list from before the run */ const r = await me(a.req('/api/me?mode=classic'), redis, T0); expect(r.headers.get('cache-control')).toBe('private, no-store'); const raw = JSON.stringify(await r.json()); expect(raw).not.toContain(a.cookie.split('=')[1]); });
  it('refuses unknown modes, periods, limits and cache-busting parameters', async () => { for (const q of ['?mode=x', '?period=x', '?limit=101', '?limit=0', '?mode=classic&z=1']) expect((await leaderboard(new Request(`${BASE}/api/leaderboard${q}`), redis, T0)).status).toBe(400); });
});
describe('score integrity', () => {
  it('rejects impossible or altered results', async () => {
    const a = new Player('A'), s = await a.start(), L = led(5), end = T0 + RUN;
    expect((await a.score(s.runId, L, T0 + 200_000)).error).toBe('too-fast'); expect((await a.score(s.runId, L, end, { score: 999_999 })).error).toBe('mismatch');
    for (const score of [-5, 1.5, 1e12, '5000', null]) expect((await a.score(s.runId, L, end, { score })).status).toBe(400);
    expect((await a.score(s.runId, L, end, { ledger: [[100, 'P', 4]], score: 1 })).error).toBe('ledger'); expect((await a.score(s.runId, L, end, { version: 0 })).error).toBe('version'); expect((await a.score(s.runId, [], end)).error).toBe('zero'); expect((await a.score('A'.repeat(22), L, end)).error).toBe('no-session'); expect((await board()).total).toBe(0);
  });
  it("cannot use another player's session, or act without the cookie", async () => { const a = new Player('A'), b = new Player('B'), s = await a.start(); await b.start(); expect((await b.score(s.runId, led(5), T0 + RUN)).error).toBe('not-yours'); a.cookie = ''; expect((await a.score(s.runId, led(5), T0 + RUN)).status).toBe(401); });
  it('only the most recent session of a player counts (parallel tabs)', async () => { const a = new Player('A'), s1 = await a.start(), s2 = await a.start(T0 + 1000); expect((await a.score(s1.runId, led(5), T0 + RUN)).error).toBe('superseded'); expect((await a.score(s2.runId, led(5), T0 + RUN + 1000)).status).toBe(200); });
  it('sessions expire', async () => { const a = new Player('A'), s = await a.start(); expect((await a.score(s.runId, led(5), T0 + 51 * 60_000)).error).toBe('expired'); });
  it('blocks cross-site posts, oversized bodies and floods', async () => {
    const a = new Player('A'), body = { name: 'A', mode: 'classic', map: 'gulistan', shift: 'day' }; expect((await startSession(a.req('/api/session/start', body, { origin: 'https://evil.test' }), redis, T0)).status).toBe(403); expect((await startSession(a.req('/api/session/start', body, { 'sec-fetch-site': 'cross-site' }), redis, T0)).status).toBe(403); expect((await startSession(a.req('/api/session/start', { ...body, name: 'x'.repeat(50_000) }), redis, T0)).status).toBe(400);
    let last = 0; for (let i = 0; i < 72; i++) last = (await a.start(T0)).status; expect(last).toBe(429);
  });
});
describe('identity and names', () => {
  it('a returning browser keeps its identity; resetting starts a new one without touching the old', async () => { const a = new Player('A'); await a.play(5); const c = a.cookie; await a.start(T0 + 1e6); expect(a.cookie).toBe(c); const fresh = new Player('A'); await fresh.play(2, T0 + 2e6); expect(fresh.cookie).not.toBe(c); expect((await board('classic', 'all')).rows.map((r) => r.score)).toEqual([5000, 2000]); });
  it('stores a hash of the secret, never the secret or an address', async () => { const a = new Player('A', '203.0.113.7'); await a.play(5); const keys = (await srv.cmd('KEYS', '*')) as string[]; let dump = keys.join(); for (const k of keys) { const t = await srv.cmd('TYPE', k); dump += JSON.stringify(await srv.cmd(...(t === 'hash' ? ['HGETALL', k] : t === 'zset' ? ['ZRANGE', k, '0', '-1'] : ['GET', k]))); } expect(dump).not.toContain(a.cookie.split('=')[1]); expect(dump).not.toContain('203.0.113.7'); });
  it('cleans names but keeps Bangla joiners', () => { expect(cleanName('  <b>র‍্যাব\u202e  মামা ')).toBe('bর‍্যাব মামা'); expect(cleanName('ক্ষুদ্র')).toBe('ক্ষুদ্র'); expect(cleanName('   ')).toBeNull(); expect(cleanName('\u200d')).toBeNull(); expect(cleanName(5)).toBeNull(); expect([...new Intl.Segmenter('bn').segment(cleanName('কি'.repeat(40))!)]).toHaveLength(20); });
});
describe('failure behaviour and cost', () => {
  it('answers honestly when no database is configured', async () => { const a = new Player('A'); expect(await a.start(T0, 'classic', null)).toMatchObject({ status: 503, error: 'unconfigured' }); const r = await leaderboard(new Request(`${BASE}/api/leaderboard`), null); expect(r.status).toBe(503); expect(r.headers.get('cache-control')).toBe('private, no-store'); });
  it('survives an outage or exhausted quota, and a later retry succeeds', async () => { const a = new Player('A'), s = await a.start(); srv.state.down = true; const err = console.error; console.error = () => {}; expect((await a.score(s.runId, led(5), T0 + RUN)).error).toBe('unavailable'); expect((await board()).status).toBe(503); console.error = err; srv.state.down = false; expect((await a.score(s.runId, led(5), T0 + RUN + 60_000)).status).toBe(200); });
  it('a whole ranked duty costs 3 commands; a board view costs 1', async () => { const a = new Player('A'); srv.state.commands = 0; await a.play(5); expect(srv.state.commands).toBe(3); srv.state.commands = 0; await board(); expect(srv.state.commands).toBe(1); });
  it('finds credentials under every Marketplace naming', () => { const w = { url: 'u', token: 't' }; expect(redisCredentials({ KV_REST_API_URL: 'u', KV_REST_API_TOKEN: 't' })).toEqual(w); expect(redisCredentials({ UPSTASH_REDIS_REST_URL: 'u', UPSTASH_REDIS_REST_TOKEN: 't' })).toEqual(w); expect(redisCredentials({ CHA_KV_REST_API_URL: 'u', CHA_KV_REST_API_TOKEN: 't' })).toEqual(w); expect(redisCredentials({ KV_REST_API_URL: 'u' })).toBeNull(); });
});
