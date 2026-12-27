/** Survival balance runs. Usage: npx tsx scripts/balance.ts [seeds] [maxSeconds] [json-file] [strategy,…] */
import { writeFileSync } from 'node:fs';
import { MAP_IDS } from '../shared/rules';
import { replaySurvival, type SurvivalEngine } from '../shared/survival';
import { World } from '../src/game/World';
import { STRATEGIES, SurvivalBot, type Strategy } from '../tests/helpers/survivalBot';

const seeds = Number(process.argv[2] ?? 1), cap = Number(process.argv[3] ?? 600), out = process.argv[4], only = process.argv[5]?.split(',') as Strategy[] | undefined;
export interface Row { map: string; shift: string; seed: number; k: Strategy; secs: number; over: string; score: number; gov: number; bank: number; [x: string]: number | string }
const rows: Row[] = []; let errors = 0;
for (let n = 0; n < seeds; n++) for (const [m, map] of MAP_IDS.entries()) for (const [j, k] of (only ?? STRATEGIES).entries()) {
  const seed = 1000 + n * 977 + m * 31 + j, shift = (n + m + j) % 2 ? 'night' : 'day', w = new World({ mode: 'survival', map, shift, seed }), b = new SurvivalBot(w, k), s = w.sv!; let stuck = 0, seen = 0;
  try { while (!w.over && w.tick < cap * 60) { b.act(); w.step(); if (w.tick % 120 === 0) for (const v of w.traffic.list) if (v.on) { seen++; if (v.blocked > 25) stuck++; } } } catch (e) { errors++; console.log('ERROR', map, k, seed, w.tick, (e as Error).stack?.split('\n').slice(0, 4).join(' | ')); continue; }
  const e = w.engine as SurvivalEngine; if (replaySurvival(e.ledger).score !== e.score) { errors++; console.log('MISMATCH', map, k, seed); }
  rows.push({ map, shift, seed, k, secs: Math.round(w.tick / 6) / 10, over: w.over ?? 'alive', score: e.score, gov: e.gov, bank: e.bank, extra: e.extra, cases: e.cases, fakes: e.fakes, bribes: e.bribes, arrests: e.arrests, released: e.released, vip: e.vip.reduce((a, x) => a + x, 0), events: e.ledger.length, ...s.stats, heat: Math.round(s.heat), anger: Math.round(s.anger), job: Math.round(s.job), stuck: Math.round((stuck / Math.max(1, seen)) * 1000) / 10, over_in: w.sv!.lastSin });
}
const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; }, med = (a: number[]) => q(a, 0.5), avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const col = (r: Row[], c: string) => r.map((x) => x[c] as number);
console.log(`${rows.length} runs, ${errors} errors, cap ${cap}s`);
for (const k of only ?? STRATEGIES) { const r = rows.filter((x) => x.k === k), ends: Record<string, number> = {}; for (const x of r) ends[x.over] = (ends[x.over] ?? 0) + 1; console.log(k.padEnd(9), `sec p10/50/90 ${q(col(r, 'secs'), 0.1)}/${med(col(r, 'secs'))}/${q(col(r, 'secs'), 0.9)}`.padEnd(34), `score ${Math.round(med(col(r, 'score')))} (${Math.round(avg(col(r, 'score')) / (avg(col(r, 'secs')) / 60))}/min)`.padEnd(28), `c${avg(col(r, 'cases')).toFixed(1)} f${avg(col(r, 'fakes')).toFixed(1)} b${avg(col(r, 'bribes')).toFixed(1)} a${avg(col(r, 'arrests')).toFixed(1)} r${avg(col(r, 'released')).toFixed(1)} v${avg(col(r, 'vip')).toFixed(1)}`.padEnd(38), JSON.stringify(ends)); }
const first = (c: string, lim: number) => { const a = rows.filter((x) => x.k !== 'idle').map((x) => x[c] as number); return `${c} med ${med(a.filter((x) => x >= 0))}s, within ${lim}s: ${Math.round((a.filter((x) => x >= 0 && x <= lim).length / a.length) * 100)}%`; };
console.log([first('firstTarget', 5), first('firstTemptation', 10), first('firstScore', 8), first('firstWitness', 15), first('firstDanger', 30)].join('\n'));
const live = rows.filter((x) => x.k !== 'idle'), mins = avg(col(live, 'secs')) / 60; console.log('per minute:', ['opportunities', 'encounters', 'crimes', 'vipSeen', 'events'].map((c) => `${c} ${(avg(col(live, c)) / mins).toFixed(2)}`).join(', '), '| idleMax med', med(col(live, 'idleMax')).toFixed(1), 'p90', q(col(live, 'idleMax'), 0.9).toFixed(1), '| stuck% avg', avg(col(rows, 'stuck')).toFixed(1), 'max', Math.max(...col(rows, 'stuck')));
if (out) writeFileSync(out, JSON.stringify(rows));
if (errors) process.exitCode = 1;
