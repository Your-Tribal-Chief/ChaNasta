import { DUTY_SECONDS, RULES_VERSION, type MapId, type Mode, type Shift } from '../shared/rules.js';
import type { ScoreBody } from '../shared/schemas.js';
import { replayLedger } from '../shared/scoring.js';

export interface RunRecord { pid: string; name: string; mode: Mode; map: MapId; shift: Shift; seed: number; v: number; at: number; day: string }
/** A ranked run may include pauses, but not unlimited ones. */
export const RUN_TTL = 50 * 60;
/**
 * Integrity checks for a casual browser game. The ledger is replayed through the same scoring engine
 * the game uses, so totals, multipliers, power-ups, bonuses and limits must all be reproducible.
 * This blocks edited totals and impossible timing; it cannot prove that a human played.
 */
export function checkRun(run: RunRecord, body: ScoreBody, pid: string, now: number): string | null {
  if (run.pid !== pid) return 'not-yours';
  if (run.v !== RULES_VERSION || body.version !== RULES_VERSION) return 'version';
  if (now - run.at < DUTY_SECONDS * 1000 - 1500) return 'too-fast';
  if (now - run.at > RUN_TTL * 1000) return 'expired';
  if (body.score <= 0) return 'zero';
  try { return replayLedger(body.ledger).score === body.score ? null : 'mismatch'; } catch { return 'ledger'; }
}
