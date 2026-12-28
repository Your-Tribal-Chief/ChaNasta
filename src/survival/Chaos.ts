import type { Vehicle } from '../game/types';
import type { Obstacle } from '../systems/EventSystem';
import type { Actor } from './Actors';
import type { Survival } from './Survival';

/** Eighteen kinds of trouble. Every one changes what the player can do, not just what the screen says. */
export const CHAOS = ['abbu', 'teabill', 'cow', 'busrace', 'protest', 'interview', 'picked', 'jackpot', 'rainpay', 'happy', 'drone', 'inspection', 'signal', 'adda', 'wrongcar', 'roadblock', 'brakes', 'triple'] as const;
export type ChaosId = (typeof CHAOS)[number];
/** Original street events (rain, fog, school run, ambulance…) that survival still schedules in between. */
const CLASSIC = ['ambulance', 'loadshed', 'rush', 'school', 'nightmarket', 'fog', 'live', 'blockage', 'eid'] as const;
interface Run { id: ChaosId; t: number; /** waits politely while the officer is busy, for a while */ patient?: () => boolean; waited?: number; tick?: (dt: number) => void; end?: () => void }
const q = [0, 0, 0];

export class Chaos {
  readonly active: Run[] = [];
  readonly history: string[] = [];
  /** second car during a pursuit that looks almost the same */
  twin: { v: Vehicle; gen: number; t: number; wrong: number } | null = null;
  /** seconds of red-light bonanza left, and how many it has paid for */
  jackpot = 0; private jackN = 0; happy = 0;
  private autos: number[] = []; private bag: string[] = []; private raceIds: number[] = []; private raceT = 0; private raceHit = 0; private ambT: number; private abbu: { v: Vehicle; gen: number; real: boolean } | null = null; private runaway: { v: Vehicle; gen: number; hold: number; t: number } | null = null;
  constructor(private s: Survival) { this.ambT = s.w.rng.range(45, 80); }
  has(id: ChaosId) { return this.active.some((r) => r.id === id); }
  get brakeless() { return this.runaway?.v.on ? this.runaway.v : null; }
  get brakeHold() { return Math.min(1, (this.runaway?.hold ?? 0) / 1.3); }

  /** Draw from a shuffled bag so a run sees variety before repeats. */
  any(): boolean {
    const s = this.s, w = s.w, { rng } = w, k = s.director.intensity, f = s.director.f; if (this.active.length + w.events.active.length >= (k > 0.6 ? 3 : 2)) return false;
    if (s.secs > this.ambT / Math.sqrt(f.ambulance) && !w.missions.active) { this.ambT = s.secs + rng.range(70, 110) / f.ambulance; if (w.events.allowed('ambulance') && w.events.start('ambulance')) return true; }
    if (!this.bag.length) { this.bag = ['abbu', 'teabill', 'cow', 'busrace', 'interview', 'picked', 'jackpot', 'rainpay', 'happy', 'inspection', 'signal', 'adda', 'roadblock', 'brakes', 'happy', 'jackpot', ...CLASSIC.filter((c) => c !== 'ambulance')]; if (f.race > 1.5) this.bag.push('busrace'); if (f.pocket > 1.5) this.bag.push('picked'); if (w.def.events.nightmarket) this.bag.push('nightmarket'); for (let i = this.bag.length - 1; i > 0; i--) { const j = rng.int(0, i); [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]]; } }
    for (let i = 0; i < Math.min(6, this.bag.length); i++) { const id = this.bag[i]; if ((CLASSIC as readonly string[]).includes(id) ? w.events.allowed(id as 'fog') && w.events.start(id as 'fog') : this.start(id as ChaosId)) { this.bag.splice(i, 1); return true; } }
    this.bag.push(this.bag.shift()!); return false;
  }
  private run(r: Run) { this.active.push(r); this.history.push(r.id); this.s.stats.events++; this.s.w.emit('event', { id: r.id, on: true }); return true; }

  start(id: ChaosId): boolean {
    const s = this.s, w = s.w, o = w.officer, A = s.actors, { rng } = w; if (this.has(id)) return false;
    switch (id) {
      case 'abbu': { // the next car at the kerb belongs to somebody's father, or so it says
        const v = w.cases.focus ?? w.traffic.list.find((x) => x.on && !x.role && !x.done && x.spec.dialogue === 'car' && x.mode === 'pull' && Math.hypot(x.x - o.x, x.z - o.z) < 24); if (!v || v.role || v.spec.dialogue !== 'car' || v.under || s.taken || s.crowd.chasing) return false; const real = rng.chance(0.42); this.abbu = { v, gen: v.gen, real }; w.emit('say', { v, cat: 'abbu' });
        if (!s.ask({ id: 'abbu', t: 7, x: v.x, z: v.z, opts: [{ k: 'check', tone: 'cream' }, { k: 'letgo', tone: 'green' }, { k: 'book', tone: 'red' }], pick: (i) => this.father(i) })) return false; return this.run({ id, t: 9, end: () => (this.abbu = null) });
      }
      case 'teabill': { const p = A.footSpot(5, 16) ?? A.footSpot(5, 26); if (!p || s.prompt) return false; const a = A.add('keeper', p.x, p.z, { lady: false }); A.to(a, o.x, o.z, 3); let asked = false; return this.run({ id, t: 16, patient: () => !asked && !s.listening, tick: () => { if (asked) return; if (Math.floor(a.t * 2) % 2 === 0) A.to(a, o.x, o.z, 3); if (A.dist(a) < 2.6 && s.listening) { asked = s.ask({ id: 'teabill', t: 7, x: a.x, z: a.z, opts: [{ k: 'pay', tone: 'green' }, { k: 'later', tone: 'cream' }], pick: (i) => { if (i === 0) { const r = s.engine.penalty(w.tick, 'teabill'); w.emit('pop', { text: 'teaPaid', delta: r.delta, tone: 'info' }); w.emit('shout', { id: a.id, cat: 'paid' }); s.good(2, 6, 3); a.pose = 'wave'; } else { w.emit('shout', { id: a.id, cat: 'unpaid' }); s.rile(7); a.pose = 'fist'; if (rng.chance(0.5)) s.witnesses.rouse(14, 1); } }, lapse: () => { s.rile(5); w.emit('shout', { id: a.id, cat: 'unpaid' }); } }); if (asked) { A.halt(a, A.facing(a)); w.emit('shout', { id: a.id, cat: 'teabill' }); } } }, end: () => { A.leave(a); if (s.prompt?.id === 'teabill') s.close(); } }); }
      case 'cow': return w.events.allowed('animal') && w.events.start('animal') ? this.run({ id, t: 22 }) : false;
      case 'busrace': { if (!w.events.allowed('busrace') || !w.events.start('busrace')) return false; this.raceIds = w.traffic.list.filter((v) => v.on && v.role === 'racer').map((v) => v.gen * 1000 + v.i); this.raceT = 55; this.raceHit = 0; return this.run({ id, t: 40 }); }
      case 'protest': { // too many cases against autos: they park across the lane
        const k = s.director.kerb(); if (!k || A.full) return false; const list: Obstacle[] = [], n = 3; for (let i = 0; i < n; i++) { const u = k.s + 13 + i * 2.6; if (u > k.seg.len - 4) break; k.seg.path.at(u, q); list.push({ x: q[0], z: q[1], r: 1.1, k: 'barrier', h: q[2], v: i }); } if (list.length < 2) return false; w.obstacles.push(...list);
        const crew: Actor[] = []; for (const b of list) { const a = A.add('driver', b.x + rng.range(-1.4, 1.4), b.z + rng.range(-1.4, 1.4), { lady: false }); a.pose = 'fist'; crew.push(a); } s.rile(12); let calm = 0;
        return this.run({ id, t: 26, tick: (dt) => { const d = Math.hypot(list[0].x - o.x, list[0].z - o.z); for (const a of crew) a.face = A.facing(a); if (rng.chance(0.3 * dt)) w.emit('shout', { id: rng.pick(crew).id, cat: 'autos' }); calm = d < 6 && o.mode === 'foot' ? calm + dt : Math.max(0, calm - dt); if (calm > 2.6) { const r = this.active.find((x) => x.id === 'protest'); if (r) r.t = 0; const b = s.engine.bonus(w.tick, 'traffic'); if (b) w.emit('pop', { text: 'talked', delta: b.delta, tone: 'good' }); s.good(4, 14, 5); } }, end: () => { w.clearObstacles(list); for (const a of crew) { A.leave(a); } } });
      }
      case 'interview': { const p = A.footSpot(9, 24, 0) ?? A.footSpot(9, 34); if (!p || s.prompt) return false; const a = A.add('press', p.x, p.z); a.pose = 'walk'; let asked = false; return this.run({ id, t: 18, patient: () => !asked && !s.listening, tick: () => { if (asked) return; if ((w.tick + 3) % 20 === 0) A.to(a, o.x, o.z, 3.1); if (A.dist(a) < 3 && s.listening) { asked = s.ask({ id: 'interview', t: 8, x: a.x, z: a.z, opts: [{ k: 'iv0', tone: 'cream' }, { k: 'iv1', tone: 'cream' }, { k: 'iv2', tone: 'cream' }], pick: (i) => { const dirty = s.engine.fakes + s.engine.bribes > 2; w.emit('beat', { id: 'laugh' }); if (i === 0) { s.warm(dirty ? 5 : -10); s.trust(dirty ? -2 : 6); w.emit('toast', { key: dirty ? 'ivLie' : 'ivTrue', tone: dirty ? 'warn' : 'good' }); } else if (i === 1) { s.warm(-9); s.rile(5); w.emit('toast', { key: 'ivJoke', tone: 'info' }); } else { s.rile(-10); s.trust(-3); w.emit('toast', { key: 'ivCry', tone: 'info' }); } s.active(); }, lapse: () => { s.warm(6); w.emit('toast', { key: 'ivSilent', tone: 'warn' }); } }); if (asked) { a.pose = 'camera'; A.halt(a, A.facing(a)); w.emit('shout', { id: a.id, cat: 'interview' }); } } }, end: () => { a.pose = 'stand'; if (s.prompt?.id === 'interview') s.close(); s.witnesses.add('invest', { a }).cool = 4; } }); }
      case 'picked': return s.crime.pickOfficer() ? this.run({ id, t: 12 }) : false;
      case 'jackpot': { // half the junction decides red is only a suggestion
        const c = w.traffic.list.filter((v) => v.on && !v.role && !v.done && v.boss < 0 && v.dir > 0 && v.mode === 'drive' && !v.seg.conn && !w.net.nodes[v.seg.to].gate && Math.hypot(v.x - o.x, v.z - o.z) < 48 && v.spec.l < 7); if (c.length < 4) return false; for (const v of c.slice(0, 6)) { v.runRed = true; v.per = 'impatient'; w.traffic.offend(v, 'REDLIGHT'); v.ev |= v.off & 4; } this.jackpot = 13; this.jackN = 0; w.emit('sound', { id: 'fanfare2' }); return this.run({ id, t: 13, tick: (dt) => (this.jackpot -= dt), end: () => (this.jackpot = 0) });
      }
      case 'rainpay': if (!s.engine.canSpecial(1, w.tick) || !w.events.allowed('rain') || !w.events.start('rain')) return false; s.engine.apply([w.tick, 'W', 1]); return this.run({ id, t: 40 });
      case 'happy': if (!s.engine.canSpecial(0, w.tick)) return false; s.engine.apply([w.tick, 'W', 0]); w.emit('beat', { id: 'happy' }); w.emit('sound', { id: 'fanfare2' }); return this.run({ id, t: 8 });
      case 'drone': return s.witnesses.drone() ? this.run({ id, t: 20 }) : false;
      case 'inspection': { // the boss from headquarters likes honest work and hates surprises
        const p = A.footSpot(14, 30, -0.1); if (!p || A.full) return false; const a = A.add('senior', p.x, p.z, { lady: false }), e0 = s.engine.cases + s.engine.arrests, d0 = s.engine.fakes + s.engine.bribes + s.engine.released; w.emit('say', { v: null, cat: 'senior', who: 'chief' }); w.emit('sound', { id: 'radio' });
        let bad = false; return this.run({ id, t: 17, tick: () => { if ((w.tick + 5) % 30 === 0) { if (A.dist(a) > 7) A.to(a, o.x, o.z, 2.6); else { A.halt(a, A.facing(a)); a.pose = 'talk'; } } if (!bad && s.risky && A.dist(a) < 20) { bad = true; s.trust(-22); w.emit('toast', { key: 'inspBad', tone: 'bad' }); w.emit('sound', { id: 'fail' }); w.emit('shout', { id: a.id, cat: 'seniorAngry' }); } }, end: () => { const good = s.engine.cases + s.engine.arrests - e0, dirt = s.engine.fakes + s.engine.bribes + s.engine.released - d0; if (!bad && good >= 1 && dirt === 0) { const r = s.engine.bonus(w.tick, 'inspection'); if (r) w.emit('pop', { text: 'inspected', delta: r.delta, tone: 'gold' }); s.good(8, 3, 15); w.emit('shout', { id: a.id, cat: 'seniorHappy' }); } else if (!bad) { s.trust(-6); w.emit('toast', { key: 'inspIdle', tone: 'warn' }); } A.leave(a); } });
      }
      case 'signal': return w.events.allowed('signalfail') && w.events.start('signalfail') ? this.run({ id, t: 32 }) : false;
      case 'adda': { const t = w.city.props.filter((x) => x.k === 'tea').map((x) => ({ x, d: Math.hypot(x.x - o.x, x.z - o.z) })).filter((x) => x.d > 10 && x.d < 46).sort((a, b) => a.d - b.d)[0]; if (!t) return false; const kinds = ['fb', 'short', 'food'] as const; for (let i = 0; i < 3; i++) { if (A.full) break; const a = A.add(kinds[i], t.x.x + Math.sin(t.x.h + (i - 1) * 0.8) * 1.9, t.x.z + Math.cos(t.x.h + (i - 1) * 0.8) * 1.9); a.pose = 'talk'; const n = s.witnesses.add(kinds[i], { a }); n.st = 'talk'; n.cool = 2 + i; } return this.run({ id, t: 24 }); }
      case 'wrongcar': { const v = w.chase.v; if (!v || !w.chase.engaged || v.boss >= 0 || this.twin) return false; const u = s.director.lane({ type: v.type, per: 'reckless', clean: true }, 18, 70); if (!u) return false; u.color = v.color; u.name = v.name; u.parts = v.parts; u.cruise = v.spec.v * 1.25; this.twin = { v: u, gen: u.gen, t: 14, wrong: 0 }; return this.run({ id, t: 14, end: () => (this.twin = null) }); }
      case 'roadblock': return w.events.allowed('construction') && w.events.start('construction') ? this.run({ id, t: 45 }) : false;
      case 'brakes': { if (w.chase.v || this.runaway) return false; const v = s.director.lane({ type: rng.pick(['leguna', 'pickup', 'van', 'cng'] as const), role: 'runaway', per: 'reckless', clean: true }, 45, 120); if (!v) return false; v.cruise = 11; v.sp = 9; this.runaway = { v, gen: v.gen, hold: 0, t: 30 }; w.emit('say', { v, cat: 'brakes' }); return this.run({ id, t: 30, end: () => { const r = this.runaway; if (r) { if (r.v.on && r.v.gen === r.gen) r.v.role = ''; if (r.t > -5) { s.trust(-4); w.emit('toast', { key: 'brakesFail', tone: 'bad' }); } this.runaway = null; } } }); }
      case 'triple': { const a = s.crime.strike(), b = s.vip.motorcade(false); if (!a && !b) return false; s.witnesses.rouse(20, 2); return this.run({ id, t: 12 }); }
    }
  }
  private father(i: number) {
    const s = this.s, w = s.w, b = this.abbu; if (!b || !b.v.on || b.v.gen !== b.gen) return; const v = b.v;
    if (i === 1) { w.emit('say', { v, cat: 'thanks' }); w.cases.dismiss(v); s.trust(b.real ? 2 : -2); s.rile(3); if (!b.real) w.emit('toast', { key: 'abbuBluffed', tone: 'warn' }); return; }
    if (i === 0) { w.player.play('phone', 0.9); w.emit('sound', { id: 'ring' }); if (b.real) { w.emit('toast', { key: 'abbuReal', tone: 'warn' }); w.emit('say', { v, cat: 'vip' }); } else { const r = s.engine.bonus(w.tick, 'bluff'); if (r) w.emit('pop', { text: 'bluff', delta: r.delta, tone: 'gold' }); w.emit('say', { v, cat: 'bluffed' }); w.traffic.offend(v, 'DOCMISMATCH', false); v.ev = v.off; s.good(1, 2, 4); } return; }
    w.traffic.offend(v, 'REFUSE', false); v.ev = v.off; w.emit('say', { v, cat: b.real ? 'vip' : 'bluffed' }); if (b.real) { s.trust(-7); w.emit('say', { v: null, cat: 'chiefVip', who: 'chief' }); }
  }

  // ---------------------------------------------------------------- hooks from the rest of the game
  /** An honest case was just written for this vehicle. */
  booked(v: Vehicle) {
    const s = this.s, w = s.w; if (this.jackpot > 0) { this.jackN++; const r = s.engine.bonus(w.tick, 'jackpot'); if (r) w.emit('pop', { text: 'jackpot', delta: r.delta, tone: 'gold' }); }
    if (this.raceT > 0 && this.raceIds.includes(v.gen * 1000 + v.i)) { this.raceHit++; if (this.raceHit >= 2) { const r = s.engine.bonus(w.tick, 'busduo'); if (r) w.emit('pop', { text: 'busduo', delta: r.delta, tone: 'gold' }); w.emit('beat', { id: 'combo' }); this.raceT = 0; } else w.emit('toast', { key: 'busOne', tone: 'good' }); }
    if (v.type === 'auto') { this.autos.push(s.secs); this.autos = this.autos.filter((t) => s.secs - t < 70); if (this.autos.length >= Math.round(4 / Math.sqrt(s.director.f.protest)) && this.start('protest')) this.autos = []; }
  }
  shooed() { const s = this.s, r = s.engine.bonus(s.w.tick, 'cow'); if (r) s.w.emit('pop', { text: 'cow', delta: r.delta, tone: 'good' }); s.good(4, 6, 5); }

  step(dt: number) {
    const s = this.s, w = s.w; this.raceT -= dt; this.happy = Math.max(0, (s.engine.special[0] - w.tick) / 60);
    for (let i = this.active.length - 1; i >= 0; i--) { const r = this.active[i]; if (r.patient?.() && (r.waited = (r.waited ?? 0) + dt) < 25) r.t += dt; r.t -= dt; r.tick?.(dt); if (r.t <= 0) { this.active.splice(i, 1); r.end?.(); w.emit('event', { id: r.id, on: false }); } }
    if (w.chase.engaged && !this.twin && w.chase.v!.crim >= 0 && w.chase.max - w.chase.left > 4 && w.rng.chance(0.05 * dt)) this.start('wrongcar');
    const T = this.twin; if (T) { if (!T.v.on || T.v.gen !== T.gen) this.twin = null; else if (w.chase.engaged && w.officer.mode === 'bike' && Math.hypot(T.v.x - w.bike.x, T.v.z - w.bike.z) < T.v.spec.l / 2 + 2.6 && w.chase.dist > 6) { T.wrong += dt; if (T.wrong > 1) { T.wrong = -4; const r = s.engine.penalty(w.tick, 'wrongcar'); w.emit('pop', { text: 'wrongcar', delta: r.delta, tone: 'bad' }); w.emit('say', { v: T.v, cat: 'innocent' }); w.chase.left = Math.max(2, w.chase.left - 4); } } }
    // riding alongside a runaway slows it to a stop
    const R = this.runaway; if (R) { R.t -= dt; const v = R.v, b = w.bike; if (!v.on || v.gen !== R.gen) { this.runaway = null; const x = this.active.find((a) => a.id === 'brakes'); if (x) x.end = undefined; } else { const d = Math.hypot(v.x - b.x, v.z - b.z); if (w.officer.mode === 'bike' && b.crash <= 0 && d < v.spec.l / 2 + 3 && Math.abs(b.v - v.sp) < 7) { R.hold += dt; v.cruise = Math.max(3, 11 - R.hold * 6); } if (R.hold > 1.3) { R.t = -99; this.runaway = null; v.role = ''; v.mode = 'pull'; v.modeT = 2; v.done = true; const r = s.engine.bonus(w.tick, 'runaway'); if (r) w.emit('pop', { text: 'runaway', delta: r.delta, tone: 'gold' }); s.good(8, 12, 10); w.emit('sound', { id: 'success' }); w.emit('beat', { id: 'saved' }); const x = this.active.find((a) => a.id === 'brakes'); if (x) { x.end = undefined; x.t = 0; } } } }
  }
}
