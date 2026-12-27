import { sec } from '../../shared/rules';
import { obbPush, wrap } from '../core/math';
import { BOSS_HOLD } from '../data/vehicles';
import type { Vehicle } from '../game/types';
import type { World } from '../game/World';

/** Pursuit of one fleeing vehicle. Won by riding alongside, never by ramming. */
export class ChaseSystem {
  v: Vehicle | null = null;
  private gen = 0;
  engaged = false;
  /** seconds left (to mount up while pending, to catch while engaged) */
  left = 0;
  max = 45;
  hold = 0;
  dist = 0;
  constructor(private w: World) {}

  begin(v: Vehicle) {
    if (this.v) return;
    this.v = v; this.gen = v.gen; this.hold = 0; this.engaged = false; this.left = 18; this.max = 18;
    v.mode = 'flee'; v.modeT = 0; v.goal = -1; v.share = 0; v.laneCd = 0;
    this.w.traffic.offend(v, 'REFUSE');
    this.w.traffic.plan(v);
    this.w.emit('chase', { phase: 'offer' }); this.w.emit('say', { v, cat: 'flee' });
    if (this.w.officer.mode === 'bike') this.engage();
  }
  onMounted() { if (this.v && !this.engaged) this.engage(); }
  private engage() {
    const w = this.w;
    if (!w.sv && w.engine.chases >= 78) { this.drop(); return; }
    this.engaged = true;
    this.max = this.left = (w.sv ? 34 : 45) + (w.engine.until.lebu > w.tick ? 15 : 0);
    w.engine.apply([w.tick, 'H', 0]);
    w.emit('chase', { phase: 'start' });
  }
  /** Lemonade: more pursuit time, never more duty time. */
  extend() { if (this.engaged) { this.left += 15; this.max += 15; } }
  private drop() { const v = this.v; this.v = null; this.engaged = false; if (v && v.on && v.gen === this.gen && v.mode === 'flee') this.w.traffic.release(v); }

  /** Losing a runaway hurts, but never ends a run. */
  private lost() { const s = this.w.sv; if (!s) return; if (this.v && this.v.crim >= 0) { this.v.crim = -1; s.crime.vehicleGone(); } else s.trust(-1.5); }
  private fail() {
    const w = this.w;
    w.engine.apply([w.tick, 'E', 0]);
    const r = w.engine.breakFor(w.tick, 'escape');
    w.emit('chase', { phase: 'fail' }); w.emit('sound', { id: 'fail' });
    this.lost();
    if (r.broke || r.shielded) w.emit('streakBreak', { shielded: r.shielded });
    if (this.v) w.emit('say', { v: this.v, cat: 'escaped' });
    this.drop();
  }
  private win() {
    const w = this.w, v = this.v!;
    w.engine.apply([w.tick, 'E', 1]);
    const x = w.sv; if (x && x.engine.cleanStreak > 1) { const b = x.engine.bonus(w.tick, 'clean'); if (b) w.emit('pop', { text: 'cleanChase', delta: b.delta, tone: 'good' }); }
    v.mode = 'pull'; v.modeT = 2.5; v.stopReqT = 1; v.laneCd = 0;
    this.v = null; this.engaged = false;
    w.sv?.good(2, 2, 3);
    w.addRep(2); w.traffic.offend(v, 'REFUSE'); v.ev |= v.off & ~0;
    w.emit('chase', { phase: 'win' }); w.emit('sound', { id: 'success' }); w.emit('say', { v, cat: 'caught' });
  }

  step(dt: number) {
    const v = this.v, w = this.w;
    if (!v) return;
    if (!v.on || v.gen !== this.gen) { if (this.engaged) this.fail(); else { this.lost(); this.v = null; } return; }
    const o = w.officer;
    const [gap] = obbPush(o.x, o.z, v.x, v.z, v.spec.l / 2, v.spec.w / 2, v.h);
    this.dist = Math.max(0, gap);
    this.left -= dt;
    if (!this.engaged) { if (this.left <= 0 || this.dist > 170) { w.emit('chase', { phase: 'fail' }); this.lost(); this.drop(); } return; }
    if (this.left <= 0 || (this.dist > 190 && this.max - this.left > 8)) { this.fail(); return; }
    const b = w.bike;
    if (o.mode === 'bike' && b.crash <= 0 && this.dist < (w.sv ? 4.2 : 3.6) && Math.abs(b.v - v.sp) < 6.5) {
      const ahead = (b.x - v.x) * Math.sin(v.h) + (b.z - v.z) * Math.cos(v.h) > v.spec.l * 0.3 && Math.abs(wrap(b.h - v.h)) < 1;
      this.hold += (dt / (v.boss >= 0 ? BOSS_HOLD[v.boss] : 0.9)) * (ahead ? 1.7 : 1);
      if (this.hold >= 1) this.win();
    } else this.hold = Math.max(0, this.hold - dt * 0.35);
  }
  /** Close out an unfinished pursuit when the duty ends. */
  finish() { if (this.engaged) this.w.engine.apply([this.w.tick, 'E', 0]); this.v = null; this.engaged = false; }
}
export const CHASE_PENDING = sec(18);
