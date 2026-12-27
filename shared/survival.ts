import {
  BONUSES, BOSSES, BREAKS, CHASE_GRACE_TICKS, MAX_COMBINED_MULT, OFFENSES, POWERS, POWER_TICKS, TEA_FULL, TICK_RATE, sec, streakMult,
} from './rules.js';
import { ScoreEngine, type ApplyResult, type LedgerEvent } from './scoring.js';

/**
 * Rules of the survival season (scoring version 2).
 *
 * Money lands in exactly one place. The base amount of an action goes to one wallet: the treasury (`gov`)
 * for honest work, Mama's bank (`bank`) for satirical corruption. Whatever multipliers add on top goes to
 * `extra`, once. Penalties come out of `bank`, then `extra`, then `gov`. The run score is gov + bank + extra.
 */
export const CRIMES = [
  { id: 'phone', arrest: 5_000, bribe: 8_000 },
  { id: 'pocket', arrest: 4_000, bribe: 7_000 },
  { id: 'bag', arrest: 10_000, bribe: 18_000 },
  { id: 'moto', arrest: 15_000, bribe: 25_000 },
  { id: 'car', arrest: 20_000, bribe: 35_000 },
  { id: 'extort', arrest: 25_000, bribe: 40_000 },
  { id: 'don', arrest: 50_000, bribe: 100_000 },
  { id: 'bikethief', arrest: 12_000, bribe: 20_000 },
] as const;
export type CrimeId = (typeof CRIMES)[number]['id'];
export const crimeIndex = (id: CrimeId) => CRIMES.findIndex((c) => c.id === id);

/** Fabricated cases: [lowest, highest] for small, medium, large and VIP-sized. */
export const FAKES = [[3_000, 6_000], [6_000, 12_000], [12_000, 25_000], [25_000, 40_000]] as const;
/** Who is paying: a guilty driver, an innocent one, a VIP's assistant. */
export const BRIBES = [[1_500, 14_000], [1_000, 9_000], [10_000, 30_000]] as const;
export const VIPS = [
  { id: 'enforce', gov: 30_000, bank: 0 },
  { id: 'ignore', gov: 0, bank: 20_000 },
  { id: 'sleep', gov: 0, bank: 50_000 },
  { id: 'fakevip', gov: 15_000, bank: 0 },
] as const;
/** Flat extras. `every` is the shortest believable average gap between two of them, in seconds. */
export const EXTRAS = [
  { id: 'doc', points: 1_500, wallet: 'gov', tea: 14, every: 3 },
  { id: 'ambulance', points: 25_000, wallet: 'gov', tea: 100, every: 25 },
  { id: 'phone', points: 2_000, wallet: 'gov', tea: 0, every: 6 },
  { id: 'traffic', points: 2_500, wallet: 'gov', tea: 12, every: 8 },
  { id: 'release', points: 300, wallet: 'gov', tea: 8, every: 1.5 },
  { id: 'cow', points: 3_000, wallet: 'gov', tea: 10, every: 20 },
  { id: 'busduo', points: 15_000, wallet: 'gov', tea: 30, every: 30 },
  { id: 'inspection', points: 8_000, wallet: 'gov', tea: 20, every: 40 },
  { id: 'runaway', points: 12_000, wallet: 'gov', tea: 30, every: 25 },
  { id: 'bikeback', points: 5_000, wallet: 'gov', tea: 20, every: 30 },
  { id: 'returned', points: 2_000, wallet: 'gov', tea: 6, every: 4 },
  { id: 'jackpot', points: 2_500, wallet: 'gov', tea: 6, every: 2 },
  { id: 'crowdescape', points: 4_000, wallet: 'gov', tea: 10, every: 15 },
  { id: 'bluff', points: 4_000, wallet: 'gov', tea: 8, every: 12 },
  { id: 'clean', points: 1_000, wallet: 'gov', tea: 6, every: 5 },
  { id: 'shift', points: 5_000, wallet: 'gov', tea: 10, every: 55 },
] as const;
export type ExtraId = (typeof EXTRAS)[number]['id'];
export const FEES = [
  { id: 'crash', points: 1_000, breaks: true },
  { id: 'bump', points: 300, breaks: false },
  { id: 'wrongdoc', points: 500, breaks: false },
  { id: 'teabill', points: 2_000, breaks: false },
  { id: 'wrongvip', points: 5_000, breaks: true },
  { id: 'wrongcar', points: 1_000, breaks: false },
  { id: 'repair', points: 1_500, breaks: false },
] as const;
export type FeeId = (typeof FEES)[number]['id'];
/** Timed specials: ×3 happy hour, and rain that makes honest work pay half as much again. */
export const SPECIALS = [{ id: 'happy', ticks: sec(8), every: sec(35) }, { id: 'rain', ticks: sec(40), every: sec(60) }] as const;
export const MISCONDUCT = 1_500;
export const OUTCOMES = ['caught_journalist', 'caught_vlogger', 'caught_creator', 'caught_civilian', 'caught_drone', 'caught_undercover', 'crowd_capture', 'suspended'] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const SV_WINDOW = sec(15);
export const RISK_WINDOW = sec(18);
export const MONEY_GAP = sec(0.35);
export const SV_LIMITS = { maxEvents: 12_000, maxTicks: 5 * 3600 * TICK_RATE, maxScore: 99_000_000, burst: 4, powerCd: sec(8) } as const;
/** Risky money grows a little with every dirty deal, honest money a lot with every clean one. */
export const riskMult = (n: number) => Math.min(1.5, 1 + 0.1 * Math.max(0, n - 1));
export const arrestMult = (n: number) => Math.min(1.6, 1 + 0.12 * Math.max(0, n - 1));
export const RISK_CAP = 4.5;

const bad = (m: string): never => { throw new Error(m); };
const within = (v: number, [lo, hi]: readonly [number, number]) => v >= lo && v <= hi && v % 500 === 0;

/**
 *  C legit case  [t,'C',mask,boss|-1]      F fake case     [t,'F',amount,size]
 *  X overcharge  [t,'X',mask,extraMask]    R bribe         [t,'R',amount,payer]
 *  A arrest      [t,'A',crime]             L criminal sold [t,'L',amount,crime]
 *  V vip         [t,'V',choice]            M misconduct    [t,'M',0]
 *  S stolen      [t,'S',amount]            Q recovered     [t,'Q',0]
 *  W special     [t,'W',i]                 B extra, N fee, P power, K break, H/E chase: as in version 1
 *  Z ending      [t,'Z',outcome]           always last
 */
export class SurvivalEngine extends ScoreEngine {
  gov = 0; bank = 0; extra = 0;
  arrests = 0; released = 0; bribes = 0; vip = [0, 0, 0, 0]; misconduct = 0; taken = 0;
  extras = EXTRAS.map(() => 0); fees = FEES.map(() => 0);
  risk = 0; riskT = 0; maxRisk = 0;
  arrestStreak = 0; cleanStreak = 0; helpStreak = 0; maxMult = 1;
  special: [number, number] = [0, 0];
  outcome: Outcome | null = null;
  private lastMoney = -1e9; private lastSpecial = [-1e9, -1e9]; private lastPower = -1e9; private lastVip = -1e9; private lastArrest = -1e9; private lastBoss = -1e9; private lastHit = -1e9;
  protected override window = SV_WINDOW;

  override advance(to: number) { const d = to - this.t; super.advance(to); if (d > 0 && this.risk > 0 && (this.riskT -= d) <= 0) { this.risk = 0; this.riskT = 0; } }
  private boost() { return (this.special[0] > this.t ? 3 : 1) * (this.until.chini > this.t ? 1.25 : 1); }
  override powerMult() { return super.powerMult() * this.boost(); }
  /** What the next honest case would be multiplied by. */
  override combinedMult(streak = this.streak) { return Math.min(MAX_COMBINED_MULT, streakMult(streak) * this.powerMult() * (this.special[1] > this.t ? 1.5 : 1)); }
  riskyMult(n = this.risk) { return Math.min(RISK_CAP, riskMult(n) * this.powerMult()); }
  /** Mixed cases do not count towards the plausibility limit; they pay like the two things they are. */
  private pay(r: ApplyResult, base: number, mult: number, to: 'gov' | 'bank') { const d = Math.round((base * mult) / 10) * 10; r.base = base; r.mult = mult; r.delta += d; this[to] += base; this.extra += d - base; this.score += d; this.maxMult = Math.max(this.maxMult, mult); }
  private charge(r: ApplyResult, n: number) { let left = Math.min(n, this.score); r.delta = -left; this.score -= left; for (const k of ['bank', 'extra', 'gov'] as const) { const x = Math.min(this[k], left); this[k] -= x; left -= x; } }
  private dirty() { this.streak = 0; this.combo = 0; this.risk++; this.riskT = RISK_WINDOW; this.maxRisk = Math.max(this.maxRisk, this.risk); }
  private clean(r: ApplyResult) { const before = streakMult(this.streak); this.streak++; this.maxStreak = Math.max(this.maxStreak, this.streak); this.combo = SV_WINDOW; this.grace = CHASE_GRACE_TICKS; r.tier = streakMult(this.streak) > before; }

  override apply(ev: LedgerEvent): ApplyResult {
    const [tick, kind, a, b = 0] = ev;
    if (!Number.isInteger(tick) || tick < this.t || tick > SV_LIMITS.maxTicks || !Number.isInteger(a) || !Number.isInteger(b)) bad('bad event');
    if (this.outcome || this.ledger.length >= SV_LIMITS.maxEvents) bad('closed');
    this.advance(tick);
    const r: ApplyResult = { delta: 0, base: 0, mult: 1, broke: false, shielded: false, tier: false };
    const doBreak = () => { if (!this.streak) return; if (this.breakStreak()) r.broke = true; else r.shielded = true; };
    const fines = (m: number) => { if (m < 0 || m >= 1 << OFFENSES.length) bad('bad mask'); let s = 0, n = 0; OFFENSES.forEach((o, i) => { if (m & (1 << i)) { s += o.fine; n++; } }); return [s, n] as const; };
    const money = () => { if (tick - this.lastMoney < MONEY_GAP) bad('too close'); this.lastMoney = tick; };
    const spaced = (last: number, gap: number) => { if (tick - last < gap) bad('too often'); return tick; };
    switch (kind) {
      case 'C': {
        const [f, n] = fines(a); if (!n) bad('empty case'); money();
        this.clean(r); this.pay(r, f, this.combinedMult(), 'gov');
        if (b >= 0) { const bo = BOSSES[b] ?? bad('bad boss'); this.lastBoss = spaced(this.lastBoss, sec(9)); this.bosses++; r.delta += bo.reward; this.gov += bo.reward; this.score += bo.reward; } else if (b !== -1) bad('bad boss');
        this.cases++; this.charges += n; this.addTea(18 + 5 * (n - 1)); break;
      }
      case 'X': {
        const [f] = fines(a), [g, n] = fines(b); if (!n || a & b || n > 3) bad('bad overcharge'); money();
        this.dirty(); this.pay(r, g, this.riskyMult(), 'bank'); this.gov += f; this.score += f; r.delta += f; this.mixed++; this.fakes++; this.addTea(12); break;
      }
      case 'F': { if (!FAKES[b] || !within(a, FAKES[b])) bad('bad fake'); money(); this.dirty(); this.pay(r, a, this.riskyMult(), 'bank'); this.fakes++; this.addTea(12); break; }
      case 'R': { if (!BRIBES[b] || !within(a, BRIBES[b])) bad('bad bribe'); money(); this.dirty(); this.pay(r, a, this.riskyMult(), 'bank'); this.bribes++; this.addTea(14); break; }
      case 'A': { const c = CRIMES[a] ?? bad('bad crime'); money(); this.lastArrest = spaced(this.lastArrest, sec(2)); this.clean(r); this.arrestStreak++; this.pay(r, c.arrest, Math.min(MAX_COMBINED_MULT, arrestMult(this.arrestStreak) * this.powerMult() * (this.special[1] > tick ? 1.5 : 1)), 'gov'); this.arrests++; this.addTea(35); break; }
      case 'L': { const c = CRIMES[b] ?? bad('bad crime'); if (a < c.bribe / 2 || a > c.bribe || a % 500) bad('bad release'); money(); this.lastArrest = spaced(this.lastArrest, sec(2)); this.dirty(); this.arrestStreak = 0; this.pay(r, a, this.riskyMult(), 'bank'); this.released++; this.addTea(16); break; }
      case 'V': { const v = VIPS[a] ?? bad('bad vip'); money(); this.lastVip = spaced(this.lastVip, sec(6)); this.vip[a]++; if (v.gov) { this.clean(r); this.pay(r, v.gov, 1, 'gov'); } else { this.dirty(); this.pay(r, v.bank, 1, 'bank'); } this.addTea(20); break; }
      case 'M': { if (a) bad('bad misconduct'); money(); this.lastHit = spaced(this.lastHit, sec(4)); this.dirty(); this.pay(r, MISCONDUCT, 1, 'bank'); this.misconduct++; break; }
      case 'S': { if (a <= 0 || a > Math.min(this.bank, 20_000) || this.taken) bad('bad theft'); this.taken = a; this.bank -= a; this.score -= a; r.delta = -a; break; }
      case 'Q': { if (!this.taken) bad('nothing taken'); this.bank += this.taken; this.score += this.taken; r.delta = this.taken; this.taken = 0; break; }
      case 'W': { const s = SPECIALS[a] ?? bad('bad special'); this.lastSpecial[a] = spaced(this.lastSpecial[a], s.every); this.special[a as 0 | 1] = tick + s.ticks; break; }
      case 'P': {
        const p = POWERS[a]; if (!p || this.tea < TEA_FULL) bad('power without tea'); this.lastPower = spaced(this.lastPower, SV_LIMITS.powerCd);
        this.tea = 0; this.powers[a]++; if (p === 'porota' || p === 'freebis') this.shield = true; else this.until[p] = tick + POWER_TICKS[p]; break;
      }
      case 'B': {
        const e = EXTRAS[a] ?? bad('bad extra'), n = ++this.extras[a]; if (n > SV_LIMITS.burst + tick / sec(e.every)) bad('too many extras'); if (a < BONUSES.length) this.bonuses[a]++;
        this.pay(r, e.points, 1, e.wallet); this.addTea(e.tea);
        if (e.id === 'ambulance' || e.id === 'runaway') { this.helpStreak++; if (e.id === 'ambulance') this.shield = true; const x = Math.min(10_000, 2_500 * (this.helpStreak - 1)); this.extra += x; this.score += x; r.delta += x; this.clean(r); }
        break;
      }
      case 'N': { const f = FEES[a] ?? bad('bad fee'); this.fees[a]++; if (a < 3) this.penalties[a]++; this.charge(r, f.points); if (f.id === 'teabill') { if (this.fees[a] > 2 + tick / sec(40)) bad('too much tea'); this.tea = TEA_FULL; } if (f.breaks) doBreak(); if (a === 0) this.cleanStreak = 0; break; }
      case 'K': { if (!BREAKS[a]) bad('bad break'); doBreak(); this.arrestStreak = 0; this.cleanStreak = 0; break; }
      case 'H': { if (this.chasing) bad('chase already running'); this.chases++; if (this.chases > SV_LIMITS.burst + tick / sec(4)) bad('too many chases'); this.chasing = true; break; }
      case 'E': { if (!this.chasing) bad('no chase'); this.chasing = false; if (a === 1) { this.chasesWon++; this.cleanStreak++; this.addTea(22); const x = Math.min(3_000, 500 * (this.cleanStreak - 1)); this.extra += x; this.score += x; r.delta = x; } else this.cleanStreak = 0; break; }
      case 'Z': { this.outcome = OUTCOMES[a] ?? bad('bad ending'); break; }
      default: bad('bad kind');
    }
    if (this.score > SV_LIMITS.maxScore) bad('too rich');
    this.ledger.push(b === 0 && kind !== 'C' ? [tick, kind, a] : [tick, kind, a, b]);
    return r;
  }
  override bonus(tick: number, id: string) { const i = EXTRAS.findIndex((x) => x.id === id); if (i < 0 || this.extras[i] + 1 > SV_LIMITS.burst + tick / sec(EXTRAS[i].every)) return null; return this.apply([tick, 'B', i]); }
  override penalty(tick: number, id: string) { return this.apply([tick, 'N', FEES.findIndex((x) => x.id === id)]); }
  /** True when a special could start now without breaking its own rules. */
  canSpecial(i: 0 | 1, tick = this.t) { return tick - this.lastSpecial[i] >= SPECIALS[i].every; }
  powerReady() { return this.tea >= TEA_FULL && this.t - this.lastPower >= SV_LIMITS.powerCd; }
  override canPower() { return this.powerReady(); }
  moneyReady(tick: number) { return tick - this.lastMoney >= MONEY_GAP; }
  crimeReady(tick: number) { return this.moneyReady(tick) && tick - this.lastArrest >= sec(2); }
  hitReady(tick: number) { return tick - this.lastHit >= sec(4); }
  vipReady(tick: number) { return tick - this.lastVip >= sec(6); }
  bossReady(tick: number) { return tick - this.lastBoss >= sec(9); }
  /** The one streak worth showing right now. */
  get headline(): { k: 'honest' | 'risk' | 'arrest' | 'clean' | 'help'; n: number; mult: number; left: number } {
    if (this.risk > 0 && this.streak < 2) return { k: 'risk', n: this.risk, mult: this.riskyMult(), left: this.riskT / RISK_WINDOW };
    if (this.arrestStreak > 1 && this.streak < 5) return { k: 'arrest', n: this.arrestStreak, mult: this.combinedMult(), left: this.combo / SV_WINDOW };
    return { k: 'honest', n: this.streak, mult: this.combinedMult(), left: this.combo / SV_WINDOW };
  }
}

/** Re-run a survival ledger. Throws on anything the game itself could not have produced. */
export function replaySurvival(events: LedgerEvent[]): SurvivalEngine { const e = new SurvivalEngine(); for (const ev of events) e.apply(ev); return e; }
