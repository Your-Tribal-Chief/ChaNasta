import { approach, clamp, obbPush, wrap } from '../core/math';
import type { World } from '../game/World';
import { FOOT_W } from '../world/RoadNetwork';

export type Pose = 'stand' | 'walk' | 'raise' | 'phone' | 'selfie' | 'camera' | 'hands' | 'point' | 'wave' | 'kneel' | 'fist' | 'talk' | 'ride' | 'dizzy' | 'sit';
export type Cast = 'thief' | 'pocket' | 'bag' | 'extort' | 'don' | 'rider' | 'victim' | 'press' | 'invest' | 'fb' | 'short' | 'food' | 'shop' | 'mob' | 'senior' | 'keeper' | 'driver';
/** A free-moving person: thieves, victims, camera people, crowds, the boss from headquarters. */
export interface Actor {
  id: number; on: boolean; cast: Cast; look: number; lady: boolean;
  x: number; z: number; h: number; px: number; pz: number; ph: number; y: number;
  sp: number; pace: number; tx: number; tz: number; go: boolean; face: number | null;
  /** following a footpath: road, distance along it, side of the road and direction */
  rail: { road: number; s: number; side: number; dir: number } | null;
  pose: Pose; phase: number; t: number; ghost: boolean;
  /** counting down to a quiet exit, or -1 */
  exit: number;
}
const q = [0, 0, 0];
const MAX = 44;

export class Actors {
  readonly list: Actor[] = [];
  private next = 1; private tick = 0; private loc = { road: 0, s: 0, d: 0, node: 0, over: 0, med: false };
  constructor(private w: World) {}
  get full() { return this.list.length >= MAX; }

  add(cast: Cast, x: number, z: number, o: Partial<Actor> = {}): Actor {
    const { rng } = this.w, a: Actor = { id: this.next++, on: true, cast, look: rng.int(0, 63), lady: rng.chance(0.3), x, z, h: rng.range(-3, 3), px: x, pz: z, ph: 0, y: 0, sp: 0, pace: 0, tx: x, tz: z, go: false, face: null, rail: null, pose: 'stand', phase: 0, t: 0, ghost: false, exit: -1, ...o };
    a.ph = a.h; this.list.push(a); return a;
  }
  drop(a: Actor | null | undefined) { if (!a) return; a.on = false; const i = this.list.indexOf(a); if (i >= 0) this.list.splice(i, 1); }
  /** Their part is over: stroll off and vanish once nobody is looking. */
  leave(a: Actor, pace = 1.8) { a.pose = 'stand'; a.ghost = false; this.walk(a, pace, true); a.exit = 14; }
  dist(a: Actor) { const o = this.w.officer; return Math.hypot(a.x - o.x, a.z - o.z); }
  to(a: Actor, x: number, z: number, pace: number) { a.rail = null; a.tx = x; a.tz = z; a.pace = pace; a.go = true; }
  halt(a: Actor, face: number | null = null) { a.go = false; a.rail = null; a.pace = 0; a.face = face; }
  facing(a: { x: number; z: number }) { const o = this.w.officer; return Math.atan2(o.x - a.x, o.z - a.z); }

  /** A point on the footpath about `d` metres from the officer. `ahead` keeps it roughly in view. */
  footSpot(lo: number, hi: number, ahead = -2): { x: number; z: number; road: number; s: number; side: number } | null {
    const { net, rng, officer: o, aim } = this.w;
    for (let k = 0; k < 60; k++) {
      const r = net.roads[rng.int(0, net.roads.length - 1)]; if (r.s1 - r.s0 < 12) continue;
      const near = r.path.project(o.x, o.z, q)[1], s = clamp(near + rng.range(-hi, hi), r.s0 + 2, r.s1 - 2), side = rng.chance(0.5) ? 1 : -1; this.rail(r.i, s, side);
      const d = Math.hypot(q[0] - o.x, q[1] - o.z); if (d < lo || d > hi) continue;
      if (ahead > -1 && ((q[0] - o.x) * Math.sin(aim) + (q[1] - o.z) * Math.cos(aim)) / d < ahead) continue;
      return { x: q[0], z: q[1], road: r.i, s, side };
    }
    return null;
  }
  /** Writes footpath position and heading of the road into q. */
  private rail(road: number, s: number, side: number, off = 1.5) { const r = this.w.net.roads[road]; r.path.at(s, q); const lat = ((side > 0 ? r.hl : r.hr) + off) * side; q[0] += Math.cos(q[2]) * lat; q[1] -= Math.sin(q[2]) * lat; }
  /** Set off along the footpath. With `away`, pick the direction that leads away from the officer. */
  walk(a: Actor, pace: number, away = false) {
    const { net, officer: o, rng } = this.w, l = net.locate(a.x, a.z, this.loc), r = net.roads[l.road], side = Math.sign(l.d) || 1, s = clamp(l.s, r.s0 + 1, r.s1 - 1);
    let dir = rng.chance(0.5) ? 1 : -1;
    if (away) { r.path.at(s, q); const along = (o.x - a.x) * Math.sin(q[2]) + (o.z - a.z) * Math.cos(q[2]); dir = along > 0 ? -1 : 1; }
    a.rail = { road: l.road, s, side, dir }; a.pace = pace; a.go = true; a.face = null;
  }
  private follow(a: Actor, dt: number) {
    const { net, officer: o, rng } = this.w, R = a.rail!, r = net.roads[R.road];
    this.rail(R.road, R.s, R.side); const gap = Math.hypot(q[0] - a.x, q[1] - a.z);
    if (gap < 2.4) R.s += R.dir * Math.max(a.sp, a.pace * 0.6) * dt; // the guide point waits for its walker
    a.tx = q[0]; a.tz = q[1];
    if (R.s > r.s0 + 1 && R.s < r.s1 - 1) return;
    // end of the block: carry on along another road, preferably one that does not lead back to the officer
    const node = net.nodes[R.dir > 0 ? r.b : r.a], arms = node.arms.filter((m) => m.road !== R.road && net.roads[m.road].s1 - net.roads[m.road].s0 > 6);
    if (!arms.length) { R.dir = -R.dir; R.s = clamp(R.s, r.s0 + 1, r.s1 - 1); return; }
    const score = (h: number) => (a.pace > 3 ? -((o.x - node.x) * Math.sin(h) + (o.z - node.z) * Math.cos(h)) / 20 : 0) + rng.range(0, 1.4);
    const m = arms.map((x) => ({ x, k: score(x.h) })).sort((p, n) => n.k - p.k)[0].x, n = net.roads[m.road];
    R.road = m.road; R.dir = m.out ? 1 : -1; R.s = m.out ? n.s0 + 1.2 : n.s1 - 1.2;
    let best = 1, bd = Infinity; for (const side of [1, -1]) { this.rail(R.road, R.s, side); const d = Math.hypot(q[0] - a.x, q[1] - a.z); if (d < bd) { bd = d; best = side; } } R.side = best;
  }

  step(dt: number) {
    const w = this.w; this.tick++;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i]; if (a.exit > 0) { a.exit -= dt; if (a.exit <= 0 || this.dist(a) > 38) { this.drop(a); continue; } }
      a.px = a.x; a.pz = a.z; a.ph = a.h; a.t += dt; a.phase += a.sp * dt * 2.3;
      if (a.pose === 'ride') continue;
      if (a.rail) this.follow(a, dt);
      const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz), arrive = !a.rail && d < 0.35;
      if (a.go && !arrive) {
        a.sp = approach(a.sp, a.rail ? a.pace : Math.min(a.pace, d * 3 + 0.4), 9 * dt); const h = Math.atan2(dx, dz); a.h = wrap(a.h + wrap(h - a.h) * Math.min(1, 9 * dt)); if (d > 0.01) { a.x += (dx / d) * Math.min(d, a.sp * dt); a.z += (dz / d) * Math.min(d, a.sp * dt); }
        if (a.pose === 'stand') a.pose = 'walk';
      } else { a.sp = approach(a.sp, 0, 12 * dt); if (arrive) a.go = false; if (a.face !== null) a.h = wrap(a.h + wrap(a.face - a.h) * Math.min(1, 7 * dt)); if (a.pose === 'walk') a.pose = 'stand'; }
      if (a.ghost || (this.tick + a.id) % 2) continue;
      w.traffic.near(a.x, a.z, 10, (v) => { const [g, nx, nz] = obbPush(a.x, a.z, v.x, v.z, v.spec.l / 2, v.spec.w / 2, v.h); if (g < 0.35) { a.x += nx * (0.35 - g); a.z += nz * (0.35 - g); } });
      if ((this.tick + a.id) % 6 === 0) w.net.confine(a, 0.5);
    }
  }
  /** Is this person on the raised footpath? (for drawing) */
  ground(a: { x: number; z: number }) { return this.w.groundY(a.x, a.z); }
}
export const FOOTPATH = FOOT_W;
