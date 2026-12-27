import { clamp, segHitsObb, wrap } from '../core/math';
import type { Vehicle } from '../game/types';
import type { World } from '../game/World';

export const CAM_RANGE = 33, CAM_FOV = (76 * Math.PI) / 180, CAM_NEED = 0.5, CAM_TURN = 1.5, CAM_HEIGHT = 2.75;
export type PressState = 'patrol' | 'observe' | 'investigate' | 'approach' | 'position' | 'record' | 'leave';
export interface Van { v: Vehicle; gen: number; st: PressState; t: number; yaw: number; pyaw: number; rec: boolean; sees: boolean; exposure: number; proof: boolean; sweep: number; channel: number }

/** Could a camera at (cx,cz) looking along `yaw` film the target? Pure geometry, exported for tests. */
export function cameraSees(cx: number, cz: number, yaw: number, tx: number, tz: number, range: number, blockers: readonly { x: number; z: number; hl: number; hw: number; h: number }[]) {
  const dx = tx - cx, dz = tz - cz, d = Math.hypot(dx, dz);
  if (d > range) return false;
  if (d > 1.5 && Math.abs(wrap(Math.atan2(dx, dz) - yaw)) > CAM_FOV / 2) return false;
  return !blockers.some((b) => segHitsObb(cx, cz, tx, tz, b.x, b.z, b.hl, b.hw, b.h));
}

export class JournalistSystem {
  readonly vans: Van[] = [];
  private spawnT = 28;
  private encountered = new Set<number>();
  constructor(private w: World) {}
  get wanted() { const s = this.w.suspicion; return (s > 62 ? 3 : s > 30 ? 2 : 1) + (this.w.live > 0 ? 1 : 0); }
  get range() { return CAM_RANGE * (this.w.fog > 0.3 ? 0.62 : 1) * (this.w.rain > 0.3 ? 0.85 : 1); }
  /** Was any contiguous half second of the current fake-case interaction filmed? */
  captured() { return this.vans.some((n) => n.proof); }
  nearest() { let b: Van | null = null, bd = 1e9; for (const n of this.vans) { const d = this.dist(n); if (d < bd) { bd = d; b = n; } } return b ? { van: b, d: bd } : null; }
  private dist(n: Van) { const o = this.w.officer; return Math.hypot(n.v.x - o.x, n.v.z - o.z); }
  watching() { return this.w.sv ? this.w.sv.witnesses.watching() : this.vans.some((n) => n.rec && n.sees); }

  /** Test and scenario hook: put a van in a given pose. */
  add(v: Vehicle, st: PressState = 'patrol'): Van {
    const n: Van = { v, gen: v.gen, st, t: 0, yaw: v.h, pyaw: v.h, rec: false, sees: false, exposure: 0, proof: false, sweep: 0, channel: v.name % 5 };
    this.vans.push(n);
    return n;
  }
  private playerNode() {
    const w = this.w, l = w.net.locate(w.officer.x, w.officer.z, { road: 0, s: 0, d: 0, node: 0, over: 0, med: false }), r = w.net.roads[l.road];
    // aim for the far end of the player's road so the van drives past them
    const near = l.s < r.path.len / 2 ? r.a : r.b, far = near === r.a ? r.b : r.a;
    return { near, far, road: l.road, s: l.s };
  }

  step(dt: number) {
    const w = this.w;
    if (!w.sv && (this.spawnT -= dt) <= 0) {
      this.spawnT = 7;
      if (this.vans.length < this.wanted) {
        const e = w.rng.pick(w.net.entries);
        const v = w.traffic.spawn(e, 3, { type: 'news', role: 'news', per: 'lawful', clean: true });
        if (v) { v.goal = w.rng.int(0, w.net.nodes.length - 1); w.traffic.plan(v); v.sp = 6; this.add(v); }
      }
    }
    for (let i = this.vans.length - 1; i >= 0; i--) {
      const n = this.vans[i];
      if (!n.v.on || n.v.gen !== n.gen) { this.vans.splice(i, 1); continue; }
      this.brain(n, dt); this.film(n, dt);
      if (!w.sv && this.dist(n) < 40 && !this.encountered.has(n.gen * 200 + n.v.i)) { this.encountered.add(n.gen * 200 + n.v.i); w.stats.press++; w.emit('sound', { id: 'cameraNear' }); w.emit('toast', { key: 'pressNear', tone: 'warn' }); }
    }
  }

  private brain(n: Van, dt: number) {
    const w = this.w, v = n.v, d = this.dist(n), scene = !!w.cases.focus || !!w.sv?.act || w.cases.act !== null || w.chase.engaged;
    n.t += dt; n.sweep += dt;
    n.pyaw = n.yaw;
    const go = (st: PressState) => { n.st = st; n.t = 0; };
    const home = v.spec.v * 0.95;
    let want = v.h + Math.sin(n.sweep * 0.7) * 0.9;
    const o = w.officer, toP = Math.atan2(o.x - v.x, o.z - v.z);
    if (v.goal < 0 || (!v.seg.conn && v.seg.to === v.goal && v.s > v.seg.len - 25 && n.st !== 'investigate')) { v.goal = w.rng.int(0, w.net.nodes.length - 1); w.traffic.plan(v); }
    switch (n.st) {
      case 'patrol':
        n.rec = false; v.cruise = home;
        if (n.t > 9) go('observe');
        if (n.t > 3 && scene && d < 110 && w.rng.chance((0.12 + w.suspicion / 160 + (w.live > 0 ? 0.3 : 0)) * dt * 2)) go('investigate');
        if (w.suspicion > 45 && n.t > 6 && w.rng.chance(0.25 * dt)) go('investigate');
        break;
      case 'observe':
        n.rec = true; v.cruise = home * 0.4; want = v.h + Math.sin(n.sweep * 1.3) * 2.2;
        if (n.t > 5) go('patrol');
        if (scene && d < 60 && w.rng.chance(0.5 * dt)) go('investigate');
        break;
      case 'investigate':
      case 'approach': {
        v.cruise = home * 1.15; n.rec = n.st === 'approach'; want = toP;
        const p = this.playerNode();
        v.goal = v.seg.road === p.road ? v.seg.to : v.seg.to === p.near ? p.far : p.near;
        if (n.st === 'investigate' && d < 48) go('approach');
        if (d < 25 && !v.seg.conn && v.seg.len - v.s > 9) { v.mode = 'pull'; v.modeT = 0; go('position'); }
        if (n.t > 45) go('leave');
        break;
      }
      case 'position':
        n.rec = true; want = toP;
        if (v.mode === 'stopped') go('record'); else if (n.t > 8) go('leave');
        break;
      case 'record':
        n.rec = true; want = toP;
        if (n.t > 9 + w.suspicion * 0.08 || d > 45) { w.traffic.release(v); go('leave'); }
        break;
      case 'leave':
        n.rec = false; v.cruise = home;
        if (v.mode === 'stopped' || v.mode === 'pull') w.traffic.release(v);
        if (n.t > 22) go('patrol');
        break;
    }
    n.yaw = wrap(n.yaw + clamp(wrap(want - n.yaw), -CAM_TURN * dt, CAM_TURN * dt));
  }

  private film(n: Van, dt: number) {
    const w = this.w, o = w.officer, v = n.v;
    n.sees = false;
    if (n.rec && this.dist(n) < this.range) {
      const near = w.city.boxes.filter((b) => Math.abs(b.x - v.x) < 50 && Math.abs(b.z - v.z) < 50);
      w.traffic.near(v.x, v.z, 40, (c) => { if (c !== v && c.spec.h > 2.35) near.push({ x: c.x, z: c.z, hl: c.spec.l / 2, hw: c.spec.w / 2, h: c.h, ht: c.spec.h }); });
      n.sees = cameraSees(v.x, v.z, n.yaw, o.x, o.z, this.range, near);
    }
    if (!w.cases.fakeWindow) { n.exposure = 0; n.proof = false; return; }
    n.exposure = n.sees ? n.exposure + dt : 0;
    if (n.exposure >= CAM_NEED) n.proof = true;
  }
}
