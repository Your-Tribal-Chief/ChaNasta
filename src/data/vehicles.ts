import type { OffenseId } from '../../shared/rules';

export const VTYPES = [
  'auto', 'rickshaw', 'cng', 'bus', 'coach', 'minibus', 'leguna', 'sedan', 'suv', 'micro',
  'moto', 'delivery', 'pickup', 'truck', 'van', 'ambulance', 'news', 'tea', 'fruit',
  'boss0', 'boss1', 'boss2', 'boss3', 'boss4', 'boss5', 'boss6', 'boss7',
] as const;
export type VType = (typeof VTYPES)[number];

export interface VSpec {
  /** length, width, height in metres */
  l: number; w: number; h: number;
  /** cruising speed and top speed when fleeing, m/s */
  v: number; top: number;
  acc: number;
  bike?: boolean;
  /** persistent offences this type can carry, with base probability */
  off: Partial<Record<OffenseId, number>>;
  docs: boolean;
  dialogue: 'moto' | 'bus' | 'cng' | 'car' | 'auto' | 'truck' | 'rickshaw' | 'leguna';
}
const docs = { LICENSE: 0.12, FITNESS: 0.14, DOCMISMATCH: 0.05 } as const;
export const SPECS: Record<VType, VSpec> = {
  auto: { l: 2.9, w: 1.25, h: 1.9, v: 6.5, top: 11, acc: 2, off: { LICENSE: 0.25, OVERLOAD: 0.18 }, docs: true, dialogue: 'auto' },
  rickshaw: { l: 2.5, w: 1.1, h: 1.9, v: 3.6, top: 6, acc: 1.4, off: { OVERLOAD: 0.1 }, docs: false, dialogue: 'rickshaw' },
  cng: { l: 2.7, w: 1.35, h: 1.8, v: 8.5, top: 14, acc: 2.6, off: { ...docs, NOPLATE: 0.05 }, docs: true, dialogue: 'cng' },
  bus: { l: 9, w: 2.5, h: 3.1, v: 8.5, top: 14, acc: 2, off: { FITNESS: 0.3, LICENSE: 0.15, OVERLOAD: 0.25 }, docs: true, dialogue: 'bus' },
  coach: { l: 10.8, w: 2.55, h: 3.4, v: 9.5, top: 15.5, acc: 2, off: { ...docs, PHONE: 0.08 }, docs: true, dialogue: 'bus' },
  minibus: { l: 6.4, w: 2.15, h: 2.7, v: 8.5, top: 14, acc: 2.3, off: { ...docs, OVERLOAD: 0.2 }, docs: true, dialogue: 'bus' },
  leguna: { l: 4.2, w: 1.65, h: 2.1, v: 8.5, top: 14, acc: 2.6, off: { ...docs, OVERLOAD: 0.35 }, docs: true, dialogue: 'leguna' },
  sedan: { l: 4.3, w: 1.75, h: 1.5, v: 10, top: 17, acc: 3.2, off: { ...docs, SEATBELT: 0.2, PHONE: 0.14, NOPLATE: 0.04 }, docs: true, dialogue: 'car' },
  suv: { l: 4.7, w: 1.95, h: 1.85, v: 11, top: 18, acc: 3.4, off: { ...docs, SEATBELT: 0.2, PHONE: 0.18, NOPLATE: 0.06 }, docs: true, dialogue: 'car' },
  micro: { l: 4.8, w: 1.85, h: 2.05, v: 9.5, top: 16, acc: 2.8, off: { ...docs, SEATBELT: 0.15, OVERLOAD: 0.12 }, docs: true, dialogue: 'car' },
  moto: { l: 2, w: 0.75, h: 1.6, v: 10.5, top: 17.5, acc: 4, bike: true, off: { HELMET: 0.3, TRIPLE: 0.16, LICENSE: 0.12, NOPLATE: 0.06 }, docs: true, dialogue: 'moto' },
  delivery: { l: 2.1, w: 0.8, h: 1.7, v: 11, top: 17, acc: 4, bike: true, off: { HELMET: 0.2, PHONE: 0.25, LICENSE: 0.1 }, docs: true, dialogue: 'moto' },
  pickup: { l: 4.6, w: 1.75, h: 1.9, v: 9, top: 15, acc: 2.6, off: { ...docs, OVERLOAD: 0.3 }, docs: true, dialogue: 'truck' },
  truck: { l: 7.6, w: 2.4, h: 2.9, v: 8, top: 13, acc: 1.7, off: { ...docs, OVERLOAD: 0.35 }, docs: true, dialogue: 'truck' },
  van: { l: 5.6, w: 2.05, h: 2.7, v: 8.8, top: 14.5, acc: 2.2, off: { ...docs, PHONE: 0.1 }, docs: true, dialogue: 'truck' },
  ambulance: { l: 5, w: 1.95, h: 2.4, v: 13, top: 15, acc: 3.4, off: {}, docs: false, dialogue: 'car' },
  news: { l: 5, w: 1.95, h: 2.5, v: 9.5, top: 14, acc: 3, off: {}, docs: false, dialogue: 'car' },
  tea: { l: 4, w: 1.65, h: 2.2, v: 7.5, top: 12, acc: 2.4, off: { LICENSE: 0.1, FITNESS: 0.12 }, docs: true, dialogue: 'truck' },
  fruit: { l: 2.3, w: 1.15, h: 1.7, v: 1.6, top: 3, acc: 1, off: {}, docs: false, dialogue: 'rickshaw' },
  boss0: { l: 3.3, w: 1.35, h: 2.1, v: 13, top: 17, acc: 5, off: {}, docs: true, dialogue: 'auto' },
  boss1: { l: 9.2, w: 2.6, h: 3.3, v: 12, top: 15.5, acc: 3.4, off: {}, docs: true, dialogue: 'bus' },
  boss2: { l: 5, w: 2, h: 1.9, v: 13, top: 18, acc: 4.4, off: {}, docs: true, dialogue: 'car' },
  boss3: { l: 2.2, w: 0.85, h: 1.7, v: 14, top: 18.5, acc: 6, bike: true, off: {}, docs: true, dialogue: 'moto' },
  boss4: { l: 4.3, w: 1.75, h: 2.2, v: 12, top: 15, acc: 3.6, off: {}, docs: true, dialogue: 'leguna' },
  boss5: { l: 4.6, w: 1.9, h: 1.9, v: 11, top: 15, acc: 4, off: {}, docs: true, dialogue: 'car' },
  boss6: { l: 4.9, w: 1.9, h: 2.1, v: 12.5, top: 17, acc: 4, off: {}, docs: true, dialogue: 'car' },
  boss7: { l: 4.5, w: 1.85, h: 1.7, v: 13, top: 17.5, acc: 4.6, off: {}, docs: true, dialogue: 'car' },
};
export const BOSS_OFFENSES: OffenseId[][] = [
  ['SPEEDING', 'LICENSE'],
  ['SPEEDING', 'FITNESS', 'OVERLOAD'],
  ['SPEEDING', 'SEATBELT', 'PHONE'],
  ['TRIPLE', 'HELMET', 'SPEEDING'],
  ['FITNESS', 'OVERLOAD', 'SPEEDING'],
  ['WRONGWAY', 'SEATBELT'],
  ['NOPLATE', 'FITNESS', 'SPEEDING'],
  ['SPEEDING', 'LICENSE', 'FITNESS', 'PHONE', 'SEATBELT'],
];
/** seconds the officer must hold alongside each boss to complete an interception */
export const BOSS_HOLD = [1.2, 1.5, 1.6, 1.5, 1.3, 1.4, 1.9, 2.2];

export const PERSONALITIES = ['lawful', 'nervous', 'impatient', 'aggressive', 'reckless', 'distracted', 'runner', 'slow', 'weaver', 'wrongway'] as const;
export type Personality = (typeof PERSONALITIES)[number];
export interface PersonalitySpec { speed: number; flee: number; redRun: number; laneItch: number; gap: number; uturn: number; off: number }
export const PERSONA: Record<Personality, PersonalitySpec> = {
  lawful: { speed: 0.92, flee: 0, redRun: 0, laneItch: 0.05, gap: 1.5, uturn: 0, off: 0.12 },
  nervous: { speed: 0.85, flee: 0.05, redRun: 0.02, laneItch: 0.05, gap: 1.9, uturn: 0.02, off: 0.7 },
  impatient: { speed: 1.08, flee: 0.12, redRun: 0.2, laneItch: 0.3, gap: 1, uturn: 0.12, off: 1 },
  aggressive: { speed: 1.18, flee: 0.28, redRun: 0.3, laneItch: 0.4, gap: 0.8, uturn: 0.15, off: 1.2 },
  reckless: { speed: 1.42, flee: 0.4, redRun: 0.5, laneItch: 0.6, gap: 0.6, uturn: 0.2, off: 1.4 },
  distracted: { speed: 0.88, flee: 0.05, redRun: 0.25, laneItch: 0.1, gap: 1.1, uturn: 0.05, off: 1.1 },
  runner: { speed: 1.1, flee: 0.85, redRun: 0.3, laneItch: 0.4, gap: 0.8, uturn: 0.1, off: 1.5 },
  slow: { speed: 0.5, flee: 0, redRun: 0, laneItch: 0, gap: 2, uturn: 0, off: 0.7 },
  weaver: { speed: 1.12, flee: 0.18, redRun: 0.15, laneItch: 0.9, gap: 0.7, uturn: 0.1, off: 1 },
  wrongway: { speed: 0.85, flee: 0.4, redRun: 0.4, laneItch: 0, gap: 1, uturn: 0, off: 1 },
};
