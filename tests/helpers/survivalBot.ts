import { clamp, wrap } from '../../src/core/math';
import type { World } from '../../src/game/World';
import { WITNESS } from '../../src/survival/Witnesses';
import { Bot } from './bot';

export const STRATEGIES = ['honest', 'faker', 'briber', 'mixed', 'arrester', 'bully', 'idle', 'biker', 'evader'] as const;
export type Strategy = (typeof STRATEGIES)[number];

/**
 * Nine scripted temperaments for the survival season. They press the same buttons a person has and react only
 * after a human-like delay. None of them is clever; the differences between them are what the balance report is about.
 */
export class SurvivalBot {
  private wait = 0.6; private bot: Bot; private runT = 0; private batonT = 6; private look = 0;
  constructor(private w: World, readonly k: Strategy) { this.bot = new Bot(w, { docs: true }); }
  private danger() { const s = this.w.sv!; let m = 99; for (const n of s.witnesses.list) { if (n.kind === 'under') continue; const d = s.witnesses.dist(n), r = WITNESS[n.kind].range; if ((n.rec || n.st === 'raise') && d < r + 3) m = Math.min(m, 0); else if (d < r) m = Math.min(m, 1); } return m; }
  private go(x: number, z: number, run: boolean) { const w = this.w, o = w.officer, dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz) || 1; w.input.mx = dx / d; w.input.mz = dz / d; w.input.run = run && o.stamina > 5; }
  private away(xs: { x: number; z: number }[]) { const o = this.w.officer; let ax = 0, az = 0; for (const a of xs) { const dx = o.x - a.x, dz = o.z - a.z, d = Math.hypot(dx, dz) || 1; ax += dx / (d * d); az += dz / (d * d); } this.go(o.x + ax * 100, o.z + az * 100, true); }

  act() {
    const w = this.w, s = w.sv!, i = w.input, o = w.officer, c = w.cases, dt = 1 / 60, k = this.k, bike = o.mode === 'bike'; i.mx = i.mz = i.throttle = i.steer = 0; i.brake = i.run = false; this.wait -= dt; this.batonT -= dt; if (k === 'idle') return;
    const dirty = k === 'faker' || k === 'briber' || k === 'bully' || ((k === 'mixed' || k === 'evader') && true), careful = k === 'mixed' ? this.danger() > 0 : k === 'evader' ? this.danger() > 0 && s.heat < 55 && s.job > 35 : true;
    // hands off when a lens finds us
    if (s.act) { const e = s.witnesses.evidence; if ((k === 'evader' && e > 0.25) || (k === 'mixed' && e > 0.6)) w.send({ k: 'cancel' }); return; }
    if (s.crowd.chasing && k !== 'bully') { const near = s.crowd.list.filter((a) => Math.hypot(a.x - o.x, a.z - o.z) < 14); if (near.length) { if (bike) { this.ride(9); return; } if (Math.hypot(w.bike.x - o.x, w.bike.z - o.z) < 9 && !s.crime.stolen) { if (w.player.canMount()) { if (this.wait <= 0) { w.send({ k: 'pursue' }); this.wait = 0.5; } } else this.go(w.bike.x, w.bike.z, true); } else { this.away(near); if (this.wait <= 0 && near.length > 3 && s.crowd.grab > 0.3) { w.send({ k: 'baton' }); this.wait = 0.8; } } return; } }
    if (w.engine.canPower() && this.wait <= 0) { w.send({ k: 'power', p: (['rong', 'dudh', 'biscuit', 'singara', 'biryani', 'lebu', 'porota', 'malai', 'ada', 'chini', 'tong', 'somucha', 'freebis'] as const)[s.menu[0] ?? 0] }); this.wait = 0.4; }
    const p = s.prompt; if (p) {
      if (bike) i.brake = true; if (p.max - p.t < 0.8) return; const corrupt = dirty && careful;
      w.send({ k: 'choose', i: p.id === 'crook' ? (corrupt && k !== 'evader' ? 1 : 0) : p.id === 'vip' ? (corrupt ? (k === 'faker' || k === 'briber' ? 2 : 1) : p.info.some((x) => x.startsWith('f')) && k === 'evader' ? 3 : 0) : 0 }); this.wait = 0.4; return;
    }
    if (c.phone && this.wait <= 0) { w.send({ k: 'phone', i: 0 }); this.wait = 0.4; }
    if (c.act) return; if (c.docs) { if (this.wait <= 0) { w.send({ k: 'docpick', i: c.docs.issue < 0 ? 5 : c.docs.issue }); this.wait = 0.6; } return; }
    if (k === 'bully' && this.batonT <= 0 && !bike) { const v = w.peds.list.filter((x) => !x.kid && !x.hit && Math.hypot(x.x - o.x, x.z - o.z) < 20)[0]; if (v) { if (Math.hypot(v.x - o.x, v.z - o.z) < 2.2) { w.aim = Math.atan2(v.x - o.x, v.z - o.z); w.send({ k: 'baton' }); this.batonT = 5; } else this.go(v.x, v.z, true); return; } }
    const f = c.focus; if (f) {
      if (bike) i.brake = true; if (this.wait > 0) return; this.wait = 0.42; const d = s.deal;
      if (dirty && careful && d && !(k === 'evader' && (d.clue || d.offer < 2500))) { if ((k === 'briber' || k === 'mixed' || k === 'evader') && d.offer) { if (k === 'briber' && d.asked < 1) w.send({ k: 'haggle' }); else w.send({ k: 'dirty', how: 'bribe' }); return; } if (k !== 'evader' || !(f.ev & f.off)) { w.send({ k: 'dirty', how: 'fake', size: k === 'faker' ? 1 : 0 }); return; } }
      if (f.ev & f.off) w.send({ k: 'case', charges: f.ev & f.off }); else if (!f.docsSeen) w.send({ k: 'docs' }); else w.send({ k: 'release' }); return;
    }
    // chases: on foot after runners, on the bike after stolen wheels
    const r = s.crime.runner, chase = k !== 'briber' && k !== 'faker'; if (chase && r && s.actors.dist(r.a) < 30 - r.t * 0.8 && !w.chase.v) { if (bike) { const [x, z] = [r.a.x, r.a.z]; this.bike(x, z, 3); } else { this.go(r.a.x, r.a.z, true); if (this.wait <= 0 && s.actors.dist(r.a) < 18) { w.send({ k: 'whistle' }); this.wait = 3; } } return; }
    if (chase && s.crime.bike?.st === 'ride') { this.go(w.bike.x, w.bike.z, true); return; }
    if (chase && (w.chase.v || s.chaos.brakeless)) { const t = w.chase.v ?? s.chaos.brakeless!; if (!bike) { const d = Math.hypot(w.bike.x - o.x, w.bike.z - o.z); if (w.player.canMount() || d > 9) { if (this.wait <= 0) { w.send({ k: 'pursue' }); this.wait = 0.6; } } else this.go(w.bike.x, w.bike.z, true); } else this.bike(t.x, t.z, t.sp); return; }
    if (bike) { const v = w.traffic.list.find((x) => x.on && x.mode === 'stopped' && !x.done && Math.hypot(x.x - o.x, x.z - o.z) < 40 && (!x.role || x.crim >= 0)); if (v) { this.bike(v.x, v.z, 0); return; } if (k === 'biker') { const t = c.target; if (t && t.mode === 'drive' && t.ev & t.off && this.wait <= 0) { w.send({ k: 'stop' }); this.wait = 1.5; } this.ride(8); return; } i.brake = true; if (Math.abs(w.bike.v) < 4 && this.wait <= 0) { w.send({ k: 'pursue' }); this.wait = 0.6; } return; }
    if (k === 'biker' && this.wait <= 0 && w.tick > 1200 && !w.traffic.list.some((x) => x.on && x.mode === 'pull')) { if (w.player.canMount() || Math.hypot(w.bike.x - o.x, w.bike.z - o.z) > 9) { w.send({ k: 'pursue' }); this.wait = 1; } else this.go(w.bike.x, w.bike.z, false); return; }
    // an evader walks out of a filming camera's reach before the next deal
    if (k === 'evader' && this.danger() === 0 && !w.traffic.list.some((x) => x.on && x.mode === 'pull' && Math.hypot(x.x - o.x, x.z - o.z) < 15) && s.idle < 5) { this.away(s.witnesses.list.filter((n) => n.rec)); return; }
    const v = w.traffic.list.find((x) => x.on && (x.mode === 'stopped' || x.mode === 'pull') && !x.done && (!x.role || x.role === 'vip') && Math.hypot(x.x - o.x, x.z - o.z) < 32); if (v) { const d = Math.hypot(v.x - o.x, v.z - o.z); if (v.mode === 'stopped' && d > 3) this.go(v.x, v.z, d > 7); return; }
    const t = c.target; if (t && this.wait <= 0 && (t.ev & t.off || (dirty && w.rng.chance(0.03)))) { w.send({ k: 'whistle' }); this.wait = 1.6; return; } this.look += dt; w.aim = wrap(w.aim + dt * 0.8);
  }
  private bike(x: number, z: number, v: number) { (this.bot as unknown as { drive(x: number, z: number, v: number): void }).drive(x, z, v); }
  private ride(v: number) { const w = this.w; this.runT += 1 / 60; const n = w.net.nodes[Math.floor(this.runT / 14) % w.net.nodes.length]; this.bike(n.x, n.z, v); w.input.throttle = clamp(w.input.throttle, 0, 1); }
}
