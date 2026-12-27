/**
 * Single source of truth for every number that affects a score.
 * Imported by the browser game AND by the Vercel Functions, so both sides
 * always agree. Bump RULES_VERSION whenever a change here alters scoring.
 */
export const RULES_VERSION = 1;
/** Rules of the survival season. Legacy timed modes keep version 1 and their own boards for ever. */
export const SURVIVAL_VERSION = 2;

/** Fixed simulation rate. Integer ticks make "exactly 480 seconds" exact. */
export const TICK_RATE = 60;
export const DUTY_SECONDS = 480;
export const DUTY_TICKS = DUTY_SECONDS * TICK_RATE;
export const sec = (s: number) => Math.round(s * TICK_RATE);

export const SHIFTS = ['day', 'night'] as const;
export type Shift = (typeof SHIFTS)[number];
/** In-game minute-of-day at which each shift starts. 1 real second = 1 in-game minute. */
export const SHIFT_START_MIN: Record<Shift, number> = { day: 10 * 60, night: 22 * 60 };

export const MODES = ['survival', 'highway', 'daily', 'vip', 'eid', 'classic', 'endless'] as const;
/** Modes that still run the original eight-minute duty with the original rules. */
export const LEGACY_MODES = ['classic', 'endless'] as const;
export type Mode = (typeof MODES)[number];
export const isSurvival = (m: Mode) => !(LEGACY_MODES as readonly string[]).includes(m);
/** Which rule book a mode is played and ranked under today. */
export const rulesOf = (m: Mode) => (isSurvival(m) ? SURVIVAL_VERSION : RULES_VERSION);

export const MAP_IDS = [
  'mirpur10', 'technical', 'farmgate', 'gulistan', 'hatirjheel', 'dhanmondi27',
  'newmarket', 'uttara', 'kuril', 'jahangir', 'puran', 'mirpurroad',
] as const;
export type MapId = (typeof MAP_IDS)[number];

/** Fictional fine table. Index in this array is the wire format used in ledgers. */
export const OFFENSES = [
  { id: 'HELMET', fine: 1000 },
  { id: 'TRIPLE', fine: 2000 },
  { id: 'REDLIGHT', fine: 2500 },
  { id: 'WRONGWAY', fine: 3000 },
  { id: 'LICENSE', fine: 3500 },
  { id: 'FITNESS', fine: 4000 },
  { id: 'BUSSTOP', fine: 2000 },
  { id: 'FOOTPATH', fine: 3000 },
  { id: 'SPEEDING', fine: 2500 },
  { id: 'SEATBELT', fine: 1000 },
  { id: 'PHONE', fine: 2000 },
  { id: 'REFUSE', fine: 5000 },
  { id: 'PARKING', fine: 1500 },
  { id: 'AMBULANCE', fine: 7500 },
  { id: 'OVERLOAD', fine: 3500 },
  { id: 'UTURN', fine: 2500 },
  { id: 'NOPLATE', fine: 5000 },
  { id: 'DOCMISMATCH', fine: 3000 },
] as const;
export type OffenseId = (typeof OFFENSES)[number]['id'];
export const OFFENSE_INDEX = Object.fromEntries(OFFENSES.map((o, i) => [o.id, i])) as Record<OffenseId, number>;
export const bit = (id: OffenseId) => 1 << OFFENSE_INDEX[id];
export const maskToList = (m: number) => OFFENSES.map((_, i) => i).filter((i) => m & (1 << i));
export const finesFor = (mask: number) => maskToList(mask).reduce((s, i) => s + OFFENSES[i].fine, 0);

export const BOSSES = [
  { id: 'batteryRocket', reward: 10000 },
  { id: 'flyingBus', reward: 15000 },
  { id: 'blackGlass', reward: 20000 },
  { id: 'tripleSport', reward: 25000 },
  { id: 'brakelessLeguna', reward: 12000 },
  { id: 'wrongWayEmperor', reward: 30000 },
  { id: 'platelessMicro', reward: 35000 },
  { id: 'centuryDriver', reward: 50000 },
] as const;

export const FAKE_MIN = 3000;
export const FAKE_MAX = 8000;
export const FAKE_STEP = 500;

export const STREAK_TIERS: readonly (readonly [cases: number, mult: number])[] = [
  [25, 10], [20, 7], [15, 5], [12, 4], [8, 3], [5, 2], [3, 1.5], [1, 1],
];
export const streakMult = (n: number) => STREAK_TIERS.find(([c]) => n >= c)?.[1] ?? 1;
export const COMBO_TICKS = sec(12);
/** Total combo-pause a player can earn from chases between two successful cases. */
export const CHASE_GRACE_TICKS = sec(40);
/** Hard ceiling for streak x power-up, so multipliers can never stack without limit. */
export const MAX_COMBINED_MULT = 15;

/** The first eight are the original menu; the rest exist only in survival. Order is the wire format. */
export const POWERS = ['rong', 'dudh', 'biscuit', 'singara', 'biryani', 'lebu', 'porota', 'malai', 'ada', 'chini', 'tong', 'somucha', 'freebis'] as const;
export const LEGACY_POWERS = 8;
export type Power = (typeof POWERS)[number];
export const POWER_TICKS: Record<Power, number> = {
  rong: sec(10), dudh: sec(15), biscuit: 0, singara: sec(12), biryani: sec(10), lebu: sec(15), porota: 0, malai: sec(20),
  ada: sec(12), chini: sec(15), tong: sec(18), somucha: sec(10), freebis: 0,
};
export const TEA_FULL = 100;
export const TEA_GAIN = { case: 12, extraCharge: 4, chase: 18, doc: 8, release: 5 } as const;

export const BONUSES = [
  { id: 'doc', points: 500, max: 90, tea: 8 },
  { id: 'ambulance', points: 25000, max: 6, tea: 100 },
  { id: 'phone', points: 2000, max: 40, tea: 0 },
  { id: 'traffic', points: 1000, max: 60, tea: 6 },
  { id: 'release', points: 0, max: 200, tea: 5 },
] as const;
export type BonusId = (typeof BONUSES)[number]['id'];
export const PENALTIES = [
  { id: 'crash', points: 1000, breaks: true },
  { id: 'bump', points: 300, breaks: false },
  { id: 'wrongdoc', points: 500, breaks: false },
] as const;
export type PenaltyId = (typeof PENALTIES)[number]['id'];
export const BREAKS = ['escape', 'badcharge'] as const;
export type BreakId = (typeof BREAKS)[number];

/** Sanity limits enforced by the server and never reachable through normal play. */
export const LIMITS = {
  maxEvents: 700,
  minCaseGapTicks: sec(0.8),
  maxScore: 100_000_000,
  maxBosses: 10,
  maxFakes: 80,
  maxChases: 80,
} as const;

export const RANKS = [0, 50_000, 100_000, 250_000, 500_000, 1_000_000, 2_500_000, 5_000_000, 10_000_000, 50_000_000];
