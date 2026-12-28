import { BOSSES, isSurvival } from '../../shared/rules';
import { BOSS_OFFENSES, type VType } from '../data/vehicles';
import type { Vehicle } from '../game/types';
import type { World } from '../game/World';

export class BossSystem {
  v: Vehicle | null = null;
  private gen = 0;
  private next: number;
  private life = 0;
  private order: number[] = [];
  constructor(private w: World) { this.next = w.mode === 'vip' ? 22 : isSurvival(w.mode) ? w.rng.range(52, 80) : 48; }

  spawn(i: number): Vehicle | null {
    const w = this.w, ww = i === 5;
    const pool = ww ? w.net.laneSegs.filter((s) => w.net.nodes[s.to].gate && s.lane === s.lanes - 1) : w.net.entries.filter((e) => e.lane === e.lanes - 1);
    const o = w.officer;
    const seg = pool.sort((a, b) => Math.abs(this.dist(a.from, o) - 170) - Math.abs(this.dist(b.from, o) - 170))[w.rng.int(0, Math.min(2, pool.length - 1))];
    const v = w.traffic.spawn(seg, ww ? seg.len - 3 : 3, { type: `boss${i}` as VType, boss: i, per: ww ? 'wrongway' : 'reckless', dir: ww ? -1 : 1, clean: true });
    if (!v) return null;
    for (const id of BOSS_OFFENSES[i]) w.traffic.offend(v, id, false);
    v.cruise = v.spec.v * 0.72; v.sp = 7;
    // keep bosses circling the neighbourhood of the player
    this.v = v; this.gen = v.gen; this.life = 95;
    w.emit('boss', { i, phase: 'spawn' }); w.emit('sound', { id: 'boss' });
    return v;
  }
  private dist(node: number, o: { x: number; z: number }) { const n = this.w.net.nodes[node]; return Math.hypot(n.x - o.x, n.z - o.z); }

  step(dt: number) {
    const w = this.w, v = this.v;
    if (v) {
      this.life -= dt;
      if (!v.on || v.gen !== this.gen || v.done) { if (!v.done || v.gen !== this.gen) w.emit('boss', { i: v.boss >= 0 ? v.boss : 0, phase: 'left' }); this.v = null; this.next = (w.mode === 'vip' ? w.rng.range(24, 40) : w.rng.range(50, 80)) / (w.sv?.director.f.boss ?? 1); return; }
      if (v.mode === 'drive') {
        v.docsSeen = v.docsSeen || false;
        if (this.life > 0 && v.dir > 0 && !v.seg.conn && v.s < 6 && w.rng.chance(0.05)) { const l = w.net.locate(w.officer.x, w.officer.z, { road: 0, s: 0, d: 0, node: 0, over: 0, med: false }), r = w.net.roads[l.road]; v.goal = v.seg.to === r.a ? r.b : r.a; w.traffic.plan(v); }
        if (this.life <= 0) { v.goal = w.net.gates[0].i; }
      }
      if (this.life < -40 && v.mode === 'drive') w.traffic.remove(v);
      return;
    }
    if ((this.next -= dt) > 0 || w.missions.active || (!w.sv && w.tick / 60 > 450) || w.chase.v || (w.sv && !w.sv.director.free)) return;
    if (!this.order.length) { this.order = BOSSES.map((_, i) => i); for (let i = 7; i > 0; i--) { const j = w.rng.int(0, i); [this.order[i], this.order[j]] = [this.order[j], this.order[i]]; } }
    if ((!w.sv && w.engine.bosses >= 9) || !this.spawn(this.order.pop()!)) this.next = 15; else w.sv?.director.began();
  }
}
