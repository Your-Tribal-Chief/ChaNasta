import { LIMITS, MAP_IDS, MODES, SHIFTS, type MapId, type Mode, type Shift } from './rules.js';
import type { LedgerEvent } from './scoring.js';

export const PERIODS = ['day', 'week', 'all'] as const;
export type Period = (typeof PERIODS)[number];
export interface StartBody { name: string; mode: Mode; map: MapId; shift: Shift }
export interface StartReply { runId: string; seed: number; map: MapId; shift: Shift; name: string; expiresIn: number }
export interface ScoreBody { runId: string; score: number; ledger: LedgerEvent[]; version: number }
export interface ScoreReply { ok: true; score: number; rank: { day: number | null; week: number | null; all: number | null }; best: number; duplicate: boolean }
export interface BoardRow { rank: number; name: string; score: number }
export interface MeReply { name: string | null; ranks: Record<Period, { rank: number; score: number } | null> }

const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null);
export const asMode = (v: unknown) => oneOf(MODES, v);
export const asPeriod = (v: unknown) => oneOf(PERIODS, v);
const asMap = (v: unknown) => oneOf(MAP_IDS, v);
const asShift = (v: unknown) => oneOf(SHIFTS, v);

/** Strip control/bidi characters, collapse whitespace, cap at 20 visible characters. ZWJ/ZWNJ stay: Bangla needs them. */
export function cleanName(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 200) return null;
  const s = v.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff<>]/g, '').replace(/\s+/g, ' ').trim();
  const g = Array.from(new Intl.Segmenter('bn', { granularity: 'grapheme' }).segment(s), (x) => x.segment);
  const out = g.slice(0, 20).join('').trim();
  return out.replace(/[\u200c\u200d\s]/g, '').length && out.length <= 80 ? out : null;
}

export function parseStart(b: unknown): StartBody | null {
  if (!b || typeof b !== 'object') return null;
  const o = b as Record<string, unknown>;
  const name = cleanName(o.name), mode = asMode(o.mode), map = asMap(o.map), shift = asShift(o.shift);
  return name && mode && map && shift ? { name, mode, map, shift } : null;
}

export function parseScore(b: unknown): ScoreBody | null {
  if (!b || typeof b !== 'object') return null;
  const o = b as Record<string, unknown>;
  if (typeof o.runId !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(o.runId)) return null;
  if (!Number.isSafeInteger(o.score) || (o.score as number) < 0 || (o.score as number) > LIMITS.maxScore) return null;
  if (!Number.isInteger(o.version)) return null;
  if (!Array.isArray(o.ledger) || o.ledger.length > LIMITS.maxEvents) return null;
  for (const e of o.ledger) {
    if (!Array.isArray(e) || e.length < 3 || e.length > 4 || typeof e[1] !== 'string' || e[1].length !== 1) return null;
    if (!Number.isInteger(e[0]) || !Number.isInteger(e[2]) || (e.length === 4 && !Number.isInteger(e[3]))) return null;
  }
  return { runId: o.runId, score: o.score as number, version: o.version as number, ledger: o.ledger as LedgerEvent[] };
}
