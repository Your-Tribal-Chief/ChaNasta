import { clamp, wrap } from '../../src/core/math';
import type { World } from '../../src/game/World';
import { bit } from '../../shared/rules';

/** A simple scripted player. It only uses the same inputs and commands a human has. */
export class Bot {
  private wait = 0;
  private wander = 0;
  crashes = 0;
  constructor(private w: World, private opt: { fake?: boolean; chase?: boolean; docs?: boolean } = {}) {}

  private aimPoint(tx: number, tz: number): [number, number] {
    const w = this.w, b = w.bike, net = w.net;
    if (Math.hypot(tx - b.x, tz - b.z) < 16) return [tx, tz];
    const mk = () => ({ road: 0, s: 0, d: 0, node: 0, over: 0, med: false });
    const lb = net.locate(b.x, b.z, mk()), lt = net.locate(tx, tz, mk()), q = [0, 0, 0];
    const r = net.roads[lb.road];
    let sgn: number;
    if (lb.road === lt.road) sgn = Math.sign(lt.s - lb.s) || 1;
    else {
      const R = net.roads[lt.road];
      const cost = (n: number) => { let c = Infinity; for (const t of [R.a, R.b]) { let k = n, len = 0, g = 0; while (k !== t && g++ < 14) { const x = net.route(k, t); if (x < 0) break; len += net.roads[x].path.len; k = net.roads[x].a === k ? net.roads[x].b : net.roads[x].a; } if (k === t) c = Math.min(c, len + (t === R.a ? lt.s : R.path.len - lt.s)); } return c; };
      const ca = lb.s + cost(r.a), cb = r.path.len - lb.s + cost(r.b);
      sgn = ca < cb ? -1 : 1;
      const node = net.nodes[sgn < 0 ? r.a : r.b];
      if (Math.hypot(node.x - b.x, node.z - b.z) < node.r + 5) {
        // inside or next to a junction: head for the first stretch of the next road
        let best = r, bc = Infinity;
        for (const a of node.arms) { const rr = net.roads[a.road]; if (rr === r) continue; const far = rr.a === node.i ? rr.b : rr.a; const c = rr === R ? Math.abs((rr.a === node.i ? 0 : rr.path.len) - lt.s) : rr.path.len + cost(far); if (c < bc) { bc = c; best = rr; } }
        const out = best.a === node.i; const s = out ? best.s0 + 8 : best.s1 - 8; best.path.at(s, q);
        const lat = (out ? best.hl : -best.hr) * 0.55; return [q[0] + Math.cos(q[2]) * lat, q[1] - Math.sin(q[2]) * lat];
      }
    }
    r.path.at(clamp(lb.s + sgn * 13, 0, r.path.len), q);
    const lat = (sgn > 0 ? r.hl : -r.hr) * 0.6;
    return [q[0] + Math.cos(q[2]) * lat, q[1] - Math.sin(q[2]) * lat];
  }

  act() {
    const w = this.w, inp = w.input, o = w.officer, dt = 1 / 60;
    inp.mx = inp.mz = inp.throttle = inp.steer = 0; inp.brake = false; inp.run = false;
    this.wait -= dt;
    const c = w.cases;
    if (c.phone && this.wait <= 0) { w.send({ k: 'phone', i: 0 }); this.wait = 0.4; }
    if (w.engine.canPower() && this.wait <= 0) { w.send({ k: 'power', p: w.rng.pick(['rong', 'biryani', 'porota', 'malai', 'dudh'] as const) }); this.wait = 0.3; }
    if (c.act) { if (o.mode === 'bike') inp.brake = true; return; }
    if (c.docs) { if (this.wait <= 0) { w.send({ k: 'docpick', i: c.docs.issue < 0 ? 5 : c.docs.issue }); this.wait = 0.5; } return; }
    const f = c.focus;
    if (f) {
      if (o.mode === 'bike') inp.brake = true;
      if (this.wait > 0) return;
      this.wait = 0.35;
      if (this.opt.fake) w.send({ k: 'fake' });
      else if (!f.docsSeen && this.opt.docs !== false) w.send({ k: 'docs' });
      else if (f.ev & f.off) w.send({ k: 'case', charges: f.ev & f.off });
      else w.send({ k: 'release' });
      return;
    }
    const ch = w.chase.v;
    if (ch && this.opt.chase !== false) {
      if (o.mode === 'foot') { const b = w.bike, dx = b.x - o.x, dz = b.z - o.z, d = Math.hypot(dx, dz); if (d < 3.2) { if (!o.act) w.send({ k: 'mount' }); } else if (d > 24) w.send({ k: 'mount' }); else { inp.mx = dx / d; inp.mz = dz / d; inp.run = true; } return; }
      this.drive(ch.x, ch.z, ch.sp); return;
    }
    if (o.mode === 'bike') {
      const s = w.traffic.list.find((v) => v.on && v.mode === 'stopped' && !v.done && v.role === '' && Math.hypot(v.x - o.x, v.z - o.z) < 40);
      if (s) { this.drive(s.x, s.z, 0); return; }
      const t = c.target; if (t && t.mode === 'drive' && this.wait <= 0 && t.ev & t.off) { w.send({ k: 'stop' }); this.wait = 1; }
      if (Math.abs(w.bike.v) < 4 && w.mode !== 'highway') w.send({ k: 'mount' }); else { const n = w.net.nodes[Math.floor(w.tick / 1500) % w.net.nodes.length]; if (w.mode === 'highway') this.drive(n.x, n.z, 9); else inp.brake = true; }
      return;
    }
    // on foot: walk to a stopped vehicle, otherwise look for a violator
    const v = w.traffic.list.find((x) => x.on && (x.mode === 'stopped' || x.mode === 'pull') && !x.done && x.role === '' && Math.hypot(x.x - o.x, x.z - o.z) < 45);
    if (v) { const dx = v.x - o.x, dz = v.z - o.z, d = Math.hypot(dx, dz); inp.mx = dx / d; inp.mz = dz / d; inp.run = d > 6; return; }
    const t = c.target;
    if (t && this.wait <= 0 && (this.opt.fake || t.ev & t.off || w.rng.chance(0.01))) { w.send({ k: 'stop' }); this.wait = 1.2; return; }
    this.wander += dt; w.aim = wrap(w.aim + dt * 0.9);
  }
  private drive(tx: number, tz: number, tv: number) {
    const w = this.w, b = w.bike, inp = w.input;
    let [ax, az] = this.aimPoint(tx, tz);
    const d = Math.hypot(tx - b.x, tz - b.z);
    // steer around whatever is directly ahead
    let dodge = 0, slow = 99;
    w.traffic.near(b.x, b.z, 18, (v) => { if (v === w.chase.v) return; const dx = v.x - b.x, dz = v.z - b.z, f = dx * Math.sin(b.h) + dz * Math.cos(b.h), l = dx * Math.cos(b.h) - dz * Math.sin(b.h); if (f > 0 && f < 13 && Math.abs(l) < v.spec.w / 2 + 1.1) { dodge = l > 0 ? 1 : -1; slow = Math.min(slow, Math.max(3, v.sp + f * 0.55)); } });
    if (d < 16 && w.chase.v) { ax = tx + Math.cos(w.chase.v.h) * -(w.chase.v.spec.w / 2 + 1.5); az = tz + Math.sin(w.chase.v.h) * (w.chase.v.spec.w / 2 + 1.5); }
    const e = wrap(Math.atan2(ax - b.x, az - b.z) - b.h);
    inp.steer = clamp(-e * 2.2 + dodge * 0.55, -1, 1);
    let want = Math.min(slow, Math.abs(e) > 0.7 ? 6 : d < 12 ? tv + 3 : 18);
    if (tv === 0 && d < 9) want = 0;
    if (b.v < want) inp.throttle = 1; else if (b.v > want + 1.5) inp.brake = true;
  }
}
export const GUILT = bit('HELMET');
