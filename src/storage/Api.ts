import { RULES_VERSION, type MapId, type Mode, type Shift } from '../../shared/rules';
import type { BoardRow, MeReply, Period, ScoreReply, StartReply } from '../../shared/schemas';
import type { LedgerEvent } from '../../shared/scoring';

export type Fail = { ok: false; why: 'offline' | 'unconfigured' | 'rejected' | 'busy' };
export type Res<T> = ({ ok: true } & { data: T }) | Fail;

/** Thin client for the four API routes. Every failure is an ordinary value; nothing here can stop the game. */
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
export const api = {
  start: (b: { name: string; mode: Mode; map: MapId; shift: Shift }) => call<StartReply>('/api/session/start', { method: 'POST', body: JSON.stringify(b) }, 4500),
  score: (b: { runId: string; score: number; ledger: LedgerEvent[] }) => call<ScoreReply>('/api/score', { method: 'POST', body: JSON.stringify({ ...b, version: RULES_VERSION }) }),
  board: (mode: Mode, period: Period) => call<{ rows: BoardRow[]; total: number }>(`/api/leaderboard?mode=${mode}&period=${period}`),
  me: (mode: Mode) => call<MeReply>(`/api/me?mode=${mode}`),
  rename: (name: string) => call<{ name: string }>('/api/me', { method: 'POST', body: JSON.stringify({ name }) }),
};
