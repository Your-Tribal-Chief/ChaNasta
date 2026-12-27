import { MAP_IDS, type MapId, type Shift } from './rules.js';
/** Everyone gets the same map, shift and traffic seed for a given Dhaka date. */
export function dailySetup(date: string): { seed: number; map: MapId; shift: Shift } {
  let h = 2166136261; for (const c of `chanasta-daily-${date}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13; const seed = h >>> 0;
  return { seed, map: MAP_IDS[seed % MAP_IDS.length], shift: (seed >>> 8) % 2 ? 'night' : 'day' };
}
