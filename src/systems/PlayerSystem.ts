import { TICK_RATE } from '../../shared/rules';
import { approach, clamp, damp, obbPush, wrap } from '../core/math';
import type { Bike, Input, Officer } from '../game/types';
import type { World } from '../game/World';
import { MED_HALF } from '../world/RoadNetwork';

export const BIKE_TOP = 21, BIKE_BOOST = 26;

/** Begin on the footpath beside the busiest nearby junction, with the motorcycle parked at the kerb. */
function startSpot(w: World) {
  const net = w.net, [sx, sz] = w.def.start, l = net.locate(sx, sz, { road: 0, s: 0, d: 0, node: 0, over: 0, med: false }), r = net.roads[l.road], q = [0, 0, 0];
  const nearA = l.s < r.path.len / 2, side = Math.sign(l.d) || 1, half = side > 0 ? r.hl : r.hr, s = clamp(l.s, r.s0 + 5, r.s1 - 5), dir = nearA ? 1 : -1;
  const at = (u: number, lat: number) => { r.path.at(u, q); return { x: q[0] + Math.cos(q[2]) * lat * side, z: q[1] - Math.sin(q[2]) * lat * side }; };
  let best = s, bs = -1;
  for (let k = 0; k < 9; k++) { const u = s + dir * k * 1.6, p = at(u, half + 1.7); let m = 9; for (const c of w.city.solids) m = Math.min(m, Math.hypot(c.x - p.x, c.z - p.z) - c.r); if (m > 1.1 && bs < 0) { best = u; bs = m; } }
  const p = at(best, half + 1.7), b = at(best + dir * 2.2, half + 0.4), n = net.nodes[nearA ? r.a : r.b];
  return { p, b, h: Math.atan2(n.x - p.x, n.z - p.z) };
}

/** The officer on foot and on the motorcycle. */
export class PlayerSystem {
  readonly officer: Officer;
  readonly bike: Bike;
  private loc = { road: 0, s: 0, d: 0, node: 0, over: 0, med: false };
  private whoosh = 0;
  private cleanT = 0;

  constructor(private w: World) {
    const { p, h, b } = startSpot(w);
    this.officer = { x: p.x, z: p.z, h, px: p.x, pz: p.z, ph: h, sp: 0, mode: 'foot', stamina: 100, act: '', actT: 0, actLen: 1, stumble: 0 };
    this.bike = { x: b.x, z: b.z, h, px: b.x, pz: b.z, ph: h, v: 0, vh: h, steer: 0, lean: 0, plean: 0, roll: 0, throttle: 0, brake: false, siren: false, crash: 0, skid: 0, bumpCd: 0, side: 0 };
  }
  play(act: string, t: number) { const o = this.officer; o.act = act; o.actT = o.actLen = t; }

  step(dt: number, inp: Input) {
    const o = this.officer, b = this.bike;
    o.px = o.x; o.pz = o.z; o.ph = o.h; b.px = b.x; b.pz = b.z; b.ph = b.h; b.plean = b.lean;
    if (o.actT > 0) { o.actT -= dt; if (o.actT <= 0) { const a = o.act; o.act = ''; if (a === 'mount') this.seat(); } }
    if (o.stumble > 0) o.stumble -= dt;
    b.bumpCd -= dt; this.whoosh -= dt;
    if (o.mode === 'foot') { this.walk(dt, inp); this.parked(dt); } else this.ride(dt, inp);
  }

  private walk(dt: number, inp: Input) {
    const o = this.officer, w = this.w;
    const busy = o.act === 'mount' || !!w.cases.act || o.stumble > 0;
    const m = busy ? 0 : Math.min(1, Math.hypot(inp.mx, inp.mz));
    const run = inp.run && o.stamina > 0 && m > 0.3;
    o.stamina = clamp(o.stamina + (run ? (w.sv ? (w.engine.until.ada > w.tick ? 0 : -8.5) : -11) : m > 0.1 ? 6 : 13) * dt, 0, 100);
    const zest = w.sv ? (w.engine.until.ada > w.tick ? 1.22 : 1) * w.sv.crowd.drag : 1;
    const top = (run ? 6 : w.sv ? 3.3 : 2.9) * zest;
    o.sp = approach(o.sp, top * m, (m > 0 ? 18 : 24) * dt);
    if (m > 0.08) o.h = wrap(o.h + wrap(Math.atan2(inp.mx, inp.mz) - o.h) * damp(12, dt));
    if (o.sp > 0.01 && m > 0.08) { o.x += (inp.mx / m) * o.sp * dt * Math.min(1, m); o.z += (inp.mz / m) * o.sp * dt * Math.min(1, m); }
    this.pushOut(o, 0.38, true);
    w.net.confine(o);
  }
  private pushOut(p: { x: number; z: number }, r: number, foot: boolean) {
    const w = this.w;
    w.traffic.near(p.x, p.z, 14, (v) => {
      const [d, nx, nz] = obbPush(p.x, p.z, v.x, v.z, v.spec.l / 2, v.spec.w / 2, v.h);
      if (d < r) {
        p.x += nx * (r - d); p.z += nz * (r - d);
        if (foot && v.sp > 3 && this.officer.stumble <= 0) { this.officer.stumble = 0.7; this.officer.stamina = Math.max(0, this.officer.stamina - 20); w.emit('sound', { id: 'thud' }); }
      }
    });
    for (const s of w.city.solids) { const dx = p.x - s.x, dz = p.z - s.z, R = s.r + r; if (Math.abs(dx) < R && Math.abs(dz) < R) { const d = Math.hypot(dx, dz) || 1e-3; if (d < R) { p.x += (dx / d) * (R - d); p.z += (dz / d) * (R - d); } } }
    for (const s of w.obstacles) { const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz) || 1e-3, R = s.r + r; if (d < R) { p.x += (dx / d) * (R - d); p.z += (dz / d) * (R - d); } }
  }
  private parked(dt: number) { const b = this.bike; b.v = 0; b.lean = approach(b.lean, -0.16, dt); b.steer = approach(b.steer, 0.35, dt * 2); b.throttle = 0; b.brake = false; b.skid = 0; }

  // ------------------------------------------------------------- motorcycle

  canMount() { const o = this.officer, b = this.bike; return !this.w.sv?.crime.stolen && o.mode === 'foot' && o.act !== 'mount' && !this.w.cases.locked && Math.hypot(o.x - b.x, o.z - b.z) < 3.6; }
  /** R key / bike button. */
  toggle() {
    const o = this.officer, b = this.bike, w = this.w;
    if (o.mode === 'bike') {
      if (b.crash > 0) return;
      if (Math.abs(b.v) > 4.5) { w.emit('toast', { key: 'slowToDismount', tone: 'info' }); return; }
      const side = { x: b.x + Math.cos(b.h) * 1.1, z: b.z - Math.sin(b.h) * 1.1 };
      w.net.confine(side); this.pushOut(side, 0.38, true); w.net.confine(side);
      o.mode = 'foot'; o.x = o.px = side.x; o.z = o.pz = side.z; o.h = o.ph = b.h; o.sp = 0; b.v = 0; b.siren = false;
      this.play('dismount', 0.6); w.emit('sound', { id: 'dismount' });
      return;
    }
    if (this.canMount()) { this.play('mount', w.sv ? 0.4 : 0.6); w.emit('sound', { id: 'mount' }); return; }
    if (o.act === 'mount' || w.cases.locked) return;
    const d = Math.hypot(o.x - b.x, o.z - b.z);
    if (d > 24) this.bring(); else w.emit('toast', { key: 'bikeFar', tone: 'info' });
  }
  /** A colleague drops the bike off nearby, so nobody has to jog across the map. */
  bring() {
    const o = this.officer, b = this.bike, w = this.w, [x, z, h] = w.net.safeSpot(o.x + Math.sin(o.h) * 5, o.z + Math.cos(o.h) * 5, o.h);
    const p = { x: x + Math.cos(h) * 1.4, z: z - Math.sin(h) * 1.4 };
    b.x = b.px = p.x; b.z = b.pz = p.z; b.h = b.ph = b.vh = h; b.v = 0;
    w.emit('toast', { key: 'bikeDelivered', tone: 'info' }); w.emit('sound', { id: 'radio' });
  }
  private seat() { const o = this.officer, b = this.bike; o.mode = 'bike'; o.x = o.px = b.x; o.z = o.pz = b.z; o.h = o.ph = b.h; b.vh = b.h; b.v = 0; b.crash = 0; this.w.chase.onMounted(); }

  private ride(dt: number, inp: Input) {
    const o = this.officer, b = this.bike, w = this.w;
    if (b.crash > 0) {
      b.crash -= dt; b.v *= 1 - damp(3, dt); b.x += Math.sin(b.vh) * b.v * dt; b.z += Math.cos(b.vh) * b.v * dt; w.net.confine(b);
      if (b.crash <= 0) { const [x, z, h] = w.net.safeSpot(b.x, b.z, b.h); b.x = b.px = x; b.z = b.pz = z; b.h = b.ph = b.vh = h; b.v = 0; b.lean = b.plean = 0; }
      o.x = b.x; o.z = b.z; o.h = b.h;
      return;
    }
    const boost = w.engine.until.singara > w.tick || w.engine.until.somucha > w.tick, top = boost ? BIKE_BOOST : BIKE_TOP;
    const held = w.cases.locked && !w.sv;
    const thr = held ? 0 : clamp(inp.throttle, 0, 1), brk = inp.brake || held;
    b.throttle = thr; b.brake = brk && b.v > 0.2;
    if (thr > 0) b.v += (boost ? 14 : 9) * thr * Math.max(0, 1 - Math.max(0, b.v) / top) * dt + (b.v < 0 ? 12 * dt : 0);
    else b.v -= Math.sign(b.v) * Math.min(Math.abs(b.v), 1.8 * dt);
    if (brk) b.v = b.v > 0.05 ? Math.max(0, b.v - (w.rain > 0.3 ? 11 : 17) * dt) : Math.max(-2.4, b.v - 4 * dt);
    if (b.v > top) b.v = approach(b.v, top, 6 * dt);
    const st = clamp(inp.steer, -1, 1);
    b.steer += (st - b.steer) * damp(9, dt);
    const sp = Math.abs(b.v), yaw = b.steer * Math.min(1, sp / 3.5) * (2.35 - 1.35 * Math.min(1, sp / 22));
    b.h = wrap(b.h - yaw * Math.sign(b.v || 1) * dt);
    const grip = w.rain > 0.3 ? 3.4 : 9;
    b.vh = wrap(b.vh + wrap(b.h - b.vh) * damp(grip, dt));
    const slip = Math.abs(wrap(b.h - b.vh));
    b.skid = sp > 6 && (slip > 0.16 || (brk && sp > 9)) ? 1 : Math.max(0, b.skid - dt * 5);
    b.lean += (b.steer * Math.min(1, sp / 12) * 0.62 - b.lean) * damp(8, dt);
    b.x += Math.sin(b.vh) * b.v * dt; b.z += Math.cos(b.vh) * b.v * dt; b.roll += b.v * dt;
    this.collide();
    o.x = b.x; o.z = b.z; o.h = b.h; o.sp = sp;
    o.stamina = clamp(o.stamina + 9 * dt, 0, 100);
    if (sp > 8 && !b.skid) { this.cleanT += dt; if (this.cleanT > 25) { this.cleanT = 0; w.addRep(1); } }
  }

  private hit(nx: number, nz: number, relX: number, relZ: number, soft: boolean) {
    const b = this.bike, w = this.w, imp = -(relX * nx + relZ * nz);
    if (imp <= 0.8) return;
    if (imp > (soft ? 9.5 : 7.5) && b.crash <= 0) {
      this.cleanT = 0;
      b.crash = 1.9; b.vh = Math.atan2(nx, nz); b.v = Math.min(6, imp * 0.4);
      const r = w.engine.penalty(w.tick, 'crash');
      w.emit('crash', { x: b.x, z: b.z }); w.emit('sound', { id: 'crash' }); w.emit('pop', { text: 'crash', delta: r.delta, tone: 'bad' });
      if (r.broke || r.shielded) w.emit('streakBreak', { shielded: r.shielded });
      w.stats.crashes++; w.addRep(-3); w.cases.cancel();
    } else {
      if (imp > 2.6 && b.bumpCd <= 0) { b.bumpCd = 2; const r = w.engine.penalty(w.tick, 'bump'); w.emit('pop', { text: 'bump', delta: r.delta, tone: 'bad' }); w.emit('sound', { id: 'thud' }); w.addRep(-1); this.cleanT = 0; }
      b.v *= Math.max(0.35, 1 - imp / 9);
    }
  }
  private collide() {
    const b = this.bike, w = this.w, R = 0.55;
    const vx = Math.sin(b.vh) * b.v, vz = Math.cos(b.vh) * b.v;
    w.traffic.near(b.x, b.z, 14, (v) => {
      const [d, nx, nz] = obbPush(b.x, b.z, v.x, v.z, v.spec.l / 2, v.spec.w / 2, v.h);
      if (d >= R) return;
      b.x += nx * (R - d); b.z += nz * (R - d);
      this.hit(nx, nz, vx - Math.sin(v.h) * v.sp, vz - Math.cos(v.h) * v.sp, true);
      if (v.mode === 'drive' && this.whoosh <= 0) { this.whoosh = 3; w.emit('say', { v, cat: 'bumped' }); }
    });
    for (const list of [w.city.solids, w.obstacles]) for (const s of list) {
      const dx = b.x - s.x, dz = b.z - s.z, m = s.r + R;
      if (Math.abs(dx) > m || Math.abs(dz) > m) continue;
      const d = Math.hypot(dx, dz) || 1e-3;
      if (d < m) { const nx = dx / d, nz = dz / d; b.x += nx * (m - d); b.z += nz * (m - d); this.hit(nx, nz, vx, vz, false); }
    }
    for (const p of w.peds.list) { // people jump clear; no one is ever hurt
      const dx = p.x - b.x, dz = p.z - b.z;
      if (Math.abs(dx) < 1 && Math.abs(dz) < 1 && b.v > 2 && b.bumpCd <= 0) { b.bumpCd = 1.5; w.addRep(-2); b.v *= 0.6; w.emit('say', { v: null, cat: 'pedJump' }); w.emit('sound', { id: 'gasp' }); }
    }
    // median: solid except where an emergency gate stands open
    const l = w.net.locate(b.x, b.z, this.loc);
    if (l.med && l.node < 0) {
      const m = MED_HALF + 0.35, r = w.net.roads[l.road];
      const gateOpen = r.gateS > 0 && Math.abs(l.s - r.gateS) < 5 && w.missions.gateOpen(l.road) > 0.7;
      if (Math.abs(l.d) < m && !gateOpen) {
        const sg = b.side || Math.sign(l.d) || 1, q = [0, 0, 0];
        r.path.at(l.s, q);
        b.x = q[0] + Math.cos(q[2]) * m * sg; b.z = q[1] - Math.sin(q[2]) * m * sg;
        this.hit(Math.cos(q[2]) * sg, -Math.sin(q[2]) * sg, vx, vz, true);
      } else b.side = Math.sign(l.d);
    } else b.side = 0;
    if (w.net.confine(b, 0.6)) b.v *= 1 - 1.5 / TICK_RATE;
  }
}
