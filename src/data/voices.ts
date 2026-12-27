import lines from './voice-lines.json';
import memes from './meme-clips.json';

/** One spoken line. `sec` is null when only the text exists; the game then falls back to the device voice or a murmur. */
export interface VoiceLine { id: string; cat: string; folder: string; p: number; cool: number; when: string; bn: string; en: string; sec: number | null; prob?: number; vol?: number; file?: string }
/**
 * The audio registry. Spoken lines come from voice-lines.json; short reactions that the owner is allowed to use go into
 * meme-clips.json in the same shape, with `file` pointing below /audio/memes/. No code changes are needed for either.
 * Priority: 1 game over, 2 journalist danger, 3 mission, 4 chase, 5 driver, 6 ambient comedy.
 */
export const VOICES: VoiceLine[] = [...(lines as VoiceLine[]), ...(memes as VoiceLine[])];
export const clipUrl = (l: VoiceLine) => `/audio/${l.file ?? `voices/${l.folder}/${l.id}.mp3`}`;
export const RECORDED = VOICES.filter((l) => l.sec).length;
const BY_CAT = new Map<string, VoiceLine[]>(); for (const l of VOICES) BY_CAT.set(l.cat, [...(BY_CAT.get(l.cat) ?? []), l]);
export const hasCat = (c: string) => BY_CAT.has(c);
const bags = new Map<string, VoiceLine[]>();
/** Shuffle bag: every line of a category is used once before any repeats, and the seam never repeats either. */
export function draw(cat: string, rnd: () => number = Math.random): VoiceLine | null {
  const all = BY_CAT.get(cat); if (!all) return null; let b = bags.get(cat);
  if (!b?.length) { const last = b as (VoiceLine[] & { last?: VoiceLine }) | undefined; b = [...all]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } if (b.length > 1 && last?.last && b[b.length - 1] === last.last) b.unshift(b.pop()!); }
  const l = b.pop()!; (b as VoiceLine[] & { last?: VoiceLine }).last = l; bags.set(cat, b); return l.prob !== undefined && rnd() > l.prob ? null : l;
}
