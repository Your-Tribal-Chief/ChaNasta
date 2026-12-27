/** Headless balance report: plays full duties with the scripted bot. Usage: npx tsx scripts/sim-report.ts [mode] */
import { DUTY_TICKS, MAP_IDS, type Mode } from '../shared/rules';
import { replayLedger } from '../shared/scoring';
import { World } from '../src/game/World';
import { Bot } from '../tests/helpers/bot';

const mode = (process.argv[2] ?? 'classic') as Mode;
const fake = process.argv.includes('fake');
for (const map of MAP_IDS) for (const shift of ['day', 'night'] as const) {
  const t0 = performance.now();
  const w = new World({ mode, map, shift, seed: 1234 });
  const bot = new Bot(w, { fake });
  let sp = 0, n = 0, slow = 0, stuck = 0, overlap = 0, maxBlocked = 0;
  while (!w.over) {
    bot.act(); w.step();
    if (w.tick % 60 === 0) {
      const L = w.traffic.list.filter((v) => v.on);
      for (const v of L) { n++; sp += v.sp; if (v.mode === 'drive' && v.sp < 0.3) slow++; if (v.blocked > 15) stuck++; maxBlocked = Math.max(maxBlocked, v.blocked); }
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (Math.hypot(L[i].x - L[j].x, L[i].z - L[j].z) < 1.1) overlap++;
    }
  }
  const e = w.engine;
  if (replayLedger(e.ledger).score !== e.score) throw new Error('replay mismatch');
  if (w.tick !== DUTY_TICKS && w.over === 'duty') throw new Error('bad length');
  console.log(map.padEnd(12), shift.padEnd(5), w.over, w.over === 'caught' ? `@${(w.tick / 60) | 0}s fakes ${w.stats.fakes} susp ${w.suspicion | 0}` : '', 'score', String(e.score).padStart(8), 'cases', e.cases, 'streak', e.maxStreak, 'chase', `${e.chasesWon}/${e.chases}`, 'boss', w.stats.bosses.length, 'amb', `${w.missions.won}/${w.missions.won + w.missions.lost}`, 'press', w.stats.press, 'crash', w.stats.crashes, 'phone', w.stats.phones, 'rep', w.rep | 0, '| v', (sp / n).toFixed(1), 'halt%', ((100 * slow) / n) | 0, 'stuck%', ((100 * stuck) / n).toFixed(1), 'ovl', overlap, 'cnt', w.traffic.count(), `${((performance.now() - t0) / 1000).toFixed(1)}s`);
}
