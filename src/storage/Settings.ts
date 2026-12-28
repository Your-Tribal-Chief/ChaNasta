import type { Quality } from '../rendering/Renderer';
import type { Lang } from '../data/localization';
import { DEFAULT_KEYS, type Action } from '../input/KeyboardControls';

export interface Settings {
  lang: Lang; master: number; sfx: number; voice: number; ambience: number; music: number; meme: number; vehicle: number; mute: boolean;
  quality: Quality; shadows: 'auto' | 'off' | 'low' | 'high'; fps: 0 | 30 | 60; particles: number; detail: number; shake: boolean; reduced: boolean;
  left: boolean; vibrate: boolean; minimap: boolean; /** fewer incidental messages; rules, events and warnings are untouched */ calm: boolean; keys: Record<Action, string>;
  /** which release last touched these preferences */
  season: number; mode: string; map: string; shift: 'day' | 'night' | 'random';
}
const KEY = 'cn-settings', SEASON = 2;
const defaults = (): Settings => ({
  lang: 'bn', master: 0.8, sfx: 0.9, voice: 0.8, ambience: 0.6, music: 0.4, meme: 0.85, vehicle: 0.7, mute: false, quality: 'auto', shadows: 'auto', fps: 0, particles: 1, detail: 1, shake: true,
  reduced: typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches, left: false, vibrate: true, minimap: true, calm: false, keys: { ...DEFAULT_KEYS }, mode: 'survival', map: 'mirpur10', shift: 'day', season: SEASON,
});
export function loadSettings(): Settings { const d = defaults(); try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>; const r = { ...d, ...s, keys: { ...d.keys, ...s.keys } }; if (s.season !== SEASON) { r.season = SEASON; if (r.mode === 'classic') r.mode = 'survival'; } return r; } catch { return d; } }
export function saveSettings(s: Settings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* preferences stay in memory */ } }
