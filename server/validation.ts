import { DUTY_SECONDS, RULES_VERSION, SURVIVAL_VERSION, TICK_RATE, type MapId, type Mode, type Shift } from '../shared/rules.js';
import type { ScoreBody } from '../shared/schemas.js';
import { replayLedger } from '../shared/scoring.js';
import { OUTCOMES, replaySurvival } from '../shared/survival.js';

export interface RunRecord { pid: string; name: string; mode: Mode; map: MapId; shift: Shift; seed: number; v: number; at: number; day: string }
/** A ranked run may include pauses, but not unlimited ones. */
export const RUN_TTL = 50 * 60;
/** Survival runs have no fixed length, so their session lives longer. */
export const SURVIVAL_TTL = 6 * 3600;
/** The duty may begin locally a moment before the server hears about it. */
const HEAD_START = 12_000;
/**
 * Integrity checks for a casual browser game. The ledger is replayed through the same scoring engine
 * the game uses, so totals, multipliers, power-ups, bonuses and limits must all be reproducible.
 * This blocks edited totals and impossible timing; it cannot prove that a human played.
 */
export function checkRun(run: RunRecord, body: ScoreBody, pid: string, now: number): string | null {
  if (run.pid !== pid) return 'not-yours';
  if (run.v === SURVIVAL_VERSION) return checkSurvival(run, body, now);
  if (run.v !== RULES_VERSION || body.version !== RULES_VERSION) return 'version';
  if (now - run.at < DUTY_SECONDS * 1000 - 1500) return 'too-fast';
  if (now - run.at > RUN_TTL * 1000) return 'expired';
  if (body.score <= 0) return 'zero';
  try { return replayLedger(body.ledger).score === body.score ? null : 'mismatch'; } catch { return 'ledger'; }
}

/** Survival: any length, but never more game time than real time, and one terminal event that closes the ledger. */
function checkSurvival(run: RunRecord, body: ScoreBody, now: number): string | null {
  if (body.version !== SURVIVAL_VERSION) return 'version';
  if (now - run.at > SURVIVAL_TTL * 1000) return 'expired';
  if ((body.ticks / TICK_RATE) * 1000 > now - run.at + HEAD_START) return 'too-fast';
  if (body.score <= 0) return 'zero';
  const last = body.ledger[body.ledger.length - 1];
  if (!last || last[1] !== 'Z' || last[0] !== body.ticks || OUTCOMES[last[2]] !== body.outcome) return 'ending';
  try { return replaySurvival(body.ledger).score === body.score ? null : 'mismatch'; } catch { return 'ledger'; }
}
