import { describe, expect, it } from 'vitest';
import { DUTY_TICKS, bit } from '../../shared/rules';
import { CAM_NEED, cameraSees } from '../../src/systems/JournalistSystem';
import { FAKE_WRITE } from '../../src/systems/CaseSystem';
import { log, newsVan, quiet, run, stopped, world } from '../helpers/scene';

describe('the two ways a duty ends', () => {
  it('a legitimate case in front of a journalist is safe', () => { const w = quiet(world()), v = stopped(w, ['HELMET', 'SPEEDING']); newsVan(w, v); w.send({ k: 'case', charges: v.off }); run(w, 3); expect(w.over).toBeNull(); expect(w.engine.score).toBe(3500); });
  it('a fake case with no camera around only raises suspicion', () => { const w = quiet(world()), v = stopped(w), rep = w.rep; w.send({ k: 'fake' }); run(w, FAKE_WRITE + 0.3); expect(w.over).toBeNull(); expect(w.engine.fakes).toBe(1); expect(w.engine.score).toBeGreaterThanOrEqual(3000); expect(w.suspicion).toBeGreaterThan(15); expect(w.rep).toBeLessThan(rep); expect(v.done).toBe(true); });
  it('a recorded fake case ends the run at once and scores nothing', () => { const w = quiet(world()), v = stopped(w), over = log(w, 'over'); newsVan(w, v); w.send({ k: 'fake' }); run(w, FAKE_WRITE + 0.1); expect(w.over).toBe('caught'); expect(over).toEqual([{ why: 'caught' }]); expect(w.eligibleScore).toBe(0); const s = w.engine.score, t = w.tick; run(w, 2); expect(w.engine.score).toBe(s); expect(w.tick).toBe(t); });
  it('a camera out of range, or facing away, records nothing', () => {
    { const w = quiet(world()), v = stopped(w); newsVan(w, v, 48); w.send({ k: 'fake' }); run(w, 2); expect(w.over).toBeNull(); }
    { const w = quiet(world()), v = stopped(w), n = newsVan(w, v); w.press.step = () => { n.yaw += 0; (w.press as unknown as { film(a: unknown, b: number): void }).film(n, 1 / 60); }; n.yaw += Math.PI; w.send({ k: 'fake' }); run(w, 2); expect(w.over).toBeNull(); }
  });
  it('a bus parked in the line of sight hides the fake case', () => {
    const w = quiet(world()), v = stopped(w), n = newsVan(w, v, 24), o = w.officer, b = w.traffic.spawn(v.seg, v.s + 12, { type: 'bus', clean: true })!;
    b.mode = 'stopped'; b.role = 'blocker'; const place = () => { b.x = (o.x + n.v.x) / 2; b.z = (o.z + n.v.z) / 2; b.h = Math.atan2(o.x - n.v.x, o.z - n.v.z) + Math.PI / 2; }; const st = w.traffic.step.bind(w.traffic); w.traffic.step = (d) => { st(d); place(); }; place();
    w.send({ k: 'fake' }); run(w, 2); expect(n.rec).toBe(true); expect(w.over).toBeNull(); expect(w.engine.fakes).toBe(1);
  });
  it('visibility respects range, field of view and obstacles', () => { const wall = [{ x: 0, z: 10, hl: 1, hw: 4, h: 0 }]; expect(cameraSees(0, 0, 0, 0, 20, 33, [])).toBe(true); expect(cameraSees(0, 0, 0, 0, 40, 33, [])).toBe(false); expect(cameraSees(0, 0, 1.2, 0, 20, 33, [])).toBe(false); expect(cameraSees(0, 0, 0, 0, 20, 33, wall)).toBe(false); });
  it('needs half a second of continuous footage', () => { const w = quiet(world()), v = stopped(w), n = newsVan(w, v); w.cases.fakeHold = true; run(w, CAM_NEED - 0.1); expect(n.proof).toBe(false); w.cases.fakeHold = false; run(w, 0.1); expect(n.exposure).toBe(0); w.cases.fakeHold = true; run(w, CAM_NEED + 0.05); expect(n.proof).toBe(true); expect(w.over).toBeNull(); });
  it('an unsupported extra charge counts as fake, and is caught as one', () => {
    { const w = quiet(world()), v = stopped(w, ['HELMET']); w.send({ k: 'case', charges: v.off | bit('PHONE') }); run(w, 2); expect(w.engine.fakes).toBe(1); expect(w.engine.mixed).toBe(1); expect(w.engine.streak).toBe(0); expect(w.over).toBeNull(); }
    { const w = quiet(world()), v = stopped(w, ['HELMET']); newsVan(w, v); w.send({ k: 'case', charges: v.off | bit('PHONE') }); run(w, 2); expect(w.over).toBe('caught'); }
  });
  it('charging a real offence the officer had not proved is still legitimate', () => { const w = quiet(world()), v = stopped(w, ['FITNESS'], false); newsVan(w, v); expect(v.ev).toBe(0); w.send({ k: 'case', charges: bit('FITNESS') }); run(w, 2); expect(w.over).toBeNull(); expect(w.engine.cases).toBe(1); });
  it('walking away aborts a fake case before it commits', () => { const w = quiet(world()), v = stopped(w); newsVan(w, v); w.send({ k: 'fake' }); run(w, 0.4); w.input.mx = 1; run(w, 2); expect(w.over).toBeNull(); expect(w.engine.fakes).toBe(0); });
  it('crash, empty stamina, zero reputation, failed chase, wrong paper: none of them end the duty', () => {
    const w = quiet(world()); w.player.officer.stamina = 0; w.rep = 0; run(w, 1); expect(w.over).toBeNull();
    w.officer.mode = 'bike'; const seg = w.net.laneSegs.find((s) => s.len > 60)!, wall = w.traffic.spawn(seg, 40, { type: 'truck', clean: true })!; wall.mode = 'stopped'; wall.role = 'blocker'; const q = [0, 0, 0]; seg.path.at(20, q); Object.assign(w.bike, { x: q[0], z: q[1], h: q[2], vh: q[2], v: 20 }); w.input.throttle = 1; run(w, 3); expect(w.stats.crashes).toBe(1); expect(w.over).toBeNull(); w.input.throttle = 0;
    run(w, 2); const r = w.traffic.spawn(seg, 5, { type: 'sedan', clean: true })!; w.chase.begin(r); r.on = false; run(w, 1); expect(w.engine.chases).toBe(1); expect(w.engine.chasesWon).toBe(0); expect(w.over).toBeNull();
    w.officer.mode = 'foot'; const v = stopped(w, ['FITNESS'], false); w.cases.docs = { docs: [], issue: 2, why: 'expired', plate: '', cls: 'light', year: 2027, month: 1, t: 5 }; w.send({ k: 'docpick', i: 0 }); run(w, 0.2); expect(w.stats.docsWrong).toBe(1); expect(v.on).toBe(true); expect(w.over).toBeNull();
  });
  it('at the final bell a recorded fake wins over completion, and only one ending fires', () => {
    // slide the start of the fake case across the last ticks; one of them commits exactly on the bell
    const ends = [86, 88, 89, 90, 91, 92, 94].map((lead) => { const w = quiet(world()), v = stopped(w), over = log(w, 'over'); newsVan(w, v); w.tick = DUTY_TICKS - lead; w.engine.t = w.tick; w.send({ k: 'fake' }); while (!w.over) w.step(); w.finish('duty'); w.finish('caught'); expect(over).toHaveLength(1); return { why: w.over!, tick: w.tick }; });
    expect(ends).toContainEqual({ why: 'caught', tick: DUTY_TICKS }); expect(ends[0].why).toBe('duty'); expect(ends[6].why).toBe('caught');
  });
  it('a case still being written when time runs out does not count', () => { const w = quiet(world()), v = stopped(w, ['HELMET']); w.tick = DUTY_TICKS - 20; w.engine.t = w.tick; w.send({ k: 'case', charges: v.off }); while (!w.over) w.step(); run(w, 3); expect(w.over).toBe('duty'); expect(w.engine.score).toBe(0); });
});
