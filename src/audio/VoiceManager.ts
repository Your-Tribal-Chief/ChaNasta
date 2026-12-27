import type { Settings } from '../storage/Settings';
import { getLang } from '../data/localization';
import type { AudioManager } from './AudioManager';

/**
 * Spoken lines use the device's own Bangla voice when one is installed. Otherwise a cartoon
 * murmur is synthesised, one syllable-blip at a time; the subtitle always carries the words.
 */
export class VoiceManager {
  private voices: SpeechSynthesisVoice[] = []; private busy = 0;
  constructor(private cfg: () => Settings, private audio: AudioManager) {
    try { const load = () => (this.voices = speechSynthesis.getVoices()); load(); speechSynthesis.addEventListener?.('voiceschanged', load); } catch { /* no speech engine: murmur only */ }
  }
  private voice() { const l = getLang(); return this.voices.find((v) => v.lang.toLowerCase().startsWith(l === 'bn' ? 'bn' : 'en')) ?? null; }
  get native() { return !!this.voice(); }
  say(text: string, pitch = 1, important = false) {
    const s = this.cfg(), now = performance.now();
    if (s.mute || s.voice * s.master < 0.02 || (now < this.busy && !important)) return;
    this.busy = now + 900 + text.length * 45;
    const v = this.voice();
    if (v) { try { if (important) speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.volume = s.voice * s.master; u.rate = 1.12; u.pitch = pitch; speechSynthesis.speak(u); return; } catch { /* fall through to the murmur */ } }
    const c = this.audio.context; if (!c || c.state !== 'running') return;
    const n = Math.min(16, Math.max(3, Math.round(text.length / 3))); let t = c.currentTime + 0.02;
    for (let i = 0; i < n; i++) {
      const o = c.createOscillator(), g = c.createGain(), f1 = c.createBiquadFilter(), d = 0.055 + Math.random() * 0.05, p = 135 * pitch * (1 + Math.sin(i * 1.3) * 0.14 + (i === n - 1 ? 0.2 : 0));
      o.type = 'sawtooth'; o.frequency.setValueAtTime(p, t); o.frequency.linearRampToValueAtTime(p * (0.9 + Math.random() * 0.25), t + d); f1.type = 'bandpass'; f1.Q.value = 3.5; f1.frequency.setValueAtTime(350 + Math.random() * 900, t); f1.frequency.linearRampToValueAtTime(500 + Math.random() * 900, t + d);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.32, t + 0.012); g.gain.linearRampToValueAtTime(0.0001, t + d); o.connect(f1); f1.connect(g); g.connect(this.audio.voiceGain); o.start(t); o.stop(t + d + 0.02); t += d + 0.012 + (Math.random() < 0.18 ? 0.07 : 0);
    }
  }
  stop() { try { speechSynthesis.cancel(); } catch { /* nothing to stop */ } }
}
