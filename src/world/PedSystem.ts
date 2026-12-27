import { wrap } from '../core/math';
import type { Ped } from '../game/types';
import type { World } from '../game/World';
import { FOOT_W } from './RoadNetwork';

const q = [0, 0, 0];

export class PedSystem {
  readonly list: Ped[] = [];
  constructor(private w: World) {
    for (let i = 0; i < w.def.peds; i++) this.add(false);
  }
  private add(kid: boolean, road = -1, s = -1) {
    const { rng, net } = this.w;
    const r = net.roads[road >= 0 ? road : rng.int(0, net.roads.length - 1)];
    const p: Ped = { x: 0, z: 0, h: 0, px: 0, pz: 0, ph: 0, sp: rng.range(0.9, 1.6), road: r.i, side: rng.chance(0.5) ? 1 : -1, s: s >= 0 ? s : rng.range(r.s0 + 2, r.s1 - 2), dir: rng.chance(0.5) ? 1 : -1, off: rng.range(0.7, FOOT_W - 1.1), st: 'walk', t: rng.range(4, 30), look: rng.int(0, 63), kid, phase: rng.range(0, 6), cam: 0, busy: false, hit: false };
    this.target(p, 0); p.x = q[0]; p.z = q[1]; p.h = q[2]; this.keep(p);
    this.list.push(p);
    return p;
  }
  private keep(p: Ped) { p.px = p.x; p.pz = p.z; p.ph = p.h; }
  private target(p: Ped, ahead: number) {
    const r = this.w.net.roads[p.road];
    r.path.at(p.s + ahead * p.dir, q);
    const lat = ((p.side > 0 ? r.hl : r.hr) + p.off) * p.side, h = q[2];
    q[0] += Math.cos(h) * lat; q[1] -= Math.sin(h) * lat; q[2] = p.dir > 0 ? h : h + Math.PI;
  }
  /** A burst of people around one spot (school gate, night market). They leave when the event ends. */
  surge(road: number, s: number, n: number, kid: boolean) {
    const out: Ped[] = [];
    for (let i = 0; i < n; i++) { const p = this.add(kid, road, s + this.w.rng.range(-9, 9)); p.t = this.w.rng.range(1, 9); out.push(p); }
    return out;
  }
  dismiss(set: Ped[]) { for (const p of set) { const i = this.list.indexOf(p); if (i >= 0) this.list.splice(i, 1); } }

  step(dt: number) {
    const w = this.w, { rng } = w, rainy = w.rain > 0.3 ? 1.6 : 1;
    for (const p of this.list) {
      this.keep(p);
      if (p.busy) continue;
      const r = w.net.roads[p.road];
      p.t -= dt;
      if (p.st === 'walk') {
        const v = p.sp * rainy;
        p.s += v * dt * p.dir; p.phase += v * dt * 2.4;
        if (p.s > r.s1 - 2) { p.s = r.s1 - 2; p.dir = -1; if (rng.chance(0.6)) p.t = 0; }
        if (p.s < r.s0 + 2) { p.s = r.s0 + 2; p.dir = 1; if (rng.chance(0.6)) p.t = 0; }
        this.target(p, 0);
        p.x = q[0]; p.z = q[1]; p.h += wrap(q[2] - p.h) * 0.1;
        if (p.t <= 0) { p.st = 'wait'; p.t = rng.range(0.6, 3); }
      } else if (p.st === 'wait') {
        this.target(p, 0);
        const across = q[2] + (p.side * p.dir > 0 ? -Math.PI / 2 : Math.PI / 2);
        p.h += wrap(across - p.h) * 0.12;
        if (p.t <= 0) {
          let clear = true;
          w.traffic.near(p.x, p.z, 16, (v) => { if (v.sp > 5 && Math.hypot(v.x - p.x, v.z - p.z) < 5 + v.sp * 1.3 && Math.cos(Math.atan2(p.x - v.x, p.z - v.z) - v.h) > 0.3) clear = false; });
          if (clear || rng.chance(0.12)) { p.st = 'cross'; p.t = 0; } else p.t = 0.7;
        }
      } else {
        const half = (p.side > 0 ? r.hl : r.hr) + p.off, other = (p.side > 0 ? r.hr : r.hl) + p.off, len = half + other;
        const v = p.sp * 1.35 * rainy;
        p.t += v * dt; p.phase += v * dt * 2.4;
        r.path.at(p.s, q);
        const lat = (half - p.t) * p.side, h = q[2];
        p.x = q[0] + Math.cos(h) * lat; p.z = q[1] - Math.sin(h) * lat;
        p.h += wrap(h + (p.side > 0 ? -Math.PI / 2 : Math.PI / 2) - p.h) * 0.2;
        if (p.t >= len) { p.side = -p.side; p.st = 'walk'; p.t = rng.range(12, 45); }
      }
    }
  }
}
