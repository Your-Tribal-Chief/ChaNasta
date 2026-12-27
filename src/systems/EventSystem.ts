import { wrap } from '../core/math';
import type { Ped, Vehicle } from '../game/types';
import type { World } from '../game/World';

export const EVENT_IDS = ['rain', 'loadshed', 'signalfail', 'rush', 'school', 'eid', 'construction', 'vip', 'ambulance', 'busrace', 'animal', 'blockage', 'nightmarket', 'fog', 'live'] as const;
export type EventId = (typeof EVENT_IDS)[number];
export interface Obstacle { x: number; z: number; r: number; k: 'barrier' | 'cow' | 'goat' | 'stall'; h: number; v: number }

/** Events that may not overlap, so the road never becomes impossible. */
const GROUP: Record<EventId, string> = {
  rain: 'sky', fog: 'sky', loadshed: 'power', signalfail: 'power', rush: 'crowd', eid: 'crowd', school: 'people', nightmarket: 'people', construction: 'block', blockage: 'block', animal: 'block',
  vip: 'convoy', ambulance: 'convoy', busrace: 'convoy', live: 'live',
};
const DUR: Record<EventId, number> = { rain: 50, loadshed: 35, signalfail: 32, rush: 60, school: 35, eid: 70, construction: 55, vip: 45, ambulance: 31, busrace: 40, animal: 24, blockage: 45, nightmarket: 60, fog: 45, live: 26 };
interface Run { id: EventId; t: number; end: () => void; tick?: (dt: number) => void }

export class EventSystem {
  readonly active: Run[] = [];
  private next = 24;
  private ambulanceDue: number;
  history: EventId[] = [];
  constructor(private w: World) { this.ambulanceDue = w.rng.range(120, 260); }
  has(id: EventId) { return this.active.some((r) => r.id === id); }

  allowed(id: EventId) {
    const w = this.w, h = w.hour;
    if (this.active.some((r) => GROUP[r.id] === GROUP[id])) return false;
    if (id === 'nightmarket') return h >= 17 || h < 3;
    if (id === 'fog') return h >= 3 && h < 11.5;
    if (id === 'school') return h >= 11 && h < 17;
    if (id === 'rush') return h >= 15 && h < 23;
    if (id === 'loadshed' || id === 'live') return true;
    if (id === 'ambulance') return !w.missions.active && (!!w.sv || w.tick / 60 < 440);
    if (id === 'eid') return w.mode !== 'eid';
    return true;
  }

  step(dt: number) {
    const w = this.w, t = w.tick / 60;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const r = this.active[i];
      r.t -= dt; r.tick?.(dt);
      if (r.t <= 0) { this.active.splice(i, 1); r.end(); w.emit('event', { id: r.id, on: false }); }
    }
    if (w.sv) return; // survival has its own scheduler
    if (t > this.ambulanceDue && !this.history.includes('ambulance') && this.allowed('ambulance')) { this.start('ambulance'); return; }
    if ((this.next -= dt) > 0 || this.active.length >= 2) return;
    this.next = w.rng.range(20, 34);
    const weights: Partial<Record<EventId, number>> = {};
    for (const id of EVENT_IDS) if (this.allowed(id)) {
      let x = w.def.events[id] ?? 0.8;
      if (w.mode === 'vip' && id === 'vip') x *= 4;
      if (w.mode === 'highway' && (id === 'school' || id === 'nightmarket' || id === 'animal')) x = 0.1;
      if (this.history[this.history.length - 1] === id) x *= 0.1;
      weights[id] = x;
    }
    if (Object.keys(weights).length) this.start(w.rng.weighted(weights));
  }

  /** Pick a stretch of road 30–110 m from the player. */
  private spot(minLanes: number, lo = 30, hi = 110) {
    const w = this.w, o = w.officer, q = [0, 0, 0];
    for (let k = 0; k < 80; k++) {
      const seg = w.rng.pick(w.net.laneSegs);
      if (seg.lane !== 0 || seg.lanes < minLanes || seg.len < 45) continue;
      const s = w.rng.range(18, seg.len - 22); seg.path.at(s, q);
      const d = Math.hypot(q[0] - o.x, q[1] - o.z);
      if (d > lo && d < hi) return { seg, s, x: q[0], z: q[1], h: q[2] };
    }
    return null;
  }

  start(id: EventId): boolean {
    const w = this.w;
    let end = () => {}, tick: Run['tick'], dur = DUR[id];
    switch (id) {
      case 'rain': w.rainTo = 1; end = () => { w.rainTo = 0; }; break;
      case 'fog': w.fogTo = 1; end = () => { w.fogTo = 0; }; break;
      case 'loadshed': w.power = false; w.signals.failed = true; end = () => { w.power = true; w.signals.failed = false; }; break;
      case 'signalfail': w.signals.failed = true; end = () => { w.signals.failed = false; }; break;
      case 'rush': w.traffic.density = 1.28; w.traffic.flow = 0.88; w.parkBias = 2; end = () => { w.traffic.density = w.baseDensity; w.traffic.flow = 1; w.parkBias = 1; }; break;
      case 'eid': w.traffic.density = 1.3; w.traffic.overloadBias = 3.2; end = () => { w.traffic.density = w.baseDensity; w.traffic.overloadBias = 1; }; break;
      case 'school': {
        const p = this.spot(1, 22, 90); if (!p) return false;
        const set: Ped[] = w.peds.surge(p.seg.road, p.seg.dir ? w.net.roads[p.seg.road].s1 - p.s : w.net.roads[p.seg.road].s0 + p.s, 12, true);
        for (const k of set) k.sp = 1.5;
        tick = () => { for (const k of set) if (k.st === 'walk' && k.t > 7) k.t = 5; };
        w.schoolAt = { x: p.x, z: p.z }; end = () => { w.peds.dismiss(set); w.schoolAt = null; };
        break;
      }
      case 'nightmarket': {
        const p = this.spot(2, 25, 100); if (!p) return false;
        const list: Obstacle[] = [], q = [0, 0, 0];
        for (let i = -3; i <= 3; i++) { p.seg.path.at(p.s + i * 3.4, q); const l = p.seg.w / 2 - 0.55; list.push({ x: q[0] + Math.cos(q[2]) * l, z: q[1] - Math.sin(q[2]) * l, r: 0.85, k: 'stall', h: q[2] + Math.PI / 2, v: i + 3 }); }
        w.obstacles.push(...list);
        const set = w.peds.surge(p.seg.road, p.seg.dir ? w.net.roads[p.seg.road].s1 - p.s : w.net.roads[p.seg.road].s0 + p.s, 10, false);
        end = () => { w.clearObstacles(list); w.peds.dismiss(set); };
        break;
      }
      case 'construction': {
        const p = this.spot(2); if (!p) return false;
        const list: Obstacle[] = [], q = [0, 0, 0];
        for (let i = 0; i < 4; i++) { p.seg.path.at(p.s + i * 3, q); list.push({ x: q[0], z: q[1], r: 1.15, k: 'barrier', h: q[2], v: i }); }
        w.obstacles.push(...list); end = () => w.clearObstacles(list);
        break;
      }
      case 'animal': {
        const p = this.spot(1, 20, 75); if (!p) return false;
        const r = w.net.roads[p.seg.road], half = r.hl + 1.4, s = p.seg.dir ? r.s1 - p.s : r.s0 + p.s, q = [0, 0, 0];
        const herd: Obstacle[] = [0, 1, 2].map((i) => ({ x: 0, z: 0, r: i ? 0.45 : 0.8, k: i ? 'goat' : 'cow', h: 0, v: i }));
        let lat = half, spd = 0.75;
        const put = () => herd.forEach((c, i) => { r.path.at(s + i * 2.1 - 2, q); const l = lat + (i % 2) * 1.1; c.x = q[0] + Math.cos(q[2]) * l; c.z = q[1] - Math.sin(q[2]) * l; c.h = wrap(q[2] - Math.PI / 2); });
        put(); w.obstacles.push(...herd); w.herd = { shoo: () => { if (spd < 2) { spd = 3.2; w.addRep(2); w.emit('toast', { key: 'shooed', tone: 'good' }); w.sv?.chaos.shooed(); } }, x: () => herd[0].x, z: () => herd[0].z };
        const run: Run = { id, t: dur, end: () => { w.clearObstacles(herd); w.herd = null; }, tick: (dt) => { lat -= spd * dt; put(); if (lat < -(r.hr + 1.6)) run.t = 0; } };
        return this.push(run);
      }
      case 'blockage': {
        const o = w.officer;
        const v = w.traffic.list.filter((x) => x.on && !x.role && x.boss < 0 && x.mode === 'drive' && !x.seg.conn && x.spec.l > 4 && !x.done && x.s > 15 && x.s < x.seg.len - 18).filter((x) => { const d = Math.hypot(x.x - o.x, x.z - o.z); return d > 26 && d < 120; })[0];
        if (!v) return false;
        const gen = v.gen; v.role = 'blocker'; v.mode = 'stopped'; v.modeT = 0; v.done = true;
        let push = 0; w.breakdown = v;
        const free = () => { if (v.on && v.gen === gen && v.role === 'blocker') { v.role = ''; w.traffic.release(v); } w.breakdown = null; };
        const run: Run = { id, t: dur, end: free, tick: (dt) => {
          if (Math.hypot(w.officer.x - v.x, w.officer.z - v.z) < v.spec.l / 2 + 2.6) push += dt; else push = Math.max(0, push - dt);
          w.breakdownPush = push / 2.4;
          if (push >= 2.4) { run.t = 0; w.clearedTraffic(); }
        } };
        return this.push(run);
      }
      case 'vip': {
        const e = w.rng.pick(w.net.entries.filter((s) => s.lane === s.lanes - 1)), goal = w.rng.pick(w.net.gates.filter((g) => g.i !== e.from)).i;
        const cars: { v: Vehicle; g: number }[] = []; let k = 0, d = 0;
        tick = (dt) => {
          d -= dt;
          if (k < 3 && d <= 0) { const v = w.traffic.spawn(e, 3, { type: 'suv', role: 'vip', per: 'aggressive', clean: true, goal }); if (v) { v.sp = 9; v.cruise = 12.5; v.color = 63; v.parts |= 512; w.traffic.offend(v, 'SPEEDING', false); if (k === 1) w.traffic.offend(v, 'SEATBELT', false); cars.push({ v, g: v.gen }); k++; } d = 1.4; }
          const L = cars[0];
          if (L && L.v.on && L.v.gen === L.g && !L.v.seg.conn && L.v.seg.len - L.v.s < 45 && L.v.mode === 'drive') w.signals.hold(L.v.seg.to, L.v.seg.app, 1.5);
          if (L && L.v.on && L.v.gen === L.g && L.v.mode === 'drive') w.traffic.yieldAround(L.v.x, L.v.z, 22, 1.5, L.v.h);
        };
        end = () => { for (const c of cars) if (c.v.on && c.v.gen === c.g && c.v.role === 'vip') c.v.role = ''; };
        break;
      }
      case 'busrace': {
        const es = w.net.entries.filter((s) => s.lanes >= 2 && s.lane < 2), a = w.rng.pick(es);
        const pair = a && es.filter((s) => s.road === a.road && s.dir === a.dir);
        if (!pair || pair.length < 2) return false;
        const goal = w.rng.pick(w.net.gates.filter((g) => g.i !== a.from)).i, out: { v: Vehicle; g: number }[] = [];
        for (const s of pair) { for (const b of w.traffic.bySeg[s.i]) if (b.on && b.s < 16 && !b.role && b !== w.cases.focus) w.traffic.remove(b); const v = w.traffic.spawn(s, 6, { type: 'bus', role: 'racer', per: 'reckless', goal }); if (v) { v.sp = 9; w.traffic.offend(v, 'SPEEDING', false); out.push({ v, g: v.gen }); } }
        if (!out.length) return false;
        end = () => { for (const c of out) if (c.v.on && c.v.gen === c.g && c.v.role === 'racer') c.v.role = ''; };
        break;
      }
      case 'ambulance': if (!w.missions.start()) { this.ambulanceDue += 20; return false; } break;
      case 'live': w.live = dur; w.emit('live', { on: true }); end = () => { w.live = 0; w.emit('live', { on: false }); }; break;
    }
    return this.push({ id, t: dur, end, tick });
  }
  private push(r: Run) { this.active.push(r); this.history.push(r.id); this.w.emit('event', { id: r.id, on: true }); return true; }
}
