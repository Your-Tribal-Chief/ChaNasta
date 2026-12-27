import { describe, expect, it } from 'vitest';
import { DUTY_TICKS, POWERS, TICK_RATE } from '../../shared/rules';
import { DutyClock, dutyDone, minuteOfDay, remainingSeconds } from '../../src/game/DutyClock';
import { quiet, run, world } from '../helpers/scene';

describe('duty time', () => {
  it('480 active seconds are eight in-game hours', () => { expect(DUTY_TICKS / TICK_RATE).toBe(480); expect(minuteOfDay('day', DUTY_TICKS) - minuteOfDay('day', 0)).toBe(8 * 60); });
  it('day shift runs 10:00 to exactly 18:00', () => { expect(minuteOfDay('day', 0)).toBe(600); expect(minuteOfDay('day', DUTY_TICKS)).toBe(18 * 60); });
  it('night shift crosses midnight and ends exactly at 06:00', () => { expect(minuteOfDay('night', 0)).toBe(22 * 60); expect(minuteOfDay('night', 120 * TICK_RATE)).toBe(0); expect(minuteOfDay('night', DUTY_TICKS)).toBe(6 * 60); });
  it('479.99 s does not finish, 480 s does', () => {
    expect(dutyDone(Math.floor(479.99 * TICK_RATE))).toBe(false); expect(dutyDone(480 * TICK_RATE)).toBe(true);
    const w = quiet(world()); run(w, 1); w.tick = DUTY_TICKS - 2; w.step(); expect(w.over).toBeNull(); expect(remainingSeconds(w.tick)).toBeCloseTo(1 / 60); w.step(); expect(w.over).toBe('duty'); expect(w.tick).toBe(DUTY_TICKS);
  });
  for (const fps of [7, 24, 60, 144]) it(`stays exact at ${fps} FPS`, () => { const c = new DutyClock(); c.start(0); let n = 0; for (let i = 1; i <= fps * 480; i++) n += c.frame((i * 1000) / fps); expect(Math.abs(n - DUTY_TICKS)).toBeLessThanOrEqual(1); });
  it('pausing and suspension consume no duty time', () => {
    const c = new DutyClock(); c.start(0); let n = 0; for (let t = 10; t <= 1000; t += 10) n += c.frame(t);
    c.pause(); n += c.frame(500_000); c.start(500_000); for (let t = 500_010; t <= 501_000; t += 10) n += c.frame(t); expect(n).toBe(120);
    expect(c.frame(900_000)).toBe(0); expect(c.frame(900_010 - 5000)).toBe(0); // sleep, then a clock running backwards
  });
  it('no power-up changes the duty limit', () => { const w = quiet(world()); for (const p of POWERS) { /* the five new snacks belong to survival and are refused here */ w.engine.tea = 100; w.send({ k: 'power', p }); w.step(); } expect(w.engine.powers.reduce((a, b) => a + b, 0)).toBe(8); while (!w.over) w.step(); expect(w.tick).toBe(DUTY_TICKS); });
});
