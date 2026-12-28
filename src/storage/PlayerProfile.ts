import { isSurvival, type Mode } from '../../shared/rules';
import type { Outcome } from '../../shared/survival';
import type { LedgerEvent } from '../../shared/scoring';
import type { Slot } from '../data/achievements';

export interface Pending { runId: string; score: number; ledger: LedgerEvent[]; until: number; mode: Mode; /** absent on runs saved before the survival season */ version?: number; ticks?: number; outcome?: Outcome }
export interface Profile {
  /** counts saves, so the newer of the two copies is always the one that is used */
  rev: number; v: 1; name: string; /** the name the server is known to show for this player */ nameSent: string; lifetime: number; shifts: number; best: Partial<Record<Mode, number>>;
  /** best single survival run per mode; season 1 bests stay untouched in `best` */
  best2: Partial<Record<Mode, number>>; runs2: number; longest: number; seen2: boolean; maps: string[]; achievements: string[]; gear: Record<Slot, string>; tutorial: boolean; /** only read once, to bring over runs saved before 2.1; the outbox lives in Ranked */ pending: Pending[];
}
export const freshProfile = (): Profile => ({ rev: 0, v: 1, name: '', nameSent: '', lifetime: 0, shifts: 0, best: {}, best2: {}, runs2: 0, longest: 0, seen2: false, maps: [], achievements: [], gear: { bike: 'classic', cap: 'navy', glasses: 'none', coat: 'none', whistle: 'classic', cup: 'white', book: 'yellow', cheer: 'confetti', badge: 'cup' }, tutorial: false, pending: [] });

/** The best single run under the rules that mode uses today. Never a running total. */
export const bestOf = (p: Profile, m: Mode) => (isSurvival(m) ? p.best2[m] : p.best[m]) ?? 0;

const DB = 'chanasta', STORE = 'kv', KEY = 'profile', MIRROR = 'cn-profile';
/**
 * Saves the player's own progress on this device. IndexedDB is primary, LocalStorage a mirror
 * so either one failing (private mode, quota) still leaves a usable copy.
 */
export class ProfileStore {
  private db: IDBDatabase | null = null;
  profile = freshProfile();
  /** false when nothing can be persisted; the game still runs from memory */
  durable = true;

  async load(): Promise<Profile> {
    let a: Partial<Profile> | null = null, b: Partial<Profile> | null = null;
    try { this.db = await this.open(); a = await this.get(); } catch { this.db = null; }
    try { const s = localStorage.getItem(MIRROR); b = s ? (JSON.parse(s) as Partial<Profile>) : null; } catch { if (!this.db) this.durable = false; }
    const p = [a, b].filter((x): x is Partial<Profile> => !!x && x.v === 1).sort((x, y) => (y.rev ?? 0) - (x.rev ?? 0) || (y.shifts ?? 0) - (x.shifts ?? 0) || (y.lifetime ?? 0) - (x.lifetime ?? 0))[0];
    if (p) { const f = freshProfile(); this.profile = { ...f, ...p, gear: { ...f.gear, ...p.gear }, best: { ...p.best }, best2: { ...p.best2 }, pending: Array.isArray(p.pending) ? p.pending : [] }; }
    try { void navigator.storage?.persist?.(); } catch { /* optional */ }
    return this.profile;
  }
  private open() {
    return new Promise<IDBDatabase>((ok, no) => {
      const r = indexedDB.open(DB, 1), t = setTimeout(() => no(new Error('timeout')), 2500);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => { clearTimeout(t); ok(r.result); }; r.onerror = () => { clearTimeout(t); no(r.error); };
    });
  }
  private get() { return new Promise<Partial<Profile> | null>((ok, no) => { const r = this.db!.transaction(STORE).objectStore(STORE).get(KEY); r.onsuccess = () => ok((r.result as Partial<Profile>) ?? null); r.onerror = () => no(r.error); }); }
  save() {
    let ok = false; this.profile.rev++;
    try { localStorage.setItem(MIRROR, JSON.stringify(this.profile)); ok = true; } catch { /* mirror is best effort */ }
    try { if (this.db) { this.db.transaction(STORE, 'readwrite').objectStore(STORE).put(structuredClone(this.profile), KEY); ok = true; } } catch { /* keep playing from memory */ }
    this.durable = ok;
  }
  async reset() {
    this.profile = freshProfile();
    try { localStorage.removeItem(MIRROR); } catch { /* ignore */ }
    try { if (this.db) await new Promise<void>((r) => { const t = this.db!.transaction(STORE, 'readwrite'); t.objectStore(STORE).delete(KEY); t.oncomplete = () => r(); t.onerror = () => r(); }); } catch { /* ignore */ }
  }
}
