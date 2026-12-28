import { RULES_VERSION, SURVIVAL_VERSION, type MapId, type Mode, type Shift } from '../../shared/rules';
import type { ScoreReply, StartReply } from '../../shared/schemas';
import type { Outcome } from '../../shared/survival';
import type { LedgerEvent } from '../../shared/scoring';
import { api, type Fail, type Why } from './Api';
import type { Pending, Profile } from './PlayerProfile';

/** One press of the start button. Everything the server says later is tied to this object, never to "the current run". */
export interface Attempt { readonly id: string; readonly mode: Mode; state: 'joining' | 'ready' | 'solo'; why?: Why; reply?: StartReply; until: number; /** when the server's answer arrived */ joined: number; readonly done: Promise<void> }
export interface Finished { score: number; ledger: LedgerEvent[]; version: number; ticks: number; outcome?: Outcome }
/** A finished run that still has to reach the server. Stored on its own, so another tab or a crash cannot lose it. */
export interface Item extends Finished { id: string; mode: Mode; runId: string | null; until: number; at: number; /** not before this moment */ next: number; tries: number; why?: Why; /** waits for the player, not for time */ stuck?: boolean }
export interface Lost { id: string; mode: Mode; score: number; at: number; why: Why }
/** What a report page shows about its own run. */
export type Sync = { s: 'joining' | 'sending' | 'queued' | 'local' | 'failed'; why?: Why } | { s: 'sent'; reply: ScoreReply };
export type NameState = { s: 'guest' | 'saved' | 'waiting'; why?: Why };

const OUT = 'cn-run:', LOST = 'cn-lost', KNOWN = 'cn-known', DAY = 86_400_000;
/** The server lets the game clock run at most 12 seconds ahead of its own; a little less is asked for here. */
const HEAD_START = 11_000;
const BACKOFF = [3, 8, 20, 60, 180, 600];
const PASSES: readonly Why[] = ['offline', 'timeout', 'server', 'busy', 'unconfigured', 'toofast'], BLOCKED: readonly Why[] = ['cookies', 'origin'];
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); return true; } catch { return false; } };
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * Everything between a finished run and the public board: joining a ranked session, an outbox that survives reloads,
 * retries that slow down by themselves, and the player's name. The game never waits for any of it.
 */
export class Ranked {
  private box = new Map<string, Item>(); private results = new Map<string, ScoreReply>(); private solo = new Map<string, Why>(); private joining = new Map<string, Attempt>(); private subs = new Set<() => void>(); private busy: Promise<void> | null = null; private again = false; private timer = 0; private now = ''; private gate: Promise<unknown> = Promise.resolve(); private naming: Promise<{ ok: true; name: string } | Fail> | null = null; private nameWhy: Why | undefined;
  /** the last run the server confirmed in this visit */
  last: { id: string; mode: Mode; reply: ScoreReply } | null = null; lost: Lost[] = [];
  constructor(private o: { profile: () => Profile; save: () => void; alias: () => string }) {}

  /** Runs saved by earlier releases lived inside the profile; bring them along. */
  load() {
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (!k.startsWith(OUT)) continue; const x = JSON.parse(localStorage.getItem(k)!) as Item; if (x && Array.isArray(x.ledger)) this.box.set(x.id, x); } } catch { /* memory only */ }
    try { this.lost = (JSON.parse(get(LOST) ?? '[]') as Lost[]).slice(0, 8); } catch { this.lost = []; }
    const p = this.o.profile(); if (p.pending.length) { for (const x of p.pending as Pending[]) if (![...this.box.values()].some((y) => y.runId === x.runId)) this.keep({ id: x.runId, runId: x.runId, mode: x.mode, score: x.score, ledger: x.ledger, version: x.version ?? RULES_VERSION, ticks: x.ticks ?? 0, outcome: x.outcome, until: x.until, at: Date.now(), next: 0, tries: 0 }); p.pending = []; this.o.save(); }
    // a page that was closed while still joining can never learn its session number
    for (const x of [...this.box.values()]) if (!x.runId) { if (Date.now() - x.at > 60_000) this.drop(x, 'lost'); else this.box.delete(x.id); /* perhaps still joining in another tab */ }
    // a player from before 2.1 already has a cookie this page knows nothing about; ask once, so a waiting name can go out
    if (!get(KNOWN) && p.shifts > 0) setTimeout(() => void api.me('survival', 'week').then((r) => { if (r.ok && r.data.known) { put(KNOWN, '1'); void this.flush(); } }), 1200);
    addEventListener('online', () => void this.flush(true)); document.addEventListener('visibilitychange', () => { if (!document.hidden) void this.flush(); });
  }
  on(f: () => void) { this.subs.add(f); return () => this.subs.delete(f); }
  private tell() { for (const f of [...this.subs]) f(); }
  private keep(x: Item) { this.box.set(x.id, x); put(OUT + x.id, JSON.stringify(x)); }
  private forget(id: string) { this.box.delete(id); put(OUT + id, null); }
  private drop(x: Item, why: Why) { this.forget(x.id); this.solo.set(x.id, why); if (why !== 'zero') { this.lost = [{ id: x.id, mode: x.mode, score: x.score, at: Date.now(), why }, ...this.lost.filter((l) => l.id !== x.id)].slice(0, 8); put(LOST, JSON.stringify(this.lost)); } }
  waiting(mode?: Mode) { return [...this.box.values()].filter((x) => !mode || x.mode === mode).sort((a, b) => a.at - b.at); }
  clearLost() { this.lost = []; put(LOST, null); this.tell(); }
  reset() { for (const x of [...this.box.keys()]) this.forget(x); this.clearLost(); }

  status(id: string): Sync {
    const r = this.results.get(id); if (r) return { s: 'sent', reply: r }; const x = this.box.get(id), w = this.solo.get(id);
    if (x) return !x.runId ? { s: 'joining' } : this.now === id ? { s: 'sending' } : x.why || x.stuck ? { s: 'queued', why: x.why } : { s: 'sending' };
    if (w) return { s: this.lost.some((l) => l.id === id) && !['late', 'lost', 'offline', 'timeout', 'server', 'busy', 'unconfigured', 'tab', 'day'].includes(w) ? 'failed' : 'local', why: w }; return this.joining.has(id) ? { s: 'joining' } : { s: 'local' };
  }

  // ---------------------------------------------------------------- joining
  /**
   * Ask for a ranked session. `clock` is the attempt's own game time in seconds: a request that leaves too late could never
   * be accepted, so none is sent. A request that has already left is waited for, even if the run ends or a new one begins.
   */
  join(b: { mode: Mode; map: MapId; shift: Shift; seed?: number }, clock: () => number): Attempt {
    let ok!: () => void; const a: Attempt = { id: uid(), mode: b.mode, state: 'joining', until: 0, joined: 0, done: new Promise<void>((r) => (ok = r)) }; this.joining.set(a.id, a);
    void this.enrol(a, b, clock).catch(() => this.refuse(a, 'server')).finally(() => { this.joining.delete(a.id); ok(); this.tell(); if (a.state === 'ready') void this.flush(); }); return a;
  }
  private refuse(a: Attempt, why: Why) { a.state = 'solo'; a.why = why; this.solo.set(a.id, why); const x = this.box.get(a.id); if (x) this.drop(x, why); }
  private async enrol(a: Attempt, b: { mode: Mode; map: MapId; shift: Shift; seed?: number }, clock: () => number) {
    let why: Why = 'offline';
    for (let i = 0; i < 3; i++) {
      if (i) await new Promise((r) => setTimeout(r, 600 * i)); if (clock() > 9) { why = i ? why : 'late'; break; }
      // Until this browser is known, two requests at once would make it two different players. Only one goes out at a time.
      const known = !!get(KNOWN), turn = known ? Promise.resolve() : this.gate, call = turn.catch(() => {}).then(() => (clock() > 11 ? null : api.start({ name: this.o.alias(), mode: b.mode, map: b.map, shift: b.shift }, 12_000))); if (!known) this.gate = call;
      const r = await call; if (!r) { why = 'late'; break; }
      if (r.ok) {
        put(KNOWN, '1'); if (b.seed !== undefined && b.mode === 'daily' && r.data.seed !== b.seed) { this.refuse(a, 'day'); return; } if (b.seed !== undefined && r.data.rules !== SURVIVAL_VERSION) { this.refuse(a, 'version'); return; }
        const now = Date.now(); a.reply = r.data; a.state = 'ready'; a.joined = now; a.until = now + r.data.expiresIn * 1000; const p = this.o.profile(); if (p.name && r.data.name === p.name && p.nameSent !== p.name) { p.nameSent = p.name; this.o.save(); }
        const x = this.box.get(a.id); if (x) { this.ready(a, x); this.keep(x); } return;
      }
      why = r.why; if (!PASSES.includes(r.why) || r.why === 'unconfigured' || r.why === 'busy') break;
    }
    this.refuse(a, why);
  }
  /** The run may have begun a few seconds before the server heard of it. Wait those out rather than be refused as too fast. */
  private ready(a: Attempt, x: Item) { x.runId = a.reply!.runId; x.until = a.until; if (x.version === SURVIVAL_VERSION) x.next = a.joined + Math.max(0, (x.ticks * 1000) / 60 - HEAD_START); }

  /** Hand over a finished run. Settles by itself; follow it with status() and on(). */
  finish(a: Attempt | null, f: Finished) {
    if (!a) return; if (f.score <= 0) { this.solo.set(a.id, 'zero'); this.tell(); return; } if (a.state === 'solo') { this.solo.set(a.id, a.why ?? 'late'); this.tell(); return; }
    const x: Item = { ...f, id: a.id, mode: a.mode, runId: null, until: 0, at: Date.now(), next: 0, tries: 0 }; if (a.state === 'ready') this.ready(a, x); this.keep(x); this.tell(); if (x.runId) void this.flush();
  }

  // ---------------------------------------------------------------- the outbox
  /** Send whatever is due. Safe to call at any time and as often as you like: the server counts each run exactly once. */
  flush(force = false): Promise<void> {
    if (force) for (const x of this.box.values()) { if (x.why !== 'busy') x.next = Math.min(x.next, x.why ? 0 : x.next); x.stuck = false; }
    if (this.busy) { this.again = true; return this.busy; }
    const go = async () => { do { this.again = false; await this.pass(); } while (this.again); };
    this.busy = (navigator.locks ? navigator.locks.request('chanasta-outbox', { ifAvailable: true }, (l) => (l ? go() : undefined)).catch(go) : go()).then(() => undefined).finally(() => { this.busy = null; this.now = ''; this.plan(); this.tell(); }); return this.busy;
  }
  private async pass() {
    await this.sendName(); const due = this.waiting().filter((x) => x.runId && !x.stuck && x.next <= Date.now());
    for (const x of due) {
      if (!this.box.has(x.id)) continue; this.now = x.id; this.tell();
      const r = await api.score({ runId: x.runId!, score: x.score, ledger: x.ledger, version: x.version, ...(x.version === SURVIVAL_VERSION ? { ticks: x.ticks, outcome: x.outcome } : {}) }); this.now = ''; if (!this.box.has(x.id)) continue;
      if (r.ok) { this.forget(x.id); this.results.set(x.id, r.data); this.last = { id: x.id, mode: x.mode, reply: r.data }; this.heal(r.data.name); this.tell(); continue; }
      x.why = r.why; x.tries++;
      if (BLOCKED.includes(r.why)) { x.stuck = true; if (r.why === 'cookies') put(KNOWN, null); this.keep(x); }
      else if (!PASSES.includes(r.why) || (r.why === 'toofast' && x.tries > 4)) this.drop(x, r.why);
      else if (Date.now() - x.at > 2 * DAY) this.drop(x, 'expired');
      else { const wait = r.after ?? (r.why === 'unconfigured' ? 600 : BACKOFF[Math.min(x.tries - 1, BACKOFF.length - 1)]) * (0.85 + Math.random() * 0.3); x.next = Date.now() + wait * 1000; this.keep(x); if (r.why === 'offline' || r.why === 'busy') { this.tell(); break; } }
      this.tell();
    }
  }
  /** One timer for the next thing that is due, never a loop. */
  private plan() { clearTimeout(this.timer); const n = this.waiting().filter((x) => x.runId && !x.stuck).map((x) => x.next); if (this.nameWhy && PASSES.includes(this.nameWhy)) n.push(Date.now() + 30_000); if (n.length) this.timer = window.setTimeout(() => void this.flush(), Math.max(400, Math.min(...n) - Date.now())); }

  // ---------------------------------------------------------------- the name
  /** Earlier releases could lose a rename. If the board shows something other than the chosen name, send it again. */
  private heal(server: string) { const p = this.o.profile(); if (p.name && server && server !== p.name) { p.nameSent = server; this.o.save(); this.again = true; } }
  get name(): NameState { const p = this.o.profile(); return !p.name ? { s: 'guest' } : p.nameSent === p.name ? { s: 'saved' } : { s: 'waiting', why: this.nameWhy }; }
  /** The choice is kept here at once; the answer says whether the server has it as well. */
  async rename(n: string): Promise<{ ok: true; name: string } | Fail> { const p = this.o.profile(); p.name = n; this.o.save(); this.tell(); const r = await this.sendName(); this.plan(); return r ?? { ok: false, status: 0, why: this.nameWhy ?? 'cookies' }; }
  private sendName(): Promise<{ ok: true; name: string } | Fail> | null {
    if (this.naming) return this.naming.then(() => this.sendName() ?? { ok: true as const, name: this.o.profile().name });
    const p = this.o.profile(), n = p.name; if (!n || p.nameSent === n) return n ? Promise.resolve({ ok: true as const, name: n }) : null;
    if (!get(KNOWN)) { this.nameWhy = undefined; return null; } // nobody to rename before the first ranked session
    this.naming = api.rename(n).then((r) => {
      if (!r.ok) { this.nameWhy = r.why === 'cookies' ? undefined : r.why; if (r.why === 'cookies') put(KNOWN, null); /* cookies were cleared: it goes along with the next online run */ return r; }
      this.nameWhy = undefined; const q = this.o.profile(); if (q.name === n) q.name = r.data.name; q.nameSent = r.data.name; this.o.save(); return { ok: true as const, name: r.data.name };
    }).finally(() => { this.naming = null; this.tell(); }); return this.naming;
  }
}
