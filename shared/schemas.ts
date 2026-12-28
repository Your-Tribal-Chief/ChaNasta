import { LIMITS, MAP_IDS, MODES, RULES_VERSION, SHIFTS, SURVIVAL_VERSION, type MapId, type Mode, type Shift } from './rules.js';
import { OUTCOMES, SV_LIMITS, type Outcome } from './survival.js';
import type { LedgerEvent } from './scoring.js';

export const PERIODS = ['day', 'week', 'all'] as const;
export type Period = (typeof PERIODS)[number];
export interface StartBody { name: string; mode: Mode; map: MapId; shift: Shift; /** highest rule book the client knows; absent means an old tab */ client: number }
export interface StartReply { rules: number; runId: string; seed: number; map: MapId; shift: Shift; name: string; expiresIn: number }
export interface ScoreBody { runId: string; score: number; ledger: LedgerEvent[]; version: number; /** survival only */ ticks: number; outcome: Outcome | null }
/** `scope` names the exact day and week the ranks belong to, `name` is what the server really shows for this player. */
export interface ScoreReply { ok: true; runId: string; score: number; rank: Record<Period, number | null>; best: number; duplicate: boolean; name: string; scope: Record<Period, string> }
export interface BoardReply { rows: BoardRow[]; total: number; scope: string; at: number }
export interface BoardRow { rank: number; name: string; score: number }
export interface MeReply { name: string | null; ranks: Record<Period, { rank: number; score: number } | null>; /** false when the browser sent no player cookie */ known: boolean; /** only when a period was asked for */ board?: BoardReply | null }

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
  const client = o.client === undefined ? RULES_VERSION : Number.isInteger(o.client) ? (o.client as number) : 0;
  return name && mode && map && shift && client >= RULES_VERSION ? { name, mode, map, shift, client } : null;
}

export function parseScore(b: unknown): ScoreBody | null {
  if (!b || typeof b !== 'object') return null;
  const o = b as Record<string, unknown>;
  if (typeof o.runId !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(o.runId)) return null;
  if (!Number.isSafeInteger(o.score) || (o.score as number) < 0 || (o.score as number) > LIMITS.maxScore) return null;
  if (!Number.isInteger(o.version)) return null;
  const v2 = o.version === SURVIVAL_VERSION;
  if (!Array.isArray(o.ledger) || o.ledger.length > (v2 ? SV_LIMITS.maxEvents : LIMITS.maxEvents)) return null;
  for (const e of o.ledger) {
    if (!Array.isArray(e) || e.length < 3 || e.length > 4 || typeof e[1] !== 'string' || e[1].length !== 1) return null;
    if (!Number.isInteger(e[0]) || !Number.isInteger(e[2]) || (e.length === 4 && !Number.isInteger(e[3]))) return null;
  }
  const outcome = oneOf(OUTCOMES, o.outcome);
  if (v2 && (!outcome || !Number.isInteger(o.ticks) || (o.ticks as number) < 0)) return null;
  return { runId: o.runId, score: o.score as number, version: o.version as number, ledger: o.ledger as LedgerEvent[], ticks: v2 ? (o.ticks as number) : 0, outcome };
}
export const asRules = (v: unknown) => (v === null || v === undefined ? null : v === String(RULES_VERSION) ? RULES_VERSION : v === String(SURVIVAL_VERSION) ? SURVIVAL_VERSION : -1);

// ---------------------------------------------------------------- friend challenges
export interface Challenge { name: string; score: number; mode: Mode; verified: boolean }
export const CHALLENGE_ID = /^[A-Za-z0-9_-]{10}$/;
/** An informal dare travels in the link itself, so it is only ever shown as a dare, never as a ranked score. */
export const packChallenge = (c: { name: string; score: number; mode: Mode }) => `${c.mode}.${Math.max(0, Math.round(c.score)).toString(36)}.${encodeURIComponent(c.name)}`;
export function unpackChallenge(v: unknown): Challenge | null {
  if (typeof v !== 'string' || v.length > 400) return null;
  const m = /^([a-z]+)\.([0-9a-z]{1,8})\.(.+)$/.exec(v); if (!m) return null;
  let raw = m[3]; try { raw = decodeURIComponent(raw); } catch { /* already decoded by the address bar */ }
  const mode = asMode(m[1]), name = cleanName(raw), score = parseInt(m[2], 36);
  return mode && name && Number.isSafeInteger(score) && score > 0 && score <= LIMITS.maxScore ? { name, score, mode, verified: false } : null;
}
