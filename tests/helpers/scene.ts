import { bit, type MapId, type Mode, type OffenseId, type Shift } from '../../shared/rules';
import { World } from '../../src/game/World';
import type { GameEvents, Vehicle } from '../../src/game/types';

export const world = (o: Partial<{ mode: Mode; map: MapId; shift: Shift; seed: number }> = {}) => new World({ mode: 'classic', map: 'mirpurroad', shift: 'day', seed: 11, ...o });
export const run = (w: World, seconds: number) => { for (let i = 0; i < Math.round(seconds * 60); i++) w.step(); };
export const log = <K extends keyof GameEvents>(w: World, k: K) => { const a: GameEvents[K][] = []; w.on(k, (e) => a.push(e)); return a; };
/** Empty the streets and stop the event scheduler, leaving a quiet stage for one scenario. */
export function quiet(w: World) {
  for (const v of w.traffic.list) v.on = false;
  w.traffic.density = 0; w.press.vans.length = 0;
  Object.defineProperty(w.press, 'wanted', { get: () => 0 });
  w.events.step = () => {}; w.bosses.step = () => {}; w.phoneBias = 0;
  return w;
}
/** A stopped car with exactly the given offences, and the officer standing at its left side. */
export function stopped(w: World, offences: OffenseId[] = [], proved = true): Vehicle {
  const seg = w.net.laneSegs.filter((s) => s.lane === 0 && s.lanes >= 2).sort((a, b) => b.len - a.len)[0], v = w.traffic.spawn(seg, seg.len / 2, { type: 'sedan', per: 'lawful', clean: true })!;
  v.off = offences.reduce((m, id) => m | bit(id), 0); v.ev = proved ? v.off : 0; v.mode = 'stopped'; v.stopReqT = 1;
  const o = w.officer; o.mode = 'foot'; o.x = o.px = v.x + Math.cos(v.h) * 1.8; o.z = o.pz = v.z - Math.sin(v.h) * 1.8;
  run(w, 0.1);
  if (w.cases.focus !== v) throw new Error('scene: desk did not open');
  return v;
}
/** A recording news van `d` metres ahead of the car, its camera already on the officer. */
export function newsVan(w: World, v: Vehicle, d = 14) {
  const n = w.traffic.spawn(v.seg, v.s + d, { type: 'news', role: 'news', clean: true })!; n.mode = 'stopped';
  const van = w.press.add(n, 'record'); van.yaw = Math.atan2(w.officer.x - n.x, w.officer.z - n.z);
  return van;
}
