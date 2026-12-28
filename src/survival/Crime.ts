import { CRIMES, crimeIndex, type CrimeId } from '../../shared/survival';
import { wrap } from '../core/math';
import type { Vehicle } from '../game/types';
import type { Seg } from '../world/RoadNetwork';
import type { Actor, Cast } from './Actors';
import type { Survival } from './Survival';

const q = [0, 0, 0];
/** How each street criminal moves. Car and motorcycle thieves run in stolen vehicles instead. */
const FOOT: Partial<Record<CrimeId, { cast: Cast; pace: number; wind: number }>> = {
  phone: { cast: 'thief', pace: 5, wind: 5 }, pocket: { cast: 'pocket', pace: 4.5, wind: 5 }, bag: { cast: 'bag', pace: 4.8, wind: 5 }, extort: { cast: 'extort', pace: 4.1, wind: 4 }, bikethief: { cast: 'rider', pace: 4.7, wind: 5 },
};
type State = 'lurk' | 'run' | 'blend' | 'held' | 'jailed' | 'free';
export interface Crook { id: CrimeId; a: Actor; victim: Actor | null; st: State; t: number; grip: number; look: number; repeat: boolean; carries: boolean; trip: number; age: number }
interface BikeJob { a: Actor; st: 'sneak' | 'look' | 'kick' | 'ride'; t: number; seg: Seg | null; s: number; stall: number; sp: number }

/** Thieves, victims, pursuit, arrest, and the ones you let go who come back for more. */
export class Crime {
  readonly list: Crook[] = [];
  /** somebody (on foot, or beside a stopped vehicle) is waiting for your decision */
  held: { id: CrimeId; crook: Crook | null; v: Vehicle | null; victim: Actor | null } | null = null;
  released: { id: CrimeId; look: number }[] = [];
  bike: BikeJob | null = null; replaceT = 0;
  private bikeCd = 34; private crimes: CrimeId[] = []; private vVictim: Actor | null = null; private gone: { a: Actor; t: number }[] = [];
  constructor(private s: Survival) {}
  private get w() { return this.s.w; }
  /** nearest running criminal, for the arrow, the map and the big button */
  get runner(): Crook | null { let b: Crook | null = null, bd = 1e9; for (const c of this.list) if (c.st === 'run' || c.st === 'blend' || c.st === 'lurk') { const d = this.s.actors.dist(c.a); if (d < bd) { bd = d; b = c; } } return b; }
  /** the player is actually on somebody's heels, not merely sharing a street with a thief */
  get pursuing() { return this.list.some((c) => c.st === 'run' && this.s.actors.dist(c.a) < 16) || this.bike?.st === 'ride'; }
  get stolen() { return this.bike?.st === 'ride' || this.replaceT > 0; }

  // ---------------------------------------------------------------- setting the scene
  strike(): boolean {
    const s = this.s, w = this.w, { rng } = w, f = s.director.f, k = s.director.intensity; if (this.list.length > (k > 0.6 ? 1 : 0) || this.held || w.chase.v) return false;
    if (this.released.length && rng.chance(0.4)) return this.comeback();
    if (!this.crimes.length) this.crimes = ['phone', 'bag', 'pocket', 'moto', 'phone', 'car', 'extort', 'bag'];
    const pool: Partial<Record<CrimeId, number>> = { phone: 3 * f.crime, pocket: 2 * f.pocket, bag: 2.4 * f.crime, moto: (s.secs > 25 ? 2 : 0.6) * f.vehicleCrime, car: (s.secs > 45 ? 1.5 : 0) * f.vehicleCrime, extort: s.secs > 40 ? 1.4 * f.shop : 0, don: k > 0.55 ? 0.9 : 0 };
    return this.commit(rng.weighted(pool));
  }
  commit(id: CrimeId): boolean {
    const s = this.s, w = this.w, A = s.actors, { rng } = w; if (A.full) return false;
    if (id === 'moto' || id === 'car' || id === 'don') return this.drive(id);
    const spec = FOOT[id] ?? { cast: 'thief' as Cast, pace: 5, wind: 8 }; let p = A.footSpot(11, 24, 0.2) ?? A.footSpot(9, 32); if (!p) return false;
    if (id === 'extort') { const o = w.officer, t = w.city.props.filter((x) => (x.k === 'tea' || x.k === 'fruit' || x.k === 'hawker') && Math.hypot(x.x - o.x, x.z - o.z) < 48 && Math.hypot(x.x - o.x, x.z - o.z) > 7); if (t.length) { const x = rng.pick(t); p = { ...p, x: x.x + Math.sin(x.h) * 1.4, z: x.z + Math.cos(x.h) * 1.4 }; } }
    const victim = A.add('victim', p.x, p.z, { lady: rng.chance(0.45) }), a = A.add(spec.cast, p.x + 0.9, p.z + 0.4, { lady: false });
    const c: Crook = { id, a, victim, st: id === 'extort' ? 'lurk' : 'run', t: 0, grip: 0, look: a.look, repeat: false, carries: true, trip: -3, age: 0 }; this.list.push(c); this.begin(c, spec.pace); return true;
  }
  private begin(c: Crook, pace: number) {
    const s = this.s, w = this.w; s.stats.crimes++; if (c.st === 'run') s.actors.walk(c.a, pace, true); else { c.a.pose = 'fist'; c.a.face = c.victim ? Math.atan2(c.victim.x - c.a.x, c.victim.z - c.a.z) : 0; }
    if (c.victim) { c.victim.pose = 'point'; w.emit('shout', { id: c.victim.id, cat: `v_${c.id}` }); } w.emit('beat', { id: 'crime', x: c.a.x, z: c.a.z }); w.emit('sound', { id: 'gasp', x: c.a.x, z: c.a.z });
  }
  /** A stolen vehicle, or the neighbourhood don in his own black car. */
  private drive(id: 'moto' | 'car' | 'don'): boolean {
    const s = this.s, w = this.w, o = w.officer; if (w.chase.v) return false; let v = null as Vehicle | null;
    if (id === 'don') { v = s.director.lane({ type: 'suv', role: 'don', per: 'reckless', clean: true }, 40, 90); if (v) v.color = 0; }
    else { const want = id === 'moto' ? ['moto', 'delivery'] : ['sedan', 'suv', 'micro']; const near = w.traffic.list.filter((x) => x.on && !x.role && !x.done && x.boss < 0 && x.mode === 'drive' && x.dir > 0 && !x.seg.conn && want.includes(x.type) && x !== w.cases.target).map((x) => ({ x, d: Math.hypot(x.x - o.x, x.z - o.z) })).filter((x) => x.d > 9 && x.d < 46).sort((a, b) => a.d - b.d)[0]; v = (near?.x as Vehicle | undefined) ?? s.director.lane({ type: id === 'moto' ? 'moto' : 'sedan', per: 'reckless', clean: true }, 14, 50); }
    if (!v) return false; v.crim = crimeIndex(id); v.under = false; w.chase.begin(v); if (v.mode !== 'flee') { v.crim = -1; return false; }
    s.stats.crimes++; if (id !== 'don') { const p = s.actors.footSpot(4, 30, -0.2); if (p) { this.vVictim = s.actors.add('victim', p.x, p.z); this.vVictim.pose = 'point'; w.emit('shout', { id: this.vVictim.id, cat: `v_${id}` }); } } else w.emit('say', { v, cat: 'don' });
    w.emit('beat', { id: 'crime', x: v.x, z: v.z }); return true;
  }
  /** Someone you sold their freedom to is back, and this time it is your pocket. */
  comeback(): boolean {
    const s = this.s, w = this.w, e = s.engine, old = this.released[0]; if (!old || e.taken || e.bank < 6_000) return false; const p = s.actors.footSpot(7, 20); if (!p) return false;
    const a = s.actors.add('pocket', p.x, p.z, { look: old.look, lady: false }), c: Crook = { id: 'pocket', a, victim: null, st: 'lurk', t: 0, grip: 0, look: old.look, repeat: true, carries: false, trip: -3, age: 0 }; this.released.shift(); this.list.push(c); s.stats.crimes++; s.actors.to(a, w.officer.x, w.officer.z, 2.6); return true;
  }
  /** The same trick from a stranger. */
  pickOfficer(): boolean { if (this.s.engine.taken || this.s.engine.bank < 6_000 || this.list.length > 1) return false; this.released.unshift({ id: 'pocket', look: this.w.rng.int(0, 63) }); if (this.comeback()) { this.list[this.list.length - 1].repeat = false; return true; } this.released.shift(); return false; }

  // ---------------------------------------------------------------- every tick
  step(dt: number) {
    const s = this.s, w = this.w, A = s.actors, o = w.officer, e = s.engine, bike = o.mode === 'bike';
    for (let i = this.gone.length - 1; i >= 0; i--) if ((this.gone[i].t -= dt) <= 0) { A.drop(this.gone[i].a); this.gone.splice(i, 1); }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i], a = c.a, d = A.dist(a), spec = FOOT[c.id]!; c.t += dt; c.age += dt; const go = (st: State) => { c.st = st; c.t = 0; };
      switch (c.st) {
        case 'lurk':
          if (!c.carries) { // heading for the officer's pocket
            if (Math.floor(c.t * 3) !== Math.floor((c.t - dt) * 3)) A.to(a, o.x, o.z, 2.8); if (d < 1.1 && !bike && !e.taken && e.bank > 0) { const n = Math.min(20_000, Math.max(500, Math.round((e.bank * 0.18) / 500) * 500), e.bank); e.apply([w.tick, 'S', n]); c.carries = true; w.emit('pop', { text: 'picked', delta: -n, tone: 'bad' }); w.emit('beat', { id: 'picked' }); w.emit('say', { v: null, cat: c.repeat ? 'again' : 'picked', who: 'officer' }); go('run'); A.walk(a, spec.pace + 0.4, true); s.active(); } else if (c.t > 14 || (d < 2.2 && bike)) { go('run'); A.walk(a, spec.pace, true); }
            break;
          }
          if (d < 3.4) { go('run'); A.walk(a, spec.pace, true); w.emit('shout', { id: a.id, cat: 'crook' }); } else if (c.t > 26) this.lose(c, i); break;
        case 'run': case 'blend': {
          const k = s.director.intensity, tired = c.t > spec.wind ? Math.max(0.55, 1 - (c.t - spec.wind) * 0.06) : 1; if (a.rail) a.pace = c.st === 'blend' ? 1.4 : (spec.pace + k * 0.5) * tired * (w.rain > 0.3 ? 0.9 : 1) * (c.trip > 0 ? 0.25 : 1); c.trip -= dt; a.pose = 'walk';
          if (c.st === 'run' && c.t > 6 && d > 24 && w.rng.chance(0.22 * dt)) go('blend'); // tucks the loot away and strolls
          else if (c.st === 'blend' && (d < 7 || c.t > 9)) { go('run'); A.walk(a, spec.pace, true); }
          if (c.st === 'run' && c.t > 5 && d > 9 && !w.chase.v && c.id !== 'extort' && w.rng.chance(0.09 * dt)) { const v = this.ride(a); if (v) { v.crim = crimeIndex(c.id); w.chase.begin(v); if (v.mode === ('flee' as string)) { this.vVictim = c.victim; c.victim = null; A.drop(a); this.list.splice(i, 1); w.emit('toast', { key: 'hopped', tone: 'warn' }); continue; } v.crim = -1; } }
          if (c.victim && c.t < 3) { c.victim.face = Math.atan2(a.x - c.victim.x, a.z - c.victim.z); }
          const reach = bike ? 2.8 : 1.75, slow = bike ? Math.abs(w.bike.v) < 11 && w.bike.crash <= 0 : true; c.grip = d < reach && slow && !this.held && !s.taken ? c.grip + dt : Math.max(0, c.grip - dt); if (c.grip > (bike ? 0.28 : 0.12)) { this.hold(c); break; }
          if (d > 62 || c.age > 34 || (c.age > 20 && d > 30)) { this.lose(c, i); continue; } break;
        }
        case 'held': a.pose = 'kneel'; A.halt(a, A.facing(a)); if (d > 9) { this.held = null; s.close(); go('run'); A.walk(a, spec.pace, true); w.emit('shout', { id: a.id, cat: 'crook' }); } break;
        case 'jailed': a.pose = 'hands'; if (c.t > 2.6) { A.drop(a); this.list.splice(i, 1); } break;
        case 'free': a.pose = c.t < 0.9 ? 'wave' : 'walk'; if (c.t > 0.9 && !a.rail) A.walk(a, 3.4, true); if (c.t > 9) { A.drop(a); this.list.splice(i, 1); } break;
      }
    }
    this.bikeWatch(dt);
  }
  private ride(a: Actor): Vehicle | null { let b = null as Vehicle | null, bd = 6.5; this.w.traffic.near(a.x, a.z, 16, (v) => { if (v.role || v.done || v.boss >= 0 || v.seg.conn || v.dir < 0 || (v.type !== 'rickshaw' && v.type !== 'moto' && v.type !== 'cng' && v.type !== 'auto') || (v.mode !== 'drive' && v.mode !== 'parked')) return; const d = Math.hypot(v.x - a.x, v.z - a.z); if (d < bd) { bd = d; b = v; } }); return b; }
  private lose(c: Crook, i: number) { const s = this.s, w = this.w; s.stats.crimesLost++; w.emit('toast', { key: 'crookGone', tone: 'bad' }); w.emit('sound', { id: 'fail' }); s.rile(4); s.trust(-3); if (c.victim) this.leave(c.victim, 'sad'); s.actors.drop(c.a); this.list.splice(i, 1); if (s.engine.streak || s.engine.arrestStreak) { const r = s.engine.breakFor(w.tick, 'escape'); if (r.broke || r.shielded) w.emit('streakBreak', { shielded: r.shielded }); } }
  private leave(a: Actor, how: 'sad' | 'glad') { a.pose = how === 'glad' ? 'wave' : 'stand'; this.gone.push({ a, t: how === 'glad' ? 3.2 : 1.5 }); }

  // ---------------------------------------------------------------- caught: now what?
  private hold(c: Crook) { const w = this.w; c.st = 'held'; c.t = 0; this.held = { id: c.id, crook: c, v: null, victim: c.victim }; w.emit('sound', { id: 'success' }); w.emit('beat', { id: 'grab', x: c.a.x, z: c.a.z }); w.emit('shout', { id: c.a.id, cat: 'grabbed' }); if (w.officer.mode === 'foot') w.player.play('grab', 0.6); this.s.active(); this.decide(); }
  /** A stolen vehicle has been boxed in. */
  stopped(v: Vehicle) { this.held = { id: CRIMES[v.crim].id, crook: null, v, victim: this.vVictim }; this.vVictim = null; this.s.active(); this.w.emit('say', { v, cat: 'grabbed' }); this.decide(); }
  vehicleGone() { if (this.vVictim) { this.leave(this.vVictim, 'sad'); this.vVictim = null; } this.s.stats.crimesLost++; this.s.rile(4); this.s.trust(-3); }
  private decide(left = 9) {
    const h = this.held; if (!h) return; const c = CRIMES[crimeIndex(h.id)], at = h.crook?.a ?? h.v!;
    const ok = this.s.ask({ id: 'crook', t: left, x: at.x, z: at.z, amount: c.bribe, opts: [{ k: 'arrest', tone: 'green' }, { k: 'sell', tone: 'tea' }], pick: (i) => (i ? this.sell(left) : this.arrest()), lapse: () => this.slip() });
    if (!ok) { this.s.close(); this.decide(left); }
  }
  private slip() { const h = this.held; this.held = null; if (!h) return; if (h.crook) { h.crook.st = 'run'; h.crook.t = 0; this.s.actors.walk(h.crook.a, 5, true); this.w.emit('shout', { id: h.crook.a.id, cat: 'crook' }); } else if (h.v) { h.v.crim = -1; this.w.traffic.release(h.v); h.v.done = true; if (h.victim) this.leave(h.victim, 'sad'); this.s.stats.crimesLost++; } this.s.trust(-2); }
  private arrest() {
    const s = this.s, w = this.w, h = this.held, e = s.engine; if (!h) return; if (!e.crimeReady(w.tick)) { this.decide(4); return; } this.held = null; s.close();
    const r = e.apply([w.tick, 'A', crimeIndex(h.id)]); w.emit('case', { delta: r.delta, mult: r.mult, charges: 1, boss: -1, streak: e.streak, tier: r.tier, fake: false }); w.emit('sound', { id: 'cuffs' }); w.emit('beat', { id: 'arrest', x: w.officer.x, z: w.officer.z, n: e.arrestStreak }); w.emit('say', { v: null, cat: 'arrested', who: 'officer' }); s.seen('firstScore');
    if (e.taken) { const b = e.apply([w.tick, 'Q', 0]); w.emit('pop', { text: 'gotBack', delta: b.delta, tone: 'gold' }); }
    s.good(9, 11, h.id === 'don' ? 16 : 10); this.settle(h, true);
  }
  private sell(left: number) {
    const s = this.s, w = this.w, h = this.held, e = s.engine; if (!h) return; const i = crimeIndex(h.id), amount = Math.round((CRIMES[i].bribe * w.rng.range(0.8, 1)) / 500) * 500;
    const ok = s.begin('release', 1.15, h.v, amount, 0, () => {
      this.held = null; const r = e.apply([w.tick, 'L', amount, i]); w.emit('case', { delta: r.delta, mult: r.mult, charges: 1, boss: -1, streak: e.risk, tier: false, fake: true }); w.emit('sound', { id: 'cash' }); w.player.play('count', 1.1); s.warm(11 + i * 1.4); s.rile(18 + i * 1.5); s.trust(-6 - i * 0.6); s.lastSin = 'release'; s.active(); s.seen('firstScore');
      this.released.push({ id: h.id, look: h.crook?.look ?? w.rng.int(0, 63) }); if (h.victim) { w.emit('shout', { id: h.victim.id, cat: 'betrayed' }); s.witnesses.add('civ', { a: h.victim }).sus = 2; h.victim.pose = 'raise'; h.victim = null; } this.settle(h, false);
    }, () => this.decide(Math.max(3.5, left - 2))); if (!ok) this.decide(4);
  }
  private settle(h: NonNullable<Crime['held']>, jailed: boolean) {
    const s = this.s, w = this.w; if (h.crook) { h.crook.st = jailed ? 'jailed' : 'free'; h.crook.t = 0; } if (h.v) { h.v.crim = -1; h.v.done = true; h.v.away = 0; h.v.role = ''; if (!jailed) h.v.away = 3; }
    if (h.victim) { if (jailed) { const b = s.engine.bonus(w.tick, 'returned'); if (b) w.emit('pop', { text: 'returned', delta: b.delta, tone: 'good' }); w.emit('shout', { id: h.victim.id, cat: 'thanks' }); this.leave(h.victim, 'glad'); } else this.leave(h.victim, 'sad'); }
  }

  // ---------------------------------------------------------------- hands off the motorcycle
  private bikeWatch(dt: number) {
    const s = this.s, w = this.w, A = s.actors, o = w.officer, b = w.bike, { rng } = w;
    if (this.replaceT > 0 && (this.replaceT -= dt) <= 0) { w.player.bring(); w.emit('toast', { key: 'bikeNew', tone: 'good' }); }
    const j = this.bike;
    if (!j) {
      const away = Math.hypot(o.x - b.x, o.z - b.z); if (o.mode !== 'foot' || this.replaceT > 0) return; this.bikeCd -= dt * (away > 14 ? 1.6 : 0.8);
      if (this.bikeCd > 0 || away < 4.5 || s.director.quiet || this.pursuing || w.chase.v || A.full) return; this.bikeCd = rng.range(55, 85);
      const h = rng.range(-3, 3), p = { x: b.x + Math.sin(h) * 11, z: b.z + Math.cos(h) * 11 }; w.net.confine(p, 0.5); const a = A.add('rider', p.x, p.z, { lady: false }); A.to(a, b.x, b.z, 2.1); this.bike = { a, st: 'sneak', t: 0, seg: null, s: 0, stall: 0, sp: 0 }; return;
    }
    j.t += dt; const a = j.a, da = A.dist(a), scare = () => { this.bike = null; const c: Crook = { id: 'bikethief', a, victim: null, st: 'run', t: 0, grip: 0, look: a.look, repeat: false, carries: true, trip: -3, age: 0 }; a.pose = 'walk'; a.y = 0; this.list.push(c); s.stats.crimes++; A.walk(a, 5, true); w.emit('shout', { id: a.id, cat: 'crook' }); };
    if (j.st !== 'ride' && (o.mode === 'bike' || da < 3)) { if (da < 14) scare(); else { A.drop(a); this.bike = null; } return; }
    switch (j.st) {
      case 'sneak': if (Math.hypot(a.x - b.x, a.z - b.z) < 1.5 || j.t > 9) { j.st = 'look'; j.t = 0; A.halt(a); w.emit('toast', { key: 'bikeEyed', tone: 'warn' }); w.emit('sound', { id: 'tick' }); } break;
      case 'look': a.h = wrap(Math.sin(j.t * 3.4) * 1.6 + b.h); a.pose = 'talk'; if (j.t > 2.6) { j.st = 'kick'; j.t = 0; a.pose = 'ride'; w.emit('sound', { id: 'kick' }); } break;
      case 'kick': a.x = b.x; a.z = b.z; a.h = b.h; if (j.t > 1.1) {
        j.st = 'ride'; j.t = 0; let bd = 1e9; for (const seg of w.net.laneSegs) if (seg.lane === 0 && seg.len > 14) { seg.path.project(b.x, b.z, q); if (q[0] < bd) { bd = q[0]; j.seg = seg; j.s = Math.min(seg.len - 1, Math.max(1, q[1])); } }
        s.stats.crimes++; w.emit('beat', { id: 'bikeStolen' }); w.emit('say', { v: null, cat: 'mybike', who: 'officer' }); w.player.play('panic', 1.1); w.emit('shout', { id: a.id, cat: 'crook' }); s.active();
      } break;
      case 'ride': { // he has never ridden one of these before
        const seg = j.seg!; j.stall -= dt; if (j.stall < -3.2 && rng.chance(0.5 * dt)) { j.stall = rng.range(1, 1.9); w.emit('sound', { id: 'stall', x: b.x, z: b.z }); }
        j.sp += ((j.stall > 0 ? 0.6 : 5.4 + s.director.intensity * 0.7) - j.sp) * Math.min(1, 2.6 * dt); j.s += j.sp * dt; if (j.s >= seg.len) { const n = seg.next.filter((x) => x.turn !== 'U'); if (!n.length || (seg.next.length && w.net.nodes[seg.to]?.gate)) { this.bikeLost(); return; } j.seg = seg.conn ? seg.next[0] : rng.pick(n); j.s = 0; }
        j.seg!.path.at(Math.min(j.s, j.seg!.len), q); const wob = Math.sin(j.t * 5) * (j.stall > 0 ? 0.05 : 0.35); b.px = b.x; b.pz = b.z; b.ph = b.h; b.x += (q[0] + Math.cos(q[2]) * wob - b.x) * Math.min(1, 7 * dt); b.z += (q[1] - Math.sin(q[2]) * wob - b.z) * Math.min(1, 7 * dt); b.h = wrap(b.h + wrap(q[2] + wob * 0.3 - b.h) * Math.min(1, 6 * dt)); b.vh = b.h; b.roll += j.sp * dt; b.lean = wob * 0.4; b.v = 0;
        a.px = a.x; a.pz = a.z; a.ph = a.h; a.x = b.x; a.z = b.z; a.h = b.h;
        const d = Math.hypot(o.x - b.x, o.z - b.z); if (d < 2.1) { this.bike = null; const r = s.engine.bonus(w.tick, 'bikeback'); if (r) w.emit('pop', { text: 'bikeBack', delta: r.delta, tone: 'gold' }); w.emit('beat', { id: 'bikeBack' }); a.pose = 'dizzy'; a.x = a.tx = b.x + Math.cos(b.h) * 1.1; a.z = a.tz = b.z - Math.sin(b.h) * 1.1; s.good(3, 5, 6); w.player.play('celebrate', 1.1); const c: Crook = { id: 'bikethief', a, victim: null, st: 'held', t: 0, grip: 0, look: a.look, repeat: false, carries: true, trip: -3, age: 0 }; this.list.push(c); if (!this.held) this.hold(c); }
        else if (j.t > 24 || d > 95) this.bikeLost(); break;
      }
    }
  }
  /** A whistle this close makes a runner stumble and a bike thief stall. */
  whistled() { const r = this.runner; if (r?.st === 'run' && r.trip < -3 && this.s.actors.dist(r.a) < 22) { r.trip = 1.1; this.w.emit('shout', { id: r.a.id, cat: 'crook' }); } const j = this.bike; if (j?.st === 'ride' && Math.hypot(this.w.officer.x - this.w.bike.x, this.w.officer.z - this.w.bike.z) < 26) { j.stall = 2.2; this.w.emit('sound', { id: 'stall' }); } }
  private bikeLost() { const w = this.w, b = w.bike; if (this.bike) this.s.actors.drop(this.bike.a); this.bike = null; this.s.stats.bikeLost++; b.x = b.px = 9999; b.z = b.pz = 9999; this.replaceT = 8; const r = this.s.engine.penalty(w.tick, 'repair'); w.emit('pop', { text: 'bikeGone', delta: r.delta, tone: 'bad' }); w.emit('say', { v: null, cat: 'bikeGone', who: 'officer' }); this.s.trust(-4); }
}
