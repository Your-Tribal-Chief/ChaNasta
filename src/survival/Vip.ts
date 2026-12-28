import { VIPS } from '../../shared/survival';
import { PART, type Vehicle } from '../game/types';
import type { Survival } from './Survival';

const TRUE_SIGNS = ['tConvoy', 'tFlag', 'tCalm', 'tPlate', 'tRadio'] as const, FALSE_SIGNS = ['fFlag', 'fAlone', 'fSticker', 'fPhone', 'fSweat', 'fPlate'] as const;
interface Convoy { cars: { v: Vehicle; g: number }[]; sham: boolean; clues: string[]; st: 'coming' | 'asked' | 'called' | 'gone'; t: number; rushed: boolean }

/** Fictional motorcades: real ones, and ordinary men with a flag from the stationery shop. */
export class Vip {
  convoy: Convoy | null = null;
  constructor(private s: Survival) {}
  private live(c: { v: Vehicle; g: number }) { return c.v.on && c.v.gen === c.g; }

  /** close enough that the next thing the player hears will be about them */
  get near() { const c = this.convoy, L = c?.cars[0]?.v, o = this.s.w.officer; return c?.st === 'coming' && !!L && Math.hypot(L.x - o.x, L.z - o.z) < 55; }
  motorcade(sham = false): boolean {
    const s = this.s, w = s.w, { rng } = w; if (this.convoy || w.missions.active) return false;
    const lead = s.director.lane({ type: 'suv', role: 'vip', per: 'aggressive', clean: true }, 55, 125); if (!lead) return false;
    const dress = (v: Vehicle, i: number) => { v.sham = sham; v.cruise = 12.5; v.sp = 9; v.color = 63; v.parts |= PART.flag; w.traffic.offend(v, 'SPEEDING', false); if (i === 0) w.traffic.offend(v, rng.pick(['REDLIGHT', 'SEATBELT', 'PHONE'] as const), false); if (sham) w.traffic.offend(v, 'DOCMISMATCH', false); };
    dress(lead, 0); const cars = [{ v: lead, g: lead.gen }];
    if (!sham) for (let i = 1; i < 3; i++) { const at = lead.s - i * 8.5; if (at < 1) break; const v = w.traffic.spawn(lead.seg, at, { type: i === 2 ? 'micro' : 'suv', role: 'vip', per: 'aggressive', clean: true, goal: lead.goal }); if (v) { dress(v, i); cars.push({ v, g: v.gen }); } }
    const clues = sham ? [rng.pick(FALSE_SIGNS), rng.pick(FALSE_SIGNS), rng.pick(TRUE_SIGNS)] : [rng.pick(TRUE_SIGNS), rng.pick(TRUE_SIGNS), rng.chance(0.35) ? 'fPhone' : rng.pick(TRUE_SIGNS)];
    this.convoy = { cars, sham, clues: [...new Set(clues)], st: 'coming', t: 0, rushed: false }; s.stats.vipSeen++;
    w.emit('beat', { id: 'vip' }); w.emit('sound', { id: 'siren2' }); return true;
  }

  step(dt: number) {
    const s = this.s, w = s.w, c = this.convoy, o = w.officer; if (!c) return; c.t += dt; c.cars = c.cars.filter((x) => this.live(x)); const L = c.cars[0]?.v;
    if (!L || c.t > 70) { for (const x of c.cars) if (x.v.role === 'vip' && x.v.mode === 'drive') x.v.role = ''; this.convoy = null; if (s.prompt?.id === 'vip') s.close(); return; }
    // they own the road: signals wait, everybody else squeezes over
    if (L.mode === 'drive') { if (!L.seg.conn && L.seg.len - L.s < 45) w.signals.hold(L.seg.to, L.seg.app, 1.5); w.traffic.yieldAround(L.x, L.z, 22, 1.5, L.h); }
    const d = Math.hypot(L.x - o.x, L.z - o.z), coming = (o.x - L.x) * Math.sin(L.h) + (o.z - L.z) * Math.cos(L.h) > -2;
    // busy with somebody else: the convoy is stuck in the same jam and crawls until the officer has a hand free
    if (c.st === 'coming' && d < 40 && coming && !s.listening && c.t < 34) { for (const x of c.cars) x.v.cruise = 1.6; return; }
    if (c.st === 'coming' && d < 40 && coming && s.listening) {
      // the lead car crawls through the junction crowd, which is the officer's moment to decide
      for (const x of c.cars) x.v.cruise = 4.2;
      if (s.ask({ id: 'vip', t: 8, x: L.x, z: L.z, info: c.clues, opts: [{ k: 'enforce', tone: 'red' }, { k: 'look', tone: 'tea' }, { k: 'sleep', tone: 'tea' }, { k: 'sham', tone: 'cream' }], pick: (i) => this.decide(c, i), lapse: () => { this.pass(c); s.rile(4); s.trust(-3); } })) { c.st = 'asked'; w.emit('say', { v: L, cat: 'vip' }); }
    } else if (c.st === 'coming' && c.t > 40) this.pass(c);
    if (c.st === 'called' && L.mode === 'drive' && !L.done && d > 60) this.pass(c);
  }
  private pass(c: Convoy) { c.st = 'gone'; for (const x of c.cars) if (this.live(x) && x.v.mode === 'drive') { x.v.cruise = 12.5; } }
  private decide(c: Convoy, i: number) {
    const s = this.s, w = s.w, L = c.cars[0]?.v; if (!L || !L.on) return;
    if (i === 0 || i === 3) {
      if (i === 3 && !c.sham) { const r = s.engine.penalty(w.tick, 'wrongvip'); w.emit('pop', { text: 'wrongVip', delta: r.delta, tone: 'bad' }); w.emit('sound', { id: 'fail' }); w.emit('say', { v: L, cat: 'vipReal' }); s.trust(-9); if (r.broke || r.shielded) w.emit('streakBreak', { shielded: r.shielded }); this.pass(c); return; }
      c.st = 'called'; w.player.play('signal', 0.95); w.emit('sound', { id: 'whistle' }); L.sham = c.sham && i === 3; const k = s.director.kerb(); L.mode = 'pull'; L.modeT = 0; L.stopReqT = 1; L.away = 0; L.ev = L.off; if (k && k.seg === L.seg && k.s > L.s + 3) L.curb = k.s; for (const x of c.cars.slice(1)) x.v.cruise = 3; return;
    }
    const sleep = i === 2, base = sleep ? 'sleep' : 'look';
    if (!s.begin(base, sleep ? 2.5 : 1.25, L, 0, 0, () => {
      this.pass(c); s.lastSin = base; if (sleep) s.stats.sleeps++;
      if (c.sham) { w.emit('toast', { key: 'shamFooled', tone: 'bad' }); w.emit('say', { v: null, cat: 'fooled', who: 'officer' }); s.warm(5); s.trust(-5); if (sleep) w.player.play('wake', 0.8); return; }
      const v = VIPS[sleep ? 2 : 1], r = s.engine.apply([w.tick, 'V', sleep ? 2 : 1]); w.emit('case', { delta: r.delta, mult: 1, charges: 1, boss: -1, streak: s.engine.risk, tier: false, fake: true }); w.emit('bank', { amount: v.bank, note: sleep ? 'noteTea' : 'noteEyes' }); w.emit('sound', { id: 'notify' }); s.warm(sleep ? 15 : 9); s.rile(sleep ? 15 : 10); s.trust(sleep ? -8 : -4); s.active(); s.seen('firstScore'); if (sleep) w.player.play('wake', 0.8);
    }, () => { this.pass(c); })) this.pass(c);
  }
  /** The lead car is at the kerb and the case is written. Returns the ledger choice. */
  settle(v: Vehicle) {
    const s = this.s, w = s.w, sham = v.sham; if (!s.engine.vipReady(w.tick)) return null; const r = s.engine.apply([w.tick, 'V', sham ? 3 : 0]);
    s.good(5, 9, 9); w.emit('beat', { id: sham ? 'shamBusted' : 'vipBooked' }); if (!sham && w.rng.chance(0.35)) { w.emit('say', { v: null, cat: 'chiefVip', who: 'chief' }); w.emit('sound', { id: 'ring' }); s.trust(-5); }
    const c = this.convoy; if (c) { for (const x of c.cars) { if (x.v !== v) x.v.role = ''; } c.st = 'gone'; } v.role = ''; return r;
  }
}
