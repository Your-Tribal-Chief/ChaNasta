import { Redis } from '@upstash/redis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bit, sec, type Mode } from '../../shared/rules';
import { replayLedger, type LedgerEvent } from '../../shared/scoring';
import { OUTCOMES, replaySurvival } from '../../shared/survival';
import { challenge, leaderboard, me, startSession, submitScore } from '../../server/handlers';
import { freshProfile } from '../../src/storage/PlayerProfile';
// @ts-expect-error plain JS helper
import { startRedis } from '../helpers/upstash-shim.mjs';

/** Regressions reported against 2.0, each written to fail on that release. Production handlers, real Lua, isolated redis-server. */
let srv: { url: string; token: string; state: { down: boolean; commands: number }; cmd: (...a: string[]) => Promise<unknown>; stop: () => void }, redis: Redis;
beforeAll(async () => { srv = await startRedis({ redisPort: 6389, httpPort: 6388 }); redis = new Redis({ url: srv.url, token: srv.token, automaticDeserialization: false, enableTelemetry: false, retry: { retries: 0 } }); });
afterAll(() => srv.stop()); beforeEach(async () => { srv.state.down = false; await srv.cmd('FLUSHALL'); });

const T0 = Date.UTC(2027, 0, 5, 6), MIN = 60_000, BASE = 'https://game.test';
/** Thursday 23:50 and Friday 00:10 in Dhaka: the day and the week both change in between. */
const THU = Date.UTC(2027, 0, 7, 17, 50), FRI = Date.UTC(2027, 0, 7, 18, 10);
const rich = (points: number) => { const ledger: LedgerEvent[] = []; let t = sec(1), s = 0; const add = (e: LedgerEvent) => { ledger.push(e); s = replaySurvival(ledger).score; }; while (points - s >= 20_000) { add([t, 'V', points - s >= 50_000 ? 2 : 1]); t += sec(25); } while (points - s >= 1_500) { add([t, 'R', Math.min(8_000, points - s), 0]); t += sec(25); } ledger.push([t, 'Z', OUTCOMES.indexOf('caught_creator')]); expect(replaySurvival(ledger).score).toBe(points); return { ledger, ticks: t, outcome: 'caught_creator' as const, score: points }; };
type Run = ReturnType<typeof rich>;
class Player {
  cookie = ''; constructor(public name: string, readonly ip = '1.1.1.1') {}
  req(path: string, body?: unknown) { return new Request(BASE + path, { method: body === undefined ? 'GET' : 'POST', headers: { host: 'game.test', 'x-real-ip': this.ip, ...(this.cookie ? { cookie: this.cookie } : {}), ...(body === undefined ? {} : { origin: BASE, 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) }); }
  async start(now = T0, mode: Mode = 'survival', client = 2) { const x = await startSession(this.req('/api/session/start', { name: this.name, mode, map: 'gulistan', shift: 'day', ...(client > 1 ? { client } : {}) }), redis, now), c = x.headers.get('set-cookie'); if (c) this.cookie = c.split(';')[0]; return { status: x.status, headers: x.headers, ...(await x.json()) } as { status: number; headers: Headers; runId: string; name: string }; }
  async send(runId: string, r: Run, now: number) { const x = await submitScore(this.req('/api/score', { runId, ...r, version: 2 }), redis, now); return { status: x.status, ...(await x.json()) } as { status: number; runId: string; rank: Record<string, number | null>; scope: Record<string, string>; best: number; duplicate: boolean; name: string; error?: string }; }
  async play(points: number, now = T0) { const s = await this.start(now); return this.send(s.runId, rich(points), now + 5 * MIN); }
  async rename(name: string, now = T0) { const x = await me(this.req('/api/me', { name }), redis, now); return { status: x.status, ...(await x.json()) } as { status: number; name?: string; error?: string }; }
  async view(now = T0, period = 'week') { return (await (await me(this.req(`/api/me?mode=survival&rules=2&period=${period}`), redis, now)).json()) as { name: string | null; known: boolean; ranks: Record<string, { rank: number; score: number } | null>; board: { rows: { rank: number; name: string; score: number }[]; total: number; scope: string } | null }; }
}
const get = async (q = '', now = T0) => { const r = await leaderboard(new Request(`${BASE}/api/leaderboard?mode=survival&period=week&rules=2${q}`), redis, now); return { status: r.status, headers: r.headers, ...(await r.json()) } as { status: number; headers: Headers; rows: { rank: number; name: string; score: number }[]; total: number; scope: string }; };

describe('one name per player', () => {
  it('a rename made before the first run is settled survives that run', async () => { const a = new Player('মামা ৮০৯'), s = await a.start(); expect(await a.rename('সাজিদ')).toMatchObject({ status: 200, name: 'সাজিদ' }); expect((await a.send(s.runId, rich(3_000), T0 + MIN * 5)).name).toBe('সাজিদ'); expect((await get()).rows).toEqual([{ rank: 1, name: 'সাজিদ', score: 3_000 }]); });
  it('an older run arriving late never brings the old name back', async () => { const a = new Player('পুরান'), late = await a.start(); await a.play(20_000, T0 + MIN); await a.rename('নতুন', T0 + 8 * MIN); await a.send(late.runId, rich(40_000), T0 + 30 * MIN); await a.send(late.runId, rich(40_000), T0 + 31 * MIN); for (const p of ['day', 'week', 'all']) expect((await (await leaderboard(new Request(`${BASE}/api/leaderboard?mode=survival&period=${p}`), redis, T0 + 40 * MIN)).json()).rows).toEqual([{ rank: 1, name: 'নতুন', score: 40_000 }]); });
  it('a rename alone puts nobody on a board', async () => { const a = new Player('A'); await a.start(); await a.rename('B'); expect(await srv.cmd('KEYS', 'cn:lb:*')).toEqual([]); expect((await get()).total).toBe(0); });
  it('without a cookie a rename says so instead of pretending it was saved', async () => { const a = new Player('A'); expect(await a.rename('B')).toMatchObject({ status: 401, error: 'no-identity' }); });
  it('a new session tells the browser the name that is really shown', async () => { const a = new Player('মামা ১'); await a.start(); await a.rename('সাজিদ'); a.name = 'মামা ১'; expect((await a.start(T0 + MIN)).name).toBe('সাজিদ'); });
  it('a challenge link follows a rename and gives away nothing else', async () => { const a = new Player('আগে'), s = await a.start(); await a.send(s.runId, rich(20_000), T0 + 5 * MIN); const { id } = await (await challenge(a.req('/api/challenge', { runId: s.runId }), redis)).json(); await a.rename('পরে'); expect(await (await challenge(new Request(`${BASE}/api/challenge?id=${id}`), redis)).json()).toEqual({ name: 'পরে', score: 20_000, mode: 'survival', verified: true }); });
});

describe('a public list that is up to date', () => {
  it('no browser is allowed to answer from its own cache, and a fresh read skips every cache', async () => { const a = await get(), f = await get('&fresh=1'); expect(a.headers.get('cache-control')).not.toMatch(/stale-while-revalidate|s-maxage/); expect(a.headers.get('cache-control')).toContain('max-age=0'); expect(a.headers.get('vercel-cdn-cache-control')).toContain('max-age=10'); expect(f.headers.get('cache-control')).toBe('private, no-store'); expect(f.headers.get('vercel-cdn-cache-control')).toBeNull(); expect((await get('&fresh=2')).status).toBe(400); });
  it('the personal answer carries the list from the same instant, so rank and row always agree', async () => { const a = new Player('A'), b = new Player('B', '2.2.2.2'); await a.play(20_000); await b.play(30_000); const v = await a.view(); expect(v.known).toBe(true); expect(v.board!.rows[v.ranks.week!.rank - 1]).toEqual({ rank: 2, name: 'A', score: v.ranks.week!.score }); expect(v.board!.scope).toBe((await get()).scope); const c = await new Player('C', '3.3.3.3').view(); expect(c).toMatchObject({ known: false, board: null, name: null }); });
  it('A 40, B 55, A 25, A 65: everybody sees A 65,000 first and B 55,000 second', async () => {
    const a = new Player('রনি'), b = new Player('রনি', '2.2.2.2'), p = freshProfile(); let now = T0; for (const [x, n] of [[a, 40_000], [b, 55_000], [a, 25_000], [a, 65_000]] as const) { await x.play(n, now); if (x === a) p.lifetime += n; now += 10 * MIN; }
    const c = await get('', now); expect(c.rows).toEqual([{ rank: 1, name: 'রনি', score: 65_000 }, { rank: 2, name: 'রনি', score: 55_000 }]); expect(c.total).toBe(2); expect(p.lifetime).toBe(130_000); const [va, vb] = [await a.view(now), await b.view(now)]; expect(va.board!.rows).toEqual(c.rows); expect([va.ranks.week!.rank, vb.ranks.week!.rank]).toEqual([1, 2]);
  });
  it('equal scores under one name: two rows, earliest first, and each knows its own', async () => { const a = new Player('X'), b = new Player('X', '2.2.2.2'); await b.play(30_000, T0 + 9 * MIN); await a.play(30_000, T0); const v = [await a.view(T0 + 20 * MIN), await b.view(T0 + 20 * MIN)]; expect(v.map((x) => x.ranks.week!.rank)).toEqual([1, 2]); expect(v[0].board!.total).toBe(2); });
  it('a rank outside the first hundred is reported, but never drawn into the public list', async () => { const { packScore } = await import('../../server/ranking'), k = `cn:lb:v2:survival:${(await get()).scope}`; for (let i = 0; i < 120; i++) await srv.cmd('ZADD', k, packScore(100_000 + i, T0), `x${i}`); const a = new Player('আমি'); await a.play(20_000); const v = await a.view(); expect(v.ranks.week!.rank).toBe(121); expect(v.board!.rows).toHaveLength(100); expect(v.board!.rows.some((r) => r.name === 'আমি')).toBe(false); });
});

describe('answers that got lost on the way', () => {
  it('a repeat after midnight on Friday repeats the original answer and counts nowhere twice', async () => { const a = new Player('A'), s = await a.start(THU), one = await a.send(s.runId, rich(20_000), THU + 5 * MIN), two = await a.send(s.runId, rich(20_000), FRI); expect(two).toMatchObject({ status: 200, duplicate: true, runId: s.runId, rank: one.rank, scope: one.scope, best: 20_000 }); expect((await get('', FRI)).total).toBe(0); expect((await get('', FRI)).scope).not.toBe(one.scope.week); });
  it('a counted run stays counted when the repeat comes after its session has expired', async () => { const a = new Player('A'), s = await a.start(); await a.send(s.runId, rich(20_000), T0 + 5 * MIN); await srv.cmd('DEL', `cn:run:${s.runId}`); expect(await a.send(s.runId, rich(20_000), T0 + 7 * 3600_000)).toMatchObject({ status: 200, duplicate: true, best: 20_000 }); });
  it('a run first delivered after Friday midnight belongs to the new week, once', async () => { const a = new Player('A'), s = await a.start(THU), r = await a.send(s.runId, rich(20_000), FRI); expect(r.scope.week).toBe((await get('', FRI)).scope); expect((await get('', FRI)).total).toBe(1); expect((await get('', THU)).total).toBe(0); });
  it('a busy answer says how long to wait', async () => { const a = new Player('A'); await a.start(); let x = await a.start(); for (let i = 0; i < 80 && x.status === 200; i++) x = await a.start(); expect(x.status).toBe(429); const n = Number(x.headers.get('retry-after')); expect(n).toBeGreaterThan(0); expect(n).toBeLessThanOrEqual(600); });
  it('a survival run in one tab does not cancel an eight-minute duty in another', async () => { const a = new Player('A'), duty = await a.start(T0, 'classic', 1); await a.start(T0 + MIN); const L: LedgerEvent[] = [[sec(1), 'C', bit('HELMET'), -1]], x = await submitScore(a.req('/api/score', { runId: duty.runId, ledger: L, version: 1, score: replayLedger(L).score }), redis, T0 + 481_000); expect(x.status).toBe(200); });
});
