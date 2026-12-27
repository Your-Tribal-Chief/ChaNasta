import { clamp, segHitsObb, wrap } from '../core/math';
import type { Ped, Vehicle } from '../game/types';
import type { Actor, Pose } from './Actors';
import type { Survival } from './Survival';

export type WitnessKind = 'tv' | 'invest' | 'vlog' | 'fb' | 'short' | 'food' | 'civ' | 'shop' | 'under' | 'drone';
export type WitnessState = 'idle' | 'walk' | 'patrol' | 'talk' | 'notice' | 'look' | 'approach' | 'raise' | 'record' | 'follow' | 'publish' | 'leave';
export interface WitnessSpec { range: number; fov: number; eye: number; need: number; react: number; hold: number; bold: number }
const R = Math.PI / 180;
/** Range in metres, field of view, lens height, seconds of footage needed, seconds to get the camera up, seconds it stays up, how readily they turn to look. */
export const WITNESS: Record<WitnessKind, WitnessSpec> = {
  tv: { range: 41, fov: 76 * R, eye: 2.75, need: 0.7, react: 0.6, hold: 9, bold: 1 },
  invest: { range: 34, fov: 58 * R, eye: 1.62, need: 0.62, react: 0.75, hold: 8, bold: 1.3 },
  vlog: { range: 25, fov: 84 * R, eye: 1.5, need: 0.72, react: 0.6, hold: 6, bold: 0.9 },
  fb: { range: 21, fov: 70 * R, eye: 1.75, need: 0.75, react: 0.75, hold: 7, bold: 1 },
  short: { range: 16, fov: 66 * R, eye: 1.62, need: 0.7, react: 0.65, hold: 5, bold: 1.1 },
  food: { range: 15, fov: 70 * R, eye: 1.6, need: 0.8, react: 0.85, hold: 5, bold: 0.6 },
  civ: { range: 12, fov: 62 * R, eye: 1.55, need: 0.8, react: 0.9, hold: 5, bold: 0.8 },
  shop: { range: 14, fov: 72 * R, eye: 1.55, need: 0.8, react: 0.9, hold: 6, bold: 0.7 },
  under: { range: 7, fov: 360 * R, eye: 1.2, need: 0.68, react: 0, hold: 99, bold: 0 },
  drone: { range: 27, fov: 120 * R, eye: 9, need: 0.85, react: 1.2, hold: 8, bold: 1 },
};
export interface Witness {
  id: number; kind: WitnessKind; a: Actor | null; v: Vehicle | null; gen: number; ped: Ped | null;
  x: number; y: number; z: number; yaw: number;
  st: WitnessState; t: number; rec: boolean; sees: boolean; blocked: boolean; film: number; filmOf: number; sus: number; cool: number; channel: number; met: boolean; vx: number; vz: number; life: number;
}
interface Blocker { x: number; z: number; hl: number; hw: number; h: number; ht: number }

/** Height-aware sight line: a car hides nothing from a van's roof camera, a bus hides everything behind it. Pure geometry. */
export function lensSees(s: { x: number; y: number; z: number; yaw: number; range: number; fov: number }, tx: number, tz: number, blockers: readonly Blocker[], ty = 1.15) {
  const dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz);
  if (d > s.range) return false;
  if (d > 1.2 && s.fov < 6 && Math.abs(wrap(Math.atan2(dx, dz) - s.yaw)) > s.fov / 2) return false;
  for (const b of blockers) {
    const k = clamp(((b.x - s.x) * dx + (b.z - s.z) * dz) / (d * d || 1), 0, 1); if (b.ht < s.y + (ty - s.y) * k) continue;
    if (segHitsObb(s.x, s.z, tx, tz, b.x, b.z, b.hl, b.hw, b.h)) return false;
  }
  return true;
}

/** Ten kinds of people (and one machine) who might film you, and one shared rule for what counts as evidence. */
export class Witnesses {
  readonly list: Witness[] = [];
  /** how much of the current misdeed the best-placed camera has, 0 to 1 */
  evidence = 0; by: Witness | null = null;
  sinceEncounter = 0;
  private ids = 0; private tick = 0; private near: Blocker[] = []; private nearT = 0;
  constructor(private s: Survival) {}
  private get w() { return this.s.w; }
  private fog() { return (this.w.fog > 0.3 ? 0.65 : 1) * (this.w.rain > 0.3 ? 0.88 : 1); }
  range(k: WitnessKind) { return WITNESS[k].range * this.fog(); }
  dist(n: Witness) { const o = this.w.officer; return Math.hypot(n.x - o.x, n.z - o.z); }
  count(r = 45) { let n = 0; for (const x of this.list) if (x.kind !== 'under' && this.dist(x) < r) n++; return n; }
  watching() { return this.list.some((n) => n.rec && n.sees); }
  /** The camera to warn about: whoever is filming the officer, otherwise the nearest one. */
  threat(): { n: Witness; d: number } | null { let b: Witness | null = null, bs = 1e9; for (const n of this.list) { if (n.kind === 'under') continue; const d = this.dist(n), k = d - (n.rec && n.sees ? 60 : n.rec ? 14 : 0); if (d < 62 && k < bs) { bs = k; b = n; } } return b ? { n: b, d: this.dist(b) } : null; }

  add(kind: WitnessKind, o: { a?: Actor; v?: Vehicle; ped?: Ped; x?: number; z?: number }): Witness {
    const b = o.a ?? o.v ?? o.ped ?? { x: o.x ?? 0, z: o.z ?? 0, h: 0 };
    const n: Witness = { id: ++this.ids, kind, a: o.a ?? null, v: o.v ?? null, gen: o.v?.gen ?? 0, ped: o.ped ?? null, x: b.x, y: WITNESS[kind].eye, z: b.z, yaw: b.h, st: 'walk', t: 0, rec: false, sees: false, blocked: false, film: 0, filmOf: 0, sus: 0, cool: this.w.rng.range(0, 2), channel: this.w.rng.int(0, 4), met: false, vx: 0, vz: 0, life: 0 };
    this.list.push(n); return n;
  }
  private drop(i: number) { const n = this.list[i]; if (n.a) this.s.actors.drop(n.a); if (n.ped) { n.ped.cam = 0; n.ped.busy = false; } this.list.splice(i, 1); }
  wipe() { for (const n of this.list) { n.film = 0; n.filmOf = 0; } this.evidence = 0; this.by = null; }

  // ---------------------------------------------------------------- arrivals
  /** Someone with a camera walks in from down the street. Never closer than their own range plus a margin. */
  arrive(kind: 'invest' | 'fb' | 'short' | 'food'): Witness | null {
    const w = this.w, lo = Math.max(17, Math.min(28, WITNESS[kind].range + 2)); if (this.s.actors.full) return null;
    let p = this.s.actors.footSpot(lo, 46, w.rng.chance(0.6) ? 0.1 : -2);
    if (kind === 'food') { const o = w.officer, tea = w.city.props.filter((q) => q.k === 'tea' && Math.hypot(q.x - o.x, q.z - o.z) < 70 && Math.hypot(q.x - o.x, q.z - o.z) > 16)[0]; if (tea && p) p = { ...p, x: tea.x + Math.sin(tea.h) * 1.3, z: tea.z + Math.cos(tea.h) * 1.3 }; }
    if (!p) return null; const a = this.s.actors.add(kind, p.x, p.z, { lady: kind === 'food' ? w.rng.chance(0.6) : w.rng.chance(0.35) });
    const n = this.add(kind, { a }); n.st = 'approach'; this.s.actors.to(a, w.officer.x, w.officer.z, 1.9); return n;
  }
  /** Turn a passer-by who is already there into somebody with a phone. */
  recruit(r = 26, min = 5): Witness | null {
    const w = this.w, o = w.officer, c = w.peds.list.filter((p) => !p.kid && !p.busy && !p.cam && p.st !== 'cross' && Math.hypot(p.x - o.x, p.z - o.z) < r && Math.hypot(p.x - o.x, p.z - o.z) > min);
    if (!c.length) return null; const n = this.add('civ', { ped: w.rng.pick(c) }); n.cool = 0; return n;
  }
  vlogger(): Witness | null { const v = this.s.director.lane({ type: 'moto', role: 'vlogger', per: 'lawful', clean: true }, 45, 120); return v ? this.add('vlog', { v }) : null; }
  tv() { const v = this.s.director.lane({ type: 'news', role: 'news', per: 'lawful', clean: true }, 55, 130); if (!v) return null; v.goal = -1; const n = this.add('tv', { v }); w_channel(n, v); this.w.press.add(v, 'investigate'); return n; }
  drone(): Witness | null { const w = this.w, o = w.officer, a = w.rng.range(-3, 3); if (this.list.some((n) => n.kind === 'drone')) return null; const n = this.add('drone', { x: o.x + Math.sin(a) * 58, z: o.z + Math.cos(a) * 58 }); n.st = 'approach'; w.emit('toast', { key: 'drone', tone: 'warn' }); w.emit('sound', { id: 'drone' }); return n; }
  shop(): Witness | null { const w = this.w, o = w.officer, t = w.city.props.filter((q) => (q.k === 'tea' || q.k === 'fruit' || q.k === 'hawker') && Math.hypot(q.x - o.x, q.z - o.z) < 60 && Math.hypot(q.x - o.x, q.z - o.z) > 9 && !this.list.some((n) => n.kind === 'shop' && Math.hypot(n.x - q.x, n.z - q.z) < 4)); if (!t.length || this.s.actors.full) return null; const p = w.rng.pick(t), a = this.s.actors.add('shop', p.x - Math.sin(p.h) * 0.2, p.z - Math.cos(p.h) * 0.2, { h: p.h, ghost: true }); a.face = p.h; return this.add('shop', { a }); }
  /** Something just happened: a few people nearby reach for their cameras. */
  rouse(r: number, n: number) { const c = this.list.filter((x) => x.kind !== 'under' && x.kind !== 'tv' && this.dist(x) < r + 14 && !x.rec && x.st !== 'raise'); c.sort((a, b) => this.dist(a) - this.dist(b)); for (const x of c.slice(0, n)) { x.sus += 0.7; if (x.st !== 'record') { x.st = 'notice'; x.t = 0; } } for (let k = c.length; k < n; k++) this.recruit(r); }
  /** After a misdeed that some camera half saw, its owner stays interested. */
  gossip() { for (const n of this.list) if (this.dist(n) < WITNESS[n.kind].range + 8) n.sus = Math.min(2, n.sus + 0.35 + this.s.level * 0.08); }

  // ---------------------------------------------------------------- every tick
  step(dt: number) {
    const w = this.w, o = w.officer; this.tick++; this.sinceEncounter += dt;
    if ((this.nearT -= dt) <= 0) { this.nearT = 0.1; this.near.length = 0; for (const b of w.city.boxes) if (Math.abs(b.x - o.x) < 62 && Math.abs(b.z - o.z) < 62) this.near.push(b); w.traffic.near(o.x, o.z, 46, (v) => { if (v.spec.h > 1.45 && v !== this.act()) this.near.push({ x: v.x, z: v.z, hl: v.spec.l / 2, hw: v.spec.w / 2, h: v.h, ht: v.spec.h }); }); }
    const act = this.s.risky; let best = 0, by: Witness | null = null;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const n = this.list[i]; n.t += dt; n.life += dt; n.cool -= dt; n.sus = Math.max(0, n.sus - dt * 0.12);
      if (!this.sync(n, dt)) { this.drop(i); continue; }
      if (n.kind !== 'tv' && n.kind !== 'under') this.brain(n, dt);
      const range = this.range(n.kind), d = this.dist(n);
      if ((this.tick + n.id) % 5 === 0 || act) { const inR = n.rec && d < range; n.sees = inR && lensSees({ x: n.x, y: n.y, z: n.z, yaw: n.yaw, range, fov: WITNESS[n.kind].fov }, o.x, o.z, n.v ? this.near.filter((b) => b.x !== n.v!.x || b.z !== n.v!.z) : this.near); n.blocked = inR && !n.sees; }
      if (n.rec && d < range + 4) { if (!n.met) { n.met = true; this.s.stats.encounters++; w.stats.press++; w.emit('toast', { key: `cam_${n.kind}`, tone: 'warn' }); w.emit('sound', { id: 'cameraNear' }); if (n.kind !== 'under') w.emit('shout', { id: n.a?.id ?? -1, cat: n.kind === 'tv' || n.kind === 'invest' ? 'press' : n.kind === 'civ' || n.kind === 'shop' ? 'civ' : 'creator' }); } this.sinceEncounter = 0; if (n.sees) this.s.seen('firstDanger'); }
      if (d < 45 && n.kind !== 'under') this.s.seen('firstWitness');
      // evidence belongs to one act: a different act starts from nothing
      if (act && n.filmOf !== act) { n.film = 0; n.filmOf = act; }
      if (act) { n.film = n.sees ? n.film + dt : Math.max(0, n.film - dt * 2); const k = n.film / WITNESS[n.kind].need; if (k > best) { best = k; by = n; } }
    }
    this.evidence = act ? Math.min(1, best) : 0; this.by = act ? by : null;
    if (act && best >= 1 && by) this.s.caught(by);
  }
  private act() { return this.s.act?.v ?? this.w.cases.focus; }

  /** Where is this camera now, and does it still exist? */
  private sync(n: Witness, dt: number): boolean {
    const w = this.w;
    if (n.a) { n.x = n.a.x; n.z = n.a.z; if (n.kind !== 'shop' && this.dist(n) > 85) return false; if (n.kind === 'shop' && this.dist(n) > 95) return false; }
    else if (n.ped) { if (!w.peds.list.includes(n.ped) || this.dist(n) > 60) return false; n.x = n.ped.x; n.z = n.ped.z; }
    else if (n.v) {
      if (!n.v.on || n.v.gen !== n.gen || this.dist(n) > 220) return false; n.x = n.v.x; n.z = n.v.z;
      if (n.kind === 'tv') { const p = w.press.vans.find((x) => x.v === n.v); if (!p) return false; n.yaw = p.yaw; n.rec = p.rec; n.st = p.st === 'record' ? 'record' : p.st === 'patrol' ? 'patrol' : 'approach'; }
      if (n.kind === 'under') { n.rec = n.v.mode === 'stopped'; n.yaw = 0; }
    } else { // the drone: drifts after the officer, slower than a motorcycle
      const o = w.officer, tx = o.x + Math.sin(n.life * 0.5) * 11, tz = o.z + Math.cos(n.life * 0.5) * 11, dx = (n.st === 'leave' ? n.x * 2 - o.x : tx) - n.x, dz = (n.st === 'leave' ? n.z * 2 - o.z : tz) - n.z, d = Math.hypot(dx, dz) || 1, v = Math.min(7.5, d);
      n.vx += ((dx / d) * v - n.vx) * Math.min(1, 1.4 * dt); n.vz += ((dz / d) * v - n.vz) * Math.min(1, 1.4 * dt); n.x += n.vx * dt; n.z += n.vz * dt; n.y = 9 + Math.sin(n.life * 1.3) * 0.5; if (n.st === 'leave' && this.dist(n) > 70) return false;
    }
    return true;
  }
  /** Is there something worth pointing a lens at? */
  private scene() { const w = this.w, s = this.s; return s.act ? 3 : w.cases.focus ? 1 : s.crime.held ? 1.6 : s.crowd.chasing ? 1.4 : w.chase.engaged || s.crime.pursuing ? 1.2 : 0.25; }

  private brain(n: Witness, dt: number) {
    const s = this.s, w = this.w, o = w.officer, A = s.actors, S = WITNESS[n.kind], d = this.dist(n), k = s.director.intensity, go = (st: WitnessState) => { n.st = st; n.t = 0; }, turn = (to: number, sp: number) => { n.yaw = wrap(n.yaw + clamp(wrap(to - n.yaw), -sp * dt, sp * dt)); };
    const me = Math.atan2(o.x - n.x, o.z - n.z), pose = (p: Pose) => { if (n.a) n.a.pose = p; }, stay = (face: number | null) => { if (n.a && n.kind !== 'shop') A.halt(n.a, face); else if (n.a) n.a.face = face ?? n.a.face; if (n.ped) { n.ped.busy = true; if (face !== null) n.ped.h = wrap(n.ped.h + wrap(face - n.ped.h) * Math.min(1, 6 * dt)); } };
    const camPose: Pose = n.kind === 'invest' ? 'camera' : n.kind === 'fb' ? 'selfie' : 'phone', keen = S.bold * (0.35 + this.scene() * 0.5 + s.heat / 130 + n.sus * 0.6 + k * 0.4), reach = S.range * this.fog();
    n.rec = n.st === 'record' || (n.st === 'follow' && n.t > 0.3);
    switch (n.st) {
      case 'idle': case 'walk': case 'patrol': case 'talk': {
        if (n.v) turn(n.v.h, 4); else if (n.a) { turn(n.a.h, 4); if (!n.a.go && n.kind !== 'shop' && n.t > 3) { A.walk(n.a, 1.3); n.t = 0; } if (n.st === 'talk') pose('talk'); }
        else if (n.ped) { n.ped.busy = false; n.ped.cam = 0; turn(n.ped.h, 6); if (n.life > 14 && n.cool > 0) { n.life = 0; } }
        if (n.cool <= 0 && d < reach + 6 && w.rng.chance(keen * 0.55 * dt)) go('notice');
        // people with an audience keep drifting towards the action
        else if (n.a && n.kind !== 'shop' && n.kind !== 'food' && d > reach * 0.85 && w.rng.chance((0.25 + s.heat / 200) * dt)) go('approach');
        break;
      }
      case 'approach':
        if (n.kind === 'drone') { turn(me, 3); if (d < reach - 5) go('raise'); break; }
        if (n.a) { if (Math.floor(n.t * 2) !== Math.floor((n.t - dt) * 2)) A.to(n.a, o.x, o.z, s.level >= 4 && n.kind === 'invest' ? 3.4 : 2); turn(n.a.h, 5); if (d < reach * 0.72) { A.halt(n.a, me); go(this.scene() > 0.9 || n.sus > 0.4 ? 'notice' : 'talk'); n.cool = Math.min(n.cool, 1.2); } else if (n.t > 22) go('walk'); }
        else go('walk'); break;
      case 'notice': stay(me); turn(me, 5); pose('stand'); if (n.v) n.v.cruise = 4; if (n.t > 0.45) go('look'); break;
      case 'look': stay(me); turn(me, 5); if (n.t > 0.4) { if (d < reach + 7) go('raise'); else { n.cool = 2; go('walk'); } } break;
      case 'raise': // the visible warning: a phone goes up, a lens swings round
        stay(me); turn(me, 5); pose('raise'); if (n.ped) n.ped.cam = 1; if (n.t > S.react * (1.15 - 0.25 * k)) { go('record'); if (n.ped) n.ped.cam = 2; w.emit('sound', { id: 'camUp', x: n.x, z: n.z }); } break;
      case 'record': stay(me); turn(me, n.kind === 'drone' ? 1.6 : 2.4); pose(camPose); if (n.ped) n.ped.cam = 2; if (n.v) { n.v.cruise = d < 14 ? 1.5 : 4.5; }
        if (n.t > S.hold * (0.75 + k * 0.4 + n.sus * 0.3)) go('publish');
        else if (d > reach + 5 && n.t > 0.8) go(s.level >= 4 && n.a && n.kind !== 'shop' && n.kind !== 'food' ? 'follow' : 'publish'); break;
      case 'follow': if (n.a) { A.to(n.a, o.x, o.z, 3.2 + k); pose(camPose); turn(me, 2.2); } if (d < reach * 0.7) go('record'); else if (n.t > 9 || d > 60) go('publish'); break;
      case 'publish': stay(null); pose('phone'); if (n.ped) n.ped.cam = 1; if (n.t > 1.3) { n.cool = w.rng.range(5, 9) * (1.25 - k * 0.6); if (n.ped) { n.ped.cam = 0; n.ped.busy = false; } if (n.v) n.v.cruise = n.v.spec.v * 0.8; if (n.kind === 'drone') go(n.life > 34 ? 'leave' : 'approach'); else if (n.a && n.kind !== 'shop' && n.life > 60) go('leave'); else { pose('stand'); go(n.kind === 'shop' || n.kind === 'food' ? 'idle' : 'walk'); } } break;
      case 'leave': if (n.a && !n.a.rail) { pose('stand'); A.walk(n.a, 1.6, true); } if (n.t > 25) { n.life = 0; go('walk'); } break;
    }
  }
}
/** The bulletin names the channel painted on the van. */
const w_channel = (n: Witness, v: Vehicle) => { n.channel = v.name % 5; };
