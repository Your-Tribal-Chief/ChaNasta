import type { Settings } from '../storage/Settings';
import { getLang } from '../data/localization';
import { clipUrl, type VoiceLine } from '../data/voices';
import type { AudioManager } from './AudioManager';

/**
 * One mouth at a time. A line plays its packaged recording; if there is none it uses the device's own Bangla voice,
 * and if there is none of those either, a cartoon murmur. The subtitle carries the words in every case.
 */
export class VoiceManager {
  private voices: SpeechSynthesisVoice[] = []; private until = 0; private p = 9; private src: AudioBufferSourceNode | null = null; private buf = new Map<string, Promise<AudioBuffer | null>>(); private cool = new Map<string, number>(); private ticket = 0;
  /** what happened to the last line, for tests and the settings page */
  /** lines less important than this stay unsaid; raising the bar also cuts off a joke that is already being told */
  private bar = 9; get limit() { return this.bar; } set limit(n: number) { if (n === this.bar) return; this.bar = n; if (n <= 2 && this.until > performance.now() && this.p > n) this.stop(); }
  last: { id: string; how: 'clip' | 'device' | 'murmur' } | null = null; played = 0;
  constructor(private cfg: () => Settings, private audio: AudioManager) {
    try { const load = () => (this.voices = speechSynthesis.getVoices()); load(); speechSynthesis.addEventListener?.('voiceschanged', load); } catch { /* no speech engine */ }
  }
  private voice() { const l = getLang(); return this.voices.find((v) => v.lang.toLowerCase().startsWith(l === 'bn' ? 'bn' : 'en')) ?? null; }
  get native() { return !!this.voice(); }
  private load(l: VoiceLine) {
    const c = this.audio.context, u = clipUrl(l); if (!c) return Promise.resolve(null); let b = this.buf.get(u);
    if (!b) { b = fetch(u).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then((a) => c.decodeAudioData(a)).catch(() => { this.buf.delete(u); return null; }); this.buf.set(u, b); if (this.buf.size > 48) this.buf.delete(this.buf.keys().next().value!); }
    return b;
  }
  /** Fetch the lines a run will certainly need, a few at a time, once the street is already moving. */
  warm(ls: VoiceLine[]) { if (!this.audio.context || this.cfg().mute) return; void ls.reduce((p, l) => p.then(() => this.load(l)).then(() => undefined), Promise.resolve() as Promise<void>); }

  /** Returns false when the line was held back because something more important is being said. */
  speak(text: string, l: VoiceLine | null, o: { pitch?: number; p?: number; vol?: number } = {}): boolean {
    const s = this.cfg(), now = performance.now(), p = o.p ?? l?.p ?? 5; if (s.mute || s.voice * s.master < 0.02 || p > this.bar) return false;
    if (now < this.until && p >= this.p) return false; if (l && p > 1 && (this.cool.get(l.cat) ?? 0) > now) return false;
    this.stop(); const my = ++this.ticket; this.p = p; if (l) this.cool.set(l.cat, now + l.cool * 1000);
    if (l?.sec && this.audio.context) {
      this.until = now + 900; void this.load(l).then((b) => { if (my !== this.ticket) return; const c = this.audio.context; if (!b || !c || c.state !== 'running') { this.synth(text, o.pitch ?? 1, l.id); return; } if (performance.now() - now > 1200) { this.until = 0; return; }
        const n = c.createBufferSource(), g = c.createGain(); n.buffer = b; g.gain.value = (l.vol ?? 1) * (o.vol ?? 1); n.connect(g); g.connect(this.audio.voiceGain); n.start(); this.src = n; this.until = performance.now() + b.duration * 1000 + 120; this.last = { id: l.id, how: 'clip' }; this.played++; this.audio.duck(true); n.onended = () => { if (this.src === n) { this.src = null; this.audio.duck(false); } }; }); return true;
    }
    this.synth(text, o.pitch ?? 1, ''); return true;
  }
  say(text: string, pitch = 1, important = false) { this.speak(text, null, { pitch, p: important ? 3 : 5 }); }
  private synth(text: string, pitch: number, id: string) {
    const s = this.cfg(), v = this.voice(); this.until = performance.now() + 900 + text.length * 45;
    if (v) { try { const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.volume = s.voice * s.master; u.rate = 1.12; u.pitch = pitch; this.last = { id, how: 'device' }; speechSynthesis.speak(u); return; } catch { /* fall through to the murmur */ } }
    const c = this.audio.context; if (!c || c.state !== 'running') return; this.last = { id, how: 'murmur' };
    const n = Math.min(16, Math.max(3, Math.round(text.length / 3))); let t = c.currentTime + 0.02;
    for (let i = 0; i < n; i++) {
      const o = c.createOscillator(), g = c.createGain(), f1 = c.createBiquadFilter(), d = 0.055 + Math.random() * 0.05, p = 135 * pitch * (1 + Math.sin(i * 1.3) * 0.14 + (i === n - 1 ? 0.2 : 0));
      o.type = 'sawtooth'; o.frequency.setValueAtTime(p, t); o.frequency.linearRampToValueAtTime(p * (0.9 + Math.random() * 0.25), t + d); f1.type = 'bandpass'; f1.Q.value = 3.5; f1.frequency.setValueAtTime(350 + Math.random() * 900, t); f1.frequency.linearRampToValueAtTime(500 + Math.random() * 900, t + d);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.32, t + 0.012); g.gain.linearRampToValueAtTime(0.0001, t + d); o.connect(f1); f1.connect(g); g.connect(this.audio.voiceGain); o.start(t); o.stop(t + d + 0.02); t += d + 0.012 + (Math.random() < 0.18 ? 0.07 : 0);
    }
  }
  stop() { this.ticket++; this.until = 0; try { this.src?.stop(); } catch { /* already over */ } this.src = null; this.audio.duck(false); try { speechSynthesis.cancel(); } catch { /* nothing to stop */ } }
}
