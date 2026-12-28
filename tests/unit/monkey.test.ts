import { describe, expect, it } from 'vitest';
import { MAP_IDS, MODES, POWERS, SHIFTS, isSurvival } from '../../shared/rules';
import { replayLedger } from '../../shared/scoring';
import { replaySurvival } from '../../shared/survival';
import { Rng } from '../../src/core/math';
import type { Command } from '../../src/game/types';
import { World } from '../../src/game/World';

/** A toddler at the controls: every command in any order, on every map, in every mode, day and night. The rules must hold anyway. */
describe('random input', () => {
  for (const [mi, mode] of MODES.entries()) it(`${mode}: no crash, no lost or doubled money, one ending, one dialog, nobody stuck in a wall`, () => {
    for (const [i, map] of MAP_IDS.entries()) {
      const w = new World({ mode, map, shift: SHIFTS[(i + mi) % 2], seed: 9_000 + i * 7 + mi }), r = new Rng(i * 31 + mi), s = w.sv, o = w.officer, where = `${mode} ${map}`; let over = 0, hold = 0, sx = o.x, sz = o.z, moved = 0, pushes = 0; w.on('over', () => over++);
      const any = (): Command => r.pick<Command>([{ k: 'stop' }, { k: 'docs' }, { k: 'whistle' }, { k: 'siren' }, { k: 'gate' }, { k: 'release' }, { k: 'cancel' }, { k: 'case', charges: r.int(0, 1023) }, { k: 'docpick', i: r.int(0, 5) }, { k: 'phone', i: r.int(0, 2) as 0 }, { k: 'power', p: r.pick(POWERS) }, { k: 'mount' }, ...(s ? ([{ k: 'haggle' }, { k: 'baton' }, { k: 'pursue' }, { k: 'choose', i: r.int(0, 3) }, { k: 'dirty', how: 'bribe' }, { k: 'dirty', how: 'fake', size: r.int(0, 2) as 0 }] as Command[]) : [])]);
      for (let t = 0; t < 75 * 60 && !w.over; t++) {
        if (t % 9 === 0 && r.chance(0.5)) w.send(any()); if ((hold -= 1) <= 0) { hold = r.int(20, 120); const a = r.range(-3.1, 3.1); Object.assign(w.input, { mx: Math.sin(a), mz: Math.cos(a), run: r.chance(0.5), throttle: r.range(-0.2, 1), steer: r.range(-1, 1), brake: r.chance(0.15) }); }
        w.step(); if (t % 30) continue; expect(Number.isFinite(o.x + o.z + w.bike.x + w.engine.score), `${where} ${t}`).toBe(true); if (s) { expect(Number(!!s.prompt) + Number(!!w.cases.docs) + Number(!!w.cases.phone), where).toBeLessThanOrEqual(1); if (!s.risky) expect(s.witnesses.evidence, where).toBe(0); expect(s.engine.bank, where).toBeGreaterThanOrEqual(0); }
        moved += Math.hypot(o.x - sx, o.z - sz); sx = o.x; sz = o.z; pushes++;
      }
      expect(moved / pushes, `${where} hardly moves`).toBeGreaterThan(0.1); if (!w.over) w.finish(s ? 'suspended' : 'duty'); w.finish(s ? 'crowd_capture' : 'caught'); const end = w.engine.score; for (let k = 0; k < 30; k++) { w.send(any()); w.step(); } expect([over, w.engine.score], where).toEqual([1, end]);
      expect(isSurvival(mode) ? replaySurvival([...w.engine.ledger]).score : replayLedger([...w.engine.ledger]).score, where).toBe(end);
    }
  }, 60_000);
});
