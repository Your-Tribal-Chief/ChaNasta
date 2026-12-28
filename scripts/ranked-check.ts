/** Plays scripted runs and hands every finished one to the real server code on an isolated redis-server. Usage: npx tsx scripts/ranked-check.ts [seeds] [maxSeconds] */
import { Redis } from '@upstash/redis';
import { MAP_IDS } from '../shared/rules';
import { leaderboard, startSession, submitScore } from '../server/handlers';
import { World } from '../src/game/World';
import { STRATEGIES, SurvivalBot } from '../tests/helpers/survivalBot';
// @ts-expect-error plain JS helper
import { startRedis } from '../tests/helpers/upstash-shim.mjs';

const seeds = Number(process.argv[2] ?? 1), cap = Number(process.argv[3] ?? 420), srv = await startRedis({ redisPort: 6379 + 6, httpPort: 6384 }), redis = new Redis({ url: srv.url, token: srv.token, automaticDeserialization: false, enableTelemetry: false }), B = 'https://check.test';
const req = (path: string, body: unknown, ip: string, cookie = '') => new Request(B + path, { method: 'POST', headers: { host: 'check.test', origin: B, 'content-type': 'application/json', 'x-real-ip': ip, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
const n = { runs: 0, finished: 0, active: 0, zero: 0, accepted: 0, rejected: 0 }, why: Record<string, number> = {}, best = new Map<string, number>(); let now = Date.now();
for (let s = 0; s < seeds; s++) for (const [m, map] of MAP_IDS.entries()) for (const [j, k] of [...STRATEGIES, 'retry' as const].entries()) {
  // "retry" presses the restart button the moment a run ends, three times over, before the last answer is back
  const id = `${s}.${m}.${j}`, ip = `10.${s}.${m}.${j}`; let cookie = ''; const rounds = k === 'retry' ? 3 : 1, late: (() => Promise<void>)[] = [];
  for (let r = 0; r < rounds; r++) {
    n.runs++; const st = await startSession(req('/api/session/start', { name: id, mode: 'survival', map, shift: 'day', client: 2 }, ip, cookie), redis, now), c = st.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; const { runId } = (await st.json()) as { runId: string };
    const w = new World({ mode: 'survival', map, shift: (m + j) % 2 ? 'night' : 'day', seed: 5_000 + s * 977 + m * 31 + j * 7 + r }), b = new SurvivalBot(w, k === 'retry' ? 'faker' : k); while (!w.over && w.tick < cap * 60) { b.act(); w.step(); }
    now += (w.tick / 60) * 1000 + 200; if (!w.over) { n.active++; continue; } n.finished++; if (w.engine.score <= 0) { n.zero++; continue; }
    const send = async () => { const x = await submitScore(req('/api/score', { runId, score: w.engine.score, ledger: w.engine.ledger, version: 2, ticks: w.tick, outcome: w.over }, ip, cookie), redis, now); if (x.status === 200) { n.accepted++; best.set(id, Math.max(best.get(id) ?? 0, w.engine.score)); } else { n.rejected++; const e = `${x.status} ${((await x.json()) as { error: string }).error}`; why[e] = (why[e] ?? 0) + 1; console.log('REJECTED', map, k, e); } }; if (k === 'retry') late.push(send); else await send();
  }
  for (const f of late.reverse()) await f(); // answers may even arrive in the wrong order
}
const top = (await (await leaderboard(new Request(`${B}/api/leaderboard?mode=survival&period=all`), redis, now)).json()) as { rows: { name: string; score: number }[]; total: number }; const want = [...best.entries()].sort((a, b) => b[1] - a[1]), wrong = top.rows.filter((r) => best.get(r.name) !== r.score).length;
console.log(JSON.stringify(n), JSON.stringify(why)); console.log(`players with a score ${want.length}, on the board ${top.total}, first hundred rows checked ${top.rows.length}, rows that differ from the best single run ${wrong}`); srv.stop(); process.exit(n.rejected || wrong || top.total !== want.length ? 1 : 0);
