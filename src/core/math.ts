export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const approach = (v: number, to: number, d: number) => (v < to ? Math.min(to, v + d) : Math.max(to, v - d));
/** Wrap to (-PI, PI]. */
export const wrap = (a: number) => { a %= TAU; return a > Math.PI ? a - TAU : a <= -Math.PI ? a + TAU : a; };
export const lerpAngle = (a: number, b: number, t: number) => a + wrap(b - a) * t;
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
/** Heading convention everywhere: 0 faces +Z, forward = (sin h, cos h), the driver's right = (-cos h, sin h). */
export const fx = Math.sin;
export const fz = Math.cos;

/** Small, fast, seedable generator (mulberry32). */
export class Rng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(a: number, b: number) { return Math.floor(this.range(a, b + 1)); }
  chance(p: number) { return this.next() < p; }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length)]; }
  weighted<K extends string>(w: Partial<Record<K, number>>): K {
    let sum = 0;
    for (const k in w) sum += w[k] ?? 0;
    let r = this.next() * sum;
    let last = '' as K;
    for (const k in w) { last = k; r -= w[k] ?? 0; if (r < 0) return k; }
    return last;
  }
}
export const hashStr = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** Do two oriented boxes overlap? Each is centre, half-length (along heading), half-width, heading. */
export function obbOverlap(ax: number, az: number, al: number, aw: number, ah: number, bx: number, bz: number, bl: number, bw: number, bh: number) {
  const dx = bx - ax, dz = bz - az;
  const axes = [ah, ah + Math.PI / 2, bh, bh + Math.PI / 2];
  for (const h of axes) {
    const ux = Math.sin(h), uz = Math.cos(h);
    const ra = al * Math.abs(Math.sin(ah) * ux + Math.cos(ah) * uz) + aw * Math.abs(Math.cos(ah) * ux - Math.sin(ah) * uz);
    const rb = bl * Math.abs(Math.sin(bh) * ux + Math.cos(bh) * uz) + bw * Math.abs(Math.cos(bh) * ux - Math.sin(bh) * uz);
    if (Math.abs(dx * ux + dz * uz) > ra + rb) return false;
  }
  return true;
}
/** Does segment P→Q cross the oriented box? */
export function segHitsObb(px: number, pz: number, qx: number, qz: number, x: number, z: number, hl: number, hw: number, h: number) {
  const s = Math.sin(h), c = Math.cos(h);
  const a0 = (px - x) * s + (pz - z) * c, b0 = (px - x) * c - (pz - z) * s;
  const a1 = (qx - x) * s + (qz - z) * c, b1 = (qx - x) * c - (qz - z) * s;
  let t0 = 0, t1 = 1;
  const clip = (p: number, d: number, m: number) => {
    if (Math.abs(d) < 1e-9) return Math.abs(p) <= m;
    let u = (-m - p) / d, v = (m - p) / d;
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u); t1 = Math.min(t1, v);
    return t0 <= t1;
  };
  return clip(a0, a1 - a0, hl) && clip(b0, b1 - b0, hw);
}
/** Shortest distance from point to oriented box edge; negative inside. Returns [dist, nx, nz] pushing outward. */
export function obbPush(px: number, pz: number, x: number, z: number, hl: number, hw: number, h: number): [number, number, number] {
  const s = Math.sin(h), c = Math.cos(h);
  const a = (px - x) * s + (pz - z) * c, b = (px - x) * c - (pz - z) * s;
  const da = Math.abs(a) - hl, db = Math.abs(b) - hw;
  let na = 0, nb = 0, d: number;
  if (da > 0 && db > 0) { d = Math.hypot(da, db); na = (Math.sign(a) * da) / d; nb = (Math.sign(b) * db) / d; }
  else if (da > db) { d = da; na = Math.sign(a) || 1; } else { d = db; nb = Math.sign(b) || 1; }
  return [d, na * s + nb * c, na * c - nb * s];
}
