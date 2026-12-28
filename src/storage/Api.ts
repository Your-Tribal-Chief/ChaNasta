import { RULES_VERSION, SURVIVAL_VERSION, isSurvival, type MapId, type Mode, type Shift } from '../../shared/rules';
import type { BoardReply, Challenge, MeReply, Period, ScoreReply, StartReply } from '../../shared/schemas';
import type { Outcome } from '../../shared/survival';
import type { LedgerEvent } from '../../shared/scoring';

/** Why something did not reach the board. Each one has its own sentence for the player. */
export type Why =
  | 'offline' | 'timeout' | 'server' | 'busy' | 'unconfigured' // passes by itself
  | 'cookies' | 'origin' // needs the player's browser to change something
  | 'version' | 'owner' | 'expired' | 'toofast' | 'check' | 'superseded' | 'name' | 'bad' // the server has decided
  | 'late' | 'tab' | 'lost' | 'zero' | 'quit' | 'day'; // never had a ranked session, or nothing to send
export interface Fail { ok: false; why: Why; status: number; /** seconds the server asked us to wait */ after?: number }
export type Res<T> = { ok: true; data: T } | Fail;

const CODES: Record<string, Why> = { unconfigured: 'unconfigured', 'no-identity': 'cookies', origin: 'origin', 'slow-down': 'busy', superseded: 'superseded', 'no-session': 'expired', expired: 'expired', version: 'version', 'not-yours': 'owner', 'too-fast': 'toofast', mismatch: 'check', ledger: 'check', ending: 'check', zero: 'zero' };
export const whyOf = (status: number, code?: string): Why => CODES[code ?? ''] ?? (status === 429 ? 'busy' : status >= 500 || status === 408 ? 'server' : status === 404 && !code ? 'server' : 'bad');

/** Thin client for the API routes. Every failure is an ordinary value with its real reason; nothing here can stop the game. */
async function call<T>(path: string, init: RequestInit = {}, ms = 9000): Promise<Res<T>> {
  const c = new AbortController(); let late = false; const t = setTimeout(() => { late = true; c.abort(); }, ms);
  try {
    // `no-store`: a ranking or an identity is never worth reading from the browser's own cache
    const r = await fetch(path, { ...init, signal: c.signal, cache: 'no-store', credentials: 'same-origin', headers: init.body ? { 'content-type': 'application/json' } : undefined });
    const j = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
    if (r.ok && j) return { ok: true, data: j };
    const after = Number(r.headers.get('retry-after')); return { ok: false, status: r.status, why: r.ok ? 'server' : whyOf(r.status, j?.error), ...(after > 0 ? { after } : {}) };
  } catch { return { ok: false, status: 0, why: late ? 'timeout' : 'offline' }; } finally { clearTimeout(t); }
}
/** Which season's board to read. Season 1 stays readable for the modes that existed then. */
const rules = (m: Mode, old = false) => (isSurvival(m) && !old ? SURVIVAL_VERSION : RULES_VERSION);
export const api = {
  start: (b: { name: string; mode: Mode; map: MapId; shift: Shift }, ms = 6500) => call<StartReply>('/api/session/start', { method: 'POST', body: JSON.stringify({ ...b, client: SURVIVAL_VERSION }) }, ms),
  score: (b: { runId: string; score: number; ledger: LedgerEvent[]; version: number; ticks?: number; outcome?: Outcome }) => call<ScoreReply>('/api/score', { method: 'POST', body: JSON.stringify(b) }),
  /** What everybody sees. `fresh` skips the edge cache too, for the moment right after something changed. */
  board: (mode: Mode, period: Period, old = false, fresh = false) => call<BoardReply>(`/api/leaderboard?mode=${mode}&period=${period}&rules=${rules(mode, old)}${fresh ? '&fresh=1' : ''}`),
  /** The player's own standing together with the list it belongs to. Private, never cached. */
  me: (mode: Mode, period: Period, old = false) => call<MeReply>(`/api/me?mode=${mode}&rules=${rules(mode, old)}&period=${period}`),
  rename: (name: string) => call<{ name: string }>('/api/me', { method: 'POST', body: JSON.stringify({ name }) }),
  makeChallenge: (runId: string) => call<{ id: string }>('/api/challenge', { method: 'POST', body: JSON.stringify({ runId }) }),
  challenge: (id: string) => call<Challenge>(`/api/challenge?id=${encodeURIComponent(id)}`),
};
