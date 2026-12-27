import type { MapDef, P2 } from '../data/maps';
import { clamp, segHitsObb, wrap } from '../core/math';

export const FOOT_W = 3.2;
export const MED_HALF = 0.75;

/** Arc-length parameterised polyline. */
export class Path {
  readonly x: number[] = [];
  readonly z: number[] = [];
  readonly c: number[] = [0];
  constructor(pts: P2[]) {
    for (const [x, z] of pts) {
      const n = this.x.length;
      if (n && Math.hypot(x - this.x[n - 1], z - this.z[n - 1]) < 1e-3) continue;
      if (n) this.c.push(this.c[n - 1] + Math.hypot(x - this.x[n - 1], z - this.z[n - 1]));
      this.x.push(x); this.z.push(z);
    }
  }
  get len() { return this.c[this.c.length - 1]; }
  /** Writes [x, z, heading] into out. */
  at(s: number, out: number[]) {
    const c = this.c, n = c.length;
    let i = 1;
    if (n > 8) { let lo = 1, hi = n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (c[m] < s) lo = m + 1; else hi = m; } i = lo; }
    else while (i < n - 1 && c[i] < s) i++;
    const d = c[i] - c[i - 1], t = (s - c[i - 1]) / d;
    const dx = this.x[i] - this.x[i - 1], dz = this.z[i] - this.z[i - 1];
    out[0] = this.x[i - 1] + dx * t; out[1] = this.z[i - 1] + dz * t; out[2] = Math.atan2(dx, dz);
    // smooth heading across joints so vehicles do not snap
    if (t > 0.5 && i < n - 1) { const h2 = Math.atan2(this.x[i + 1] - this.x[i], this.z[i + 1] - this.z[i]); out[2] += wrap(h2 - out[2]) * (t - 0.5); }
    else if (t < 0.5 && i > 1) { const h0 = Math.atan2(this.x[i - 1] - this.x[i - 2], this.z[i - 1] - this.z[i - 2]); out[2] += wrap(h0 - out[2]) * (0.5 - t); }
    return out;
  }
  /** Closest point: returns [distance, s, signedLeftOffset]. */
  project(px: number, pz: number, out: number[]) {
    let best = Infinity, bs = 0, side = 0;
    for (let i = 1; i < this.x.length; i++) {
      const ax = this.x[i - 1], az = this.z[i - 1], dx = this.x[i] - ax, dz = this.z[i] - az, l2 = dx * dx + dz * dz;
      const t = clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1);
      const qx = px - ax - dx * t, qz = pz - az - dz * t, d = qx * qx + qz * qz;
      if (d < best) { best = d; const l = Math.sqrt(l2); bs = this.c[i - 1] + t * l; side = (qx * dz - qz * dx) / l; }
    }
    out[0] = Math.sqrt(best); out[1] = bs; out[2] = side;
    return out;
  }
}

function catmull(pts: P2[], step = 6): P2[] {
  if (pts.length === 2) {
    const [a, b] = pts, n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
  }
  const out: P2[] = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const p1 = pts[i], p2 = pts[i + 1];
    const p0 = pts[i - 1] ?? [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]], p3 = pts[i + 2] ?? [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]];
    const n = Math.max(2, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 1; k <= n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}

export interface Road {
  i: number; a: number; b: number; n: [number, number]; med: boolean; oneway: boolean; lw: number;
  path: Path;
  /** usable range along path, trimmed by the junction radii */
  s0: number; s1: number;
  /** half-widths to the left / right of a→b */
  hl: number; hr: number;
  gateS: number; limit: number;
}
export type Turn = 'S' | 'L' | 'R' | 'U';
export interface Seg {
  i: number; conn: boolean; path: Path; len: number; road: number; node: number;
  /** for lanes: travel direction 0 = a→b, index 0 = kerb lane */
  dir: number; lane: number; lanes: number; w: number;
  from: number; to: number;
  next: Seg[]; prev: Seg[]; left: Seg | null; right: Seg | null;
  turn: Turn; limit: number;
  /** approach index at the junction where this lane ends (or, for connectors, that they started from) */
  app: number;
}
export interface Approach { road: number; dir: number; h: number; stop: P2; lanes: Seg[] }
export interface NodeInfo { i: number; id: string; x: number; z: number; r: number; gate: boolean; /** give-way roundabout node, no signal */ ring: boolean; arms: { road: number; out: boolean; h: number }[]; apps: Approach[] }

const tmp = [0, 0, 0];

export class RoadNetwork {
  readonly nodes: NodeInfo[] = [];
  readonly roads: Road[] = [];
  readonly segs: Seg[] = [];
  readonly laneSegs: Seg[] = [];
  readonly gates: NodeInfo[] = [];
  /** entry lanes at gates */
  readonly entries: Seg[] = [];
  private hop: Int16Array;

  constructor(readonly def: MapDef) {
    const ids = Object.keys(def.nodes);
    for (const id of ids) this.nodes.push({ i: this.nodes.length, id, x: def.nodes[id][0], z: def.nodes[id][1], r: 0, gate: false, ring: false, arms: [], apps: [] });
    for (const d of def.roads) {
      const a = ids.indexOf(d.a), b = ids.indexOf(d.b);
      if (a < 0 || b < 0) throw new Error(`bad road ${d.a}-${d.b}`);
      const path = new Path(catmull([def.nodes[d.a], ...(d.via ?? []), def.nodes[d.b]]));
      const lw = def.style === 'old' ? 4.1 : d.n[0] + d.n[1] === 2 ? 3.9 : 3.3, oneway = d.n[1] === 0, m = d.med ? MED_HALF : 0.1;
      const hl = oneway ? (d.n[0] * lw) / 2 + 0.4 : m + d.n[0] * lw + 0.4, hr = oneway ? hl : m + d.n[1] * lw + 0.4;
      const r: Road = { i: this.roads.length, a, b, n: d.n, med: !!d.med, oneway, lw, path, s0: 0, s1: path.len, hl, hr, gateS: d.gate ? d.gate * path.len : -1, limit: d.limit ?? (def.style === 'old' ? 7.5 : 12) };
      this.roads.push(r);
      path.at(0, tmp); this.nodes[a].arms.push({ road: r.i, out: true, h: tmp[2] });
      path.at(path.len, tmp); this.nodes[b].arms.push({ road: r.i, out: false, h: wrap(tmp[2] + Math.PI) });
    }
    for (const n of this.nodes) {
      n.gate = n.arms.length === 1;
      n.ring = n.arms.some((a) => this.roads[a.road].oneway);
      if (n.gate) { n.r = 0; this.gates.push(n); continue; }
      let r = 0;
      const arms = [...n.arms].sort((p, q) => p.h - q.h);
      arms.forEach((p, k) => {
        const q = arms[(k + 1) % arms.length];
        const th = Math.abs(wrap(q.h - p.h)) || Math.PI, w1 = this.maxHalf(p.road), w2 = this.maxHalf(q.road);
        r = Math.max(r, w1, w2);
        if (th < 2.4) r = Math.max(r, (Math.max(w1, w2) + Math.min(w1, w2) * Math.cos(th)) / Math.sin(th));
      });
      n.r = Math.min(r + 2.6, 27);
    }
    for (const r of this.roads) { r.s0 = this.nodes[r.a].r; r.s1 = r.path.len - this.nodes[r.b].r; }
    this.buildLanes();
    this.buildConnectors();
    this.hop = this.buildHops();
  }
  private maxHalf(road: number) { const r = this.roads[road]; return Math.max(r.hl, r.hr); }

  private buildLanes() {
    for (const r of this.roads) for (const dir of [0, 1]) {
      const n = r.n[dir], row: Seg[] = [];
      for (let lane = 0; lane < n; lane++) {
        const off = r.oneway ? (n / 2 - lane - 0.5) * r.lw : (r.med ? MED_HALF : 0.1) + (n - 1 - lane + 0.5) * r.lw;
        const pts: P2[] = [], steps = Math.max(2, Math.ceil((r.s1 - r.s0) / 5));
        for (let k = 0; k <= steps; k++) {
          const s = r.s0 + ((r.s1 - r.s0) * k) / steps;
          r.path.at(s, tmp);
          const h = tmp[2], sg = dir ? -1 : 1;
          pts.push([tmp[0] + Math.cos(h) * off * sg, tmp[1] - Math.sin(h) * off * sg]);
        }
        if (dir) pts.reverse();
        const path = new Path(pts);
        row.push({ i: this.segs.length, conn: false, path, len: path.len, road: r.i, node: -1, dir, lane, lanes: n, w: r.lw, from: dir ? r.b : r.a, to: dir ? r.a : r.b, next: [], prev: [], left: null, right: null, turn: 'S', limit: r.limit, app: -1 });
        this.segs.push(row[lane]); this.laneSegs.push(row[lane]);
      }
      row.forEach((s, k) => { s.left = row[k - 1] ?? null; s.right = row[k + 1] ?? null; });
      if (!n) continue;
      const end = this.nodes[row[0].to], start = this.nodes[row[0].from];
      if (start.gate) this.entries.push(...row);
      const mid = row[0].path; mid.at(mid.len, tmp);
      const app: Approach = { road: r.i, dir, h: tmp[2], stop: [tmp[0], tmp[1]], lanes: row };
      for (const s of row) s.app = end.apps.length;
      end.apps.push(app);
    }
  }

  private buildConnectors() {
    const out = [0, 0, 0], inn = [0, 0, 0];
    for (const n of this.nodes) for (const [ai, ap] of n.apps.entries()) {
      const outs = this.laneSegs.filter((s) => s.from === n.i && s.lane === 0);
      const cnt = ap.lanes.length;
      const add = (from: Seg, to: Seg, turn: Turn) => {
        from.path.at(from.len, inn); to.path.at(0, out);
        const [x0, z0, h0] = inn, [x1, z1, h1] = out, d = Math.hypot(x1 - x0, z1 - z0);
        const k = turn === 'U' ? Math.max(6, d * 1.2) : turn === 'S' ? d * 0.33 : d * 0.55;
        const cx0 = x0 + Math.sin(h0) * k, cz0 = z0 + Math.cos(h0) * k, cx1 = x1 - Math.sin(h1) * k, cz1 = z1 - Math.cos(h1) * k;
        const pts: P2[] = [], N = Math.max(4, Math.ceil(d / 2.5));
        for (let i = 0; i <= N; i++) { const t = i / N, u = 1 - t; pts.push([u * u * u * x0 + 3 * u * u * t * cx0 + 3 * u * t * t * cx1 + t * t * t * x1, u * u * u * z0 + 3 * u * u * t * cz0 + 3 * u * t * t * cz1 + t * t * t * z1]); }
        const path = new Path(pts);
        const seg: Seg = { i: this.segs.length, conn: true, path, len: path.len, road: -1, node: n.i, dir: 0, lane: 0, lanes: 1, w: 3.2, from: n.i, to: n.i, next: [to], prev: [from], left: null, right: null, turn, limit: turn === 'S' ? 11 : turn === 'U' ? 4 : 6.5, app: ai };
        this.segs.push(seg); from.next.push(seg); to.prev.push(seg);
      };
      const rowOf = (o: Seg) => { const row: Seg[] = []; let s: Seg | null = o; while (s) { row.push(s); s = s.right; } return row; };
      const right = ap.lanes[cnt - 1];
      for (const o of outs) {
        const row = rowOf(o), same = o.road === ap.road;
        o.path.at(0, out);
        const dh = wrap(out[2] - ap.h);
        if (same) { add(right, row[row.length - 1], 'U'); continue; }
        if (Math.abs(dh) < 0.72) ap.lanes.forEach((l, i) => add(l, row[Math.min(i, row.length - 1)], 'S'));
        else if (dh > 0) add(ap.lanes[0], row[0], 'L');
        else add(right, row[row.length - 1], 'R');
      }
      // every lane needs at least one legal way out that is not a U-turn
      for (const l of ap.lanes) if (!n.gate && !l.next.some((c) => c.turn !== 'U')) {
        const donor = ap.lanes.flatMap((x) => x.next).find((c) => c.turn !== 'U');
        if (donor) { let first = donor.next[0]; while (first.left) first = first.left; const row = rowOf(first); add(l, row[Math.min(l.lane, row.length - 1)], donor.turn); }
      }
    }
  }

  /** next-hop table between nodes over directed roads (small graphs, plain BFS) */
  private buildHops() {
    const N = this.nodes.length, hop = new Int16Array(N * N).fill(-1);
    for (let t = 0; t < N; t++) {
      const dist = new Array<number>(N).fill(Infinity); dist[t] = 0;
      for (let k = 0; k < N; k++) for (const r of this.roads) {
        const L = r.path.len;
        if (r.n[0] && dist[r.b] + L < dist[r.a] - 1e-6) { dist[r.a] = dist[r.b] + L; hop[r.a * N + t] = r.i; }
        if (r.n[1] && dist[r.a] + L < dist[r.b] - 1e-6) { dist[r.b] = dist[r.a] + L; hop[r.b * N + t] = r.i; }
      }
    }
    return hop;
  }
  /** Which road should a vehicle at `node` take to reach `target`? */
  route(node: number, target: number) { return node === target ? -1 : this.hop[node * this.nodes.length + target]; }

  private pj = [0, 0, 0];
  /** Nearest road or junction to a point. */
  locate(x: number, z: number, out: { road: number; s: number; d: number; node: number; over: number; med: boolean }) {
    let best = Infinity;
    out.road = -1; out.node = -1; out.med = false;
    for (const r of this.roads) {
      const [dist, s, d] = r.path.project(x, z, this.pj);
      const half = (d > 0 ? r.hl : r.hr) + FOOT_W, over = dist - half;
      if (over < best) { best = over; out.road = r.i; out.s = s; out.d = d; out.med = r.med && s > r.s0 - 1 && s < r.s1 + 1; }
    }
    for (const n of this.nodes) {
      const d = Math.hypot(x - n.x, z - n.z);
      if (!n.gate && d < n.r) { out.node = n.i; best = Math.min(best, d - n.r); }
    }
    out.over = best;
    return out;
  }
  private loc = { road: 0, s: 0, d: 0, node: 0, over: 0, med: false };
  /** Keep a point inside the street corridor (road + footpath). Returns true if it had to move. */
  confine(p: { x: number; z: number }, margin = 0.4): boolean {
    let moved = false;
    for (const g of this.gates) {
      const a = g.arms[0], dx = p.x - g.x, dz = p.z - g.z, along = dx * Math.sin(a.h) + dz * Math.cos(a.h);
      if (along < 9 && Math.hypot(dx, dz) < 26) { p.x += Math.sin(a.h) * (9 - along); p.z += Math.cos(a.h) * (9 - along); moved = true; }
    }
    const l = this.locate(p.x, p.z, this.loc);
    if (l.over > -margin) {
      const r = this.roads[l.road], half = (l.d > 0 ? r.hl : r.hr) + FOOT_W - margin;
      r.path.at(l.s, tmp);
      const sg = Math.sign(l.d) || 1;
      p.x = tmp[0] + Math.cos(tmp[2]) * half * sg; p.z = tmp[1] - Math.sin(tmp[2]) * half * sg;
      moved = true;
    }
    return moved;
  }
  /** Nearest lane position facing roughly the wanted heading. */
  safeSpot(x: number, z: number, h: number): [number, number, number] {
    let best = Infinity; const res: [number, number, number] = [x, z, h], q = [0, 0, 0];
    for (const s of this.laneSegs) {
      const [d, at] = s.path.project(x, z, this.pj);
      if (d > best + 8) continue;
      const u = clamp(at, 4, Math.max(4, s.len - 4));
      s.path.at(Math.min(u, s.len), q);
      const cost = Math.hypot(q[0] - x, q[1] - z) + Math.abs(wrap(q[2] - h)) * 3 + (s.lane === 0 ? 0 : 1);
      if (cost < best) { best = cost; res[0] = q[0]; res[1] = q[1]; res[2] = q[2]; }
    }
    return res;
  }
}

export interface Box { x: number; z: number; hl: number; hw: number; h: number; ht: number }
export const losBlocked = (px: number, pz: number, qx: number, qz: number, boxes: readonly Box[]) => boxes.some((b) => segHitsObb(px, pz, qx, qz, b.x, b.z, b.hl, b.hw, b.h));
