import { DUTY_TICKS, SHIFT_START_MIN, TICK_RATE, type Shift } from '../../shared/rules';

/** Minute of the day (0–1440, fractional) for a tick within a shift. 1 real second = 1 in-game minute. */
export const minuteOfDay = (shift: Shift, tick: number) => (SHIFT_START_MIN[shift] + tick / TICK_RATE) % 1440;
export const remainingSeconds = (tick: number) => Math.max(0, (DUTY_TICKS - tick) / TICK_RATE);
export const dutyDone = (tick: number) => tick >= DUTY_TICKS;

/**
 * Turns a monotonic timestamp stream into whole simulation ticks.
 * Never assumes a frame rate; time spent paused or hidden is simply not counted.
 */
export class DutyClock {
  private last = -1;
  private acc = 0;
  running = false;
  /** Frames longer than this are treated as a suspension (sleep, tab switch), not gameplay. */
  static readonly MAX_FRAME_MS = 1000;
  start(now: number) { this.running = true; this.last = now; }
  pause() { this.running = false; this.last = -1; }
  /** Returns how many fixed ticks to simulate now. `alpha` is the interpolation factor afterwards. */
  frame(now: number): number {
    if (!this.running) return 0;
    if (this.last < 0) { this.last = now; return 0; }
    const d = now - this.last;
    this.last = now;
    if (d <= 0 || d > DutyClock.MAX_FRAME_MS) return 0;
    this.acc += d * TICK_RATE;
    const n = Math.floor(this.acc / 1000);
    this.acc -= n * 1000;
    return n;
  }
  get alpha() { return this.acc / 1000; }
}
