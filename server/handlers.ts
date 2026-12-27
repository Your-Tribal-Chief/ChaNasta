import type { Redis } from '@upstash/redis';
import { dailySetup } from '../shared/daily.js';
import { RULES_VERSION } from '../shared/rules.js';
import { asMode, asPeriod, cleanName, parseScore, parseStart, type MeReply, type ScoreReply, type StartReply } from '../shared/schemas.js';
import { dhakaDate } from '../shared/time.js';
import { identityCookie, newIdentity, randomId, randomSeed, readIdentity } from './identity.js';
import { activeKey, doneKey, finishRun, myRanks, periodsFor, renamePlayer, runKey, topBoard } from './ranking.js';
import { fail, ipKey, isSecure, json, readJson, sameOrigin } from './security.js';
import { RUN_TTL, checkRun, type RunRecord } from './validation.js';

const guard = async (redis: Redis | null, f: (r: Redis) => Promise<Response>) => {
  if (!redis) return fail(503, 'unconfigured');
  try { return await f(redis); } catch (e) { console.error('redis', e instanceof Error ? e.message : 'error'); return fail(503, 'unavailable'); }
};

/** POST /api/session/start */
export const startSession = (req: Request, redis: Redis | null, now = Date.now()) => guard(redis, async (r) => {
  if (!sameOrigin(req)) return fail(403, 'origin');
  const b = parseStart(await readJson(req)); if (!b) return fail(400, 'bad-request');
  const id = readIdentity(req) ?? newIdentity(), day = dhakaDate(now), runId = randomId(), win = Math.floor(now / 600_000);
  const set = b.mode === 'daily' ? dailySetup(day) : { seed: randomSeed(), map: b.map, shift: b.shift };
  const run: RunRecord = { pid: id.pid, name: b.name, mode: b.mode, ...set, v: RULES_VERSION, at: now, day };
  const a = `cn:rl:s:${id.pid}:${win}`, c = `cn:rl:i:${ipKey(req, day)}:${win}`;
  const res = await r.pipeline().incr(a).expire(a, 660).incr(c).expire(c, 660).set(runKey(runId), JSON.stringify(run), { ex: RUN_TTL }).set(activeKey(id.pid), runId, { ex: RUN_TTL }).exec<unknown[]>();
  if (Number(res[0]) > 25 || Number(res[2]) > 120) return fail(429, 'slow-down');
  const out: StartReply = { runId, seed: set.seed, map: set.map, shift: set.shift, name: b.name, expiresIn: RUN_TTL };
  return json(out, 200, { 'set-cookie': identityCookie(id, isSecure(req)) });
});

/** POST /api/score */
export const submitScore = (req: Request, redis: Redis | null, now = Date.now()) => guard(redis, async (r) => {
  if (!sameOrigin(req)) return fail(403, 'origin');
  const id = readIdentity(req); if (!id) return fail(401, 'no-identity');
  const b = parseScore(await readJson(req)); if (!b) return fail(400, 'bad-request');
  const [raw, done] = await r.mget<(string | null)[]>(runKey(b.runId), doneKey(b.runId));
  if (!raw) return fail(410, 'no-session');
  const run = JSON.parse(raw) as RunRecord, bad = checkRun(run, b, id.pid, now);
  if (bad) return fail(422, bad);
  if (done && done !== id.pid) return fail(422, 'not-yours');
  const f = await finishRun(r, { runId: b.runId, pid: id.pid, name: run.name, mode: run.mode, score: b.score, now, day: run.day });
  if (!f) return fail(409, 'superseded');
  const out: ScoreReply = { ok: true, score: b.score, rank: f.rank, best: f.best, duplicate: f.duplicate };
  return json(out);
});

/** GET /api/leaderboard?mode=&period=&limit= */
export const leaderboard = (req: Request, redis: Redis | null, now = Date.now()) => guard(redis, async (r) => {
  const q = new URL(req.url).searchParams; for (const k of q.keys()) if (!['mode', 'period', 'limit'].includes(k)) return fail(400, 'bad-request');
  const mode = asMode(q.get('mode') ?? 'classic'), period = asPeriod(q.get('period') ?? 'day'), limit = Number(q.get('limit') ?? 100);
  if (!mode || !period || !periodsFor(mode).includes(period) || !Number.isInteger(limit) || limit < 1 || limit > 100) return fail(400, 'bad-request');
  return json(await topBoard(r, mode, period, limit, now), 200, { 'cache-control': 'public, max-age=0, s-maxage=20, stale-while-revalidate=60' });
});

/** GET /api/me?mode= and POST /api/me {name} */
export const me = (req: Request, redis: Redis | null, now = Date.now()) => guard(redis, async (r) => {
  const id = readIdentity(req);
  if (req.method === 'POST') {
    if (!sameOrigin(req)) return fail(403, 'origin');
    const name = cleanName(((await readJson(req)) as { name?: unknown } | undefined)?.name); if (!name) return fail(400, 'bad-request');
    if (id) await renamePlayer(r, id.pid, name);
    return json({ name });
  }
  const mode = asMode(new URL(req.url).searchParams.get('mode') ?? 'classic'); if (!mode) return fail(400, 'bad-request');
  const out: MeReply = id ? await myRanks(r, id.pid, mode, now) : { name: null, ranks: { day: null, week: null, all: null } };
  return json(out);
});
