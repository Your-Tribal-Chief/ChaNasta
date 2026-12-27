import { describe, expect, it } from 'vitest';
import { BOSSES, COMBO_TICKS, LIMITS, MAX_COMBINED_MULT, OFFENSES, bit, finesFor, sec, streakMult } from '../../shared/rules';
import { ScoreEngine, replayLedger } from '../../shared/scoring';
import { Rng } from '../../src/core/math';

const H = bit('HELMET'), gap = sec(5);
const cases = (e: ScoreEngine, n: number, at = e.t) => { for (let i = 0; i < n; i++) e.apply([(at += gap), 'C', H, -1]); return at; };
describe('scoring', () => {
  it('uses the published fine table', () => { expect(OFFENSES.map((o) => o.fine).slice(0, 17)).toEqual([1000, 2000, 2500, 3000, 3500, 4000, 2000, 3000, 2500, 1000, 2000, 5000, 1500, 7500, 3500, 2500, 5000]); expect(finesFor(bit('HELMET') | bit('TRIPLE') | bit('REFUSE'))).toBe(8000); });
  it('follows the streak ladder', () => expect([1, 2, 3, 5, 8, 12, 15, 20, 25, 40].map(streakMult)).toEqual([1, 1, 1.5, 2, 3, 4, 5, 7, 10, 10]));
  it('applies the multiplier of the streak reached', () => { const e = new ScoreEngine(); cases(e, 3); expect(e.score).toBe(1000 + 1000 + 1500); expect(e.maxStreak).toBe(3); });
  it('drops the streak after 12 idle seconds', () => { const e = new ScoreEngine(); const t = cases(e, 3); e.advance(t + COMBO_TICKS - 1); expect(e.streak).toBe(3); e.advance(t + COMBO_TICKS); expect(e.streak).toBe(0); });
  it('milk tea freezes the combo, porota absorbs one break', () => {
    const e = new ScoreEngine(); let t = cases(e, 3); e.tea = 100; e.apply([t, 'P', 1]); e.advance(t + sec(15) + COMBO_TICKS - 1); expect(e.streak).toBe(3); e.advance(e.t + 1); expect(e.streak).toBe(0);
    t = cases(e, 2); e.tea = 100; e.apply([t, 'P', 6]); expect(e.apply([t + 1, 'K', 0]).shielded).toBe(true); expect(e.streak).toBe(2); expect(e.apply([t + 2, 'K', 0]).broke).toBe(true);
  });
  it('biryani and red tea never stack past the cap', () => { const e = new ScoreEngine(); let t = cases(e, 25); e.tea = 100; e.apply([t, 'P', 0]); e.tea = 100; e.apply([t, 'P', 4]); expect(e.combinedMult()).toBe(MAX_COMBINED_MULT); const b = e.score; e.apply([(t += sec(1)), 'C', H, -1]); expect(e.score - b).toBe(1000 * MAX_COMBINED_MULT); });
  it('chases pause the combo only within one bounded budget', () => {
    const e = new ScoreEngine(); let t = cases(e, 2); for (let i = 0; i < 12; i++) { e.apply([(t += 60), 'H', 0]); e.apply([(t += sec(9)), 'E', 0]); } expect(e.streak).toBe(0);
    const f = new ScoreEngine(); t = cases(f, 2); f.apply([t, 'H', 0]); f.advance(t + sec(39)); expect(f.streak).toBe(2);
  });
  it('pays boss rewards flat', () => { const e = new ScoreEngine(); e.apply([gap, 'C', bit('WRONGWAY'), 5]); expect(e.score).toBe(3000 + BOSSES[5].reward); });
  it('an unsupported charge halves the case and breaks the streak', () => { const e = new ScoreEngine(); const t = cases(e, 4), b = e.score; e.apply([t + gap, 'X', bit('TRIPLE'), 1]); expect(e.score - b).toBe(1000); expect(e.streak).toBe(0); expect(e.fakes).toBe(1); });
  it('penalties never push the score below zero', () => { const e = new ScoreEngine(); e.apply([1, 'N', 0]); expect(e.score).toBe(0); });
  it('replays identically whatever the step size', () => {
    const rng = new Rng(5);
    for (let k = 0; k < 150; k++) {
      const e = new ScoreEngine(); let t = 0, ch = false;
      for (let i = 0; i < 60 && t < 27000; i++) { const to = t + rng.int(50, 900); while (t < to) { t = Math.min(to, t + rng.int(1, 40)); e.advance(t); } const r = rng.next(); try { if (r < 0.5) e.apply([t, 'C', rng.int(1, 200000), rng.chance(0.05) ? rng.int(0, 7) : -1]); else if (r < 0.6) e.apply([t, 'F', rng.int(6, 16) * 500]); else if (r < 0.7) { e.apply([t, ch ? 'E' : 'H', 0]); ch = !ch; } else if (r < 0.8) e.apply([t, 'B', rng.int(0, 4)]); else if (r < 0.9 && e.canPower()) e.apply([t, 'P', rng.int(0, 7)]); else e.apply([t, 'N', rng.int(0, 2)]); } catch { /* illegal at this moment; the engine refused it */ } }
      const L = [...e.ledger], again = replayLedger(L); e.advance(28800); expect(again.score).toBe(e.score); expect(again.maxStreak).toBe(e.maxStreak); expect(again.streak).toBe(e.streak);
    }
  });
  it('rejects ledgers the game could not produce', () => {
    const bad: [string, () => unknown][] = [['time travel', () => replayLedger([[500, 'C', H, -1], [400, 'C', H, -1]])], ['after the bell', () => replayLedger([[28801, 'C', H, -1]])], ['machine-gun cases', () => replayLedger([[100, 'C', H, -1], [101, 'C', H, -1]])], ['power without tea', () => replayLedger([[100, 'P', 4]])], ['odd fake amount', () => replayLedger([[100, 'F', 8500]])], ['fractional tick', () => replayLedger([[10.5, 'C', H, -1]])], ['unknown boss', () => replayLedger([[100, 'C', H, 8]])], ['endless ambulances', () => replayLedger(Array.from({ length: 7 }, (_, i) => [i + 1, 'B', 1] as [number, string, number]))], ['too long', () => replayLedger(Array.from({ length: LIMITS.maxEvents + 1 }, (_, i) => [i, 'N', 1] as [number, string, number]))]];
    for (const [n, f] of bad) expect(f, n).toThrow();
  });
});
