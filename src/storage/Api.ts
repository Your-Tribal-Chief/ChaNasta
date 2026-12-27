import { RULES_VERSION, SURVIVAL_VERSION, isSurvival, type MapId, type Mode, type Shift } from '../../shared/rules';
import type { BoardRow, Challenge, MeReply, Period, ScoreReply, StartReply } from '../../shared/schemas';
import type { Outcome } from '../../shared/survival';
import type { LedgerEvent } from '../../shared/scoring';

export type Fail = { ok: false; why: 'offline' | 'unconfigured' | 'rejected' | 'busy' };
export type Res<T> = ({ ok: true } & { data: T }) | Fail;

/** Thin client for the API routes. Every failure is an ordinary value; nothing here can stop the game. */
async function call<T>(path: string, init: RequestInit = {}, ms = 9000): Promise<Res<T>> {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(path, { ...init, signal: c.signal, credentials: 'same-origin', headers: init.body ? { 'content-type': 'application/json' } : undefined });
    const j = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
    if (r.ok && j) return { ok: true, data: j };
    if (j?.error === 'unconfigured') return { ok: false, why: 'unconfigured' };
    if (r.status === 429) return { ok: false, why: 'busy' };
    return { ok: false, why: r.status >= 400 && r.status < 500 && j?.error ? 'rejected' : 'offline' };
  } catch { return { ok: false, why: 'offline' }; } finally { clearTimeout(t); }
}
/** Which season's board to read. Season 1 stays readable for the modes that existed then. */
const rules = (m: Mode, old = false) => (isSurvival(m) && !old ? SURVIVAL_VERSION : RULES_VERSION);
export const api = {
  start: (b: { name: string; mode: Mode; map: MapId; shift: Shift }) => call<StartReply>('/api/session/start', { method: 'POST', body: JSON.stringify({ ...b, client: SURVIVAL_VERSION }) }, 6500),
  score: (b: { runId: string; score: number; ledger: LedgerEvent[]; version: number; ticks?: number; outcome?: Outcome }) => call<ScoreReply>('/api/score', { method: 'POST', body: JSON.stringify(b) }),
  board: (mode: Mode, period: Period, old = false, fresh = false) => call<{ rows: BoardRow[]; total: number }>(`/api/leaderboard?mode=${mode}&period=${period}&rules=${rules(mode, old)}`, fresh ? { cache: 'reload' } : {}),
  me: (mode: Mode, old = false) => call<MeReply>(`/api/me?mode=${mode}&rules=${rules(mode, old)}`),
  rename: (name: string) => call<{ name: string }>('/api/me', { method: 'POST', body: JSON.stringify({ name }) }),
  makeChallenge: (runId: string) => call<{ id: string }>('/api/challenge', { method: 'POST', body: JSON.stringify({ runId }) }),
  challenge: (id: string) => call<Challenge>(`/api/challenge?id=${encodeURIComponent(id)}`),
};
