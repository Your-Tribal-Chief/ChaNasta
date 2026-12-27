import * as THREE from 'three';
import type { MapDef, P2 } from '../data/maps';
import { FOOT_W, MED_HALF, Path, type RoadNetwork } from '../world/RoadNetwork';
import type { CityLayout, Prop } from '../world/CityLayout';
import { Rng, hashStr, smooth } from '../core/math';
import { CELL, boardCell } from './Atlas';
import { EM, Geo } from './Geo';
import { cityMaterial } from './CityMaterial';

const CHUNK = 80, DARK = 0x2a2c31, STEEL = 0x8b9198;
const shade = (c: number, k: number) => { const f = (s: number) => Math.max(0, Math.min(255, Math.round(((c >> s) & 255) * k))); return (f(16) << 16) | (f(8) << 8) | f(0); };

export interface CityView {
  group: THREE.Group; cells: { mesh: THREE.Mesh; x: number; z: number; r: number; small: boolean }[]; lampPos: [number, number, number][]; signalPos: { x: number; y: number; z: number; h: number; node: number; app: number }[];
  gates: { road: number; arms: [THREE.Object3D, THREE.Object3D] }[]; train: { mesh: THREE.Mesh; path: Path } | null; steam: [number, number, number][]; tris: number; dispose(): void;
}

export function buildCity(net: RoadNetwork, city: CityLayout, def: MapDef, eid: boolean): CityView {
  const chunks = new Map<string, Geo>(), rng = new Rng(hashStr(def.id) ^ 77);
  const at = (x: number, z: number) => { const k = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`; let g = chunks.get(k); if (!g) chunks.set(k, (g = new Geo())); g.base = null; return g; };
  // small street-level detail lives in separate meshes that are skipped at a distance
  const details = new Map<string, Geo>();
  const fine = (x: number, z: number) => { const k = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`; let g = details.get(k); if (!g) details.set(k, (g = new Geo())); g.base = null; return g; };
  const q = [0, 0, 0], q2 = [0, 0, 0], pal = def.palette;
  const lampPos: CityView['lampPos'] = [], signalPos: CityView['signalPos'] = [], steam: CityView['steam'] = [];
  const old = def.style === 'old', market = def.style === 'market';

  // ---------------------------------------------------------------- ground
  const ground = new Geo();
  ground.quad(1500, 1500, 0, -0.06, 0, { rx: -Math.PI / 2, c: pal.ground });
  if (def.water) {
    const tri = THREE.ShapeUtils.triangulateShape(def.water.map(([x, z]) => new THREE.Vector2(x, z)), []), a: number[] = [];
    for (const [i, j, k] of tri) { const P = def.water, up = (P[j][0] - P[i][0]) * (P[k][1] - P[i][1]) - (P[j][1] - P[i][1]) * (P[k][0] - P[i][0]) < 0; for (const n of up ? [i, j, k] : [i, k, j]) a.push(P[n][0], 0.0, P[n][1]); }
    ground.tri(a, { c: 0x2f7f8c });
    def.water.forEach((p, i) => { const n = def.water![(i + 1) % def.water!.length], L = Math.hypot(n[0] - p[0], n[1] - p[1]), h = Math.atan2(n[0] - p[0], n[1] - p[1]); net.locate((p[0] + n[0]) / 2, (p[1] + n[1]) / 2, loc); if (loc.over < 0.4) return; ground.box(1.6, 0.35, L + 0.4, (p[0] + n[0]) / 2, 0.05, (p[1] + n[1]) / 2, { c: 0xcfc4b0, ry: h }); ground.box(0.08, 0.7, L, (p[0] + n[0]) / 2, 0.55, (p[1] + n[1]) / 2, { c: 0xe8ecee, ry: h }); });
  }
  // hazy skyline ring
  for (let i = 0; i < 90; i++) { const a = (i / 90) * Math.PI * 2, R = 360 + rng.range(0, 90), h = rng.range(12, 52); ground.box(rng.range(16, 34), h, rng.range(16, 30), Math.cos(a) * R, h / 2, Math.sin(a) * R, { c: shade(rng.pick(pal.walls), 0.8), ry: a }); for (let k = 0; k < 5; k++) ground.quad(3, 1.6, Math.cos(a) * (R - 17), h * (0.25 + k * 0.14), Math.sin(a) * (R - 17), { ry: -a - Math.PI / 2, c: 0x4a5a66, em: EM.window, rnd: rng.next() }); }

  // ---------------------------------------------------------------- roads
  const asphalt = old ? 0x56524c : 0x46484d;
  for (const r of net.roads) {
    const a0 = r.s0 - (net.nodes[r.a].gate ? 0 : 1.2), a1 = r.s1 + (net.nodes[r.b].gate ? 0 : 1.2), n = Math.max(2, Math.ceil((a1 - a0) / 4));
    const pt = (s: number, lat: number, y: number) => { r.path.at(s, q); return [q[0] + Math.cos(q[2]) * lat, y, q[1] - Math.sin(q[2]) * lat]; };
    const strip = (g: Geo, s0: number, s1: number, l: number, rr: number, y: number, c: number) => { const A = pt(s0, l, y), B = pt(s0, rr, y), C = pt(s1, rr, y), D = pt(s1, l, y); g.tri([...A, ...B, ...C, ...A, ...C, ...D].map(Number), { c }); };
    for (let i = 0; i < n; i++) {
      const s0 = a0 + ((a1 - a0) * i) / n, s1 = a0 + ((a1 - a0) * (i + 1)) / n; r.path.at((s0 + s1) / 2, q2);
      const g = at(q2[0], q2[1]);
      strip(g, s0, s1, r.hl, -r.hr, 0.03, shade(asphalt, 0.94 + rng.next() * 0.12));
      const inside = s0 >= r.s0 - 0.6 && s1 <= r.s1 + 0.6;
      if (inside || net.nodes[r.a].gate || net.nodes[r.b].gate) for (const side of [1, -1]) {
        const h = side > 0 ? r.hl : r.hr, e = h + FOOT_W, F = shade(pal.foot, 0.95 + (i % 2) * 0.06);
        if (side > 0) strip(g, s0, s1, e, h, 0.16, F); else strip(g, s0, s1, -h, -e, 0.16, F);
        const A = pt(s0, h * side, 0.02), B = pt(s1, h * side, 0.02), C = pt(s1, h * side, 0.17), D = pt(s0, h * side, 0.17), k = i % 2 ? 0xf0ece0 : 0x26272b;
        g.tri(side > 0 ? [...A, ...D, ...C, ...A, ...C, ...B] : [...A, ...B, ...C, ...A, ...C, ...D], { c: k });
      }
    }
    // markings: lane dashes, edge lines, stop lines, zebra crossings
    const dash = (lat: number, from: number, to: number, len: number, gap: number, w: number, c: number) => { for (let s = from; s < to - len * 0.5; s += len + gap) { const e = Math.min(s + len, to); r.path.at((s + e) / 2, q2); strip(at(q2[0], q2[1]), s, e, lat + w / 2, lat - w / 2, 0.045, c); } };
    const m = r.med ? MED_HALF : 0.1;
    if (r.oneway) for (let l = 1; l < r.n[0]; l++) dash((r.n[0] / 2 - l) * r.lw, r.s0, r.s1, 2.4, 3, 0.13, 0xe8e4d8);
    else {
      for (let l = 1; l < r.n[0]; l++) dash(m + l * r.lw, r.s0, r.s1, 2.4, 3.4, 0.13, 0xe8e4d8); for (let l = 1; l < r.n[1]; l++) dash(-(m + l * r.lw), r.s0, r.s1, 2.4, 3.4, 0.13, 0xe8e4d8);
      if (!r.med && !old) dash(0, r.s0, r.s1, 3.4, 1.4, 0.16, 0xffd23f);
    }
    for (const [node, s, d] of [[r.a, r.s0, 1], [r.b, r.s1, -1]] as const) {
      if (net.nodes[node].gate || net.nodes[node].ring) continue;
      for (let l = -r.hr + 0.5; l < r.hl - 0.4; l += 1.05) { r.path.at(s + d * 1.6, q2); strip(at(q2[0], q2[1]), Math.min(s + d * 0.5, s + d * 2.9), Math.max(s + d * 0.5, s + d * 2.9), l + 0.55, l, 0.046, 0xeeeade); }
      const into = d < 0 ? 0 : 1; if (r.n[into]) { r.path.at(s + d * 3.6, q2); const lo = into ? -r.hr + 0.3 : m, hi = into ? -m : r.hl - 0.3; strip(at(q2[0], q2[1]), Math.min(s + d * 3.4, s + d * 3.8), Math.max(s + d * 3.4, s + d * 3.8), hi, lo, 0.046, 0xffffff); }
    }
    if (r.med) {
      const N = Math.ceil((r.s1 - r.s0) / 2.6);
      for (let i = 0; i < N; i++) { const s = r.s0 + ((i + 0.5) * (r.s1 - r.s0)) / N; if (r.gateS > 0 && Math.abs(s - r.gateS) < 4.6) continue; r.path.at(s, q); const g = at(q[0], q[1]); g.box(MED_HALF * 1.7, 0.34, (r.s1 - r.s0) / N + 0.05, q[0], 0.17, q[1], { ry: q[2], c: i % 2 ? 0xffd23f : 0x1d1e22 }); if (i % 2 === 0 && def.style !== 'leafy') { g.box(0.07, 0.8, 0.07, q[0], 0.72, q[1], { c: STEEL }); g.box(0.05, 0.05, (r.s1 - r.s0) / N * 2, q[0], 1.08, q[1], { ry: q[2], c: STEEL }); g.box(0.05, 0.05, (r.s1 - r.s0) / N * 2, q[0], 0.75, q[1], { ry: q[2], c: STEEL }); } }
    }
  }
  // junction surfaces
  for (const n of net.nodes) {
    if (n.gate) continue;
    const hull = (extra: number, y: number, c: number) => {
      const pts: P2[] = [];
      for (const a of n.arms) { const r = net.roads[a.road], s = a.out ? r.s0 + 0.8 : r.s1 - 0.8; r.path.at(s, q); for (const [k, h] of [[1, r.hl], [-1, r.hr]] as const) pts.push([q[0] + Math.cos(q[2]) * (h + extra) * k, q[1] - Math.sin(q[2]) * (h + extra) * k]); }
      pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const cross = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const half = (list: P2[]) => { const o: P2[] = []; for (const p of list) { while (o.length > 1 && cross(o[o.length - 2], o[o.length - 1], p) <= 0) o.pop(); o.push(p); } o.pop(); return o; };
      const H = [...half(pts), ...half([...pts].reverse())], t: number[] = [];
      for (let i = 1; i < H.length - 1; i++) t.push(H[0][0], y, H[0][1], H[i + 1][0], y, H[i + 1][1], H[i][0], y, H[i][1]);
      at(n.x, n.z).tri(t, { c });
    };
    hull(FOOT_W, 0.012, pal.foot); hull(0, 0.027, asphalt);
  }
  if (def.ringIsland) {
    const g = at(0, 0), R = def.ringIsland; g.cyl(R, 0.4, 0, 0.2, 0, { c: 0xe8e2d2 }, 40); g.cyl(R - 0.6, 0.12, 0, 0.44, 0, { c: 0x4f8f3f }, 40);
    for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; g.box(1.7, 0.42, 0.5, Math.cos(a) * R, 0.2, Math.sin(a) * R, { ry: -a + Math.PI / 2, c: i % 2 ? 0xffd23f : 0x1d1e22 }); if (i % 2) g.blob(0.7, Math.cos(a) * (R - 2), 0.75, Math.sin(a) * (R - 2), { c: [0xef3340, 0xffd23f, 0xff7fb0][i % 3] }); }
    // a giant tea cup monument in the roundabout
    g.cyl(4.2, 1.2, 0, 1, 8, { c: 0xf4f0e4 }, 16); g.cyl(2.3, 3, 0, 3.2, 8, { c: 0xfffaf0 }, 16, 1.35); g.cyl(2.95, 0.1, 0, 4.66, 8, { c: 0xa65324 }, 16); g.torus(1.15, 0.28, 3.3, 3.2, 8, { c: 0xfffaf0 }); g.cyl(4.6, 0.2, 0, 1.7, 8, { c: 0xfffaf0 }, 20); g.box(5, 0.4, 0.1, 0, 3.4, 11.0, { c: 0xef3340 }); steam.push([0, 5.2, 8]);
  }

  // ---------------------------------------------------------------- buildings
  for (const b of city.buildings) {
    const g = at(b.x, b.z).place(b.x, 0, b.z, b.h), f_ = fine(b.x, b.z).place(b.x, 0, b.z, b.h), R = new Rng(b.seed), H = b.floors * 3.1, base = pal.walls[b.color % pal.walls.length], wall = shade(base, 0.86 + (b.color % 7) * 0.04), trim = shade(base, 1.18), f = b.d / 2, hw = b.w / 2;
    g.box(b.w, H, b.d, 0, H / 2, 0, { c: wall });
    g.box(b.w + 0.3, 0.35, b.d + 0.3, 0, H + 0.1, 0, { c: trim });
    const glassy = !old && b.floors > 6 && R.chance(0.45), cols = Math.max(2, Math.round(b.w / 3)), y0 = b.back ? 0 : 1;
    for (let k = y0; k < b.floors; k++) {
      const y = k * 3.1 + 1.65;
      if (glassy) { g.quad(b.w - 0.8, 1.9, 0, y, f + 0.03, { c: 0x5f8596, em: EM.window, rnd: R.next() }); for (let i = 1; i < cols; i++) g.box(0.12, 2.6, 0.12, -hw + (b.w * i) / cols, y, f + 0.05, { c: trim }); }
      else for (let i = 0; i < cols; i++) {
        const x = -hw + (b.w * (i + 0.5)) / cols, rnd = R.next();
        g.quad(old ? 1.0 : 1.35, old ? 1.7 : 1.4, x, y, f + 0.03, { c: 0x43545f, em: EM.window, rnd });
        if (!b.back) {
          f_.box(old ? 1.2 : 1.6, 0.1, 0.22, x, y - 0.78, f + 0.08, { c: trim }); f_.box(0.05, 1.35, 0.05, x, y, f + 0.05, { c: trim });
          if (old) { f_.box(0.42, 1.6, 0.06, x - 0.66, y, f + 0.1, { c: 0x3f7a64, ry: 0.5 }); f_.box(0.42, 1.6, 0.06, x + 0.66, y, f + 0.1, { c: 0x3f7a64, ry: -0.5 }); f_.half(0.55, x, y + 0.82, f + 0.02, { c: trim }, 0.7, 0.25); }
          else if (rnd > 0.72) { f_.box(1.9, 0.12, 0.95, x, y - 0.95, f + 0.5, { c: trim }); f_.box(1.9, 0.75, 0.05, x, y - 0.55, f + 0.95, { c: R.chance(0.5) ? 0x6d757c : 0xcfd4d8 }); if (R.chance(0.6)) for (let c = 0; c < 3; c++) f_.box(0.34, 0.55, 0.03, x - 0.5 + c * 0.5, y - 0.42, f + 1.0, { c: [0xef3340, 0xffd23f, 0x3a8ac0, 0xffffff, 0x12b76a][R.int(0, 4)] }); }
          else if (rnd > 0.58) f_.box(0.75, 0.5, 0.42, x + 0.2, y - 1.05, f + 0.24, { c: 0xdadfe2 });
        }
      }
      if (!b.back) for (const s of [1, -1]) for (let i = 0; i < 2; i++) g.quad(1.2, 1.3, s * (hw + 0.03), y, -f * 0.45 + i * f * 0.9, { ry: (s * Math.PI) / 2, c: 0x43545f, em: EM.window, rnd: R.next() });
    }
    if (b.back) continue;
    // street-level shops
    const shops = Math.max(1, Math.round(b.w / 5)), sw = b.w / shops;
    for (let i = 0; i < shops; i++) {
      const x = -hw + sw * (i + 0.5), cell = CELL.shop + ((b.sign + i * 7) % 32), open = R.chance(0.8);
      g.quad(sw - 0.5, 2.3, x, 1.2, f + 0.04, { c: open ? 0x6b5440 : 0x8a9097, em: open ? EM.sign : 0 });
      if (open) { for (let s = 0; s < 3; s++) f_.box(sw - 0.9, 0.06, 0.12, x, 0.75 + s * 0.6, f + 0.1, { c: 0xb98a54 }); for (let s = 0; s < 8; s++) f_.box(0.24, 0.3, 0.14, x - sw * 0.36 + (s % 4) * sw * 0.24, 0.95 + Math.floor(s / 4) * 0.6, f + 0.12, { c: [0xef3340, 0xffd23f, 0x3a8ac0, 0x12b76a, 0xff9a3a, 0xf4f4f4][R.int(0, 5)] }); } else for (let s = 0; s < 6; s++) f_.box(sw - 0.6, 0.03, 0.03, x, 0.3 + s * 0.38, f + 0.07, { c: 0x5f656b });
      const sH = Math.min(1.15, (sw - 0.4) / 4); g.box(sw - 0.3, sH + 0.12, 0.12, x, 2.95, f + 0.12, { c: DARK }); g.quad(sw - 0.4, sH, x, 2.95, f + 0.2, { cell, em: EM.sign });
      if (R.chance(0.55)) { const c1 = [0xef3340, 0x12b76a, 0xffd23f, 0x2a6ab0][R.int(0, 3)]; for (let s = 0; s < 6; s++) f_.box((sw - 0.3) / 6, 0.05, 1.3, x - (sw - 0.3) / 2 + ((s + 0.5) * (sw - 0.3)) / 6, 2.28, f + 0.7, { c: s % 2 ? c1 : 0xfff6e4, rx: 0.22 }); }
    }
    // rooftop clutter
    const tx = R.range(-hw * 0.5, hw * 0.5); g.cyl(0.85, 1.6, tx, H + 1.6, -f * 0.3, { c: R.chance(0.5) ? 0x1b1c20 : 0x2a6ab0 }, 10); for (const s of [1, -1]) g.box(0.12, 0.8, 1.2, tx + s * 0.6, H + 0.6, -f * 0.3, { c: STEEL });
    if (R.chance(0.6)) g.box(3, 2.4, 3, -tx, H + 1.3, -f * 0.2, { c: shade(wall, 0.92) });
    if (R.chance(0.5)) for (let i = 0; i < 5; i++) f_.box(0.05, R.range(0.8, 1.6), 0.05, -hw + 0.4 + (i * (b.w - 0.8)) / 4, H + 0.8, f - 0.3, { c: 0x9a5a3a });
    if (old && R.chance(0.6)) g.box(b.w * 0.8, 0.7, 0.4, 0, H + 0.6, f - 0.1, { c: trim });
  }

  // ---------------------------------------------------------------- street furniture
  const prevPole = new Map<string, Prop>(); let lastPole: Prop | null = null;
  const P: Partial<Record<Prop['k'], (g: Geo, p: Prop) => void>> = {
    light: (g, p) => { g.cyl(0.09, 7, 0, 3.5, 0, { c: 0x6f767d }, 6, 0.6); g.box(0.1, 0.1, 2.3, 0, 6.95, 1.0, { c: 0x6f767d }); g.box(0.34, 0.1, 0.8, 0, 6.9, 2.0, { c: 0xfff2cf, em: EM.lamp }); lampPos.push([p.x + Math.sin(p.h) * 2, 6.8, p.z + Math.cos(p.h) * 2]); },
    tree: (g, p) => { const c = p.v === 3 ? 0xd8482f : p.v === 2 ? shade(pal.tree, 1.25) : pal.tree, H = 2.6 + p.v * 0.5; g.cyl(0.2, H, 0, H / 2, 0, { c: 0x6b4a30 }, 6, 0.7); g.blob(1.7, 0, H + 1.1, 0, { c }, 0.8); g.blob(1.25, 0.95, H + 0.6, 0.4, { c: shade(c, 0.88) }, 0.8); g.blob(1.15, -0.8, H + 0.8, -0.5, { c: shade(c, 1.1) }, 0.8); g.box(1.1, 0.18, 1.1, 0, 0.2, 0, { c: 0x9a5a3a }); },
    pole: (g, p) => {
      g.cyl(0.13, 7.6, 0, 3.8, 0, { c: old ? 0x7a7468 : 0x8d8a82 }, 6, 0.75); for (const y of [7.0, 6.4]) g.box(1.7, 0.09, 0.09, 0, y, 0, { c: DARK }); if (p.v % 3 === 1 || rng.chance(0.25)) { g.cyl(0.3, 0.85, 0.35, 5.7, 0.2, { c: 0x6d757c }, 8); }
      if (old || market) for (let i = 0; i < 5; i++) g.torus(0.3 + i * 0.05, 0.02, 0.1, 5.2 + i * 0.12, 0.15, { c: 0x15161a, rx: i * 0.4 });
      if (lastPole) {
        const a = lastPole, D = Math.hypot(a.x - p.x, a.z - p.z);
        if (D < 48 && a.v === 0) { const n = old ? 9 : 5; g.base = null; for (let w = 0; w < n; w++) { const off = (w % 5) * 0.36 - 0.72, y = w < 5 ? 7.05 : 5.4 + (w % 4) * 0.22, sag = 0.5 + (w % 3) * 0.35, hh = Math.atan2(p.x - a.x, p.z - a.z), ox = Math.cos(hh) * off, oz = -Math.sin(hh) * off; let px = a.x + ox, py = y, pz = a.z + oz; for (let k = 1; k <= 5; k++) { const t = k / 5, x = a.x + (p.x - a.x) * t + ox, z = a.z + (p.z - a.z) * t + oz, yy = y - Math.sin(t * Math.PI) * sag, L = Math.hypot(x - px, z - pz); g.box(0.035, 0.035, Math.hypot(L, yy - py) + 0.02, (x + px) / 2, (yy + py) / 2, (z + pz) / 2, { c: 0x17181c, ry: 0 + hh, rx: 0 }); px = x; py = yy; pz = z; } } }
      }
      lastPole = p.v === 1 ? null : p;
    },
    tea: (g, p) => {
      g.box(2.3, 0.85, 0.75, 0, 0.6, 0.2, { c: 0x8a5a2e }); g.box(2.4, 0.07, 0.9, 0, 1.05, 0.2, { c: 0xc58f4a }); g.quad(2.1, 0.5, 0, 0.62, 0.585, { cell: CELL.misc + 3, em: EM.sign }); for (const x of [1.1, -1.1]) for (const z of [0.55, -0.6]) g.box(0.07, 2.2, 0.07, x, 1.2, z, { c: 0x6b4a30 }); for (let i = 0; i < 6; i++) g.box(0.43, 0.05, 1.9, -1.08 + i * 0.43, 2.35, 0.05, { c: i % 2 ? 0xef3340 : 0xfff2d5, rx: 0.12 });
      g.cyl(0.2, 0.3, 0.6, 1.25, 0.2, { c: 0xb8bec4 }, 9, 0.8); g.cone(0.17, 0.14, 0.6, 1.46, 0.2, { c: 0x9aa0a6 }, 9); g.box(0.24, 0.05, 0.05, 0.82, 1.32, 0.2, { c: 0xb8bec4, rz: 0.5 }); for (let i = 0; i < 5; i++) { g.cyl(0.05, 0.1, -0.7 + i * 0.2, 1.14, 0.3, { c: 0xe8f4f4 }, 7, 1.2); g.cyl(0.045, 0.03, -0.7 + i * 0.2, 1.17, 0.3, { c: 0xa65324 }, 7); } for (let i = 0; i < 3; i++) { g.cyl(0.11, 0.26, -0.8 + i * 0.26, 1.21, 0.0, { c: 0xdff0f4 }, 8); g.cyl(0.1, 0.16, -0.8 + i * 0.26, 1.18, 0.0, { c: [0xd8a050, 0xe8c36a, 0xb5763a][i] }, 8); }
      g.box(1.9, 0.08, 0.32, 0, 0.62, 1.25, { c: 0x9a6a30 }); for (const x of [0.8, -0.8]) g.box(0.08, 0.45, 0.28, x, 0.38, 1.25, { c: 0x6b4a30 }); seated(g, 0.45, 0.66, 1.2, 0x7aa0b8, Math.PI); seated(g, -0.4, 0.66, 1.2, 0xe8c36a, Math.PI); stand(g, 0.1, -0.35, 0xe8e2cc, 0x8a4a5a, 0); g.box(0.1, 0.16, 0.1, 0, 2.18, 0.3, { c: 0xfff2cf, em: EM.lamp });
      steam.push([p.x + Math.sin(p.h) * 0.2 + Math.cos(p.h) * 0.6, 1.6, p.z + Math.cos(p.h) * 0.2 - Math.sin(p.h) * 0.6]); lampPos.push([p.x + Math.sin(p.h) * 0.6, 2.2, p.z + Math.cos(p.h) * 0.6]);
    },
    fruit: (g) => { stall(g, CELL.misc + 5, 0x12b76a); const F = [0xe8431f, 0xffb400, 0x7ab82a, 0xf5dd3a, 0xc0243a]; for (let i = 0; i < 28; i++) g.blob(0.12, -0.85 + (i % 7) * 0.28, 0.98 + Math.floor(i / 7) * 0.09, 0.45 - Math.floor(i / 7) * 0.2, { c: F[Math.floor((i % 7) / 1.5)] }); stand(g, 0.3, -0.55, 0xc85a4a, 0x3a4a6a, 0); },
    coconut: (g) => { stall(g, CELL.misc + 4, 0x2a6ab0); for (let i = 0; i < 14; i++) g.blob(0.19, -0.8 + (i % 5) * 0.4, 1.05 + Math.floor(i / 5) * 0.24, 0.2 - Math.floor(i / 5) * 0.1, { c: 0x5a9a3a }, 1.15); stand(g, -0.4, -0.55, 0xffffff, 0x5a7a4a, 0); },
    hawker: (g, p) => { g.box(1.7, 0.05, 1.2, 0, 0.2, 0, { c: [0x2a6ab0, 0xef3340, 0x12b76a, 0xffd23f][p.v % 4] }); for (let i = 0; i < 12; i++) g.box(0.24, 0.12, 0.2, -0.65 + (i % 4) * 0.42, 0.28, -0.35 + Math.floor(i / 4) * 0.34, { c: [0xf4f4f4, 0xd88a3a, 0x7a4a9a, 0x3a8ac0, 0xe05a7a][(i + p.v) % 5], ry: i }); if (p.v % 2) { for (const x of [0.8, -0.8]) g.box(0.05, 1.8, 0.05, x, 1.05, -0.5, { c: 0x6b4a30 }); g.box(1.7, 0.05, 0.05, 0, 1.9, -0.5, { c: 0x6b4a30 }); for (let i = 0; i < 6; i++) g.box(0.24, 0.7, 0.05, -0.66 + i * 0.26, 1.5, -0.48, { c: [0xef3340, 0x3a8ac0, 0xffd23f, 0xffffff, 0x12b76a, 0xb05ac0][i] }); } seated(g, 0, 0.25, -0.75, 0x8aa86a, 0); },
    umbrella: (g, p) => { g.cyl(0.04, 2.3, 0, 1.2, 0, { c: STEEL }, 5); g.cone(1.25, 0.5, 0, 2.45, 0, { c: [0xef3340, 0x2a6ab0, 0xffd23f, 0x12b76a][p.v % 4] }, 8); g.box(0.8, 0.5, 0.5, 0, 0.42, 0.2, { c: 0x9a6a30 }); seated(g, 0, 0.45, -0.35, 0x6a8ab0, 0); },
    bench: (g) => { g.box(1.7, 0.08, 0.45, 0, 0.62, 0, { c: 0x9a6a30 }); g.box(1.7, 0.4, 0.06, 0, 0.9, -0.22, { c: 0x9a6a30 }); for (const x of [0.7, -0.7]) g.box(0.08, 0.46, 0.4, x, 0.38, 0, { c: DARK }); seated(g, 0.3, 0.66, 0, 0xd88a9a, 0); },
    bin: (g) => { g.cyl(0.28, 0.8, 0, 0.56, 0, { c: 0x12743a }, 8); g.cyl(0.31, 0.07, 0, 0.98, 0, { c: 0x0c5a2c }, 8); for (let i = 0; i < 4; i++) g.box(0.2, 0.06, 0.16, 0.4 + (i % 2) * 0.2, 0.2, -0.2 + i * 0.15, { c: 0xe8e2cc, ry: i }); },
    drain: (g) => { g.box(0.8, 0.02, 0.5, 0, 0.045, 0, { c: 0x1c1d20 }); for (let i = 0; i < 5; i++) g.box(0.06, 0.03, 0.5, -0.32 + i * 0.16, 0.052, 0, { c: 0x6d757c }); },
    pothole: (g, p) => { g.cyl(0.75 + (p.v % 3) * 0.2, 0.012, 0, 0.042, 0, { c: 0x2b2a28 }, 7); g.cyl(0.5, 0.012, 0.1, 0.05, 0.05, { c: 0x6a5a48 }, 6); },
    breaker: (g, p) => { const n = Math.floor(p.v / 0.9); for (let i = 0; i < n; i++) g.box(0.9, 0.09, 0.7, -p.v / 2 + 0.45 + i * 0.9, 0.05, 0, { c: i % 2 ? 0xffd23f : 0x1d1e22 }); },
    cone: (g) => { g.cone(0.22, 0.7, 0, 0.38, 0, { c: 0xff6a1a }, 8); },
    plant: (g, p) => { g.box(0.9, 0.3, 1.8, 0, 0.42, 0, { c: 0xb5623e }); for (let i = 0; i < 3; i++) g.blob(0.45, 0, 0.8, -0.6 + i * 0.6, { c: shade(pal.tree, 0.95 + i * 0.1) }); if (p.v === 0 && def.style === 'leafy') { g.cyl(0.14, 3, 0, 2, 0, { c: 0x6b4a30 }, 6); g.blob(1.4, 0, 3.9, 0, { c: pal.tree }, 0.85); } else if (p.v === 1) g.blob(0.22, 0.1, 1.15, 0.2, { c: 0xff5a7a }); },
    policebox: (g) => { g.box(1.7, 2.3, 1.7, 0, 1.2, 0, { c: 0x2a5a9a }); g.box(1.72, 0.3, 1.72, 0, 0.35, 0, { c: 0xf4f4f4 }); g.box(1.3, 0.9, 0.05, 0, 1.6, 0.86, { c: 0x8fb3c0 }); for (const x of [1, -1]) g.box(0.05, 0.9, 1.2, x * 0.86, 1.6, 0, { c: 0x8fb3c0 }); g.box(2.1, 0.15, 2.1, 0, 2.42, 0, { c: 0xffd23f }); g.quad(1.7, 0.42, 0, 2.72, 0.95, { cell: CELL.misc, em: EM.sign }); g.quad(1.7, 0.42, 0, 2.72, -0.95, { ry: Math.PI, cell: CELL.misc, em: EM.sign }); g.cone(0.9, 0.5, 0, 3.15, 0, { c: 0xef3340 }, 4); },
    busstop: (g, p) => { g.box(4.2, 0.1, 1.5, 0, 2.6, 0, { c: 0x1f7ab0 }); for (const x of [1.9, -1.9]) g.box(0.1, 2.5, 0.1, x, 1.35, -0.6, { c: STEEL }); g.box(4, 1.5, 0.05, 0, 1.6, -0.68, { c: 0x9ac0cc }); g.box(3.2, 0.08, 0.45, 0, 0.62, -0.35, { c: 0xffd23f }); g.quad(2.6, 0.55, 0, 2.95, 0.72, { cell: CELL.misc + 1, em: EM.sign }); seated(g, 0.8, 0.66, -0.35, 0xe8a0b0, 0); seated(g, -0.5, 0.66, -0.35, 0x7ab0a0, 0); stand(g, -1.4, 0.35, [0xef9a4a, 0x5a8ab0][p.v % 2], 0x2b3140, 0); },
    signal: (g, p) => { g.cyl(0.1, 4.6, 0, 2.3, 0, { c: 0x31343a }, 6); g.box(0.45, 1.25, 0.3, 0, 4.1, 0.05, { c: 0x17181c }); g.box(0.12, 0.12, 2.8, 0, 5.2, 0, { c: 0x31343a, ry: Math.PI / 2 }); g.box(0.1, 0.8, 0.1, 0, 4.9, 0, { c: 0x31343a }); g.box(0.4, 1.15, 0.28, 1.4, 4.9, 0.05, { c: 0x17181c }); const node = p.v >> 4, app = p.v & 15; for (const [dx, y] of [[0, 4.1], [1.4, 4.9]]) signalPos.push({ x: p.x + Math.cos(p.h) * dx + Math.sin(p.h) * 0.24, y, z: p.z - Math.sin(p.h) * dx + Math.cos(p.h) * 0.24, h: p.h, node, app }); },
    billboard: (g, p) => { const b = city.buildings.find((x) => x.x === p.x && x.z === p.z)!, H = b.floors * 3.1, w = Math.min(b.w - 1, 11), c = boardCell(p.v % 8); g.box(w + 0.4, w / 2 + 0.4, 0.25, 0, H + 1.4 + w / 4, b.d / 2 - 0.6, { c: DARK }); g.quad(w, w / 2, 0, H + 1.4 + w / 4, b.d / 2 - 0.45, { cell: c, cw: 2, ch: 4, em: EM.sign }); for (const x of [-w / 3, w / 3]) g.box(0.18, 1.8, 0.18, x, H + 0.7, b.d / 2 - 0.7, { c: STEEL }); },
    pillar: (g) => { g.cyl(1.05, 8, 0, 4, 0, { c: 0xb9bcbd }, 10); g.box(6.4, 1.1, 1.8, 0, 8.3, 0, { c: 0xc6c9ca }); g.cyl(1.12, 1.2, 0, 0.7, 0, { c: 0xffd23f }, 10); g.cyl(1.13, 0.3, 0, 0.7, 0, { c: 0x1d1e22 }, 10); g.quad(1.5, 0.75, 0, 2.6, 1.08, { cell: boardCell(rng.int(0, 7)), cw: 2, ch: 4 }); },
    flypillar: (g) => { g.box(1.6, 6.5, 1.6, 0, 3.25, 0, { c: 0xb0aca2 }); g.box(6.5, 0.9, 2, 0, 6.6, 0, { c: 0xbdb9ae }); },
  };
  function seated(g: Geo, x: number, y: number, z: number, c: number, ry: number) { const s = ry ? -1 : 1; g.box(0.4, 0.5, 0.24, x, y + 0.27, z, { c }); g.ball(0.14, x, y + 0.68, z, { c: 0x9a6442 }); g.half(0.15, x, y + 0.7, z, { c: 0x17130f }); for (const k of [1, -1]) { g.box(0.14, 0.14, 0.42, x + k * 0.11, y + 0.05, z + 0.2 * s, { c: 0x3a4356 }); g.box(0.12, 0.42, 0.12, x + k * 0.11, y - 0.2, z + 0.38 * s, { c: 0x3a4356 }); g.box(0.09, 0.34, 0.09, x + k * 0.24, y + 0.3, z + 0.08 * s, { c, rx: 0.5 * s }); } }
  function stand(g: Geo, x: number, z: number, c: number, c2: number, ry: number) { g.box(0.42, 0.56, 0.25, x, 1.2, z, { c, ry }); g.box(0.36, 0.78, 0.22, x, 0.56, z, { c: c2, ry }); g.ball(0.14, x, 1.64, z, { c: 0x8a5a3c }); g.half(0.15, x, 1.66, z, { c: 0x17130f }); for (const k of [1, -1]) g.box(0.1, 0.52, 0.1, x + k * 0.27, 1.18, z + 0.08, { c, rx: -0.4 }); }
  function stall(g: Geo, cell: number, c: number) { g.box(2.1, 0.75, 1, 0, 0.55, 0.1, { c: 0x9a6a30 }); g.quad(2, 0.5, 0, 0.6, 0.61, { cell, em: EM.sign }); for (const x of [1, -1]) for (const z of [0.55, -0.5]) g.box(0.06, 2, 0.06, x, 1.15, z, { c: 0x6b4a30 }); for (let i = 0; i < 6; i++) g.box(0.4, 0.05, 1.6, -1 + i * 0.4, 2.2, 0.05, { c: i % 2 ? c : 0xfff6e4, rx: 0.12 }); }
  const BIG = new Set<Prop['k']>(['light', 'tree', 'billboard', 'pillar', 'flypillar', 'signal', 'plant', 'breaker', 'pothole', 'policebox']);
  for (const p of city.props) { const g = (BIG.has(p.k) ? at : fine)(p.x, p.z).place(p.x, 0, p.z, p.h); P[p.k]?.(g, p); }
  prevPole.clear();

  // ---------------------------------------------------------------- overhead structures
  const deck = (pts: P2[], y: number, w: number, rail: boolean) => { const p = new Path(pts); for (let s = 0; s < p.len; s += 6) { const e = Math.min(s + 6.1, p.len); p.at((s + e) / 2, q); const g = at(q[0], q[1]), L = e - s; g.box(w, 0.9, L, q[0], y, q[1], { ry: q[2], c: 0xc2c5c6 }); for (const k of [1, -1]) g.box(0.25, 1.1, L, q[0] + Math.cos(q[2]) * (w / 2) * k, y + 0.8, q[1] - Math.sin(q[2]) * (w / 2) * k, { ry: q[2], c: rail ? 0x0a8a6a : 0xd8d4c8 }); if (rail) for (const k of [1.6, 0.3, -0.3, -1.6]) g.box(0.1, 0.12, L, q[0] + Math.cos(q[2]) * k, y + 0.5, q[1] - Math.sin(q[2]) * k, { ry: q[2], c: 0x5a5f66 }); } return p; };
  let train: CityView['train'] = null;
  if (def.metro) {
    const path = deck(def.metro, 9.3, 6.6, true), t = new Geo();
    for (let i = 0; i < 4; i++) { const z = 27 - i * 13.6; t.box(2.7, 2.7, 13, 0, 1.6, z, { c: 0xe8edf0 }); t.box(2.74, 0.8, 12.4, 0, 2.0, z, { c: 0x26343f, em: EM.window, rnd: 0.1 }); t.box(2.76, 0.28, 13.02, 0, 1.0, z, { c: 0x0a8a5a }); t.box(2.76, 0.14, 13.02, 0, 0.75, z, { c: 0xef3340 }); }
    t.box(2.4, 1.1, 0.1, 0, 2.0, 33.6, { c: 0x1a242c }); t.box(0.4, 0.2, 0.1, 0.8, 0.9, 33.6, { c: 0xfff6dc, em: EM.lamp });
    const mesh = new THREE.Mesh(t.build(), cityMaterial()); train = { mesh, path };
  }
  for (const f of def.flyovers ?? []) { const p = deck(f, 7.4, 8.4, false); for (let s = 14; s < p.len; s += 34) { p.at(s, q); at(q[0], q[1]).box(1.9, 1.4, 4.4, q[0] + Math.cos(q[2]) * 1.8, 8.6, q[1] - Math.sin(q[2]) * 1.8, { ry: q[2], c: rng.pick([0xf4f4f2, 0xd84a2a, 0x24446a, 0xffd23f]) }); } }
  const loc2 = { road: 0, s: 0, d: 0, node: 0, over: 0, med: false };
  for (const b of def.bridges ?? []) {
    net.locate(b[0], b[1], loc2); const r = net.roads[loc2.road]; r.path.at(loc2.s, q);
    const g = at(q[0], q[1]).place(q[0], 0, q[1], q[2]), L = r.hl + FOOT_W - 0.8, Rr = r.hr + FOOT_W - 0.8, cx = (L - Rr) / 2, W = L + Rr;
    g.box(W + 2.4, 0.35, 2.6, cx, 5.6, 0, { c: 0x5a8a9a }); for (const k of [1, -1]) { g.box(W + 2.4, 1.0, 0.08, cx, 6.25, k * 1.28, { c: 0xffd23f }); g.quad(Math.min(W, 15), Math.min(W, 15) / 8, cx, 6.35 + 0.15, k * 1.36, { ry: k > 0 ? 0 : Math.PI, cell: CELL.shop + (k > 0 ? 7 : 5), em: EM.sign }); }
    g.box(W + 2.4, 0.12, 2.9, cx, 8.1, 0, { c: 0x2a6ab0 }); for (let i = 0; i <= 5; i++) for (const k of [1, -1]) g.box(0.1, 2.4, 0.1, cx - W / 2 + (W * i) / 5, 6.9, k * 1.25, { c: STEEL });
    for (const [x, s] of [[L, 1], [-Rr, -1]] as const) { for (const z of [1, -1]) g.box(0.4, 5.6, 0.4, x, 2.8, z, { c: 0x8d9298 }); for (let i = 0; i < 14; i++) g.box(1.5, 0.12, 0.62, x + s * 0.2, 5.4 - i * 0.39, 1.6 + i * 0.55, { c: 0x7a8088 }); }
    for (let i = 0; i < 4; i++) stand2(g, cx - W / 3 + i * (W / 4.5), 5.78, 0.3 - (i % 2) * 0.7, [0xef9a4a, 0x5a8ab0, 0xe8e2cc, 0xc85a8a][i]);
  }
  function stand2(g: Geo, x: number, y: number, z: number, c: number) { g.box(0.4, 0.56, 0.25, x, y + 1.05, z, { c }); g.box(0.34, 0.74, 0.22, x, y + 0.4, z, { c: 0x2b3140 }); g.ball(0.14, x, y + 1.5, z, { c: 0x8a5a3c }); g.half(0.15, x, y + 1.52, z, { c: 0x17130f }); }

  // ---------------------------------------------------------------- landmarks
  for (const l of city.landmarks) {
    const g = at(l.x, l.z).place(l.x, 0, l.z, l.h), cell = CELL.landmark + l.cell, sign = (w: number, y: number, z: number) => { g.box(w + 0.4, w / 4 + 0.4, 0.3, 0, y, z - 0.2, { c: DARK }); g.quad(w, w / 4, 0, y, z, { cell, em: EM.sign }); };
    switch (l.kind) {
      case 'metro': { const p = new Path(def.metro!); p.project(l.x, l.z, q2); p.at(q2[1], q); g.place(q[0], 0, q[1], q[2]); for (const k of [1, -1]) { g.box(3.4, 1, 62, k * 5, 9.3, 0, { c: 0xb8bcc0 }); g.box(0.2, 3.4, 62, k * 6.6, 11.5, 0, { c: 0x9ac0cc }); for (let i = -3; i <= 3; i++) g.box(0.5, 9.4, 0.5, k * 6.3, 4.7, i * 9.5, { c: 0xb8bcc0 }); g.quad(18, 4.5, k * 6.8, 11.8, 0, { ry: (k * Math.PI) / 2, cell: CELL.misc + 16, em: EM.sign }); g.box(7.6, 0.3, 64, k * 3.5, 14.6, 0, { c: 0x0a7a5a, rz: -k * 0.2 }); } break; }
      case 'cinema': g.box(20, 11, 14, 0, 5.5, -3, { c: 0xd8b25a }); for (let i = 0; i < 6; i++) g.cyl(0.45, 5, -8 + i * 3.2, 2.5, 5.4, { c: 0xf4ecd8 }, 10); g.box(21, 0.8, 5, 0, 5.3, 5, { c: 0xb01f2a }); sign(15, 9, 4.3); for (let i = 0; i < 3; i++) g.quad(5, 2.5, -6 + i * 6, 2.9, 4.12, { cell: boardCell(i + 2), cw: 2, ch: 4, em: EM.sign }); for (let i = 0; i < 21; i++) g.blob(0.16, -10 + i, 5.8, 7.5, { c: 0xffe08a, em: EM.lamp }); break;
      case 'monument': g.cyl(12, 0.3, 0, 0.15, 0, { c: 0x5a9a4a }, 24); g.cyl(4, 0.8, 0, 0.5, 0, { c: 0xe8e2d2 }, 12); for (const a of [0, 2.1, 4.2]) g.box(0.7, 12, 2.4, Math.sin(a) * 1.4, 6.4, Math.cos(a) * 1.4, { c: 0xf4f0e6, ry: a, rx: 0 }); g.ball(1.2, 0, 13, 0, { c: 0xef3340, em: EM.lamp }); for (let i = 0; i < 8; i++) { const a = i * 0.785; g.cyl(0.2, 3, Math.sin(a) * 9.5, 1.5, Math.cos(a) * 9.5, { c: 0x6b4a30 }, 6); g.blob(2, Math.sin(a) * 9.5, 4.2, Math.cos(a) * 9.5, { c: shade(pal.tree, 0.9 + (i % 3) * 0.12) }); } break;
      case 'stadium': for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; g.box(4.4, 9, 3, Math.sin(a) * 18, 4.5, Math.cos(a) * 18, { c: i % 2 ? 0xd9cdb8 : 0xc2b59c, ry: a }); g.quad(3.4, 0.85, Math.sin(a) * 19.6, 3.4, Math.cos(a) * 19.6, { ry: a, cell: CELL.shop + (i % 32), em: EM.sign }); g.quad(3, 2.2, Math.sin(a) * 19.55, 1.5, Math.cos(a) * 19.55, { ry: a, c: 0x6b5440, em: EM.lamp }); } for (let i = 0; i < 4; i++) { const a = 0.785 + i * 1.57; g.box(0.7, 24, 0.7, Math.sin(a) * 20, 12, Math.cos(a) * 20, { c: STEEL }); g.box(5, 3, 0.5, Math.sin(a) * 20, 24, Math.cos(a) * 20, { c: 0xfff6dc, ry: a, em: EM.lamp }); } sign(14, 10.2, 20.4); break;
      case 'market': g.box(26, 7, 16, 0, 3.5, -4, { c: 0xe8d9b5 }); for (let i = 0; i < 9; i++) { g.cyl(0.35, 3.4, -12 + i * 3, 1.7, 5.4, { c: 0xffffff }, 8); g.half(1.4, -10.5 + i * 3, 3.4, 5.4, { c: 0xffffff }, 0.9, 0.2); } for (let i = 0; i < 8; i++) { g.quad(2.7, 0.68, -10.5 + i * 3, 2.9, 4.08, { cell: CELL.shop + i * 3, em: EM.sign }); g.quad(2.5, 2.2, -10.5 + i * 3, 1.3, 4.06, { c: 0x7b6148, em: EM.lamp }); g.quad(2, 1.5, -10.5 + i * 3, 5.4, 4.06, { c: 0x43545f, em: EM.window, rnd: i / 9 }); } g.box(28, 0.5, 6, 0, 3.8, 5, { c: 0xc2563f }); sign(16, 8.6, 4.6); g.box(4, 5, 4, 0, 10, -2, { c: 0xe8d9b5 }); g.half(2.4, 0, 12.4, -2, { c: 0xc2563f }); break;
      case 'airport': g.body([[-8, 0], [9, 0], [12, 7], [0, 10], [-8, 8]], () => 17, { c: 0xdfe6ea }); g.box(33, 5, 0.3, 0, 3, 9.8, { c: 0x5f8596, em: EM.window, rnd: 0.2 }); sign(18, 8, 12.4); g.cyl(1.6, 20, 14, 10, -6, { c: 0xeef2f4 }, 10); g.cyl(3, 3, 14, 21, -6, { c: 0x4a6a7a, em: EM.lamp }, 10, 1.2); break;
      case 'gate': for (const k of [1, -1]) { g.box(3, 10, 3, k * 7, 5, 0, { c: 0xf4ecd8 }); g.box(3.6, 0.8, 3.6, k * 7, 10.3, 0, { c: 0xb01f2a }); g.cone(1.8, 2.6, k * 7, 12, 0, { c: 0x12833f }, 4); g.box(5, 2.2, 0.4, k * 11.5, 1.1, 0, { c: 0xf4ecd8 }); } g.box(12, 2.2, 1.6, 0, 9.2, 0, { c: 0xf4ecd8 }); sign(9, 9.2, 0.95); break;
      case 'fort': { const c = 0xb35c44; for (const k of [1, -1]) { g.box(30, 5, 1.6, 0, 2.5, k * 13, { c }); g.box(1.6, 5, 26, k * 15, 2.5, 0, { c }); for (const z of [1, -1]) { g.cyl(2.4, 8, k * 15, 4, z * 13, { c: shade(c, 1.12) }, 8); g.half(2.6, k * 15, 8, z * 13, { c: 0xf0e2c4 }); } } for (let i = 0; i < 14; i++) g.box(1.2, 1, 1.7, -14 + i * 2.15, 5.4, 13, { c: shade(c, 1.1) }); g.box(9, 11, 5, 0, 5.5, 13, { c: shade(c, 1.08) }); g.quad(3.6, 6, 0, 3, 15.55, { c: 0x3a2418 }); g.half(1.8, 0, 6, 15.4, { c: 0x3a2418 }, 1, 0.1); for (const x of [-3, 0, 3]) g.half(1.5, x, 11, 13, { c: 0xf0e2c4 }); sign(7, 9.3, 15.75); break; }
      case 'clock': g.box(4, 0.8, 4, 0, 0.4, 0, { c: 0xe8e2d2 }); g.box(2.6, 13, 2.6, 0, 7, 0, { c: 0xf4ecd8 }); for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; g.cyl(0.95, 0.1, Math.sin(a) * 1.35, 11.6, Math.cos(a) * 1.35, { c: 0xffffff, rx: Math.PI / 2, ry: 0, rz: i % 2 ? Math.PI / 2 : 0, em: EM.lamp }, 14); } g.cone(2.2, 2.6, 0, 14.8, 0, { c: 0xb01f2a }, 4); sign(5, 4.4, 1.55); break;
      case 'lake': { const W = def.water ?? []; for (let i = 0; i < 4; i++) { const a = W[Math.floor((W.length * i) / 4)], x = l.x * 0.4 + a[0] * 0.6 * 0.8, z = l.z * 0.5 + a[1] * 0.5; if (!W.length) break; g.place(x, 0, z, i * 1.3); g.body([[-2.4, 0.5], [-1.8, 0.05], [1.8, 0.05], [2.6, 0.62], [1.6, 0.4], [-1.6, 0.4]], () => 0.7, { c: [0xef3340, 0xffd23f, 0x2a6ab0, 0x12b76a][i] }); seated(g, 0, 0.45, 0, 0xe8e2cc, 0); g.box(0.06, 1.5, 0.06, 0, 1.1, -0.6, { c: 0x6b4a30 }); g.cone(1, 0.4, 0, 1.95, -0.6, { c: 0xfff2d5 }, 8); } break; }
      case 'interchange': break;
      default: break;
    }
  }
  // festival bunting across every street in Eid mode
  if (eid) for (const r of net.roads) for (let s = r.s0 + 8; s < r.s1 - 4; s += 24) {
    r.path.at(s, q); const g = at(q[0], q[1]).place(q[0], 0, q[1], q[2]), W = r.hl + r.hr + 4, c0 = (r.hl - r.hr) / 2;
    for (let i = 0; i < 18; i++) { const t = (i + 0.5) / 18, y = 6.6 - Math.sin(t * Math.PI) * 1.1; g.cone(0.26, 0.6, c0 - W / 2 + W * t, y - 0.3, 0, { c: [0xef3340, 0xffd23f, 0x12b76a, 0x2a8ac0][i % 4], rx: Math.PI }, 3); g.box(W / 18 + 0.05, 0.04, 0.04, c0 - W / 2 + W * t, y, 0, { c: 0x17181c }); if (i % 3 === 1) g.blob(0.11, c0 - W / 2 + W * t, y - 0.72, 0, { c: 0xffe08a, em: EM.lamp }); }
    if (Math.floor(s / 24) % 3 === 0) { g.quad(5, 1.25, c0, 4.7, 0.05, { cell: CELL.misc + 10, em: EM.sign }); g.quad(5, 1.25, c0, 4.7, -0.05, { ry: Math.PI, cell: CELL.misc + 10, em: EM.sign }); }
  }

  // ---------------------------------------------------------------- meshes
  const group = new THREE.Group(), mat = cityMaterial(); let tris = 0;
  const addMesh = (g: Geo, cast: boolean) => { const m = new THREE.Mesh(g.build(), mat); m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); tris += g.tris; return m; };
  addMesh(ground, false);
  const cells: CityView['cells'] = [];
  for (const [list, small] of [[chunks, false], [details, true]] as const) for (const g of list.values()) if (!g.empty) { const m = addMesh(g, true), c = m.geometry.boundingSphere!; cells.push({ mesh: m, x: c.center.x, z: c.center.z, r: c.radius, small }); }
  if (train) group.add(train.mesh);
  const gates: CityView['gates'] = [];
  for (const p of city.props) if (p.k === 'gate') {
    const arms = [1, -1].map((s) => { const g = new Geo(); g.box(0.12, 0.95, 4.3, 0, 0.65, -s * 2.15, { c: 0xffffff }); for (let i = 0; i < 5; i++) g.box(0.14, 0.95, 0.42, 0, 0.65, -s * (0.45 + i * 0.86), { c: 0xef3340 }); if (s > 0) { g.quad(3.4, 0.7, 0.09, 0.72, -s * 2.15, { ry: Math.PI / 2, cell: CELL.misc + 8 }); g.quad(3.4, 0.7, -0.09, 0.72, -s * 2.15, { ry: -Math.PI / 2, cell: CELL.misc + 8 }); } g.cyl(0.12, 1.5, 0, 0.75, 0, { c: 0xffd23f }, 7); const m = new THREE.Mesh(g.build(), mat), pivot = new THREE.Group(); pivot.position.set(p.x + Math.sin(p.h) * 4.4 * s, 0, p.z + Math.cos(p.h) * 4.4 * s); pivot.rotation.y = p.h; pivot.add(m); group.add(pivot); return m; });
    gates.push({ road: p.v, arms: [arms[0], arms[1]] });
  }
  return { group, cells, lampPos, signalPos, gates, train, steam, tris, dispose() { group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); } };
}
const loc = { road: 0, s: 0, d: 0, node: 0, over: 0, med: false };
export { smooth };
