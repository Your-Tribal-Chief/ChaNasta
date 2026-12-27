import { approach } from '../core/math';
import type { Vehicle } from '../game/types';
import type { World } from '../game/World';

/** Ambulance rescue: 30 seconds to get it through the jam. */
export class MissionSystem {
  amb: Vehicle | null = null;
  private gen = 0;
  left = 0;
  dest = -1;
  destX = 0; destZ = 0;
  won = 0;
  lost = 0;
  private gates = new Map<number, { open: number; t: number }>();
  constructor(private w: World) { for (const r of w.net.roads) if (r.gateS > 0) this.gates.set(r.i, { open: 0, t: 0 }); }
  get active() { return !!this.amb; }
  gateOpen(road: number) { return this.gates.get(road)?.open ?? 0; }

  start(): boolean {
    const w = this.w, net = w.net, o = w.officer;
    if (this.amb || (!w.sv && w.engine.bonuses[1] >= 5)) return false;
    // choose an entry whose route to a far junction passes close to the player
    let best: { e: number; to: number; cost: number; len: number } | null = null;
    for (const g of net.gates) {
      if (Math.hypot(g.x - o.x, g.z - o.z) < 60) continue;
      for (const t of net.nodes) {
        if (t.i === g.i) continue;
        let n = g.i, len = 0, near = 1e9, guard = 0;
        while (n !== t.i && guard++ < 12) {
          const r = net.route(n, t.i);
          if (r < 0) break;
          const R = net.roads[r], [d] = R.path.project(o.x, o.z, [0, 0, 0]);
          near = Math.min(near, d); len += R.path.len; n = R.a === n ? R.b : R.a;
        }
        if (n !== t.i || len < 150 || len > 300) continue;
        const cost = near + Math.abs(len - 225) * 0.25;
        if (!best || cost < best.cost) best = { e: g.i, to: t.i, cost, len };
      }
    }
    if (!best) return false;
    const entry = net.entries.filter((s) => s.from === best.e).pop();
    if (!entry) return false;
    for (const v of w.traffic.bySeg[entry.i]) if (v.on && v.s < 14 && !v.role && v !== w.cases.focus && v !== w.chase.v) w.traffic.remove(v);
    const v = w.traffic.spawn(entry, 4, { type: 'ambulance', role: 'ambulance', per: 'impatient', clean: true, goal: best.to });
    if (!v) return false;
    v.cruise = 13.5; v.sp = 9; this.amb = v; this.gen = v.gen; this.left = 30; this.dest = best.to;
    this.destX = net.nodes[best.to].x; this.destZ = net.nodes[best.to].z;
    w.emit('mission', { phase: 'start' }); w.emit('sound', { id: 'ambulance' });
    return true;
  }

  /** Open an emergency gate in the median (if the officer is next to one). */
  tryGate(): boolean {
    const w = this.w, r = this.nearGate();
    if (r < 0) return false;
    this.gates.get(r)!.t = 12;
    w.emit('sound', { id: 'gate' }); w.emit('toast', { key: 'gateOpen', tone: 'good' });
    w.player.play('signal', 0.9);
    return true;
  }
  nearGate(): number {
    const w = this.w, q = [0, 0, 0];
    for (const [i, g] of this.gates) { if (g.t > 0) continue; const r = w.net.roads[i]; r.path.at(r.gateS, q); if (Math.hypot(q[0] - w.officer.x, q[1] - w.officer.z) < 13) return i; }
    return -1;
  }

  step(dt: number) {
    const w = this.w;
    for (const [i, g] of this.gates) {
      g.t = Math.max(0, g.t - dt); g.open = approach(g.open, g.t > 0 ? 1 : 0, dt * 1.4);
      // an ambulance reaching an open gate slips onto the empty side of the road
      const a = this.amb;
      if (a && g.open > 0.8 && a.seg.road === i && !a.seg.conn && a.dir > 0) {
        const r = w.net.roads[i], s = r.path.project(a.x, a.z, [0, 0, 0])[1];
        if (Math.abs(s - r.gateS) < 7) {
          const opp = w.net.laneSegs.find((l) => l.road === i && l.dir !== a.seg.dir && l.lane === r.n[l.dir] - 1);
          if (opp) { w.traffic.rebase(a, opp, -1); a.latTo = 0; w.traffic.yieldAround(a.x, a.z, 60, 8); }
        }
      }
    }
    const a = this.amb;
    if (!a) return;
    this.left -= dt;
    if (!a.on || a.gen !== this.gen) { this.end(this.arrived()); return; }
    a.yieldT = 0;
    if (Math.floor(this.left * 2) !== Math.floor((this.left + dt) * 2)) {
      // drivers in front are reluctant: some help, most just block. Persistent blockers earn a charge.
      const fx = Math.sin(a.h), fz = Math.cos(a.h);
      w.traffic.near(a.x, a.z, 30, (v) => {
        if (v === a || v.role || v.boss >= 0 || v.mode !== 'drive') return;
        const f = (v.x - a.x) * fx + (v.z - a.z) * fz, l = Math.abs((v.x - a.x) * fz - (v.z - a.z) * fx);
        if (f < 0 || f > 26 || l > 3) return;
        if (v.yieldT <= 0) { if (w.rng.chance(v.per === 'lawful' ? 0.16 : 0.04)) v.yieldT = 5; else v.sp *= 0.8; v.blockAmb += 0.5; if (v.blockAmb > 4.5) w.traffic.offend(v, 'AMBULANCE'); }
      });
      const p = w.bike;
      if (w.officer.mode === 'bike' && p.siren) w.traffic.yieldAround(p.x, p.z, 34, 4, p.h);
    }
    if (this.arrived()) this.end(true);
    else if (this.left <= 0) this.end(false);
  }
  private arrived() { const a = this.amb!; return Math.hypot(a.x - this.destX, a.z - this.destZ) < this.w.net.nodes[this.dest].r + 14; }
  private end(win: boolean) {
    const w = this.w, a = this.amb!;
    this.amb = null;
    if (a.on && a.gen === this.gen) { a.goal = w.net.gates.reduce((b, g) => (Math.hypot(g.x - a.x, g.z - a.z) < Math.hypot(b.x - a.x, b.z - a.z) ? g : b)).i; if (a.dir > 0) w.traffic.plan(a); }
    if (win) {
      this.won++; w.sv?.good(12, 16, 14); const r = w.engine.bonus(w.tick, 'ambulance');
      w.addRep(12); w.emit('mission', { phase: 'win' }); w.emit('sound', { id: 'success' });
      if (r) w.emit('pop', { text: 'ambulanceWin', delta: r.delta, tone: 'gold' });
    } else { this.lost++; w.sv?.trust(-5); w.addRep(-8); w.emit('mission', { phase: 'fail' }); w.emit('sound', { id: 'fail' }); }
  }
}
