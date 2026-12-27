import type { World } from '../game/World';
import type { Settings } from '../storage/Settings';
import { FX, Synth, WHISTLES, hornFor } from './SoundEffects';

interface Loop { g: GainNode; set: (v: number, p: number) => void }
const LIMIT: Record<string, number> = { brake: 0.35, thud: 0.2, tick: 0.1, step: 0.12, gasp: 0.6, hornCar: 0.5, hornBus: 1.1, hornTruck: 1.2, hornMoto: 0.4, hornCng: 0.5, hornAuto: 0.5, bell: 0.6 };

/** Non-verbal comedy goes through its own fader. */
const COMEDY = new Set(['laugh', 'cry', 'nervous', 'surprise', 'awkward', 'sting', 'boing', 'snore', 'hum', 'gasp', 'crowdLaugh', 'sip']);

/** Mixer, limiter, continuous engine loops and music. Created lazily on the first user gesture. */
export class AudioManager {
  private ctx: AudioContext | null = null; private s: Synth | null = null;
  private master!: GainNode; private sfx!: GainNode; private amb!: GainNode; private mus!: GainNode; private veh!: GainNode; private meme!: GainNode; voiceGain!: GainNode; private ducked = false;
  private last = new Map<string, number>(); private loops: Record<string, Loop> = {}; private skidT = 0; private hornT = 2; private stepD = 0; private mt = 0; private beat = 0; private recT = 0; private siren: { o: OscillatorNode; g: GainNode } | null = null; private ambSiren: { o: OscillatorNode; g: GainNode } | null = null;
  whistle = 'classic'; musicOn = true;
  constructor(private cfg: () => Settings) {}
  get ready() { return !!this.ctx && this.ctx.state === 'running'; }
  get context() { return this.ctx; }

  /** Must run inside a tap or key press; mobile browsers refuse sound otherwise. */
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {}); return; }
    try {
      const A = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const c = (this.ctx = new A({ latencyHint: 'interactive' }));
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6; comp.connect(c.destination);
      this.master = c.createGain(); this.master.connect(comp); const bus = () => { const g = c.createGain(); g.connect(this.master); return g; };
      this.sfx = bus(); this.amb = bus(); this.mus = bus(); this.voiceGain = bus(); this.veh = bus(); this.meme = bus(); this.s = new Synth(c, this.sfx); this.apply(); this.buildLoops(); void c.resume().catch(() => {});
    } catch { this.ctx = null; }
  }
  apply() { if (!this.ctx) return; const s = this.cfg(), t = this.ctx.currentTime; this.master.gain.setTargetAtTime(s.mute ? 0 : s.master, t, 0.03); const d = this.ducked ? 0.42 : 1; this.sfx.gain.setTargetAtTime(s.sfx * (this.ducked ? 0.7 : 1), t, 0.04); this.veh.gain.setTargetAtTime(s.vehicle * d, t, 0.08); this.meme.gain.setTargetAtTime(s.meme * (this.ducked ? 0.75 : 1), t, 0.04); this.amb.gain.setTargetAtTime(s.ambience * d, t, 0.08); this.mus.gain.setTargetAtTime(s.music * 0.5 * d, t, 0.08); this.voiceGain.gain.setTargetAtTime(s.voice, t, 0.03); }
  /** Everything else steps back while somebody is talking. */
  duck(on: boolean) { if (this.ducked !== on) { this.ducked = on; this.apply(); } }
  suspend(on: boolean) { if (!this.ctx) return; if (on) void this.ctx.suspend().catch(() => {}); else void this.ctx.resume().catch(() => {}); }

  play(id: string, vol = 1) {
    if (!this.s || !this.ctx || this.ctx.state !== 'running') return;
    const f = id === 'whistle' ? WHISTLES[this.whistle] ?? WHISTLES.classic : FX[id]; if (!f) return;
    const t = this.ctx.currentTime, k = LIMIT[id] ?? 0.05; if (t - (this.last.get(id) ?? -9) < k) return; this.last.set(id, t);
    const bus = COMEDY.has(id) ? this.meme : /^horn|^bell|^engine|^stall|^kick/.test(id) ? this.veh : this.sfx;
    if (vol >= 0.98) { f(this.s, t + 0.005, bus); return; }
    const g = this.ctx.createGain(); g.gain.value = vol; g.connect(bus); f(this.s, t + 0.005, g); setTimeout(() => g.disconnect(), 3000);
  }
  /** Positional one-shot: quieter with distance, silent far away. */
  at(id: string, d: number, near = 1) { const v = Math.max(0, 1 - d / 55) ** 1.5 * near; if (v > 0.04) this.play(id, v); }
  event(w: World, e: { id: string; x?: number; z?: number }) { const d = e.x === undefined ? 0 : Math.hypot(e.x - w.officer.x, (e.z ?? 0) - w.officer.z); if (e.id.startsWith('horn:')) this.at(hornFor(e.id.slice(5)), d, 0.75); else if (d) this.at(e.id, d); else this.play(e.id); }

  private buildLoops() {
    const c = this.ctx!, n = this.s!.noise;
    const engine = (to: AudioNode, type: OscillatorType, base: number, lp: number, sub: number): Loop => { const g = c.createGain(); g.gain.value = 0; g.connect(to); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.connect(g); const a = c.createOscillator(), b = c.createOscillator(), am = c.createOscillator(), ag = c.createGain(), mix = c.createGain(); a.type = type; b.type = 'square'; am.type = 'sawtooth'; mix.gain.value = 0.55; ag.gain.value = 0.4; am.connect(ag); ag.connect(mix.gain); a.connect(mix); b.connect(mix); mix.connect(f); for (const o of [a, b, am]) o.start(); return { g, set: (v, p) => { const t = c.currentTime; g.gain.setTargetAtTime(v, t, 0.08); a.frequency.setTargetAtTime(base * p, t, 0.05); b.frequency.setTargetAtTime(base * p * sub, t, 0.05); am.frequency.setTargetAtTime(base * p * 0.25, t, 0.05); f.frequency.setTargetAtTime(lp * (0.6 + p * 0.5), t, 0.08); } }; };
    const wash = (to: AudioNode, type: BiquadFilterType, f0: number, q: number): Loop => { const g = c.createGain(); g.gain.value = 0; g.connect(to); const s = c.createBufferSource(); s.buffer = n; s.loop = true; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = f0; f.Q.value = q; s.connect(f); f.connect(g); s.start(); return { g, set: (v, p) => { g.gain.setTargetAtTime(v, c.currentTime, 0.15); f.frequency.setTargetAtTime(f0 * p, c.currentTime, 0.1); } }; };
    this.loops = { bike: engine(this.veh, 'sawtooth', 48, 620, 0.5), traffic: engine(this.veh, 'sawtooth', 41, 260, 0.5), cng: engine(this.veh, 'square', 74, 900, 1.5), auto: engine(this.veh, 'triangle', 330, 1800, 2), rain: wash(this.amb, 'highpass', 1500, 0.4), wind: wash(this.sfx, 'bandpass', 520, 0.7), crowd: wash(this.amb, 'bandpass', 430, 1.1) };
    const mk = (type: OscillatorType) => { const o = c.createOscillator(), g = c.createGain(); o.type = type; g.gain.value = 0; o.connect(g); g.connect(this.sfx); o.start(); return { o, g }; }; this.siren = mk('triangle'); this.ambSiren = mk('triangle');
  }
  /** Follow the world each frame: engines, rain, sirens, footsteps, random horns, camera beeps. */
  update(w: World | null, dt: number, playing: boolean) {
    if (!this.ctx || !this.s) return; const c = this.ctx, t = c.currentTime;
    if (this.musicOn) this.music(playing ? 0.55 : 1);
    if (!w) { for (const k in this.loops) this.loops[k].set(0, 1); return; }
    const o = w.officer, b = w.bike, L = this.loops, ride = o.mode === 'bike' && playing, v = Math.abs(b.v), gear = (v % 7) / 7;
    L.bike.set(ride ? 0.1 + b.throttle * 0.09 : 0, 1 + v * 0.075 + gear * 0.35 + b.throttle * 0.35); L.wind.set(ride ? Math.min(0.14, v * 0.0065) : 0, 0.7 + v * 0.05);
    let tr = 0, cng = 0, au = 0; w.traffic.near(o.x, o.z, 32, (x) => { const d = Math.hypot(x.x - o.x, x.z - o.z), k = Math.max(0, 1 - d / 32) ** 2; if (x.type === 'cng') cng = Math.max(cng, k); else if (x.type === 'auto') au = Math.max(au, k); else if (x.type !== 'rickshaw' && x.type !== 'fruit') tr = Math.max(tr, k * (0.6 + Math.min(1, x.sp / 9) * 0.4)); });
    L.traffic.set(0.07 + tr * 0.24, 0.95 + tr * 0.5); L.cng.set(cng * 0.06, 1 + cng * 0.25); L.auto.set(au * 0.028, 1 + Math.sin(t * 3) * 0.04); L.rain.set(w.rain * 0.17, 1); L.crowd.set(0.045 + Math.sin(t * 0.7) * 0.012, 1 + Math.sin(t * 1.3) * 0.25);
    if (ride && b.skid > 0.5 && (this.skidT -= dt) <= 0) { this.skidT = 0.22; this.play('skid', 0.7); }
    if (ride && b.siren) { this.siren!.o.frequency.setTargetAtTime(Math.floor(t * 2.6) % 2 ? 1150 : 720, t, 0.05); this.siren!.g.gain.setTargetAtTime(0.085, t, 0.04); } else this.siren!.g.gain.setTargetAtTime(0, t, 0.05);
    const a = w.missions.amb, ad = a ? Math.max(0, 1 - Math.hypot(a.x - o.x, a.z - o.z) / 150) : 0; this.ambSiren!.o.frequency.setTargetAtTime(780 + Math.sin(t * 3.4) * 260, t, 0.03); this.ambSiren!.g.gain.setTargetAtTime(playing ? ad * 0.13 : 0, t, 0.1);
    if (playing && o.mode === 'foot' && o.sp > 0.6) { this.stepD += o.sp * dt; if (this.stepD > (o.sp > 3.6 ? 1.35 : 0.85)) { this.stepD = 0; this.play('step', 0.7); } }
    if ((this.hornT -= dt) <= 0) { this.hornT = 1.6 + Math.random() * 4.2; const near = w.traffic.list.filter((x) => x.on && Math.hypot(x.x - o.x, x.z - o.z) < 45 && x.mode === 'drive'); const x = near[Math.floor(Math.random() * near.length)]; if (x) this.at(hornFor(x.type), Math.hypot(x.x - o.x, x.z - o.z), 0.42); if (w.herd && Math.random() < 0.6) this.at('cow', Math.hypot(w.herd.x() - o.x, w.herd.z() - o.z)); }
    if (playing && w.press.watching() && (this.recT -= dt) <= 0) { this.recT = 1.5; this.play('rec', w.cases.fakeWindow ? 1 : 0.55); }
  }
  hush() { if (!this.ctx) return; for (const k in this.loops) this.loops[k].set(0, 1); this.siren!.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03); this.ambSiren!.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03); }

  /** An original, looping tune: plucked lead over a dhol-like pulse, scheduled a little ahead of time. */
  private music(level: number) {
    const c = this.ctx!, s = this.s!, B = 60 / 112 / 2; if (this.mt < c.currentTime) { this.mt = c.currentTime + 0.05; }
    const N = [0, 2, 4, 7, 9, 12, 14, 16], root = 220, f = (i: number) => root * 2 ** (N[i] / 12);
    const lead = [4, -1, 3, 4, 5, -1, 4, 3, 2, -1, 3, 2, 1, 0, -1, -1, 2, -1, 3, 4, 5, 6, 5, 4, 3, -1, 4, 2, 0, -1, 0, -1, 7, -1, 6, 5, 4, -1, 5, 4, 3, 4, 3, 2, 1, -1, 2, -1, 3, -1, 2, 1, 0, 1, 2, 3, 2, -1, 1, -1, 0, -1, -1, -1], bass = [110, 110, 146.8, 123.5];
    while (this.mt < c.currentTime + 0.35) {
      const i = this.beat % 64, t = this.mt, k = level, n = lead[i];
      if (n >= 0) { const g = c.createBiquadFilter(); g.type = 'lowpass'; g.frequency.setValueAtTime(3200, t); g.frequency.exponentialRampToValueAtTime(500, t + 0.3); g.connect(this.mus); s.tone('sawtooth', f(n), f(n), t, 0.3, 0.11 * k, 0.003, g); s.tone('triangle', f(n) * 2.005, f(n) * 2, t, 0.16, 0.05 * k, 0.002, g); }
      if (i % 4 === 0) s.tone('triangle', bass[(i >> 4) % 4], bass[(i >> 4) % 4], t, 0.32, 0.2 * k, 0.01, this.mus);
      const d = i % 8; if (d === 0 || d === 3 || d === 6) s.tone('sine', 150, 58, t, 0.17, 0.42 * k, 0.002, this.mus); if (d === 2 || d === 4 || d === 7) { s.tone('sine', 330, 250, t, 0.07, 0.16 * k, 0.002, this.mus); s.hiss('bandpass', 1900, 1500, 2, t, 0.05, 0.1 * k, 0.002, this.mus); } if (i % 2) s.hiss('highpass', 7000, 7000, 1, t, 0.03, 0.045 * k, 0.001, this.mus);
      this.beat++; this.mt += B;
    }
  }
}
