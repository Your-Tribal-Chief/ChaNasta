import type { Redis } from '@upstash/redis';
import { dailySetup } from '../shared/daily.js';
import { RULES_VERSION, SURVIVAL_VERSION, isSurvival, rulesOf, type Mode } from '../shared/rules.js';
import { CHALLENGE_ID, asMode, asPeriod, asRules, cleanName, parseScore, parseStart, type Challenge, type MeReply, type ScoreReply, type StartReply } from '../shared/schemas.js';
import { dhakaDate } from '../shared/time.js';
import { identityCookie, newIdentity, randomId, randomSeed, readIdentity } from './identity.js';
import { NAMES, doneKey, finishRun, myRanks, openRun, periodsFor, readDone, renamePlayer, runKey, topBoard } from './ranking.js';
import { fail, ipKey, isSecure, json, readJson, sameOrigin } from './security.js';
import { RUN_TTL, SURVIVAL_TTL, checkRun, type RunRecord } from './validation.js';

const guard = async (redis: Redis | null, f: (r: Redis) => Promise<Response>) => {
  if (!redis) return fail(503, 'unconfigured');
  try { return await f(redis); } catch (e) { console.error('redis', e instanceof Error ? e.message : 'error'); return fail(503, 'unavailable'); }
};

/** POST /api/session/start */
export const startSession = (req: Request, redis: Redis | null, now = Date.now()) => guard(redis, async (r) => {
  if (!sameOrigin(req)) return fail(403, 'origin');
  const b = parseStart(await readJson(req)); if (!b) return fail(400, 'bad-request');
  // A tab opened before the survival season only knows the old rules, so it keeps playing (and ranking) under them.
  const rules = b.client >= SURVIVAL_VERSION ? rulesOf(b.mode) : RULES_VERSION; if (b.mode === 'survival' && rules !== SURVIVAL_VERSION) return fail(400, 'bad-request');
  const id = readIdentity(req) ?? newIdentity(), day = dhakaDate(now), runId = randomId(), ttl = rules === SURVIVAL_VERSION ? SURVIVAL_TTL : RUN_TTL;
  const set = b.mode === 'daily' ? dailySetup(day) : { seed: randomSeed(), map: b.map, shift: b.shift };
  const run: RunRecord = { pid: id.pid, name: b.name, mode: b.mode, ...set, v: rules, at: now, day };
  if (!(await openRun(r, { pid: id.pid, ip: ipKey(req, day), win: Math.floor(now / 600_000), runId, run: JSON.stringify(run), ttl }))) return fail(429, 'slow-down');
  const out: StartReply = { runId, seed: set.seed, map: set.map, shift: set.shift, name: b.name, expiresIn: ttl, rules };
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
  if (done && readDone(done).pid !== id.pid) return fail(422, 'not-yours');
  const f = await finishRun(r, { runId: b.runId, pid: id.pid, name: run.name, mode: run.mode, score: b.score, now, day: run.day, rules: run.v });
  if (!f) return fail(409, 'superseded');
  const out: ScoreReply = { ok: true, score: b.score, rank: f.rank, best: f.best, duplicate: f.duplicate };
  return json(out);
});

/** Without an explicit rule book, old tabs get the board they were built for. */
const pickRules = (q: URLSearchParams, mode: Mode) => { const r = asRules(q.get('rules')) ?? (mode === 'survival' ? SURVIVAL_VERSION : RULES_VERSION); return r < 0 || (r === SURVIVAL_VERSION && !isSurvival(mode)) || (r === RULES_VERSION && mode === 'survival') ? null : r; };
/** GET /api/leaderboard?mode=&period=&limit=&rules= */
export const leaderboard = (req: Request, redis: Redis | null, now = Date.now()) => guard(redis, async (r) => {
  const q = new URL(req.url).searchParams; for (const k of q.keys()) if (!['mode', 'period', 'limit', 'rules'].includes(k)) return fail(400, 'bad-request');
  const mode = asMode(q.get('mode') ?? 'survival'), period = asPeriod(q.get('period') ?? (mode === 'survival' ? 'week' : 'day')), limit = Number(q.get('limit') ?? 100), rules = mode && pickRules(q, mode);
  if (!mode || !rules || !period || !periodsFor(mode).includes(period) || !Number.isInteger(limit) || limit < 1 || limit > 100) return fail(400, 'bad-request');
  return json(await topBoard(r, mode, period, limit, now, rules), 200, { 'cache-control': 'public, max-age=0, s-maxage=20, stale-while-revalidate=60' });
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
  const q = new URL(req.url).searchParams, mode = asMode(q.get('mode') ?? 'survival'), rules = mode && pickRules(q, mode); if (!mode || !rules) return fail(400, 'bad-request');
  const out: MeReply = id ? await myRanks(r, id.pid, mode, now, rules) : { name: null, ranks: { day: null, week: null, all: null } };
  return json(out);
});

/** POST /api/challenge {runId} turns the caller's own settled run into a link; GET /api/challenge?id= reads one back. */
export const challenge = (req: Request, redis: Redis | null) => guard(redis, async (r) => {
  if (req.method === 'POST') {
    if (!sameOrigin(req)) return fail(403, 'origin');
    const id = readIdentity(req); if (!id) return fail(401, 'no-identity');
    const runId = ((await readJson(req)) as { runId?: unknown } | undefined)?.runId; if (typeof runId !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(runId)) return fail(400, 'bad-request');
    const [done, raw] = await r.mget<(string | null)[]>(doneKey(runId), runKey(runId)), d = done ? readDone(done) : null;
    if (!d?.mode || d.pid !== id.pid || !raw) return fail(404, 'no-run');
    const cid = runId.slice(0, 10), c: Omit<Challenge, 'verified'> = { name: (await r.hget<string>(NAMES, id.pid)) ?? (JSON.parse(raw) as RunRecord).name, score: d.score, mode: d.mode };
    await r.set(`cn:ch:${cid}`, JSON.stringify(c), { ex: 45 * 86400 });
    return json({ id: cid });
  }
  const cid = new URL(req.url).searchParams.get('id') ?? ''; if (!CHALLENGE_ID.test(cid)) return fail(400, 'bad-request');
  const raw = await r.get<string>(`cn:ch:${cid}`); if (!raw) return fail(404, 'no-challenge');
  return json({ ...(JSON.parse(raw) as Omit<Challenge, 'verified'>), verified: true } satisfies Challenge, 200, { 'cache-control': 'public, max-age=0, s-maxage=300' });
});
