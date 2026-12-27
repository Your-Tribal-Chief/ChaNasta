import {
  LEGACY_POWERS, BONUSES, BOSSES, BREAKS, CHASE_GRACE_TICKS, COMBO_TICKS, DUTY_TICKS, FAKE_MAX, FAKE_MIN, FAKE_STEP, LIMITS,
  MAX_COMBINED_MULT, OFFENSES, PENALTIES, POWERS, POWER_TICKS, TEA_FULL, TEA_GAIN, streakMult,
  type BonusId, type BreakId, type PenaltyId, type Power,
} from './rules.js';

/**
 * A ledger is the compact, ordered list of things that touched the score.
 * The game appends to it while playing; the server replays it through this
 * same engine and only accepts a result that reproduces the claimed score.
 *
 *  C legit case      [tick,'C',offenseMask,bossIndex|-1]
 *  X mixed case      [tick,'X',realMask,unsupportedCount]
 *  F fake case       [tick,'F',amount]
 *  P power-up        [tick,'P',powerIndex]
 *  K streak break    [tick,'K',breakIndex]
 *  H / E chase start / end [tick,'H',0] [tick,'E',0|1]
 *  B bonus, N penalty      [tick,'B',i] [tick,'N',i]
 */
export type LedgerEvent = [tick: number, kind: string, a: number, b?: number];

export interface ApplyResult { delta: number; base: number; mult: number; broke: boolean; shielded: boolean; tier: boolean }

export class ScoreEngine {
  t = 0;
  score = 0;
  streak = 0;
  maxStreak = 0;
  combo = 0;
  tea = 0;
  shield = false;
  chasing = false;
  grace = CHASE_GRACE_TICKS;
  until: Record<Power, number> = { rong: 0, dudh: 0, biscuit: 0, singara: 0, biryani: 0, lebu: 0, porota: 0, malai: 0, ada: 0, chini: 0, tong: 0, somucha: 0, freebis: 0 };
  /** length of the combo window in ticks */
  protected window = COMBO_TICKS;
  readonly ledger: LedgerEvent[] = [];
  cases = 0;
  fakes = 0;
  mixed = 0;
  charges = 0;
  chases = 0;
  chasesWon = 0;
  bosses = 0;
  powers = POWERS.map(() => 0);
  bonuses = BONUSES.map(() => 0);
  penalties = PENALTIES.map(() => 0);
  protected lastCase = -1e9;
  /** Called when the combo timer runs out (UI hook; not part of the scoring). */
  onExpire: ((shielded: boolean) => void) | null = null;

  /** Integrate timers up to `to`. Piecewise, so step size never changes the outcome. */
  advance(to: number) {
    while (this.t < to) {
      if (this.streak === 0) { this.t = to; return; }
      if (this.until.dudh > this.t) { this.t = Math.min(to, this.until.dudh); continue; }
      if (this.chasing && this.grace > 0) {
        const d = Math.min(to - this.t, this.grace);
        this.grace -= d;
        this.t += d;
        continue;
      }
      const d = Math.min(to - this.t, this.combo);
      this.combo -= d;
      this.t += d;
      if (this.combo <= 0) { const broke = this.breakStreak(); this.onExpire?.(!broke); }
    }
  }

  /** Returns true when the streak actually broke, false when a porota protected it. */
  protected breakStreak(): boolean {
    if (this.streak === 0) return false;
    if (this.shield) { this.shield = false; this.combo = this.window; return false; }
    this.streak = 0;
    this.combo = 0;
    return true;
  }

  powerMult(): number { return this.until.biryani > this.t ? 3 : this.until.rong > this.t ? 2 : 1; }
  combinedMult(streak = this.streak) { return Math.min(MAX_COMBINED_MULT, streakMult(streak) * this.powerMult()); }
  protected addTea(n: number) { this.tea = Math.min(TEA_FULL, this.tea + n); }

  apply(ev: LedgerEvent): ApplyResult {
    const [tick, kind, a, b = 0] = ev;
    if (!Number.isInteger(tick) || tick < this.t || tick > DUTY_TICKS) throw new Error('bad tick');
    if (!Number.isInteger(a) || !Number.isInteger(b)) throw new Error('bad args');
    if (this.ledger.length >= LIMITS.maxEvents) throw new Error('too many events');
    this.advance(tick);
    const r: ApplyResult = { delta: 0, base: 0, mult: 1, broke: false, shielded: false, tier: false };
    const doBreak = () => {
      if (!this.streak) return;
      if (this.breakStreak()) r.broke = true; else r.shielded = true;
    };
    const gap = () => {
      if (tick - this.lastCase < LIMITS.minCaseGapTicks) throw new Error('cases too close');
      this.lastCase = tick;
    };
    const fines = (mask: number) => {
      if (mask < 0 || mask >= 1 << OFFENSES.length) throw new Error('bad mask');
      let s = 0;
      for (let i = 0; i < OFFENSES.length; i++) if (mask & (1 << i)) s += OFFENSES[i].fine;
      return s;
    };
    const popcount = (m: number) => { let c = 0; for (; m; m &= m - 1) c++; return c; };

    switch (kind) {
      case 'C': {
        if (a <= 0) throw new Error('empty case');
        gap();
        r.base = fines(a);
        const before = streakMult(this.streak);
        this.streak++;
        this.maxStreak = Math.max(this.maxStreak, this.streak);
        this.combo = COMBO_TICKS;
        this.grace = CHASE_GRACE_TICKS;
        r.mult = this.combinedMult();
        r.tier = streakMult(this.streak) > before;
        r.delta = Math.round(r.base * r.mult);
        if (b >= 0) {
          if (!BOSSES[b] || ++this.bosses > LIMITS.maxBosses) throw new Error('bad boss');
          r.delta += BOSSES[b].reward;
        } else if (b !== -1) throw new Error('bad boss');
        this.cases++;
        this.charges += popcount(a);
        this.addTea(TEA_GAIN.case + TEA_GAIN.extraCharge * (popcount(a) - 1));
        break;
      }
      case 'X': {
        if (b < 1 || b > OFFENSES.length) throw new Error('bad mixed');
        gap();
        r.base = Math.round(fines(a) / 2);
        r.delta = r.base;
        this.mixed++;
        this.fakes++;
        doBreak();
        break;
      }
      case 'F': {
        if (a < FAKE_MIN || a > FAKE_MAX || a % FAKE_STEP) throw new Error('bad fake');
        gap();
        r.base = a;
        r.mult = this.combinedMult();
        r.delta = Math.round(a * r.mult);
        this.fakes++;
        break;
      }
      case 'P': {
        const p = POWERS[a];
        if (!p || a >= LEGACY_POWERS || this.tea < TEA_FULL) throw new Error('power without tea');
        this.tea = 0;
        this.powers[a]++;
        if (p === 'porota') this.shield = true;
        else this.until[p] = tick + POWER_TICKS[p];
        break;
      }
      case 'K': if (!BREAKS[a]) throw new Error('bad break'); doBreak(); break;
      case 'H':
        if (this.chasing) throw new Error('chase already running');
        if (++this.chases > LIMITS.maxChases) throw new Error('too many chases');
        this.chasing = true;
        break;
      case 'E':
        if (!this.chasing) throw new Error('no chase');
        this.chasing = false;
        if (a === 1) { this.chasesWon++; this.addTea(TEA_GAIN.chase); }
        break;
      case 'B': {
        const bo = BONUSES[a];
        if (!bo || ++this.bonuses[a] > bo.max) throw new Error('bad bonus');
        r.delta = bo.points;
        this.addTea(bo.tea);
        if (bo.id === 'ambulance') this.shield = true;
        break;
      }
      case 'N': {
        const pe = PENALTIES[a];
        if (!pe) throw new Error('bad penalty');
        this.penalties[a]++;
        r.delta = -Math.min(this.score, pe.points);
        if (pe.breaks) doBreak();
        break;
      }
      default: throw new Error('bad kind');
    }
    if (this.fakes > LIMITS.maxFakes) throw new Error('too many fakes');
    this.score += r.delta;
    this.ledger.push(b === 0 && kind !== 'C' ? [tick, kind, a] : [tick, kind, a, b]);
    return r;
  }

  canPower() { return this.tea >= TEA_FULL; }
  bonus(tick: number, id: BonusId) {
    const i = BONUSES.findIndex((x) => x.id === id);
    if (this.bonuses[i] >= BONUSES[i].max) return null;
    return this.apply([tick, 'B', i]);
  }
  penalty(tick: number, id: PenaltyId) { return this.apply([tick, 'N', PENALTIES.findIndex((x) => x.id === id)]); }
  breakFor(tick: number, id: BreakId) { return this.apply([tick, 'K', BREAKS.indexOf(id)]); }
  power(tick: number, p: Power) { return this.apply([tick, 'P', POWERS.indexOf(p)]); }
}

/** Re-run a ledger from scratch. Throws on anything the game itself could not have produced. */
export function replayLedger(events: LedgerEvent[], endTick = DUTY_TICKS): ScoreEngine {
  const e = new ScoreEngine();
  for (const ev of events) e.apply(ev);
  e.advance(endTick);
  return e;
}
