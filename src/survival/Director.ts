import { clamp } from '../core/math';
import type { Vehicle } from '../game/types';
import type { Seg } from '../world/RoadNetwork';
import type { SpawnOpts } from '../world/TrafficSystem';
import type { Survival } from './Survival';

const q = [0, 0, 0];
/** How each map leans. Numbers multiply the ordinary chance of that kind of trouble. */
export const FLAVOUR: Record<string, Partial<Record<'crime' | 'vehicleCrime' | 'vip' | 'cams' | 'vlog' | 'crowd' | 'protest' | 'race' | 'pocket' | 'ambulance' | 'fast' | 'shop' | 'boss', number>>> = {
  mirpur10: { protest: 3, crowd: 1.15 }, technical: { race: 2.6, vehicleCrime: 2 }, farmgate: { race: 2, cams: 1.15, crowd: 1.1 }, gulistan: { shop: 2, crowd: 1.4, pocket: 1.6 }, hatirjheel: { vlog: 2.6, fast: 1.8 }, dhanmondi27: { vip: 1.7 },
  newmarket: { cams: 1.35, pocket: 2.4, shop: 1.8 }, uttara: { fast: 1.7 }, kuril: { vehicleCrime: 2.2, boss: 1.6, fast: 1.5 }, jahangir: { vip: 2.6 }, puran: { crowd: 1.5, crime: 1.4 }, mirpurroad: { ambulance: 2.6 },
};

/**
 * The one place that decides how hard the street pushes back. It looks at how long the player has lasted, how rich and
 * how hot they are and how they are coping, and turns that into an intensity from 0 to 1 that every other system reads.
 */
export class Director {
  intensity = 0;
  readonly f: Record<'crime' | 'vehicleCrime' | 'vip' | 'cams' | 'vlog' | 'crowd' | 'protest' | 'race' | 'pocket' | 'ambulance' | 'fast' | 'shop' | 'boss', number>;
  private hailT = 0; private camT: number; private crimeT: number; private vipT: number; private spice: number; private recent = 0; private lastScore = 0; private opened = false; private dry = 0; private chaosT: number; private tripleT = 150; private gapT = 0;
  constructor(private s: Survival) {
    const { rng, mode } = s.w, F = FLAVOUR[s.w.def.id] ?? {}; const d = { crime: 1, vehicleCrime: 1, vip: 1, cams: 1, vlog: 1, crowd: 1, protest: 1, race: 1, pocket: 1, ambulance: 1, fast: 1, shop: 1, boss: 1 }; this.f = { ...d, ...F };
    if (mode === 'vip') this.f.vip *= 2.6; if (mode === 'highway') { this.f.vehicleCrime *= 2.4; this.f.fast *= 1.6; } if (mode === 'eid') this.f.crowd *= 1.2;
    // the first twenty seconds belong to the first car, the whistle and the first camera
    this.camT = rng.range(3.5, 7); this.crimeT = rng.range(20, 25); this.vipT = rng.range(32, 42); this.chaosT = rng.range(28, 38); this.spice = rng.range(6, 9.5);
  }
  get stage() { const t = this.s.secs; return t < 15 ? 0 : t < 30 ? 1 : t < 60 ? 2 : t < 120 ? 3 : t < 180 ? 4 : 5; }
  /** Cameras that ought to be around. High heat brings many, but never more than the phone can animate. */
  get wanted() { const l = this.s.level, t = this.s.secs; return Math.min(10, (t < 6 ? 1 : t < 15 ? 2 : [2.4, 3.4, 4.6, 6, 7.5][l - 1] + this.intensity * 1.6) * this.f.cams); }

  step(dt: number) {
    const s = this.s, w = s.w, e = s.engine, t = s.secs, { rng } = w;
    if (!this.opened) { this.opened = true; this.opening(); }
    this.recent += (e.score - this.lastScore) - this.recent * dt * 0.05; this.lastScore = e.score;
    // time does most of the work; wealth and heat add to it; somebody who is struggling gets a breather
    const time = 1 - Math.exp(-t / 95), rich = clamp(this.recent / 260_000, 0, 1), sin = clamp((e.fakes + e.bribes * 0.7 + e.released * 1.6) / 26, 0, 1), rough = s.job < 30 || s.anger > 85 ? 0.12 : 0;
    this.intensity = clamp(time * 0.72 + rich * 0.16 + sin * 0.12 + (s.heat / 100) * 0.1 - rough, 0, 1);
    this.hail(dt); this.cameras(dt);
    this.gapT -= dt; this.crimeT -= dt; this.vipT -= dt; this.chaosT -= dt; if (this.quiet) return; // incidents fall due as before; they only wait for a free moment
    if (this.crimeT <= 0 && this.free) { const ok = s.crime.strike(); if (ok) this.began(); this.crimeT = ok ? rng.range(23, 36) * (1.2 - this.intensity * 0.5) / this.f.crime : 2.5; }
    if (this.vipT <= 0 && this.free) { const ok = s.vip.motorcade(rng.chance(0.3)); if (ok) this.began(); this.vipT = ok ? rng.range(38, 62) * (1.15 - this.intensity * 0.35) / this.f.vip : 5; }
    if (this.chaosT <= 0 && this.free) { const ok = s.chaos.any(); if (ok) this.began(); this.chaosT = ok ? rng.range(15, 25) * (1.15 - this.intensity * 0.35) : 3; }
    if (this.intensity > 0.7 && (this.tripleT -= dt) <= 0 && this.free) this.tripleT = s.chaos.start('triple') ? rng.range(90, 140) : 8;
  }
  /** Moments when piling on another incident would be unreadable: the player already has something that needs both thumbs. */
  get quiet() { const s = this.s, w = s.w; return s.taken || s.crowd.chasing || w.chase.engaged || s.crime.pursuing || !!s.crime.held || !!s.chaos.brakeless || (w.missions.active && this.intensity < 0.75); }
  /** One incident at a time, with room to understand it before the next: eight seconds early on, three when the street is wild. */
  get free() { return !this.quiet && this.gapT <= 0; }
  began() { this.gapT = 8 - this.intensity * 5; }

  // ---------------------------------------------------------------- something to do, always
  /** The first car is already standing there; the second one comes over by itself with money in its hand. */
  private opening() {
    const { w } = this.s, { rng } = w; if (w.officer.mode === 'bike') return;
    const k = rng.pick([['moto', 'HELMET'], ['moto', 'TRIPLE'], ['delivery', 'PHONE'], ['cng', 'NOPLATE'], ['sedan', 'PHONE'], ['auto', 'OVERLOAD'], ['sedan', 'NOPLATE']] as const), p = this.kerb(); if (!p) return;
    for (const v of w.traffic.list) if (v.on && v.seg === p.seg && Math.abs(v.s - p.s) < 7) w.traffic.remove(v);
    const v = w.traffic.spawn(p.seg, p.s, { type: k[0], per: 'nervous', clean: true }); if (!v) return; w.traffic.offend(v, k[1], false); v.ev = v.off; v.mode = 'stopped'; v.stopReqT = 1; v.lat = v.latTo = p.seg.w / 2 - v.spec.w / 2 + 0.45; this.hailT = rng.range(2.4, 3.6);
  }
  /** The bit of kerb lane beside the officer. */
  kerb(): { seg: Seg; s: number } | null {
    const { w } = this.s, o = w.officer; let best: { seg: Seg; s: number } | null = null, bd = this.s.idle > 4 ? 18 : 9;
    for (const seg of w.net.laneSegs) { if (seg.lane !== 0 || seg.len < 22) continue; seg.path.project(o.x, o.z, q); const s = clamp(q[1], 9, seg.len - 9); if (q[0] < bd && Math.abs(s - q[1]) < 9) { bd = q[0]; best = { seg, s }; } }
    return best;
  }
  /** Wave somebody over so there is always a decision within reach, without ever parking two rows deep. */
  private hail(dt: number) {
    const s = this.s, w = s.w, { rng } = w, o = w.officer; this.hailT -= dt; this.spice -= dt;
    const waiting = w.traffic.list.filter((v) => v.on && !v.done && !v.role && (v.mode === 'stopped' || (v.mode === 'pull' && v.curb >= 0)) && Math.hypot(v.x - o.x, v.z - o.z) < 26).length;
    if (this.hailT > 0 || o.mode !== 'foot' || waiting > (this.intensity > 0.5 ? 1 : 0) || w.chase.v || s.crime.pursuing || s.crime.held || s.crowd.chasing || s.vip.near) return; // nobody is waved over while a convoy needs an answer
    const k = this.kerb(); if (!k) { this.hailT = 0.8; return; }
    let pick: Vehicle | null = null, bs = 1e9;
    const consider = (v: Vehicle, up: number) => { if (v.role || v.done || v.mode !== 'drive' || v.boss >= 0 || v.dir < 0 || v.yieldT > 0 || up < 7 + v.sp * v.sp / 7 || up > 52 || v.spec.l > 9) return; const x = up + (v.ev & v.off ? 0 : 6) + (v.type === 'rickshaw' || v.type === 'fruit' ? 22 : 0); if (x < bs) { bs = x; pick = v; } };
    for (const v of w.traffic.bySeg[k.seg.i]) if (v.on) consider(v, k.s - v.s);
    if (k.seg.right) for (const v of w.traffic.bySeg[k.seg.right.i]) if (v.on) consider(v, k.s - v.s + 6);
    for (const c of k.seg.prev) for (const v of w.traffic.bySeg[c.i]) if (v.on) consider(v, k.s + c.len - v.s);
    const v = pick as Vehicle | null; if (!v) { this.hailT = 0.4; this.dry += 0.4; if (this.dry > 2.4) { this.dry = 0; this.deliver(k); } return; } this.dry = 0;
    if (v.seg.conn) { this.hailT = 0.3; return; }
    v.mode = 'pull'; v.modeT = 0; v.away = 0; v.stopReqT = 1; v.curb = k.s; v.hold = 0; v.footT = 0; this.hailT = rng.range(3.2, 5.2) * (1.12 - this.intensity * 0.5);
    if (this.spice <= 0) { this.spice = rng.range(24, 40) * (1.3 - this.intensity * 0.6); if (s.level >= 2 && s.secs > 32 && rng.chance(0.5 + s.heat / 200) && v.spec.docs && !v.spec.bike) { v.under = true; v.off = 0; v.ev = 0; w.traffic.applyLooks(v); s.witnesses.add('under', { v }); } }
    s.stats.opportunities++;
  }

  /** A deserted lane gets a customer: somebody turns in from further up the road. */
  private deliver(k: { seg: Seg; s: number }) {
    const { w } = this.s, { rng } = w, at = k.seg.len > 34 && k.s > 30 ? k.s - rng.range(26, Math.min(48, k.s - 3)) : 2, up = k.s - at < 14 ? k.seg.prev.flatMap((c) => c.prev).find((x) => x && !x.conn && x.len > 16) : undefined;
    const seg = up ?? k.seg, s = up ? Math.max(2, up.len - 24) : at, [type, crime] = rng.pick([['moto', 'HELMET'], ['delivery', 'PHONE'], ['cng', 'NOPLATE'], ['sedan', 'PHONE'], ['auto', 'OVERLOAD'], ['moto', 'TRIPLE'], ['van', 'SEATBELT']] as const);
    if (w.traffic.bySeg[seg.i].some((x) => x.on && Math.abs(x.s - s) < 9)) return; const v = w.traffic.spawn(seg, s, { type, per: 'nervous', clean: true, ...(up ? { goal: k.seg.to } : {}) }); if (v) { w.traffic.offend(v, crime, false); v.ev = v.off; }
  }

  // ---------------------------------------------------------------- cameras
  private cameras(dt: number) {
    const s = this.s, W = s.witnesses, { rng } = s.w; if ((this.camT -= dt) > 0) return;
    const n = W.count(48), want = this.wanted, dry = W.sinceEncounter; this.camT = n < want ? rng.range(1.6, 3.4) * (1.1 - this.intensity * 0.5) : 2.5;
    if (n >= want + (dry > 22 ? 1 : 0)) return;
    const l = s.level, t = s.secs, have = (k: string) => W.list.filter((x) => x.kind === k).length;
    const kind = rng.weighted({ civ: 3 + l * 0.6, short: t > 5 ? 2.2 : 3, fb: 2, food: have('food') ? 0 : 1.1, shop: have('shop') > 1 ? 0 : 1.2 * this.f.shop, vlog: have('vlog') > 1 ? 0 : 1.1 * this.f.vlog, tv: t < 12 || have('tv') > (l > 3 ? 1 : 0) ? 0 : 1.8 + l * 0.4, invest: l < 3 && t < 120 ? 0 : have('invest') > 1 ? 0 : 1.5 + l * 0.4, drone: l >= 4 && !have('drone') ? 2.2 : 0 });
    const ok = kind === 'civ' ? W.recruit() : kind === 'shop' ? W.shop() : kind === 'vlog' ? W.vlogger() : kind === 'tv' ? W.tv() : kind === 'drone' ? W.drone() : W.arrive(kind as 'fb'); if (!ok) this.camT = 0.5;
  }

  // ---------------------------------------------------------------- traffic on demand
  /** Put a vehicle on a road that will actually bring it past the officer, out of sight for now. */
  lane(o: SpawnOpts, lo: number, hi: number, inner = true): Vehicle | null {
    const { w } = this.s, { net, rng } = w, p = w.officer, l = net.locate(p.x, p.z, { road: 0, s: 0, d: 0, node: 0, over: 0, med: false }), r = net.roads[l.road], c: { seg: Seg; s: number; goal: number }[] = [];
    for (const seg of net.laneSegs) {
      if (seg.len < 16 || (inner ? seg.lane !== seg.lanes - 1 : seg.lane !== 0)) continue; const own = seg.road === r.i; if (!own && seg.to !== r.a && seg.to !== r.b) continue;
      const goal = own ? (seg.to === r.a ? r.a : r.b) : seg.to === r.a ? r.b : r.a; if (!own && net.route(seg.to, goal) !== r.i) continue;
      for (const s of [4, seg.len * 0.35, seg.len * 0.65]) { seg.path.at(s, q); const d = Math.hypot(q[0] - p.x, q[1] - p.z); if (d < lo || d > hi) continue; if (own) { seg.path.project(p.x, p.z, q); if (q[1] < s + 12) continue; } c.push({ seg, s, goal }); }
    }
    if (!c.length) return null; const x = rng.pick(c);
    for (const v of w.traffic.bySeg[x.seg.i]) if (v.on && !v.role && Math.abs(v.s - x.s) < 9 && v !== w.cases.focus && v !== w.chase.v) w.traffic.remove(v);
    const v = w.traffic.spawn(x.seg, x.s, { ...o, goal: x.goal }); if (v) v.sp = v.cruise * 0.7; return v;
  }
}
