import type { Redis } from '@upstash/redis';
import { dailySetup } from '../shared/daily.js';
import { RULES_VERSION, SURVIVAL_VERSION, isSurvival, rulesOf, type Mode } from '../shared/rules.js';
import { CHALLENGE_ID, asMode, asPeriod, asRules, cleanName, parseScore, parseStart, type BoardReply, type Challenge, type MeReply, type ScoreReply, type StartReply } from '../shared/schemas.js';
import { dhakaDate } from '../shared/time.js';
import { identityCookie, newIdentity, randomId, randomSeed, readIdentity } from './identity.js';
import { NAMES, doneKey, finishRun, myRanks, openRun, periodsFor, readDone, renamePlayer, runKey, scopeOf, scopesFor, standing, topBoard } from './ranking.js';
import { fail, ipKey, isSecure, json, readJson, sameOrigin } from './security.js';
import { RUN_TTL, SURVIVAL_TTL, checkRun, type RunRecord } from './validation.js';

const guard = async (redis: Redis | null, f: (r: Redis) => Promise<Response>) => {
  if (!redis) return fail(503, 'unconfigured');
  try { return await f(redis); } catch (e) { console.error('redis', e instanceof Error ? e.message : 'error'); return fail(503, 'unavailable'); }
};

/** Rate limits work in fixed ten-minute windows, so the moment the next one opens is known exactly. */
const WINDOW = 600_000, win = (now: number) => Math.floor(now / WINDOW), slow = (now: number) => fail(429, 'slow-down', { 'retry-after': String(Math.ceil((WINDOW - (now % WINDOW)) / 1000)) });

/** POST /api/session/start */
export const startSession = (req: Request, redis: Redis | null, now = Date.now()) => guard(redis, async (r) => {
  if (!sameOrigin(req)) return fail(403, 'origin');
  const b = parseStart(await readJson(req)); if (!b) return fail(400, 'bad-request');
  // A tab opened before the survival season only knows the old rules, so it keeps playing (and ranking) under them.
  const rules = b.client >= SURVIVAL_VERSION ? rulesOf(b.mode) : RULES_VERSION; if (b.mode === 'survival' && rules !== SURVIVAL_VERSION) return fail(400, 'bad-request');
  const id = readIdentity(req) ?? newIdentity(), day = dhakaDate(now), runId = randomId(), ttl = rules === SURVIVAL_VERSION ? SURVIVAL_TTL : RUN_TTL;
  const set = b.mode === 'daily' ? dailySetup(day) : { seed: randomSeed(), map: b.map, shift: b.shift };
  const run: RunRecord = { pid: id.pid, name: b.name, mode: b.mode, ...set, v: rules, at: now, day };
  const o = await openRun(r, { pid: id.pid, ip: ipKey(req, day), win: win(now), runId, run: JSON.stringify(run), ttl, single: rules === RULES_VERSION }); if (!o.ok) return slow(now);
  const out: StartReply = { runId, seed: set.seed, map: set.map, shift: set.shift, name: o.name ?? b.name, expiresIn: ttl, rules };
  return json(out, 200, { 'set-cookie': identityCookie(id, isSecure(req)) });
});

/** POST /api/score */
export const submitScore = (req: Request, redis: Redis | null, now = Date.now()) => guard(redis, async (r) => {
  if (!sameOrigin(req)) return fail(403, 'origin');
  const id = readIdentity(req); if (!id) return fail(401, 'no-identity');
  const b = parseScore(await readJson(req)); if (!b) return fail(400, 'bad-request');
  const [raw, done] = await r.mget<(string | null)[]>(runKey(b.runId), doneKey(b.runId));
  // Already counted: the first answer got lost on the way. Say so again, even if the session itself has expired since.
  const d = done ? readDone(done) : null;
  if (d?.mode && d.at && d.pid === id.pid && d.score === b.score) { const s = await standing(r, { pid: id.pid, mode: d.mode, at: d.at, rules: d.rules, day: d.day }); return json({ ok: true, runId: b.runId, score: d.score, rank: s.rank, best: s.best, duplicate: true, name: s.name, scope: scopesFor(d.at, d.mode === 'daily' ? d.day : undefined) } satisfies ScoreReply); }
  if (!raw) return fail(410, 'no-session');
  const run = JSON.parse(raw) as RunRecord, bad = checkRun(run, b, id.pid, now);
  if (bad) return fail(422, bad);
  if (d && d.pid !== id.pid) return fail(422, 'not-yours');
  const f = await finishRun(r, { runId: b.runId, pid: id.pid, name: run.name, mode: run.mode, score: b.score, now, day: run.day, rules: run.v });
  if (!f) return fail(409, 'superseded');
  const out: ScoreReply = { ok: true, runId: b.runId, score: b.score, rank: f.rank, best: f.best, duplicate: f.duplicate, name: f.name, scope: scopesFor(now, run.mode === 'daily' ? run.day : undefined) };
  return json(out);
});

/** Without an explicit rule book, old tabs get the board they were built for. */
const pickRules = (q: URLSearchParams, mode: Mode) => { const r = asRules(q.get('rules')) ?? (mode === 'survival' ? SURVIVAL_VERSION : RULES_VERSION); return r < 0 || (r === SURVIVAL_VERSION && !isSurvival(mode)) || (r === RULES_VERSION && mode === 'survival') ? null : r; };
/**
 * What may keep a public list for a moment: Vercel's edge, never the browser. `stale-while-revalidate` used to be in the
 * browser's own header, and Chrome obeyed it: a list opened again within a minute was answered from its disk cache, so a
 * player who had just been ranked first was shown the empty list from before the run.
 */
const SHARED = { 'cache-control': 'public, max-age=0, must-revalidate', 'cdn-cache-control': 'max-age=0', 'vercel-cdn-cache-control': 'max-age=10, stale-while-revalidate=20' };
/** GET /api/leaderboard?mode=&period=&limit=&rules=&fresh=1. The last one is an uncached read, for the moment after a submission. */
export const leaderboard = (req: Request, redis: Redis | null, now = Date.now()) => guard(redis, async (r) => {
  const q = new URL(req.url).searchParams; for (const k of q.keys()) if (!['mode', 'period', 'limit', 'rules', 'fresh'].includes(k)) return fail(400, 'bad-request');
  const mode = asMode(q.get('mode') ?? 'survival'), period = asPeriod(q.get('period') ?? (mode === 'survival' ? 'week' : 'day')), limit = Number(q.get('limit') ?? 100), rules = mode && pickRules(q, mode);
  if (!mode || !rules || !period || !periodsFor(mode).includes(period) || !Number.isInteger(limit) || limit < 1 || limit > 100) return fail(400, 'bad-request');
  const f = q.get('fresh'); if (f !== null && f !== '1') return fail(400, 'bad-request');
  return json({ ...(await topBoard(r, mode, period, limit, now, rules)), scope: scopeOf(period, now), at: now } satisfies BoardReply, 200, f ? {} : SHARED);
});

/** GET /api/me?mode=&period= (with a period: also the list, read in the same instant) and POST /api/me {name} */
export const me = (req: Request, redis: Redis | null, now = Date.now()) => guard(redis, async (r) => {
  const id = readIdentity(req);
  if (req.method === 'POST') {
    if (!sameOrigin(req)) return fail(403, 'origin');
    const name = cleanName(((await readJson(req)) as { name?: unknown } | undefined)?.name); if (!name) return fail(400, 'bad-request');
    // Without a cookie there is nobody to rename. Saying "saved" here used to lose the name; the client keeps it and asks again.
    if (!id) return fail(401, 'no-identity');
    return (await renamePlayer(r, id.pid, name, win(now))) ? json({ name }) : slow(now);
  }
  const q = new URL(req.url).searchParams, mode = asMode(q.get('mode') ?? 'survival'), rules = mode && pickRules(q, mode); if (!mode || !rules) return fail(400, 'bad-request');
  const list = q.get('period') === null ? null : asPeriod(q.get('period')); if (q.get('period') !== null && (!list || !periodsFor(mode).includes(list))) return fail(400, 'bad-request');
  const m = id ? await myRanks(r, id.pid, mode, now, rules, undefined, list ?? undefined) : { name: null, ranks: { day: null, week: null, all: null }, board: null };
  return json({ name: m.name, ranks: m.ranks, ...(list ? { board: m.board && { ...m.board, scope: scopeOf(list, now), at: now } } : {}), known: !!id } satisfies MeReply);
});

/** POST /api/challenge {runId} turns the caller's own settled run into a link; GET /api/challenge?id= reads one back. */
export const challenge = (req: Request, redis: Redis | null) => guard(redis, async (r) => {
  if (req.method === 'POST') {
    if (!sameOrigin(req)) return fail(403, 'origin');
    const id = readIdentity(req); if (!id) return fail(401, 'no-identity');
    const runId = ((await readJson(req)) as { runId?: unknown } | undefined)?.runId; if (typeof runId !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(runId)) return fail(400, 'bad-request');
    const [done, raw] = await r.mget<(string | null)[]>(doneKey(runId), runKey(runId)), d = done ? readDone(done) : null;
    if (!d?.mode || d.pid !== id.pid || !raw) return fail(404, 'no-run');
    const cid = runId.slice(0, 10), c: Omit<Challenge, 'verified'> & { p: string } = { p: id.pid, name: (await r.hget<string>(NAMES, id.pid)) ?? (JSON.parse(raw) as RunRecord).name, score: d.score, mode: d.mode };
    await r.set(`cn:ch:${cid}`, JSON.stringify(c), { ex: 45 * 86400 });
    return json({ id: cid });
  }
  const cid = new URL(req.url).searchParams.get('id') ?? ''; if (!CHALLENGE_ID.test(cid)) return fail(400, 'bad-request');
  const raw = await r.get<string>(`cn:ch:${cid}`); if (!raw) return fail(404, 'no-challenge');
  // The link shows the name its owner uses now. Who that is stays on the server.
  const c = JSON.parse(raw) as Omit<Challenge, 'verified'> & { p?: string }, name = (c.p ? await r.hget<string>(NAMES, c.p) : null) ?? c.name;
  return json({ name, score: c.score, mode: c.mode, verified: true } satisfies Challenge, 200, { ...SHARED, 'vercel-cdn-cache-control': 'max-age=60' });
});
