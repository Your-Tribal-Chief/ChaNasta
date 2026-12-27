import * as THREE from 'three';
import type { VType } from '../data/vehicles';
import { PART } from '../game/types';
import { CELL } from './Atlas';
import { EM, Geo, JOINT, type Opt } from './Geo';

const GLASS = 0x26343f, DARK = 0x23252b, CHROME = 0xc9ced3, SKIN = 0x9a6442, SKIN2 = 0x7d4e33, RUBBER = 0x1b1c20;
const P: Opt = { paint: 1 };

/** Head, tail and indicator lamps plus both plates. */
function lamps(g: Geo, w: number, zf: number, zr: number, yf: number, yr: number, plate = true, s = 0.2) {
  for (const k of [1, -1]) {
    g.box(s * 1.3, s, 0.06, k * w, yf, zf, { c: 0xfff6dc, em: EM.head });
    g.box(s, s, 0.05, k * w, yr, zr, { c: 0x9c1420, em: EM.tail });
    const b = k > 0 ? EM.blinkL : EM.blinkR;
    g.box(0.09, s * 0.7, 0.06, k * (w + s * 0.75), yf, zf - 0.02, { c: 0xe08a1c, em: b }); g.box(0.09, s * 0.7, 0.05, k * (w + s * 0.65), yr, zr, { c: 0xe08a1c, em: b });
  }
  if (plate) { g.quad(0.62, 0.17, 0, Math.min(yf, 0.52) - 0.04, zf + 0.125, { cell: CELL.plate, text: 2, part: PART.plate }); g.quad(0.62, 0.17, 0, Math.min(yr, 0.72) - 0.02, zr - 0.125, { ry: Math.PI, cell: CELL.plate, text: 2, part: PART.plate }); }
}
interface Who { shirt?: number; skin?: number; part?: number; arms?: number; legs?: boolean; hair?: number; phone?: boolean; paint?: 0 | 2; s?: number }
/** A seated figure. y is the seat height. */
function person(g: Geo, x: number, y: number, z: number, w: Who = {}) {
  const p = w.part ?? 0, sk = w.skin ?? SKIN, s = w.s ?? 1, sh: Opt = { c: w.shirt ?? 0xd8dde2, part: p, paint: w.paint ?? 0 };
  g.box(0.42 * s, 0.52 * s, 0.25 * s, x, y + 0.28 * s, z, sh);
  g.ball(0.145 * s, x, y + 0.72 * s, z + 0.02, { c: sk, part: p }, 1.12);
  g.half(0.158 * s, x, y + 0.74 * s, z - 0.01, { c: w.hair ?? 0x17130f, part: p });
  const a = w.arms ?? 0.45;
  for (const k of [1, -1]) {
    g.box(0.11 * s, 0.11 * s, a, x + k * 0.25 * s, y + 0.36 * s, z + a / 2, { c: k > 0 ? sh.c : sh.c, part: p, paint: w.paint ?? 0, rx: 0.25 });
    g.box(0.1, 0.1, 0.1, x + k * 0.25 * s, y + 0.3 * s, z + a, { c: sk, part: p });
    if (w.legs) { g.box(0.15, 0.15, 0.46, x + k * 0.12, y, z + 0.2, { c: 0x2b3140, part: p }); g.box(0.13, 0.44, 0.13, x + k * 0.12, y - 0.24, z + 0.42, { c: 0x2b3140, part: p }); g.box(0.12, 0.08, 0.24, x + k * 0.12, y - 0.46, z + 0.47, { c: 0x111318, part: p }); }
  }
  if (w.phone) { g.box(0.05, 0.17, 0.09, x - 0.18 * s, y + 0.74 * s, z + 0.02, { c: 0x101418, part: PART.phone }); g.box(0.1, 0.1, 0.34, x - 0.25 * s, y + 0.56 * s, z + 0.04, { c: sk, part: PART.phone, rx: -0.9 }); }
}
const windows = (g: Geo, x: number, y: number, h: number, z0: number, z1: number, n: number, gap = 0.14, em = 0) => { const l = (z1 - z0) / n; for (let i = 0; i < n; i++) for (const k of [1, -1]) g.box(0.03, h, l - gap, k * x, y, z0 + l * (i + 0.5), { c: GLASS, em }); };
const mirrors = (g: Geo, x: number, y: number, z: number) => { for (const k of [1, -1]) { g.box(0.2, 0.05, 0.05, k * (x + 0.08), y, z, { c: DARK }); g.box(0.06, 0.2, 0.14, k * (x + 0.18), y + 0.03, z, { c: DARK }); } };
const doors = (g: Geo, x: number, y: number, h: number, zs: number[]) => { for (const z of zs) for (const k of [1, -1]) { g.box(0.02, h, 0.025, k * x, y, z, { c: 0x1d1f24 }); g.box(0.03, 0.04, 0.15, k * (x + 0.01), y + h * 0.2, z + 0.16, { c: CHROME }); } };

function car(g: Geo, o: { l: number; w: number; low: number; belt: number; roof: number; cab: [number, number, number, number]; r?: number; tint?: number; clad?: number }) {
  const { l, w, low, belt, roof, cab, r = 0.33 } = o, f = l / 2, hw = w / 2;
  g.body([[-f, low + 0.08], [-f + 0.12, low], [f - 0.12, low], [f, low + 0.12], [f - 0.03, belt - 0.16], [cab[0] + 0.1, belt], [cab[3] - 0.1, belt], [-f + 0.03, belt - 0.06]], (y) => hw - Math.max(0, y - belt + 0.25) * 0.12, P);
  g.body([[cab[0], belt - 0.02], [cab[1], roof], [cab[2], roof], [cab[3], belt - 0.02]], (y) => hw - 0.1 - (y - belt) * 0.28, { c: o.tint ?? GLASS });
  g.body([[cab[1] + 0.05, roof - 0.03], [cab[1], roof + 0.03], [cab[2], roof + 0.03], [cab[2] - 0.05, roof - 0.03]], () => hw - 0.1 - (roof - belt) * 0.26, P);
  const pz = (cab[0] + cab[3]) / 2; // door pillars
  for (const k of [1, -1]) { g.box(0.05, roof - belt, 0.09, k * (hw - 0.14 - (roof - belt) * 0.13), (roof + belt) / 2, pz, { ...P, rz: k * 0.27 }); }
  g.box(w * 0.92, 0.16, 0.12, 0, low + 0.12, f, { c: DARK }); g.box(w * 0.92, 0.16, 0.12, 0, low + 0.14, -f, { c: DARK });
  g.box(w * 0.5, 0.14, 0.05, 0, belt - 0.33, f, { c: 0x15171b }); g.box(w * 0.46, 0.03, 0.06, 0, belt - 0.33, f + 0.01, { c: CHROME });
  if (o.clad) for (const k of [1, -1]) g.box(0.06, 0.16, l * 0.6, k * hw, low + 0.08, 0, { c: o.clad });
  doors(g, hw - 0.005, (low + belt) / 2 + 0.05, belt - low - 0.15, [cab[0] - 0.15, pz, cab[3] + 0.35]);
  mirrors(g, hw - 0.1, belt + 0.06, cab[0] - 0.1);
  for (const z of [f * 0.62, -f * 0.62]) for (const k of [1, -1]) { g.wheel(r, 0.2, k * (hw - 0.09), z, z > 0); g.box(0.05, r * 0.9, r * 2.3, k * (hw - 0.02), r * 1.15, z, { c: 0x15161a }); }
  lamps(g, hw - 0.27, f + 0.02, -f - 0.02, belt - 0.3, belt - 0.26);
}
/**
 * Drivers behind dark glass are modelled as shallow reliefs on the glass itself, once on the
 * windscreen and once on the driver's side window, so phones and seat belts stay readable from the street.
 */
function relief(g: Geo, m: THREE.Matrix4, side: boolean) {
  g.base = m;
  g.box(0.46, 0.26, 0.03, 0, -0.14, 0.015, { c: 0xe4dccb }); g.box(0.12, 0.1, 0.04, 0, 0.02, 0.015, { c: SKIN }); g.ball(0.135, 0, 0.15, 0.0, { c: SKIN }, 1.1, 0.35); g.half(0.145, 0, 0.17, 0.0, { c: 0x17130f }, 1, 0.38);
  if (!side) { for (const k of [1, -1]) g.box(0.028, 0.028, 0.02, k * 0.05, 0.16, 0.052, { c: 0x111111 }); g.box(0.09, 0.02, 0.02, 0, 0.095, 0.05, { c: 0x17110d }); g.box(0.44, 0.045, 0.045, 0, -0.27, 0.03, { c: 0x111318 }); }
  g.box(0.065, 0.42, 0.045, 0.02, -0.13, 0.02, { c: 0xffd23f, rz: side ? 0.35 : -0.75, part: PART.belt });
  g.box(0.075, 0.17, 0.05, side ? -0.05 : 0.17, 0.13, 0.05, { c: 0x4fe0ff, part: PART.phone }); g.box(0.09, 0.09, 0.05, side ? -0.05 : 0.18, 0.04, 0.05, { c: SKIN, part: PART.phone });
  g.base = null;
}
const at = (x: number, y: number, z: number, rx: number, ry: number, s: number) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), new THREE.Vector3(s, s, s));
/** (z0,y0)-(z1,y1) is the windscreen line from cowl to roof; hw the half-width at the side window. */
function driverIn(g: Geo, x: number, z0: number, y0: number, z1: number, y1: number, hw: number, sideZ: number, s = 1) {
  const t = Math.atan2(z0 - z1, y1 - y0), k = 0.46;
  relief(g, at(x, y0 + (y1 - y0) * k + 0.02, z0 + (z1 - z0) * k + 0.035, -t, 0, s), false);
  relief(g, at(-hw - 0.02, y0 + (y1 - y0) * k + 0.02, sideZ, 0, -Math.PI / 2, s), true);
}

function bikeBase(g: Geo, r: number, wb: number) {
  g.wheel(r, 0.11, 0, wb / 2, true, 0x8d949b); g.wheel(r, 0.13, 0, -wb / 2, false, 0x8d949b);
  const st: Opt = { joint: JOINT.steer, pivot: [0, 0, wb / 2 - 0.12] };
  for (const k of [1, -1]) g.box(0.05, 0.78, 0.05, k * 0.1, 0.62, wb / 2 - 0.12, { ...st, c: CHROME, rx: -0.42 });
  g.box(0.16, 0.05, 0.5, 0, r * 2 + 0.05, wb / 2, { ...st, ...P });
  g.box(0.68, 0.045, 0.045, 0, 1.03, wb / 2 - 0.34, { ...st, c: DARK });
  for (const k of [1, -1]) { g.box(0.14, 0.06, 0.06, k * 0.31, 1.03, wb / 2 - 0.35, { ...st, c: 0x0e0f12 }); g.box(0.02, 0.2, 0.02, k * 0.25, 1.13, wb / 2 - 0.33, { ...st, c: DARK }); g.box(0.12, 0.08, 0.02, k * 0.27, 1.24, wb / 2 - 0.33, { ...st, c: DARK }); }
  g.box(0.24, 0.2, 0.14, 0, 0.92, wb / 2 - 0.16, { ...st, c: 0xfff6dc, em: EM.head });
  for (const k of [1, -1]) g.box(0.07, 0.06, 0.06, k * 0.18, 0.9, wb / 2 - 0.2, { ...st, c: 0xe08a1c, em: k > 0 ? EM.blinkL : EM.blinkR });
  g.box(0.24, 0.3, 0.42, 0, 0.48, 0.02, { c: 0x54595f }); g.box(0.3, 0.1, 0.24, 0, 0.42, 0.04, { c: 0x3b3f45 });
  g.box(0.07, 0.07, 0.75, 0.17, 0.36, -0.42, { c: CHROME, rx: 0.1 });
  g.box(0.05, 0.05, 1.05, 0, 0.62, -0.05, { c: DARK });
}
function moto(g: Geo, o: { box?: boolean; sport?: boolean; riders?: boolean } = {}) {
  bikeBase(g, 0.3, 1.32);
  g.body([[-0.12, 0.7], [0.4, 0.74], [0.42, 0.9], [0.18, 1.0], [-0.12, 0.86]], (y) => 0.17 - Math.max(0, y - 0.85) * 0.4, P);
  g.box(0.27, 0.1, 0.86, 0, 0.82, -0.44, { c: 0x17181c }); g.body([[-0.98, 0.78], [-0.4, 0.64], [-0.35, 0.78], [-0.98, 0.9]], () => 0.11, P);
  g.box(0.16, 0.08, 0.05, 0, 0.84, -1, { c: 0x9c1420, em: EM.tail });
  g.quad(0.3, 0.13, 0, 0.62, -1.0, { ry: Math.PI, cell: CELL.plate, text: 2, part: PART.plate }); g.quad(0.26, 0.09, 0, 0.72, 0.72, { cell: CELL.plate, text: 2, part: PART.plate });
  if (o.sport) { g.body([[0.3, 0.45], [0.82, 0.72], [0.66, 1.02], [0.36, 1.18], [0.25, 0.9]], (y) => 0.2 - Math.abs(y - 0.8) * 0.2, P); g.body([[-1.15, 1.02], [-0.7, 0.86], [-0.6, 0.95], [-1.15, 1.12]], () => 0.12, P); for (const k of [1, -1]) g.box(0.04, 0.05, 0.7, k * 0.2, 0.6, 0.15, { c: 0xffd23f }); }
  if (o.box) { g.box(0.52, 0.5, 0.5, 0, 1.17, -0.78, { c: 0xd6176c }); g.quad(0.5, 0.14, 0, 1.2, -1.035, { ry: Math.PI, cell: CELL.misc + 11 }); for (const k of [1, -1]) g.quad(0.48, 0.14, k * 0.265, 1.2, -0.78, { ry: (k * Math.PI) / 2, cell: CELL.misc + 11 }); }
  // rider
  person(g, 0, 0.9, -0.18, { shirt: 0xffffff, paint: 2, arms: 0.5, legs: true, phone: true });
  g.ball(0.19, 0, 1.64, -0.16, { c: 0xffffff, paint: 1, part: PART.helmet }, 1.05); g.box(0.26, 0.12, 0.06, 0, 1.63, 0.0, { c: 0x1b2530, part: PART.helmet });
  person(g, 0, 0.92, -0.52, { shirt: 0x3c7a8c, part: PART.rider2, arms: 0.3, legs: true, skin: SKIN2 });
  person(g, 0, 0.94, -0.84, { shirt: 0xc9713a, part: PART.rider3, arms: 0.3, legs: true });
}
function threeWheel(g: Geo, r: number, zf: number, zr: number, x: number) { g.wheel(r, 0.13, 0, zf, true); for (const k of [1, -1]) g.wheel(r, 0.14, k * x, zr); }
function roofBags(g: Geo, y: number, z0: number, z1: number, w: number) {
  let n = 0;
  for (let z = z0; z <= z1; z += 0.62) for (const k of [-1, 0, 1]) { const c = [0xc9a05a, 0x7d5a35, 0xb5452e, 0x3f6f8c, 0xe0cfa0][n++ % 5]; g.box(0.5, 0.34 + (n % 3) * 0.1, 0.52, k * w, y + 0.2 + (n % 3) * 0.05, z, { c, part: PART.load, ry: (n % 4) * 0.12 }); }
}

function bus(g: Geo, l: number, w: number, h: number, o: { coach?: boolean; n: number; boss?: boolean }) {
  const f = l / 2, hw = w / 2, r = 0.46, fl = 0.55;
  const prof: [number, number][] = o.coach
    ? [[-f, fl], [f - 0.1, fl], [f, 1.1], [f - 0.35, h - 0.35], [f - 0.7, h], [-f + 0.2, h], [-f, h - 0.3]]
    : [[-f, fl], [f, fl], [f, 1.35], [f - 0.12, h - 0.12], [f - 0.3, h], [-f + 0.12, h], [-f, h - 0.15]];
  g.body(prof, () => hw, P);
  g.body([[f - 0.02, 1.3], [f + 0.03, 1.32], [f - (o.coach ? 0.3 : 0.08), h - 0.42], [f - (o.coach ? 0.36 : 0.14), h - 0.42]], () => hw - 0.12, { c: GLASS });
  g.box(w * 0.8, 0.8, 0.04, 0, h - 0.85, -f - 0.01, { c: GLASS });
  windows(g, hw + 0.005, h - 0.92, 0.72, -f + 0.35, f - 0.75, o.n, 0.16, EM.cabin);
  // hand-painted stripes, the pride of every local bus
  for (const k of [1, -1]) {
    g.box(0.02, 0.14, l - 0.3, k * (hw + 0.01), 1.42, 0, { c: 0xffd23f }); g.box(0.02, 0.07, l - 0.3, k * (hw + 0.012), 1.28, 0, { c: 0xffffff }); g.box(0.02, 0.18, l - 0.3, k * (hw + 0.01), 0.72, 0, { c: 0x1c5b8f });
    if (!o.coach) for (let i = 0; i < 6; i++) g.box(0.025, 0.18, 0.18, k * (hw + 0.012), 1.04, -f + 1 + i * ((l - 2) / 5), { c: [0xef3340, 0xffffff, 0x12b76a][i % 3], rx: Math.PI / 4 });
    g.quad(l * 0.42, 0.62, k * (hw + 0.035), 1.02, -0.3, { ry: (k * Math.PI) / 2, cell: CELL.bus, text: 1, em: EM.sign });
    if (!o.coach) for (let i = 0; i < 4; i++) g.box(0.015, 0.3 + (i % 2) * 0.2, 0.03, k * (hw + 0.02), 0.95 + (i % 3) * 0.2, -f + 1.4 + i * 1.7, { c: 0x6d5a4a, rx: 0.8 }); // scratches
  }
  g.quad(w * 0.8, 0.36, 0, h - 0.24, f - (o.coach ? 0.52 : 0.1), { cell: CELL.bus, text: 1, em: EM.sign, rx: o.coach ? -0.6 : -0.1 }); g.quad(w * 0.8, 0.36, 0, h - 0.26, -f - 0.02, { ry: Math.PI, cell: CELL.bus, text: 1, em: EM.sign });
  // open passenger door on the kerb (left) side, with the helper hanging out
  g.box(0.03, 1.7, 0.8, hw + 0.01, 1.45, f - 1.05, { c: 0x14171c }); if (!o.coach) person(g, hw + 0.12, 1.05, f - 1.05, { shirt: 0xd4642a, part: PART.pax, legs: true, arms: 0.3 });
  driverIn(g, -w * 0.27, f + 0.02, 1.32, f - (o.coach ? 0.3 : 0.08), h - 0.42, hw + 0.02, f - 1.0, 1.25);
  for (let i = 0; i < 5; i++) for (const k of [1, -1]) person(g, k * (hw - 0.36), 1.15, -f + 1.1 + i * 1.2, { shirt: [0x9bb7c4, 0xc46a4a, 0xe8d49a, 0x6f8f6a][(i + (k > 0 ? 1 : 0)) % 4], s: 0.9, part: PART.pax });
  for (const z of [f - 1.75, -f + 1.7]) for (const k of [1, -1]) { g.wheel(r, 0.28, k * (hw - 0.12), z, z > 0); g.box(0.04, r * 1.2, r * 2.4, k * (hw + 0.005), r * 1.2, z, { c: 0x15161a }); }
  g.box(w * 0.96, 0.26, 0.14, 0, 0.58, f + 0.05, { c: 0x2a2d33 }); g.box(w * 0.96, 0.26, 0.14, 0, 0.58, -f - 0.05, { c: 0x2a2d33 });
  mirrors(g, hw, h - 0.75, f - 0.1); lamps(g, hw - 0.36, f + 0.03, -f - 0.03, 0.96, 0.98, true, 0.26);
  if (!o.coach) { for (const k of [1, -1]) g.box(0.05, 0.12, l * 0.55, k * (hw - 0.2), h + 0.06, -0.6, { c: CHROME }); }
  roofBags(g, h, -f + 1, f - 2.2, 0.62);
  for (let i = 0; i < 4; i++) person(g, (i % 2 ? 0.5 : -0.5), h + 0.05, -f + 2 + i * 0.9, { shirt: [0xd6513a, 0x4a86a0, 0xf0d58c, 0x5f8a55][i], part: PART.load, legs: true });
}

function auto(g: Geo, z = 0) {
  // easy-bike: open sided, bright, with a canopy
  threeWheel(g, 0.27, 1.05 + z, -0.95 + z, 0.52);
  g.body([[1.42, 0.42], [1.42, 0.86], [1.05, 1.2], [0.92, 1.2], [0.92, 0.42]], (y) => 0.5 - Math.max(0, y - 0.8) * 0.2, P);
  g.body([[-1.42, 0.38], [0.95, 0.38], [0.95, 0.5], [-0.2, 0.52], [-0.24, 0.72], [-1.42, 0.8]], () => 0.6, P);
  g.box(1.25, 0.07, 2.5, 0, 1.82, -0.12, { c: 0x1b5e8a }); g.box(1.3, 0.05, 2.55, 0, 1.87, -0.12, P);
  for (const x of [0.57, -0.57]) for (const zz of [0.98, -0.2, -1.35]) g.box(0.05, 1.3, 0.05, x, 1.18, zz, { c: CHROME });
  g.box(0.98, 0.52, 0.03, 0, 1.46, 1.0, { c: 0x7fa3b5, rx: -0.15 }); g.box(1.15, 0.4, 0.05, 0, 1.0, -1.42, P);
  g.box(1, 0.12, 0.42, 0, 0.8, -1.05, { c: 0x7a1f2b }); g.box(1, 0.12, 0.36, 0, 0.74, 0.25, { c: 0x7a1f2b });
  for (let i = 0; i < 9; i++) g.box(0.1, 0.14, 0.02, -0.52 + i * 0.13, 1.72, 1.15, { c: [0xef3340, 0xffd23f, 0x12b76a][i % 3], rz: 0.785 });
  person(g, -0.08, 0.72, 0.42, { shirt: 0xb9c98a, legs: true, arms: 0.42 }); person(g, 0.3, 0.86, -1.05, { shirt: 0xd86a4a, part: PART.pax }); person(g, -0.3, 0.86, -1.05, { shirt: 0x6aa0c0, part: PART.pax, skin: SKIN2 });
  for (const k of [1, -1]) person(g, k * 0.45, 0.6, -0.35, { shirt: k > 0 ? 0xf0c25a : 0x8a5aa0, part: PART.load, legs: true }); person(g, 0.42, 0.8, 0.45, { shirt: 0xe0e0d0, part: PART.load });
  lamps(g, 0.34, 1.43, -1.46, 0.76, 0.66, false, 0.14); g.quad(0.42, 0.12, 0, 0.55, 1.45, { cell: CELL.plate, text: 2, part: PART.plate });
}
function rickshaw(g: Geo) {
  g.wheel(0.34, 0.06, 0, 1.02, true, 0xd7dbe0); for (const k of [1, -1]) g.wheel(0.34, 0.06, k * 0.48, -0.62, false, 0xd7dbe0);
  g.box(0.05, 0.05, 1.5, 0, 0.62, 0.35, { c: 0x2a2d33, rx: -0.08 }); g.box(0.05, 0.6, 0.05, 0, 0.72, 0.92, { c: 0x2a2d33, rx: -0.3, joint: JOINT.steer, pivot: [0, 0, 0.95] }); g.box(0.56, 0.04, 0.04, 0, 1.06, 0.8, { c: CHROME, joint: JOINT.steer, pivot: [0, 0, 0.95] });
  g.box(0.2, 0.08, 0.26, 0, 0.92, 0.32, { c: 0x4a2a1a });
  // painted seat box
  g.body([[-1.02, 0.42], [-0.32, 0.42], [-0.28, 0.76], [-0.98, 0.8]], () => 0.42, P); g.box(0.86, 0.1, 0.5, 0, 0.82, -0.62, { c: 0xc21f35 }); g.box(0.86, 0.5, 0.08, 0, 1.08, -0.92, { c: 0xc21f35, rx: -0.15 });
  for (const k of [1, -1]) for (let i = 0; i < 3; i++) g.blob(0.075, k * 0.44, 0.6, -0.48 - i * 0.2, { c: [0xffd23f, 0xff6fa3, 0x4fd6c0][i] });
  g.quad(0.8, 0.24, 0, 0.6, -1.04, { ry: Math.PI, cell: CELL.shop + 4, em: EM.sign });
  // folding hood
  for (let i = 0; i < 4; i++) { const a = 0.15 + i * 0.42; g.box(0.94, 0.05, 0.5, 0, 1.2 + Math.sin(a) * 0.62, -0.78 + Math.cos(a) * 0.55 - 0.1, { c: [0x1d6b8f, 0xd43a4e, 0x1d6b8f, 0xe8b72c][i], rx: a - Math.PI / 2 + 1.4 }); }
  for (const k of [1, -1]) { g.box(0.03, 0.75, 0.6, k * 0.46, 1.42, -0.78, { c: 0x1d6b8f }); g.torus(0.36, 0.03, k * 0.48, 0.72, -0.62, { ry: Math.PI / 2, c: 0xe8b72c }, Math.PI); }
  // puller on the pedals
  person(g, 0, 0.98, 0.3, { shirt: 0x8aa86a, arms: 0.44 });
  for (const k of [1, -1]) { g.box(0.14, 0.5, 0.15, k * 0.12, 0.74, 0.42, { c: 0x365a86, joint: JOINT.pedal, pivot: [k * 0.12, 0.98, 0.34], rx: -0.25 }); g.box(0.1, 0.32, 0.1, k * 0.12, 0.44, 0.5, { c: SKIN2, joint: JOINT.pedal, pivot: [k * 0.12, 0.98, 0.34] }); }
  person(g, 0.2, 0.88, -0.6, { shirt: 0xe07a9a, part: PART.pax, legs: true }); person(g, -0.2, 0.88, -0.6, { shirt: 0x5a8ab0, part: PART.pax, legs: true, skin: SKIN2 });
  for (const k of [-1, 0, 1]) g.box(0.4, 0.36, 0.36, k * 0.34, 1.1 + Math.abs(k) * 0.1, -0.4, { c: [0xc9a05a, 0x8a6a3a, 0xb58a4a][k + 1], part: PART.load }); g.box(0.6, 0.4, 0.5, 0, 1.52, -0.42, { c: 0xd9c08a, part: PART.load });
  g.box(0.12, 0.1, 0.03, 0, 0.7, -1.06, { c: 0x9c1420, em: EM.tail });
}
function cng(g: Geo) {
  const G = 0x0c7a3e; threeWheel(g, 0.25, 0.98, -0.82, 0.56);
  g.body([[1.33, 0.36], [1.36, 0.8], [1.02, 1.12], [0.84, 1.12], [0.7, 0.36]], (y) => 0.46 + Math.max(0, 0.9 - y) * 0.12, { c: G });
  g.body([[-1.34, 0.36], [0.72, 0.36], [0.72, 0.62], [-0.05, 0.66], [-0.05, 0.9], [-1.34, 0.98]], () => 0.66, { c: G });
  g.body([[-1.36, 0.96], [-1.28, 1.62], [-0.9, 1.76], [0.7, 1.74], [0.92, 1.62], [0.88, 1.52], [-1.1, 1.5], [-1.2, 0.96]], () => 0.65, { c: 0x0a5a30 });
  g.box(0.92, 0.5, 0.03, 0, 1.36, 0.9, { c: 0x8fb3c0, rx: -0.12 });
  for (const k of [1, -1]) { // the signature wire-mesh doors
    for (let i = 0; i < 6; i++) g.box(0.02, 0.6, 0.02, k * 0.65, 1.22, -0.95 + i * 0.18, { c: 0xb9c2c4 }); for (let i = 0; i < 3; i++) g.box(0.02, 0.02, 0.95, k * 0.65, 1.0 + i * 0.22, -0.5, { c: 0xb9c2c4 });
    g.box(0.05, 0.62, 0.05, k * 0.62, 1.32, 0.06, { c: 0x0a5a30 }); g.box(0.02, 0.08, 1.2, k * 0.67, 0.76, -0.55, { c: 0xffd23f });
  }
  g.quad(0.9, 0.2, 0, 1.14, -1.37, { ry: Math.PI, cell: CELL.shop + 7 });
  person(g, 0, 0.66, 0.28, { shirt: 0x6e8fae, legs: true, arms: 0.44, phone: true }); person(g, 0.26, 0.86, -0.75, { shirt: 0xe8c36a, part: PART.pax }); person(g, -0.26, 0.86, -0.75, { shirt: 0xc05a6a, part: PART.pax });
  g.quad(0.44, 0.13, 0, 0.6, -1.36, { ry: Math.PI, cell: CELL.plate, text: 2, part: PART.plate }); g.quad(0.4, 0.11, 0, 0.55, 1.37, { cell: CELL.plate, text: 2, part: PART.plate }); lamps(g, 0.36, 1.36, -1.36, 0.78, 0.86, false, 0.14); g.box(0.2, 0.18, 0.08, 0, 0.82, 1.36, { c: 0xfff6dc, em: EM.head });
}
function leguna(g: Geo) {
  for (const z of [1.35, -1.25]) for (const k of [1, -1]) g.wheel(0.3, 0.18, k * 0.7, z, z > 0);
  g.body([[2.08, 0.4], [2.1, 0.95], [1.72, 1.12], [1.32, 1.72], [0.72, 1.76], [0.68, 0.4]], (y) => 0.8 - Math.max(0, y - 1.1) * 0.2, P); g.body([[1.75, 1.13], [1.74, 1.18], [1.38, 1.66], [1.34, 1.62]], (y) => 0.7 - Math.max(0, y - 1.1) * 0.2, { c: GLASS });
  for (const k of [1, -1]) g.box(0.03, 0.42, 0.5, k * 0.76, 1.4, 1.02, { c: GLASS, rz: k * 0.18 });
  g.box(1.6, 0.42, 2.7, 0, 0.72, -0.7, P); g.box(1.66, 0.07, 2.8, 0, 2.0, -0.66, P); g.box(1.6, 0.05, 2.7, 0, 1.94, -0.66, { c: 0xe8dfc4 });
  for (const x of [0.77, -0.77]) for (const z of [0.6, -0.65, -2.0]) g.box(0.06, 1.1, 0.06, x, 1.45, z, { c: CHROME });
  for (const k of [1, -1]) { g.box(0.03, 0.12, 2.6, k * 0.81, 0.82, -0.7, { c: 0xffd23f }); g.quad(1.7, 0.3, k * 0.83, 1.8, -0.7, { ry: (k * Math.PI) / 2, cell: CELL.misc + 6, em: EM.sign }); }
  for (let i = 0; i < 4; i++) for (const k of [1, -1]) person(g, k * 0.5, 0.95, 0.35 - i * 0.62, { shirt: [0xd06a4a, 0x7aa0b8, 0xe8d090, 0x7a9a6a, 0xb07aa0][(i * 2 + (k > 0 ? 1 : 0)) % 5], part: PART.pax, s: 0.95 });
  for (const k of [1, -1]) person(g, k * 0.35, 0.85, -2.2, { shirt: k > 0 ? 0xf2f2f2 : 0x3a5a7a, part: PART.load, legs: true }); person(g, 0, 2.05, -0.6, { shirt: 0xc94f3a, part: PART.load, legs: true }); person(g, 0.4, 2.05, -1.2, { shirt: 0x5a8a5a, part: PART.load, legs: true });
  g.box(1.3, 0.08, 0.35, 0, 0.42, -2.15, { c: DARK }); driverIn(g, -0.33, 1.75, 1.18, 1.38, 1.66, 0.75, 1.02, 0.85); mirrors(g, 0.72, 1.22, 1.5); lamps(g, 0.6, 2.1, -2.08, 0.82, 0.72, true, 0.16);
}
function pickup(g: Geo, load = true) {
  car(g, { l: 4.6, w: 1.75, low: 0.42, belt: 1.02, roof: 1.72, cab: [1.35, 0.85, 0.0, -0.15], r: 0.34 });
  g.box(1.62, 0.5, 2.0, 0, 1.0, -1.25, { c: 0x2c2f36 }); for (const k of [1, -1]) g.box(0.07, 0.42, 2.05, k * 0.82, 1.18, -1.25, P); g.box(1.7, 0.42, 0.07, 0, 1.18, -2.26, P); g.box(1.7, 0.42, 0.07, 0, 1.18, -0.24, P);
  driverIn(g, -0.36, 1.35, 1.02, 0.85, 1.72, 0.76, 0.45, 0.95); if (load) { let n = 0; for (const z of [-0.7, -1.25, -1.8]) for (const k of [1, -1]) for (const y of [1.35, 1.75, 2.12]) g.box(0.68, 0.42, 0.52, k * 0.4, y, z, { c: [0xd9b56a, 0xc78f48, 0xe6cd92][n++ % 3], part: PART.load, ry: (n % 3) * 0.06 }); }
}
function truck(g: Geo) {
  const f = 3.8; for (const z of [2.45, -1.7, -2.65]) for (const k of [1, -1]) g.wheel(0.47, 0.32, k * 1.0, z, z > 0);
  g.box(0.9, 0.25, 7.3, 0, 0.75, 0, { c: DARK });
  g.body([[f, 0.6], [f + 0.02, 1.5], [f - 0.2, 2.5], [f - 0.4, 2.68], [2.05, 2.68], [2.0, 0.6]], () => 1.16, P); g.box(1.95, 0.78, 0.05, 0, 2.02, f - 0.06, { c: GLASS, rx: -0.2 }); for (const k of [1, -1]) g.box(0.03, 0.62, 0.9, k * 1.165, 2.05, 2.95, { c: GLASS });
  // carved wooden crown board
  g.box(2.4, 0.5, 0.1, 0, 2.92, 3.1, { c: 0xe8b72c }); g.quad(2.2, 0.36, 0, 2.93, 3.16, { cell: CELL.misc + 7, em: EM.sign }); for (let i = 0; i < 7; i++) g.blob(0.11, -1.05 + i * 0.35, 3.2, 3.1, { c: [0xef3340, 0x12b76a, 0x3a7ac0][i % 3] });
  for (let i = 0; i < 5; i++) for (const k of [1, -1]) g.box(0.08, 0.26, 5.5, k * 1.16, 1.1 + i * 0.32, -0.95, { c: [0xb5803e, 0x9a6a30, 0xc58f4a, 0x9a6a30, 0xd43a2e][i] }); g.box(2.35, 0.1, 5.5, 0, 0.95, -0.95, { c: 0x7a5528 }); g.box(2.4, 1.6, 0.1, 0, 1.75, -3.7, { c: 0xb5803e }); g.box(2.4, 1.7, 0.1, 0, 1.8, 1.85, { c: 0xb5803e });
  for (let i = 0; i < 5; i++) g.blob(0.7, (i % 2 ? 0.35 : -0.35), 2.0, 1.1 - i * 1.0, { c: i % 2 ? 0xc9b27a : 0xb89c62 }, 0.7); for (let i = 0; i < 5; i++) g.blob(0.85, (i % 2 ? -0.3 : 0.3), 2.85, 1.0 - i * 0.95, { c: i % 2 ? 0xd9c48c : 0xbda66a, part: PART.load }, 0.8);
  driverIn(g, -0.5, f + 0.0, 1.62, f - 0.14, 2.42, 1.17, 2.95, 1.2); mirrors(g, 1.16, 2.0, 3.5); g.box(2.35, 0.3, 0.2, 0, 0.62, f + 0.05, { c: 0xffd23f }); g.quad(2.0, 0.5, 0, 1.7, -3.77, { ry: Math.PI, cell: CELL.misc + 7 }); lamps(g, 0.9, f + 0.05, -3.78, 1.02, 0.86, true, 0.26);
}
function boxVan(g: Geo, l: number, w: number, h: number, o: { cell: number; text?: 1; paintBox?: boolean; c?: number }) {
  const f = l / 2, hw = w / 2; for (const z of [f - 0.95, -f + 1.05]) for (const k of [1, -1]) g.wheel(0.36, 0.22, k * (hw - 0.1), z, z > 0);
  g.body([[f, 0.45], [f + 0.02, 1.1], [f - 0.35, 1.3], [f - 0.85, 2.05], [f - 1.7, 2.1], [f - 1.75, 0.45]], () => hw - 0.06, P); g.body([[f - 0.36, 1.32], [f - 0.32, 1.36], [f - 0.8, 2.0], [f - 0.88, 1.98]], () => hw - 0.18, { c: GLASS }); for (const k of [1, -1]) g.box(0.03, 0.5, 0.62, k * (hw - 0.05), 1.62, f - 1.2, { c: GLASS });
  const bo: Opt = o.paintBox ? P : { c: o.c ?? 0xf2f2ee }; g.box(w, h - 0.62, l - 1.8, 0, 0.62 + (h - 0.62) / 2, -0.88, bo);
  for (const k of [1, -1]) { g.quad(l * 0.5, l * 0.125, k * (hw + 0.012), h * 0.62, -0.88, { ry: (k * Math.PI) / 2, cell: o.cell, text: o.text ?? 0, em: EM.sign }); g.box(0.02, 0.1, l - 1.8, k * (hw + 0.005), 0.78, -0.88, { c: 0xffd23f }); }
  g.quad(w * 0.8, w * 0.2, 0, h * 0.66, -f - 0.005, { ry: Math.PI, cell: o.cell, text: o.text ?? 0, em: EM.sign }); g.box(0.03, h - 0.9, 0.03, 0, 0.62 + (h - 0.62) / 2, -f - 0.01, { c: 0x555a60 });
  driverIn(g, -w * 0.22, f - 0.33, 1.34, f - 0.82, 2.02, hw - 0.04, f - 1.2, 1); mirrors(g, hw - 0.06, 1.5, f - 0.6); g.box(w * 0.9, 0.2, 0.1, 0, 0.5, f + 0.02, { c: DARK }); lamps(g, hw - 0.3, f + 0.04, -f - 0.02, 0.85, 0.74);
}
function micro(g: Geo) {
  const f = 2.4; for (const z of [1.45, -1.4]) for (const k of [1, -1]) { g.wheel(0.34, 0.2, k * 0.84, z, z > 0); g.box(0.05, 0.32, 0.8, k * 0.9, 0.42, z, { c: 0x15161a }); }
  g.body([[-f, 0.42], [f - 0.05, 0.42], [f, 0.95], [f - 0.4, 1.2], [f - 0.95, 1.92], [-f + 0.25, 2.0], [-f, 1.7]], (y) => 0.92 - Math.max(0, y - 1.1) * 0.12, P);
  g.body([[f - 0.38, 1.2], [f - 0.36, 1.26], [f - 0.9, 1.88], [f - 0.96, 1.84]], () => 0.76, { c: GLASS }); windows(g, 0.875, 1.5, 0.48, -f + 0.3, f - 1.0, 4, 0.1); g.box(1.5, 0.5, 0.04, 0, 1.45, -f - 0.0, { c: GLASS });
  doors(g, 0.92, 0.85, 0.7, [f - 1.0, 0.2, -0.9]); for (const k of [1, -1]) g.box(0.02, 0.07, 4.3, k * 0.93, 0.98, 0, { c: CHROME });
  driverIn(g, -0.36, f - 0.36, 1.24, f - 0.92, 1.86, 0.89, 1.15, 0.95); for (let i = 0; i < 3; i++) person(g, 0.4, 0.85, 0.7 - i * 0.9, { shirt: [0xe0a05a, 0x7ab0a0, 0xc06a7a][i], part: PART.pax, s: 0.95 }); roofBags(g, 2.0, -1.8, 0.6, 0.55);
  mirrors(g, 0.88, 1.35, f - 0.75); g.box(1.7, 0.18, 0.1, 0, 0.5, f + 0.02, { c: DARK }); lamps(g, 0.66, f + 0.03, -f - 0.02, 0.84, 0.9);
}
function flashers(g: Geo, y: number, z: number, w = 0.55) { g.box(w * 2, 0.07, 0.3, 0, y, z, { c: DARK }); g.box(w * 0.9, 0.16, 0.26, w * 0.5, y + 0.1, z, { c: 0x2a55c8, em: EM.blue }); g.box(w * 0.9, 0.16, 0.26, -w * 0.5, y + 0.1, z, { c: 0xc8283a, em: EM.red }); }
const spikes = (g: Geo, y: number, z: number, c: number, n = 5, r = 0.4) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; g.cone(0.11, 0.34, Math.sin(a) * r, y + 0.17, z + Math.cos(a) * r, { c }, 5); g.blob(0.07, Math.sin(a) * r, y + 0.38, z + Math.cos(a) * r, { c: 0xef3340 }); } g.torus(r, 0.05, 0, y, z, { c, rx: Math.PI / 2 }); };

const B: Record<VType, (g: Geo) => void> = {
  auto, rickshaw, cng, leguna, micro,
  bus: (g) => bus(g, 9, 2.5, 3.05, { n: 6 }), coach: (g) => bus(g, 10.8, 2.55, 3.35, { n: 7, coach: true }), minibus: (g) => bus(g, 6.4, 2.15, 2.65, { n: 4 }),
  sedan: (g) => { car(g, { l: 4.3, w: 1.75, low: 0.3, belt: 0.92, roof: 1.42, cab: [0.95, 0.3, -0.85, -1.5] }); driverIn(g, -0.34, 0.95, 0.92, 0.3, 1.42, 0.735, 0.05, 0.86); },
  suv: (g) => { car(g, { l: 4.7, w: 1.95, low: 0.42, belt: 1.12, roof: 1.76, cab: [1.05, 0.5, -1.7, -2.1], r: 0.4, clad: 0x202226, tint: 0x0e1216 }); driverIn(g, -0.4, 1.05, 1.12, 0.5, 1.76, 0.81, 0.35, 1); for (const k of [1, -1]) g.box(0.05, 0.06, 2.2, k * 0.72, 1.86, -0.6, { c: CHROME }); g.box(0.03, 0.5, 0.03, 0.8, 1.45, 2.2, { c: CHROME, part: PART.flag }); g.box(0.02, 0.2, 0.34, 0.8, 1.6, 2.02, { c: 0x12833f, part: PART.flag }); g.blob(0.06, 0.82, 1.6, 2.02, { c: 0xef3340, part: PART.flag }); },
  moto: (g) => moto(g), delivery: (g) => moto(g, { box: true }), pickup, truck,
  van: (g) => boxVan(g, 5.6, 2.05, 2.65, { cell: CELL.shop, text: 1, paintBox: false }),
  tea: (g) => { boxVan(g, 4, 1.65, 2.15, { cell: CELL.misc + 12, c: 0xfff2d5 }); g.cyl(0.28, 0.34, 0, 2.38, -0.6, { c: 0xffffff }, 10, 1.15); g.torus(0.15, 0.04, 0.34, 2.38, -0.6, { c: 0xffffff }); g.cyl(0.29, 0.03, 0, 2.55, -0.6, { c: 0xa65324 }, 10); },
  ambulance: (g) => { boxVan(g, 5, 1.95, 2.3, { cell: CELL.misc + 2, c: 0xffffff }); flashers(g, 2.16, 1.25); for (const k of [1, -1]) { g.box(0.02, 0.16, 3.1, k * 0.99, 1.05, -0.88, { c: 0xe01f35 }); g.box(0.03, 0.5, 0.15, k * 0.99, 1.75, -2.05, { c: 0xe01f35 }); g.box(0.03, 0.15, 0.5, k * 0.99, 1.75, -2.05, { c: 0xe01f35 }); } g.quad(1.3, 0.3, 0, 1.12, 2.53, { cell: CELL.misc + 2, rx: -0.5 }); },
  news: (g) => {
    boxVan(g, 5, 1.95, 2.3, { cell: CELL.channel, text: 1, paintBox: true });
    // rotating roof camera with its operator
    const t: Opt = { joint: JOINT.turret, pivot: [0, 0, -0.6] };
    g.cyl(0.42, 0.08, 0, 2.36, -0.6, { ...t, c: DARK }, 10); g.cyl(0.05, 0.5, 0, 2.6, -0.45, { ...t, c: CHROME }); g.box(0.3, 0.3, 0.62, 0, 2.95, -0.4, { ...t, c: 0x2b2f38 }); g.cyl(0.13, 0.24, 0, 2.95, 0.02, { ...t, c: 0x111318, rx: Math.PI / 2 }, 10, 1.15); g.cyl(0.1, 0.03, 0, 2.95, 0.15, { ...t, c: 0x4b7bd0, rx: Math.PI / 2, em: EM.rec }, 10); g.blob(0.06, 0.1, 3.14, -0.3, { ...t, c: 0xff2030, em: EM.rec }); g.box(0.06, 0.22, 0.2, -0.17, 3.18, -0.4, { ...t, c: 0x14161b });
    g.box(0.44, 0.55, 0.26, 0, 2.68, -0.95, { ...t, c: 0x3b6a8c }); g.ball(0.15, 0, 3.14, -0.92, { ...t, c: SKIN }, 1.1); g.half(0.17, 0, 3.16, -0.93, { ...t, c: 0xef3340 }, 0.8); for (const k of [1, -1]) g.box(0.1, 0.1, 0.5, k * 0.24, 2.82, -0.72, { ...t, c: 0x3b6a8c, rx: -0.15 });
    g.box(0.04, 1.3, 0.04, 0.7, 2.95, -2.1, { c: CHROME }); g.half(0.42, -0.45, 2.36, -1.9, { c: 0xf2f2f2, rx: 0.9 }, 0.45); g.blob(0.08, 0.7, 3.62, -2.1, { c: 0xff2030, em: EM.rec });
  },
  fruit: (g) => {
    for (const k of [1, -1]) g.wheel(0.36, 0.07, k * 0.56, -0.2, false, 0x9a6a30); g.wheel(0.2, 0.06, 0, 0.8, true, 0x9a6a30); g.box(1.12, 0.1, 1.7, 0, 0.82, 0.05, { c: 0x9a6a30 }); for (const k of [1, -1]) g.box(0.05, 0.2, 1.7, k * 0.56, 0.92, 0.05, { c: 0xc58f4a });
    const F = [0xe8431f, 0xffb400, 0x7ab82a, 0xf5dd3a, 0xc0243a, 0xff8a1f]; for (let i = 0; i < 24; i++) g.blob(0.1, -0.42 + (i % 6) * 0.165, 0.95 + (i % 2) * 0.05, 0.75 - Math.floor(i / 6) * 0.38, { c: F[Math.floor(i / 6 + (i % 6) / 3) % 6] });
    g.box(0.04, 1.2, 0.04, 0, 1.45, 0, { c: CHROME }); g.cone(0.95, 0.36, 0, 2.1, 0, { ...P }, 8); for (const k of [1, -1]) g.box(0.05, 0.05, 0.5, k * 0.45, 0.95, -1.0, { c: 0x9a6a30 });
    person(g, 0, 0.85, -1.2, { shirt: 0xe6e0c8, arms: 0.3 }); for (const k of [1, -1]) g.box(0.15, 0.85, 0.16, k * 0.12, 0.44, -1.2, { c: 0x4a5a7a, joint: JOINT.pedal, pivot: [k * 0.12, 0.85, -1.2] });
  },
  boss0: (g) => { auto(g); for (const k of [1, -1]) { g.cyl(0.2, 1.5, k * 0.78, 0.95, -0.7, { c: 0xe8edf2, rx: Math.PI / 2 }, 10); g.cone(0.2, 0.5, k * 0.78, 0.95, 0.28, { c: 0xef3340, rx: Math.PI / 2 }, 10); g.cone(0.17, 0.6, k * 0.78, 0.95, -1.7, { c: 0xffa51f, rx: -Math.PI / 2, em: EM.tail }, 8); g.box(0.04, 0.5, 0.5, k * 1.0, 1.05, -1.25, { c: 0xef3340, rz: k * -0.5 }); } g.box(0.05, 0.75, 0.6, 0, 2.2, -1.2, { c: 0xef3340, rx: -0.3 }); g.quad(1.0, 0.25, 0, 1.98, 1.17, { cell: CELL.misc + 15, em: EM.sign }); },
  boss1: (g) => { bus(g, 9.2, 2.6, 3.1, { n: 6 }); for (const k of [1, -1]) { g.body([[1.2, 2.0], [-1.4, 2.0], [-2.2, 2.12], [-0.2, 2.12]], () => 0.9, { c: 0xf4f6fa }, k * 2.1); g.box(0.5, 0.06, 0.9, k * 3.0, 2.14, -1.2, { c: 0xef3340 }); g.cyl(0.24, 0.9, k * 1.8, 1.82, -0.2, { c: 0x8d949b, rx: Math.PI / 2 }, 9); } g.body([[-3.4, 3.1], [-4.5, 3.1], [-4.9, 4.3], [-4.3, 4.3]], () => 0.08, { c: 0xef3340 }); g.box(2.2, 0.08, 0.6, 0, 3.9, -4.5, { c: 0xf4f6fa }); },
  boss2: (g) => { car(g, { l: 5, w: 2, low: 0.4, belt: 1.15, roof: 1.8, cab: [1.15, 0.6, -1.8, -2.2], r: 0.44, clad: 0x7a6a30, tint: 0x030405 }); g.box(0.9, 0.06, 1.4, 0, 1.18, 1.6, { c: 0xd9b84a }); for (const k of [1, -1]) { g.box(0.06, 0.05, 2.6, k * 0.95, 0.62, 0, { c: 0xd9b84a }); g.box(0.12, 0.1, 0.3, k * 0.55, 0.42, -2.6, { c: 0xd9b84a }); g.box(0.1, 0.05, 3, k * 0.9, 0.3, 0, { c: 0x5a20ff, em: EM.lamp }); } g.box(1.5, 0.06, 0.35, 0, 1.95, -2.05, { c: 0x0c0d10 }); },
  boss3: (g) => { moto(g, { sport: true }); for (const k of [1, -1]) { g.cyl(0.07, 0.7, k * 0.2, 0.55, -0.85, { c: 0xd9b84a, rx: Math.PI / 2 + 0.25 }, 8); } },
  boss4: (g) => { leguna(g); g.box(0.9, 0.35, 0.9, 0, 1.25, 1.75, { c: 0x5a5f66 }); for (const k of [1, -1]) { g.cyl(0.07, 0.9, k * 0.3, 1.65, 1.65, { c: 0x7a4a2a }, 7); g.box(0.9, 0.12, 0.05, k * 0.4, 1.0, 2.16, { c: 0xffd23f, rz: k * 0.5 }); } g.box(0.05, 1.1, 0.05, 0.85, 1.2, -2.1, { c: 0x9a6a30, rz: 0.5 }); g.wheel(0.3, 0.16, 0.0, -2.35); },
  boss5: (g) => { car(g, { l: 4.6, w: 1.9, low: 0.32, belt: 0.98, roof: 1.5, cab: [1.0, 0.35, -0.9, -1.6], r: 0.36, clad: 0xd9b84a }); driverIn(g, -0.38, 1.0, 0.98, 0.35, 1.5, 0.8, 0.1, 0.88); spikes(g, 1.56, -0.25, 0xffd23f, 7, 0.45); g.quad(1.4, 0.35, 0, 0.85, 2.36, { cell: CELL.misc + 13, em: EM.sign }); g.body([[-1.7, 0.98], [-2.3, 0.95], [-3.4, 0.35], [-3.2, 0.3]], () => 0.8, { c: 0x8a1030 }); for (const k of [1, -1]) g.box(0.02, 0.14, 4.2, k * 0.96, 0.7, 0, { c: 0xffd23f }); },
  boss6: (g) => { micro(g); g.box(1.5, 0.4, 0.05, 0, 0.62, 2.46, { c: 0x0c0d10 }); g.box(1.5, 0.4, 0.05, 0, 0.7, -2.45, { c: 0x0c0d10 }); for (const k of [1, -1]) { g.box(0.04, 0.55, 3.2, k * 0.9, 1.5, -0.4, { c: 0x07080a }); g.box(0.03, 0.5, 0.5, k * 0.94, 0.8, -1.9, { c: 0x6a1a6a, rx: 0.78 }); } g.box(1.2, 0.18, 0.5, 0, 2.08, 0.6, { c: 0x111 }); g.cyl(0.02, 1.4, 0.7, 2.6, -1.8, { c: CHROME, rx: -0.3 }); },
  boss7: (g) => { car(g, { l: 4.5, w: 1.85, low: 0.3, belt: 0.95, roof: 1.46, cab: [1.0, 0.35, -0.9, -1.55], r: 0.36 }); driverIn(g, -0.36, 1.0, 0.95, 0.35, 1.46, 0.78, 0.1, 0.86); let n = 0; for (const [x, y, z, ry, rx] of [[0, 1.0, 1.55, 0, -1.4], [0.45, 1.0, 1.75, 0.4, -1.4], [-0.5, 1.0, 1.4, -0.3, -1.4], [0.3, 1.5, -0.2, 0.2, -1.57], [-0.35, 1.5, -0.5, -0.5, -1.57], [0.1, 1.0, -1.85, 0.4, -1.57], [-0.5, 1.0, -1.95, 0, -1.57], [0.94, 0.7, 0.6, 1.57, 0], [0.94, 0.62, -0.5, 1.57, 0], [0.94, 0.75, -1.2, 1.57, 0], [-0.94, 0.7, 0.3, -1.57, 0], [-0.94, 0.62, -0.8, -1.57, 0], [-0.94, 0.72, 1.2, -1.57, 0]] as const) { g.quad(0.62, 0.32, x, y + 0.02 + n * 0.002, z, { ry, rx, cell: CELL.misc + 14 }); n++; } g.quad(1.5, 0.375, 0, 1.72, -0.25, { cell: CELL.misc + 14, em: EM.sign }); g.quad(1.5, 0.375, 0, 1.72, -0.26, { ry: Math.PI, cell: CELL.misc + 14, em: EM.sign }); },
};
export function vehicleGeometry(t: VType): THREE.BufferGeometry {
  const g = new Geo(); B[t](g);
  // an important-looking flag and roof beacon, worn by motorcades and by people pretending to be one
  if (t === 'micro' || t === 'sedan') { const o = { part: PART.flag }, z = t === 'micro' ? 2 : 1.95, y = t === 'micro' ? 1.0 : 0.95, top = t === 'micro' ? 1.98 : 1.5; for (const k of [1, -1]) { g.cyl(0.013, 0.42, k * 0.8, y + 0.2, z, { c: 0xe8eef2, ...o }, 5); g.box(0.02, 0.16, 0.26, k * 0.8, y + 0.33, z - 0.14, { c: k > 0 ? 0x0f7a4a : 0xffd23f, ...o }); } g.box(0.34, 0.09, 0.14, 0, top, 0, { c: 0x2a62ff, em: EM.blue, ...o }); g.box(0.34, 0.09, 0.14, 0, top, -0.16, { c: 0xff2a3a, em: EM.red, ...o }); }
  return g.build();
}

/** Paint options per type (instance colour) */
export const PAINT: Partial<Record<VType, number[]>> = {
  auto: [0xd6343a, 0x1f86c4, 0x18a058, 0xf08a1c, 0xe8c020], rickshaw: [0xd43a4e, 0x2a7ab8, 0x1f9a5a, 0xf0a020, 0x9a3ab0],
  bus: [0xd84a2a, 0x2a7a4a, 0x2a62a8, 0xb82a3a, 0xe0a030, 0x7a4a9a], coach: [0xf2f2f2, 0x9ad0e8, 0xf0d060, 0xc83040, 0x3a8a6a], minibus: [0xe8d8b0, 0x4a9ab8, 0xd8703a, 0x6a9a4a], leguna: [0xd8433a, 0x2f8ab0, 0xe0a02a, 0x4a9a50],
  sedan: [0xf4f4f2, 0xb8bec4, 0x8a1f2a, 0x24446a, 0x1c1e22, 0xd8c8a0, 0x4a6a5a], suv: [0x15171b, 0xf0f0ee, 0x3a3f46, 0x5a1a22, 0x1f3550], micro: [0xf4f4f2, 0xc8ccd0, 0x9ab0c0, 0xd8c8a0], moto: [0xd6202e, 0x1a4aa8, 0x15171b, 0xe07a10, 0x1a8a4a], delivery: [0xd6176c, 0x15171b, 0xef7a1a],
  pickup: [0xe8e4d8, 0x3a6aa0, 0xc8402e, 0x4a7a4a], truck: [0xe8b02a, 0xc8362a, 0x2a6ab0, 0x2f8a4a], van: [0xf2f2ee, 0x2a62a8, 0xe0a030], ambulance: [0xffffff], news: [0xd4142a, 0x0b4fa8, 0xf0a500, 0x5a189a, 0x8a4a1c], tea: [0xa65324], fruit: [0xef3340, 0x2a7ab8, 0x1f9a5a, 0xf0a020],
  boss0: [0xff5a10], boss1: [0x1a5ac8], boss2: [0x08090b], boss3: [0x14c8a0], boss4: [0x8a5a3a], boss5: [0x5a0fa0], boss6: [0x1a1220], boss7: [0xb8b0a0],
};
export const CLOTHES = [0xd8dde2, 0x7a9ab8, 0xc85a4a, 0x5a8a5a, 0xe8c36a, 0x3a4a6a, 0xb88ab0, 0x8a6a4a];
export { RUBBER };
