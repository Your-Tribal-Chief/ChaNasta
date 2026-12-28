import { clamp } from '../core/math';
import type { Ped } from '../game/types';
import type { Actor } from './Actors';
import type { Survival } from './Survival';

export const GRAB_TIME = 2.1;
/** The public. Anger brings protest, then a gathering, then a chase; only an actual surrounding ends the run. */
export class Crowd {
  readonly list: Actor[] = [];
  chasing = false;
  /** 0 to 1: how close they are to having you */
  grab = 0;
  /** how much the crush slows a walking officer, 1 = not at all */
  drag = 1;
  private spawnT = 0; private shoutT = 0; private dazeT = new Map<number, number>(); private far = 0;
  constructor(private s: Survival) {}
  get stage() { const a = this.s.anger; return a <= 20 ? 0 : a <= 40 ? 1 : a <= 60 ? 2 : a <= 80 ? 3 : a < 100 ? 4 : 5; }

  private want() { const n = [0, 0, 0, 5, 8, 11][this.stage]; return Math.round(n * Math.min(1.25, this.s.director.f.crowd) * (this.s.secs < 25 ? 0.6 : 1)); }
  private join() {
    const s = this.s, w = s.w, o = w.officer, A = s.actors; if (A.full) return;
    // passers-by first, newcomers from round the corner second
    const p = w.peds.list.find((x) => !x.kid && !x.busy && !x.cam && x.st !== 'cross' && Math.hypot(x.x - o.x, x.z - o.z) < 34 && Math.hypot(x.x - o.x, x.z - o.z) > 7); let a: Actor;
    if (p) { a = A.add('mob', p.x, p.z, { h: p.h, look: p.look, lady: p.look % 3 === 1 }); w.peds.list.splice(w.peds.list.indexOf(p), 1); } else { const f = A.footSpot(18, 40); if (!f) return; a = A.add('mob', f.x, f.z); }
    this.list.push(a);
  }
  /** Somebody who was bonked runs off holding their hat. */
  flee(p: Ped) { const s = this.s, w = s.w; if (s.actors.full) return; const i = w.peds.list.indexOf(p); if (i < 0) return; const a = s.actors.add('mob', p.x, p.z, { h: p.h, look: p.look, lady: p.look % 3 === 1 }); w.peds.list.splice(i, 1); this.list.push(a); this.daze(a); }
  daze(a: Actor) { a.pose = 'dizzy'; s_halt(a); this.dazeT.set(a.id, 1.3); }

  step(dt: number) {
    const s = this.s, w = s.w, A = s.actors, o = w.officer, bike = o.mode === 'bike', st = this.stage, want = this.want(), k = s.director.intensity; this.shoutT -= dt;
    if (st === 1 && this.shoutT <= 0) { this.shoutT = 7; w.emit('say', { v: null, cat: 'grumble', who: 'public' }); }
    const was = this.chasing; this.chasing = !was && s.modal ? false : st >= 4 ? this.list.length > 0 : this.chasing && s.anger > 48 && this.list.length > 0;
    if (this.chasing && !was) { w.emit('beat', { id: 'crowd' }); w.emit('toast', { key: 'crowdOn', tone: 'bad' }); this.far = 0; }
    if ((this.spawnT -= dt) <= 0 && this.list.length < want) { this.spawnT = 0.55; this.join(); }
    let close = 0, tight = 0, near = 1e9;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i], d = A.dist(a), z = this.dazeT.get(a.id) ?? 0; near = Math.min(near, d);
      if (z > 0) { this.dazeT.set(a.id, z - dt); if (z - dt <= 0) { this.dazeT.delete(a.id); a.pose = 'walk'; if (!this.chasing || w.rng.chance(0.6)) { A.walk(a, 4, true); a.t = -4; } } continue; }
      if (a.t < 0) continue; // still running away
      if (this.chasing) { const bad = i % 3; if ((w.tick + a.id * 7) % 14 === 0) { const lead = bike ? 0.5 : 0.25, ang = (i / Math.max(1, this.list.length)) * 6.28; A.to(a, o.x + Math.sin(o.h) * o.sp * lead + Math.sin(ang) * 0.7, o.z + Math.cos(o.h) * o.sp * lead + Math.cos(ang) * 0.7, 3.5 + k * 0.9 + (st === 5 ? 0.6 : 0) + bad * 0.15); } if (d < 4) a.pose = 'fist'; else a.pose = 'walk'; }
      else if (st >= 3) { if (d > 8.5) { if ((w.tick + a.id * 7) % 30 === 0) A.to(a, o.x + Math.sin(a.id) * 6, o.z + Math.cos(a.id) * 6, 2.2); } else { A.halt(a, A.facing(a)); a.pose = (a.id + Math.floor(a.t / 2)) % 3 ? 'fist' : 'point'; } }
      else { if (!a.rail) { a.pose = 'stand'; A.walk(a, 1.4, true); } if (d > 34 || a.t > 24) { A.drop(a); this.list.splice(i, 1); } continue; }
      if (this.chasing && d < (bike ? 2.3 : 1.75)) close++; if (d < 1.25) tight++;
      if (d > 90) { A.drop(a); this.list.splice(i, 1); }
    }
    if ((this.chasing || st >= 3) && this.shoutT <= 0 && this.list.length) { this.shoutT = this.chasing ? 2.6 : 4.5; let b = this.list[0]; for (const a of this.list) if (A.dist(a) < A.dist(b)) b = a; w.emit('shout', { id: b.id, cat: this.chasing ? 'chase' : 'protest' }); }
    this.drag = this.chasing && !bike ? clamp(1 - tight * 0.17, 0.5, 1) : 1;
    // surrounded: several pairs of hands, and the officer not getting away
    const stuck = bike ? Math.abs(w.bike.v) < 2.2 : o.sp * this.drag < 3.4, before = this.grab;
    this.grab = clamp(this.grab + (close >= 3 && stuck ? (dt / GRAB_TIME) * Math.min(1.5, close / 3) : -dt * 0.55), 0, 1); if (before < 0.12 && this.grab >= 0.12) w.emit('beat', { id: 'grab!' });
    if (this.grab >= 1) { s.end('crowd_capture'); return; }
    if (this.chasing) {
      if (!this.list.length) this.far = 9; // left every one of them behind
      this.far = near > 21 ? this.far + dt : Math.max(0, this.far - dt * 0.6); s.anger = Math.max(0, s.anger - (near > 14 ? 2.2 : 0.35) * dt);
      if (this.far > 3.6 || (near > 14 && s.anger < 50)) { this.chasing = false; this.grab = 0; s.anger = Math.min(s.anger, 44); s.stats.crowdEscapes++; const r = s.engine.bonus(w.tick, 'crowdescape'); if (r) w.emit('pop', { text: 'escaped', delta: r.delta, tone: 'gold' }); w.emit('beat', { id: 'escaped' }); s.active(); }
    }
  }
}
const s_halt = (a: Actor) => { a.go = false; a.rail = null; a.pace = 0; };
