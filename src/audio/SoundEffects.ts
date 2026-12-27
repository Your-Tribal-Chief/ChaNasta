/** Every sound in the game is synthesised here from oscillators and filtered noise. No samples, no recordings. */
export class Synth {
  readonly noise: AudioBuffer;
  constructor(readonly ctx: AudioContext, readonly out: AudioNode) {
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  env(v: number, t: number, a: number, d: number, to: AudioNode = this.out) { const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(v, 0.0002), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); g.connect(to); return g; }
  tone(type: OscillatorType, f: number, f2: number, t: number, d: number, v: number, a = 0.005, to?: AudioNode) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2 !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + d); o.connect(this.env(v, t, a, d, to)); o.start(t); o.stop(t + d + a + 0.05); return o; }
  hiss(type: BiquadFilterType, f: number, f2: number, q: number, t: number, d: number, v: number, a = 0.005, to?: AudioNode) { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; const b = this.ctx.createBiquadFilter(); b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (f2 !== f) b.frequency.exponentialRampToValueAtTime(f2, t + d); s.connect(b); b.connect(this.env(v, t, a, d, to)); s.start(t, Math.random()); s.stop(t + d + a + 0.05); }
}
type Fx = (s: Synth, t: number, o: AudioNode) => void;
const pea = (s: Synth, t: number, d: number, f: number, o: AudioNode, v = 0.22) => { const osc = s.ctx.createOscillator(), osc2 = s.ctx.createOscillator(), l = s.ctx.createOscillator(), lg = s.ctx.createGain(), g = s.env(v, t, 0.015, d, o); osc.type = 'square'; osc2.type = 'sine'; osc.frequency.value = f; osc2.frequency.value = f * 1.034; l.type = 'triangle'; l.frequency.value = 34; lg.gain.value = f * 0.055; l.connect(lg); lg.connect(osc.frequency); lg.connect(osc2.frequency); const b = s.ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 2.5; osc.connect(b); osc2.connect(b); b.connect(g); for (const x of [osc, osc2, l]) { x.start(t); x.stop(t + d + 0.1); } s.hiss('bandpass', f, f, 3, t, d, v * 0.4, 0.01, o); };
const horn = (f: number[], d: number, v: number, type: OscillatorType = 'sawtooth'): Fx => (s, t, o) => { for (const x of f) { const b = s.ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = x * 5; b.connect(o); s.tone(type, x, x * 0.99, t, d, v, 0.02, b); } };
const tune = (n: [number, number][], type: OscillatorType, v: number): Fx => (s, t, o) => { for (const [f, at] of n) s.tone(type, f, f, t + at, 0.22, v, 0.006, o); };

export const WHISTLES: Record<string, Fx> = {
  classic: (s, t, o) => { pea(s, t, 0.16, 2900, o); pea(s, t + 0.2, 0.42, 2950, o); },
  fair: (s, t, o) => { for (let i = 0; i < 4; i++) s.tone('square', 900 + i * 260, 1200 + i * 260, t + i * 0.09, 0.09, 0.09, 0.01, o); s.tone('sine', 2100, 1500, t + 0.38, 0.25, 0.16, 0.01, o); },
  bird: (s, t, o) => { for (let i = 0; i < 5; i++) s.tone('sine', 2400 + (i % 2) * 700, 3400 - (i % 2) * 800, t + i * 0.11, 0.09, 0.16, 0.01, o); },
};
export const FX: Record<string, Fx> = {
  rustle: (s, t, o) => { for (let i = 0; i < 4; i++) s.hiss('highpass', 2600 + i * 300, 4800, 0.8, t + i * 0.07, 0.07, 0.17, 0.015, o); },
  cash: (s, t, o) => { s.tone('sine', 1318, 1318, t, 0.09, 0.17, 0.002, o); s.tone('sine', 1975, 1975, t + 0.07, 0.42, 0.19, 0.002, o); s.hiss('highpass', 5000, 7000, 1, t, 0.05, 0.13, 0.001, o); for (let i = 0; i < 5; i++) s.hiss('bandpass', 3000 + i * 260, 3600, 3, t + 0.16 + i * 0.05, 0.035, 0.12, 0.004, o); },
  notify: tune([[1046, 0], [1568, 0.1], [2093, 0.2]], 'sine', 0.17),
  hum: (s, t, o) => { for (const [f, a, d] of [[262, 0, 0.2], [330, 0.22, 0.2], [294, 0.44, 0.16], [392, 0.62, 0.42]] as const) { s.tone('triangle', f, f * 1.01, t + a, d, 0.16, 0.05, o); s.tone('sine', f * 2, f * 2, t + a, d, 0.04, 0.05, o); } },
  snore: (s, t, o) => { for (let i = 0; i < 2; i++) { const a = t + i * 1.15; s.hiss('bandpass', 260, 620, 5, a, 0.55, 0.42, 0.25, o); for (let k = 0; k < 9; k++) s.tone('sawtooth', 78 + k * 3, 70 + k * 3, a + k * 0.055, 0.045, 0.12, 0.008, o); s.tone('sine', 900, 1500, a + 0.68, 0.32, 0.09, 0.1, o); } },
  swing: (s, t, o) => s.hiss('bandpass', 500, 2600, 2.4, t, 0.18, 0.34, 0.05, o),
  boing: (s, t, o) => { for (let i = 0; i < 5; i++) s.tone('triangle', 330 - i * 34, 620 - i * 70, t + i * 0.085, 0.085, 0.24 - i * 0.04, 0.004, o); s.tone('sine', 190, 70, t, 0.12, 0.5, 0.002, o); },
  cuffs: (s, t, o) => { for (const a of [0, 0.13]) { s.tone('square', 2700, 2100, t + a, 0.04, 0.08, 0.001, o); s.hiss('highpass', 4200, 5200, 2, t + a, 0.05, 0.24, 0.001, o); s.tone('sine', 1480, 1470, t + a + 0.02, 0.2, 0.05, 0.002, o); } },
  kick: (s, t, o) => { for (let i = 0; i < 3; i++) { s.tone('sawtooth', 55, 95, t + i * 0.3, 0.17, 0.2, 0.01, o); s.hiss('lowpass', 800, 260, 1, t + i * 0.3, 0.09, 0.2, 0.004, o); } },
  stall: (s, t, o) => { s.tone('sawtooth', 120, 34, t, 0.5, 0.24, 0.01, o); for (let i = 0; i < 4; i++) s.hiss('lowpass', 600, 200, 1, t + i * 0.13, 0.05, 0.22, 0.003, o); },
  camUp: (s, t, o) => { s.tone('square', 1480, 1480, t, 0.045, 0.07, 0.002, o); s.tone('square', 1975, 1975, t + 0.07, 0.07, 0.07, 0.002, o); s.hiss('highpass', 3200, 3600, 1, t + 0.02, 0.03, 0.12, 0.001, o); },
  drone: (s, t, o) => { for (const f of [178, 183, 356]) s.tone('sawtooth', f, f * 1.12, t, 1.1, 0.06, 0.25, o); },
  siren2: (s, t, o) => { for (let i = 0; i < 3; i++) { s.tone('triangle', 620, 1180, t + i * 0.34, 0.16, 0.13, 0.02, o); s.tone('triangle', 1180, 620, t + i * 0.34 + 0.16, 0.16, 0.13, 0.02, o); } },
  fanfare2: tune([[784, 0], [988, 0.08], [1175, 0.16], [1568, 0.24], [1175, 0.36], [1568, 0.44]], 'square', 0.075),
  laugh: (s, t, o) => { for (let i = 0; i < 7; i++) { const f = 300 - i * 13; s.tone('sawtooth', f * 1.15, f * 0.85, t + i * 0.13, 0.08, 0.1, 0.012, o); s.hiss('bandpass', 950, 700, 4, t + i * 0.13, 0.08, 0.17, 0.012, o); } },
  crowdLaugh: (s, t, o) => { for (const [p, a] of [[1, 0], [1.5, 0.05], [0.72, 0.1], [1.9, 0.16]] as const) for (let i = 0; i < 6; i++) { const f = 270 * p - i * 9; s.tone('triangle', f * 1.18, f * 0.85, t + a + i * 0.135, 0.08, 0.06, 0.012, o); s.hiss('bandpass', 800 * p, 640 * p, 3, t + a + i * 0.135, 0.08, 0.07, 0.012, o); } },
  nervous: (s, t, o) => { for (let i = 0; i < 4; i++) s.tone('triangle', 420 + (i % 2) * 70, 380 + (i % 2) * 50, t + i * 0.17, 0.09, 0.12, 0.012, o); },
  cry: (s, t, o) => { for (let i = 0; i < 3; i++) { s.tone('sawtooth', 520 - i * 30, 300, t + i * 0.42, 0.34, 0.09, 0.04, o); s.hiss('bandpass', 1100, 700, 5, t + i * 0.42, 0.32, 0.13, 0.05, o); s.hiss('highpass', 2400, 3000, 1, t + i * 0.42 + 0.35, 0.05, 0.09, 0.02, o); } },
  surprise: (s, t, o) => { s.tone('sine', 420, 1500, t, 0.22, 0.2, 0.01, o); s.tone('triangle', 1500, 1500, t + 0.23, 0.12, 0.13, 0.004, o); },
  awkward: (s, t, o) => { for (let k = 0; k < 3; k++) for (let i = 0; i < 4; i++) s.tone('sine', 4300, 4250, t + k * 0.55 + i * 0.045, 0.026, 0.055, 0.004, o); },
  sting: (s, t, o) => { s.tone('sine', 150, 60, t, 0.13, 0.55, 0.002, o); s.hiss('lowpass', 1300, 300, 1, t, 0.08, 0.3, 0.002, o); s.tone('sine', 150, 60, t + 0.17, 0.13, 0.55, 0.002, o); s.hiss('highpass', 5200, 7000, 0.6, t + 0.42, 0.75, 0.24, 0.003, o); },
  whistleShort: (s, t, o) => pea(s, t, 0.22, 2900, o),
  brake: (s, t, o) => { s.hiss('bandpass', 2600, 1500, 9, t, 0.42, 0.16, 0.03, o); s.tone('sine', 2300, 1500, t, 0.35, 0.03, 0.05, o); },
  skid: (s, t, o) => { s.hiss('bandpass', 1500, 900, 5, t, 0.35, 0.22, 0.02, o); },
  crash: (s, t, o) => { s.hiss('lowpass', 2600, 160, 1, t, 0.6, 0.65, 0.002, o); s.tone('triangle', 150, 38, t, 0.4, 0.6, 0.002, o); for (let i = 0; i < 6; i++) s.tone('square', 900 + Math.random() * 2200, 400, t + 0.05 + i * 0.07, 0.08, 0.05, 0.002, o); s.tone('sine', 700, 180, t + 0.5, 0.45, 0.12, 0.01, o); },
  thud: (s, t, o) => { s.tone('sine', 170, 50, t, 0.18, 0.45, 0.002, o); s.hiss('lowpass', 700, 200, 1, t, 0.12, 0.25, 0.002, o); },
  gasp: (s, t, o) => s.hiss('bandpass', 700, 1700, 4, t, 0.25, 0.28, 0.06, o),
  step: (s, t, o) => { s.hiss('lowpass', 420, 160, 1, t, 0.07, 0.16, 0.003, o); },
  pour: (s, t, o) => { for (let i = 0; i < 16; i++) s.tone('sine', 420 + i * 28 + Math.random() * 90, 620 + i * 34, t + i * 0.055, 0.07, 0.07, 0.01, o); s.hiss('bandpass', 1700, 2600, 2, t, 0.9, 0.07, 0.05, o); FX.sip(s, t + 1, o); },
  sip: (s, t, o) => { s.hiss('bandpass', 900, 3400, 7, t, 0.38, 0.3, 0.12, o); s.tone('sine', 190, 130, t + 0.44, 0.1, 0.2, 0.01, o); s.tone('sine', 230, 160, t + 0.62, 0.22, 0.12, 0.04, o); },
  crunch: (s, t, o) => { for (let i = 0; i < 7; i++) s.hiss('highpass', 1800 + Math.random() * 1500, 900, 1, t + i * 0.085 + Math.random() * 0.02, 0.05, 0.28, 0.002, o); },
  paper: (s, t, o) => { for (let i = 0; i < 3; i++) s.hiss('highpass', 3200, 5200, 0.7, t + i * 0.09, 0.08, 0.13, 0.02, o); },
  pen: (s, t, o) => { for (let i = 0; i < 9; i++) s.hiss('bandpass', 3600 + (i % 3) * 700, 4400, 4, t + i * 0.095, 0.06, 0.11, 0.015, o); },
  stamp: (s, t, o) => { s.tone('sine', 130, 48, t, 0.16, 0.75, 0.002, o); s.hiss('lowpass', 1500, 300, 1, t, 0.09, 0.4, 0.002, o); s.hiss('highpass', 2600, 4200, 1, t + 0.12, 0.1, 0.09, 0.01, o); },
  score: tune([[880, 0], [1174, 0.06], [1568, 0.12]], 'triangle', 0.16),
  combo: tune([[659, 0], [784, 0.07], [988, 0.14], [1318, 0.21], [1568, 0.28]], 'square', 0.07),
  shutter: (s, t, o) => { s.hiss('highpass', 2400, 4200, 1, t, 0.04, 0.5, 0.001, o); s.hiss('highpass', 1800, 3200, 1, t + 0.085, 0.06, 0.4, 0.001, o); s.tone('square', 1700, 900, t + 0.08, 0.03, 0.06, 0.001, o); },
  rec: (s, t, o) => { s.tone('sine', 1250, 1250, t, 0.09, 0.16, 0.005, o); s.tone('sine', 1250, 1250, t + 0.16, 0.09, 0.16, 0.005, o); },
  cameraNear: (s, t, o) => { s.tone('triangle', 620, 620, t, 0.1, 0.18, 0.005, o); s.tone('triangle', 930, 930, t + 0.12, 0.16, 0.18, 0.005, o); },
  ring: (s, t, o) => { for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) s.tone('square', i % 2 ? 1240 : 990, i % 2 ? 1240 : 990, t + r * 0.75 + i * 0.07, 0.06, 0.07, 0.004, o); },
  radio: (s, t, o) => { s.hiss('bandpass', 1900, 1900, 1.4, t, 0.12, 0.25, 0.004, o); for (let i = 0; i < 6; i++) s.tone('sawtooth', 180 + Math.random() * 130, 160 + Math.random() * 140, t + 0.14 + i * 0.09, 0.07, 0.045, 0.01, o); s.hiss('bandpass', 2100, 2100, 1.4, t + 0.75, 0.16, 0.22, 0.004, o); },
  news: (s, t, o) => { const n = [[392, 0], [392, 0.14], [466, 0.28], [587, 0.42], [554, 0.72], [587, 0.86], [784, 1.05]] as const; for (const [f, a] of n) { s.tone('sawtooth', f, f, t + a, 0.2, 0.09, 0.008, o); s.tone('square', f / 2, f / 2, t + a, 0.22, 0.07, 0.008, o); } for (let i = 0; i < 10; i++) { s.tone('sine', 120, 45, t + i * 0.14, 0.1, 0.4, 0.002, o); s.hiss('highpass', 6000, 6000, 1, t + i * 0.14 + 0.07, 0.03, 0.09, 0.001, o); } s.tone('sawtooth', 98, 98, t + 1.3, 1, 0.12, 0.02, o); s.hiss('highpass', 4000, 7000, 0.7, t + 1.28, 0.9, 0.14, 0.005, o); },
  success: tune([[523, 0], [659, 0.09], [784, 0.18], [1046, 0.27], [784, 0.4], [1046, 0.5]], 'triangle', 0.18),
  fanfare: (s, t, o) => { for (const [f, a, d] of [[523, 0, 0.14], [523, 0.16, 0.14], [659, 0.32, 0.14], [784, 0.48, 0.32], [659, 0.84, 0.14], [784, 1, 0.7]] as const) for (const k of [1, 1.5, 2]) s.tone(k === 1 ? 'sawtooth' : 'triangle', f * k, f * k, t + a, d, 0.07, 0.01, o); for (let i = 0; i < 12; i++) { s.tone('sine', i % 3 ? 210 : 110, 60, t + i * 0.13, 0.1, 0.3, 0.002, o); } },
  fail: (s, t, o) => { for (const [f, a] of [[392, 0], [370, 0.18], [349, 0.36], [294, 0.54]] as const) s.tone('sawtooth', f, f * 0.94, t + a, a > 0.5 ? 0.5 : 0.16, 0.08, 0.02, o); },
  alert: (s, t, o) => { s.tone('square', 520, 520, t, 0.07, 0.08, 0.004, o); s.tone('square', 780, 780, t + 0.09, 0.12, 0.08, 0.004, o); }, ok: (s, t, o) => { s.tone('sine', 700, 700, t, 0.09, 0.16, 0.005, o); s.tone('sine', 1050, 1050, t + 0.09, 0.14, 0.14, 0.005, o); },
  boss: (s, t, o) => { for (let i = 0; i < 3; i++) { s.tone('sawtooth', 87, 82, t + i * 0.34, 0.26, 0.26, 0.01, o); s.tone('sawtooth', 130, 123, t + i * 0.34, 0.26, 0.16, 0.01, o); s.tone('sine', 70, 34, t + i * 0.34, 0.24, 0.6, 0.002, o); } for (const f of [261, 311, 370]) s.tone('sawtooth', f, f, t + 1.02, 0.75, 0.07, 0.02, o); },
  ambulance: (s, t, o) => { for (let i = 0; i < 4; i++) { s.tone('triangle', i % 2 ? 930 : 700, i % 2 ? 930 : 700, t + i * 0.32, 0.3, 0.16, 0.02, o); } }, gate: (s, t, o) => { s.tone('sawtooth', 90, 170, t, 0.6, 0.09, 0.05, o); s.hiss('bandpass', 700, 1500, 6, t, 0.6, 0.16, 0.05, o); s.tone('sine', 140, 60, t + 0.62, 0.14, 0.4, 0.002, o); },
  mount: (s, t, o) => { s.hiss('lowpass', 900, 300, 1, t, 0.12, 0.25, 0.01, o); for (let i = 0; i < 4; i++) s.tone('sawtooth', 60 + i * 9, 80 + i * 12, t + 0.25 + i * 0.07, 0.07, 0.16, 0.005, o); s.tone('sawtooth', 75, 130, t + 0.55, 0.3, 0.2, 0.02, o); }, dismount: (s, t, o) => { s.tone('sawtooth', 90, 38, t, 0.35, 0.16, 0.01, o); s.tone('sine', 900, 700, t + 0.3, 0.05, 0.1, 0.002, o); },
  ui: (s, t, o) => { s.tone('triangle', 620, 820, t, 0.06, 0.14, 0.003, o); s.hiss('highpass', 3000, 3000, 1, t, 0.02, 0.06, 0.001, o); }, money: (s, t, o) => { for (let i = 0; i < 4; i++) s.tone('sine', 1800 + i * 330, 1900 + i * 330, t + i * 0.045, 0.1, 0.07, 0.002, o); }, broke: (s, t, o) => { s.tone('triangle', 520, 130, t, 0.35, 0.18, 0.005, o); for (let i = 0; i < 5; i++) s.tone('sine', 2600 - i * 300, 2000 - i * 260, t + i * 0.04, 0.09, 0.05, 0.002, o); }, tick: (s, t, o) => s.tone('square', 1500, 1500, t, 0.025, 0.05, 0.002, o),
  bell: (s, t, o) => { for (const a of [0, 0.13]) { s.tone('sine', 2350, 2340, t + a, 0.4, 0.13, 0.002, o); s.tone('sine', 4120, 4100, t + a, 0.2, 0.05, 0.002, o); } }, cow: (s, t, o) => { const b = s.ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = 700; b.connect(o); s.tone('sawtooth', 150, 112, t, 0.9, 0.3, 0.12, b); },
  hornBus: (s, t, o) => { horn([196, 247, 311], 0.32, 0.13)(s, t, o); horn([196, 247, 311], 0.5, 0.13)(s, t + 0.4, o); }, hornTruck: horn([139, 174, 220], 0.7, 0.16), hornCar: horn([415, 523], 0.24, 0.12), hornMoto: horn([620, 740], 0.16, 0.09, 'square'), hornCng: (s, t, o) => { for (let i = 0; i < 3; i++) horn([510, 640], 0.07, 0.09, 'square')(s, t + i * 0.11, o); }, hornAuto: (s, t, o) => { for (let i = 0; i < 2; i++) s.tone('square', 780, 640, t + i * 0.16, 0.12, 0.08, 0.01, o); },
};
export const hornFor = (type: string) => ({ bus: 'hornBus', coach: 'hornBus', minibus: 'hornBus', boss1: 'hornBus', truck: 'hornTruck', van: 'hornTruck', moto: 'hornMoto', delivery: 'hornMoto', boss3: 'hornMoto', cng: 'hornCng', auto: 'hornAuto', boss0: 'hornAuto', leguna: 'hornCng', rickshaw: 'bell', fruit: 'bell' })[type] ?? 'hornCar';
