import type { MapDef, P2 } from '../data/maps';
import { FOOT_W, Path, type Box, type RoadNetwork } from './RoadNetwork';
import { MAP_IDS } from '../../shared/rules';
import { Rng, hashStr, obbOverlap } from '../core/math';

export interface Building { x: number; z: number; h: number; w: number; d: number; floors: number; color: number; sign: number; back: boolean; seed: number }
export type PropKind =
  | 'light' | 'tree' | 'pole' | 'tea' | 'coconut' | 'fruit' | 'umbrella' | 'policebox' | 'busstop' | 'drain' | 'pothole' | 'breaker'
  | 'billboard' | 'pillar' | 'flypillar' | 'cone' | 'bench' | 'signal' | 'gate' | 'hawker' | 'plant' | 'bin' | 'festoon';
export interface Prop { k: PropKind; x: number; z: number; h: number; v: number; r: number }
export interface BusStop { road: number; dir: number; s: number }

export const inPoly = (x: number, z: number, p: readonly P2[]) => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
};

/** Deterministic street furniture and building footprints. Pure data: used by line-of-sight, collisions and the renderer alike. */
export class CityLayout {
  readonly buildings: Building[] = [];
  readonly props: Prop[] = [];
  readonly boxes: Box[] = [];
  readonly busStops: BusStop[] = [];
  readonly landmarks: { kind: MapDef['landmark'][number]['kind']; x: number; z: number; h: number; r: number; cell: number }[] = [];
  /** solid circles for the officer and motorcycle */
  solids: { x: number; z: number; r: number }[] = [];

  constructor(readonly net: RoadNetwork, readonly def: MapDef) {
    const rng = new Rng(hashStr(def.id) ^ 0x51ed);
    const loc = { road: 0, s: 0, d: 0, node: 0, over: 0, med: false };
    const free = (x: number, z: number, m: number) => net.locate(x, z, loc).over > m && !(def.water && inPoly(x, z, def.water));
    const q = [0, 0, 0];
    const prop = (k: PropKind, x: number, z: number, h = 0, v = 0, r = 0) => {
      this.props.push({ k, x, z, h, v, r });
      if (r) this.solids.push({ x, z, r });
    };
    const old = def.style === 'old', market = def.style === 'market', high = def.style === 'highrise';

    // overhead structures first, so pillars reserve their places
    const deck = (pts: P2[], kind: PropKind, gap: number, r: number) => {
      const p = new Path(pts);
      for (let s = gap / 2; s < p.len; s += gap) {
        p.at(s, q);
        net.locate(q[0], q[1], loc);
        const onMedian = loc.med && Math.abs(loc.d) < 0.6 && loc.node < 0;
        if (loc.over < 0.2 && !onMedian) continue;
        if (loc.node >= 0) continue;
        prop(kind, q[0], q[1], q[2], 0, onMedian ? 0.9 : r);
      }
    };
    if (def.metro) deck(def.metro, 'pillar', 24, 1.1);
    for (const f of def.flyovers ?? []) deck(f, 'flypillar', 22, 1.1);

    // landmarks claim an open plot near their anchor and turn to face the nearest road
    const PLOT: Record<string, number> = { cinema: 13, monument: 13, stadium: 21, market: 15, airport: 18, gate: 10, fort: 17, clock: 7 };
    for (const l of def.landmark) {
      const r = PLOT[l.kind] ?? 0;
      let [x, z] = l.at;
      if (r) {
        let found = false;
        for (let k = 0; k < 900 && !found; k++) { const a = k * 2.4, d = Math.sqrt(k) * 2.2; x = l.at[0] + Math.cos(a) * d; z = l.at[1] + Math.sin(a) * d; found = free(x, z, r * 0.92); }
      }
      net.locate(x, z, loc); net.roads[loc.road].path.at(loc.s, q);
      this.landmarks.push({ kind: l.kind, x, z, h: Math.atan2(q[0] - x, q[1] - z), r, cell: MAP_IDS.indexOf(def.id) });
      if (r) this.boxes.push({ x, z, hl: r * 0.6, hw: r * 0.6, h: 0, ht: 12 });
    }

    const [floorsLo, floorsHi] = high ? [5, 13] : old ? [2, 5] : market ? [2, 6] : def.style === 'leafy' ? [2, 8] : def.style === 'highway' ? [1, 6] : [3, 8];
    for (const row of [0, 1]) for (const r of net.roads) for (const side of [1, -1]) {
      let s = row ? 6 : 2;
      while (s < r.path.len - 6) {
        const w = old ? rng.range(6, 11) : rng.range(9, 19), d = old ? rng.range(8, 12) : rng.range(9, 15);
        const u = Math.min(s + w / 2, r.path.len);
        r.path.at(u, q);
        const half = side > 0 ? r.hl : r.hr, off = half + FOOT_W + 0.3 + (row ? d * 1.5 + 14 : d / 2 + (def.style === 'leafy' ? rng.range(1, 4) : rng.range(0, 0.8)));
        const x = q[0] + Math.cos(q[2]) * off * side, z = q[1] - Math.sin(q[2]) * off * side;
        const face = q[2] + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
        s += w + (old ? 0.2 : rng.range(0.4, def.style === 'leafy' ? 9 : 2.6));
        let ok = true;
        const sf = Math.sin(face), cf = Math.cos(face);
        for (const a of [-1, -0.33, 0.33, 1]) for (const b of [-1, 0, 1]) if (ok && !free(x + (cf * a * w) / 2 + (sf * b * d) / 2, z - (sf * a * w) / 2 + (cf * b * d) / 2, 0.1)) ok = false;
        if (!ok) continue;
        for (const b of this.buildings) if (Math.abs(b.x - x) < 40 && Math.abs(b.z - z) < 40 && obbOverlap(x, z, d / 2, w / 2, face, b.x, b.z, b.d / 2 + 0.1, b.w / 2 + 0.1, b.h)) { ok = false; break; }
        if (ok) for (const p of this.props) if (Math.hypot(p.x - x, p.z - z) < Math.max(w, d) / 2 + 2.2) { ok = false; break; }
        if (ok) for (const l of this.landmarks) if (l.r && Math.hypot(l.x - x, l.z - z) < l.r + Math.max(w, d) * 0.55) { ok = false; break; }
        if (!ok) continue;
        const floors = Math.round(rng.range(floorsLo, floorsHi) * (row ? 1.35 : 1));
        this.buildings.push({ x, z, h: face, w, d, floors, color: rng.int(0, 99), sign: rng.int(0, 999), back: row === 1, seed: rng.int(0, 1e6) });
        if (row === 0) this.boxes.push({ x, z, hl: d / 2, hw: w / 2, h: face, ht: floors * 3.1 });
      }
    }
    for (const s of this.solids) if (s.r >= 0.9) this.boxes.push({ x: s.x, z: s.z, hl: s.r, hw: s.r, h: 0, ht: 9 });

    // furniture along the footpaths
    for (const r of net.roads) for (const side of [1, -1]) {
      const half = side > 0 ? r.hl : r.hr, L = r.s1 - r.s0;
      if (L < 14) continue;
      const put = (k: PropKind, s: number, lat: number, v = 0, rad = 0, turn = 0) => {
        r.path.at(s, q);
        const x = q[0] + Math.cos(q[2]) * (half + lat) * side, z = q[1] - Math.sin(q[2]) * (half + lat) * side;
        prop(k, x, z, q[2] + (side > 0 ? -Math.PI / 2 : Math.PI / 2) + turn, v, rad);
      };
      const n = Math.max(1, Math.round(L / 27));
      for (let i = 0; i < n; i++) put('light', r.s0 + (L * (i + 0.5)) / n, 0.35, 0, 0.15);
      const cells = Math.floor(L / 6);
      for (let i = 0; i < cells; i++) {
        const s = r.s0 + 3 + i * 6 + rng.range(-1, 1);
        if (rng.chance(def.trees * 0.55)) { put('tree', s, 0.75, rng.int(0, 3), 0.3); continue; }
        const p = rng.next(), busy = market ? 0.42 : old ? 0.3 : 0.17;
        if (p < busy) {
          const k = rng.weighted<PropKind>({ tea: 4, fruit: 2.4, coconut: 1.6, hawker: market ? 7 : old ? 3 : 1, umbrella: 1.5, bench: 1, bin: 1 });
          put(k, s, FOOT_W - 0.75, rng.int(0, 7), k === 'umbrella' || k === 'bin' ? 0.3 : 0.65);
        }
        if (rng.chance(0.1)) put('drain', s, -0.75);
        if (rng.chance(old ? 0.08 : 0.05)) put('pothole', s, -rng.range(1.6, half - 1.2), rng.int(0, 5));
      }
      if (side > 0 && !r.oneway && L > 60 && !def.id.startsWith('hatir') && rng.chance(0.5)) { r.path.at((r.s0 + r.s1) / 2 + rng.range(-12, 12), q); prop('breaker', q[0], q[1], q[2], r.hl + r.hr); }
      if (old || market || rng.chance(0.55)) { const m = Math.max(2, Math.round(L / 34)); for (let i = 0; i <= m; i++) put('pole', r.s0 + 1.5 + ((L - 3) * i) / m, FOOT_W - 0.25, i === m ? 1 : 0, 0.15); }
      // legal bus stop
      const dir = side > 0 ? 0 : 1;
      if (L > 60 && r.n[dir] >= 2) {
        const s = L * 0.58;
        this.busStops.push({ road: r.i, dir, s });
        put('busstop', dir ? r.s1 - s : r.s0 + s, FOOT_W - 0.8, rng.int(0, 9), 0.8);
      }
    }
    for (const r of net.roads) if (r.med) {
      for (let s = r.s0 + 4; s < r.s1 - 3; s += 6.5) {
        r.path.at(s, q);
        if (r.gateS > 0 && Math.abs(s - r.gateS) < 9) continue;
        if (this.props.some((p) => p.r >= 0.9 && Math.hypot(p.x - q[0], p.z - q[1]) < 3)) continue;
        prop('plant', q[0], q[1], q[2], rng.int(0, 3));
      }
      if (r.gateS > 0) { r.path.at(r.gateS, q); prop('gate', q[0], q[1], q[2], r.i); }
    }
    for (const n of net.nodes) {
      if (n.gate) continue;
      if (n.apps.length > 1 && !n.ring) for (const [k, a] of n.apps.entries()) {
        const l = a.lanes[0], h = a.h, off = l.w / 2 + 0.9;
        const p = l.path; p.at(p.len, q);
        prop('signal', q[0] + Math.cos(h) * off, q[1] - Math.sin(h) * off, h + Math.PI, n.i * 16 + k, 0.2);
      }
      if (n.arms.length > 2) {
        // a police box on one clear corner
        const arms = [...n.arms].sort((a, b) => a.h - b.h);
        for (let k = 0; k < arms.length; k++) {
          const a = arms[k].h, b = arms[(k + 1) % arms.length].h, m = a + ((b - a + Math.PI * 2) % (Math.PI * 2)) / 2;
          const R = n.r + 2.6, x = n.x + Math.sin(m) * R, z = n.z + Math.cos(m) * R;
          net.locate(x, z, loc);
          if (loc.over > -FOOT_W + 0.4) { prop('policebox', x, z, m + Math.PI, n.i, 1); break; }
        }
      }
    }
    // rooftop billboards on some front-row buildings
    this.buildings.forEach((b) => { if (!b.back && b.seed % 5 === 0) this.props.push({ k: 'billboard', x: b.x, z: b.z, h: b.h, v: b.seed, r: 0 }); });
    // pillars and trees must not trap the start position
    this.solids = this.solids.filter((s) => Math.hypot(s.x - def.start[0], s.z - def.start[1]) > s.r + 1.5);
  }
}
