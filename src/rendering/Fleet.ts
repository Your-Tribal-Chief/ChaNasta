import * as THREE from 'three';
import { VTYPES, type VType } from '../data/vehicles';
import type { Ped, Vehicle } from '../game/types';
import type { World } from '../game/World';
import type { Actor } from '../survival/Actors';
import { clamp, lerp, lerpAngle, segHitsObb } from '../core/math';
import { CELL, cellShift } from './Atlas';
import { EM, Geo, JOINT } from './Geo';
import { fleetMaterial } from './CityMaterial';
import { CLOTHES, PAINT, vehicleGeometry } from './VehicleModels';

const CAP: Partial<Record<VType, number>> = { ambulance: 2, news: 5, tea: 12, fruit: 16 };
class Batch {
  readonly mesh: THREE.InstancedMesh;
  readonly color: THREE.InstancedBufferAttribute; readonly uv: THREE.InstancedBufferAttribute; readonly anim: THREE.InstancedBufferAttribute; readonly state: THREE.InstancedBufferAttribute; readonly misc: THREE.InstancedBufferAttribute;
  n = 0;
  constructor(geo: THREE.BufferGeometry, readonly cap: number) {
    const mk = (k: string, s: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * s), s); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, a); return a; };
    this.color = mk('iColor', 3); this.uv = mk('iUv', 4); this.anim = mk('iAnim', 4); this.state = mk('iState', 4); this.misc = mk('iMisc', 4);
    this.mesh = new THREE.InstancedMesh(geo, fleetMaterial(), cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.count = 0;
  }
  flush() {
    this.mesh.count = this.n; this.mesh.visible = this.n > 0;
    if (this.n) for (const a of [this.mesh.instanceMatrix, this.color, this.uv, this.anim, this.state, this.misc]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; }
    this.n = 0;
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.dispose(); }
}
const col = new THREE.Color(), cols = new Map<number, [number, number, number]>();
const lin = (h: number) => { let c = cols.get(h); if (!c) { col.setHex(h); cols.set(h, (c = [col.r, col.g, col.b])); } return c; };

/** Simplified far-away vehicle: a painted body, a dark window band and two axles. */
function lodGeometry() {
  const g = new Geo();
  g.box(1, 0.5, 1, 0, 0.42, 0, { paint: 1 }); g.box(0.86, 0.36, 0.62, 0, 0.8, -0.05, { c: 0x26343f }); g.box(0.82, 0.05, 0.56, 0, 1.0, -0.05, { paint: 1 });
  for (const z of [0.3, -0.3]) g.box(1.02, 0.24, 0.17, 0, 0.13, z, { c: 0x1b1c20 });
  for (const k of [1, -1]) { g.box(0.16, 0.1, 0.02, k * 0.36, 0.45, 0.51, { c: 0xfff6dc, em: EM.head }); g.box(0.16, 0.1, 0.02, k * 0.36, 0.45, -0.51, { c: 0x9c1420, em: EM.tail }); }
  return g.build();
}
/** Which arms and accessories an instance shows. Everything is in one mesh per body type, switched by bit. */
export const BODY = { swing: 1, high: 2, phone: 4, hands: 8, point: 16, selfie: 32, camera: 64, cap: 128, press: 256, bandana: 512, apron: 1024, officer: 2048, loot: 4096, mic: 8192 } as const;
function pedGeometry(kind: 0 | 1 | 2) {
  const g = new Geo(), s = kind === 2 ? 0.72 : 1, SK = [0x9a6442, 0x8a5636, 0xa87048][kind];
  const leg = (x: number, c: number, paint: 0 | 1 | 2) => { const o = { joint: JOINT.limb, pivot: [x, 0.86 * s, 0] as [number, number, number] }; g.box(0.15 * s, 0.8 * s, 0.17 * s, x, 0.46 * s, 0, { ...o, c, paint }); g.box(0.14 * s, 0.08 * s, 0.27 * s, x, 0.05 * s, 0.05 * s, { ...o, c: 0x2a1c14 }); };
  const arm = (x: number) => { const o = { joint: JOINT.limb, pivot: [x, 1.38 * s, 0] as [number, number, number], part: kind === 2 ? 0 : BODY.swing }; g.box(0.11 * s, 0.4 * s, 0.13 * s, x, 1.18 * s, 0, { ...o, paint: 1 }); g.box(0.09 * s, 0.24 * s, 0.1 * s, x, 0.88 * s, 0.02, { ...o, c: SK }); };
  if (kind === 1) { g.cyl(0.24, 0.98, 0, 0.6, 0, { paint: 2 }, 8, 0.62); g.box(0.4, 0.5, 0.25, 0, 1.26, 0, { paint: 1 }); g.box(0.16, 0.75, 0.05, 0.1, 1.15, 0.15, { paint: 2, rz: 0.35 }); g.box(0.36, 0.7, 0.05, 0.05, 1.05, -0.15, { paint: 2 }); g.ball(0.17, 0, 1.68, -0.04, { c: 0x17130f }); g.ball(0.09, 0, 1.6, -0.2, { c: 0x17130f }); leg(0.09, SK, 0); leg(-0.09, SK, 0); g.box(0.2, 0.26, 0.1, -0.34, 0.95, 0, { c: 0x7a1f2b, part: BODY.swing }); }
  else { g.box(0.42 * s, 0.6 * s, 0.25 * s, 0, 1.16 * s, 0, { paint: 1 }); leg(0.11 * s, 0xffffff, 2); leg(-0.11 * s, 0xffffff, 2); g.half(0.165 * s, 0, 1.69 * s, -0.01, { c: 0x17130f }); if (kind === 2) { g.box(0.32, 0.36, 0.17, 0, 0.88, -0.2, { c: 0xef3340 }); g.box(0.34, 0.1, 0.18, 0, 1.0, -0.2, { c: 0xffd23f }); } else { g.box(0.36, 0.22, 0.27, 0, 0.82, 0, { paint: 1 }); } }
  g.ball(0.15 * s, 0, 1.64 * s, 0.01, { c: SK }, 1.12); for (const k of [1, -1]) g.box(0.03, 0.03, 0.02, k * 0.055 * s, 1.67 * s, 0.15 * s, { c: 0x14110e });
  arm(0.27 * s); arm(-0.27 * s); if (kind === 2) return g.build();
  // fixed arm poses: shoulder to elbow to hand, given as directions
  const limb = (x: number, up: number, fwd: number, up2: number, fwd2: number, part: number, inn = 0): [number, number, number] => {
    const seg = (sx: number, sy: number, sz: number, u: number, f: number, l: number, o: object, w: number): [number, number, number] => { const m = Math.hypot(u, f) || 1; u /= m; f /= m; g.box(w, l + 0.05, w * 1.1, sx - Math.sign(x) * inn * l * 0.25, sy + u * l * 0.5, sz + f * l * 0.5, { part, rx: Math.atan2(-f, -u), ...o }); return [sx - Math.sign(x) * inn * l * 0.5, sy + u * l, sz + f * l]; };
    const e = seg(x, 1.38, 0, up, fwd, 0.32, { paint: 1 }, 0.11); return seg(e[0], e[1], e[2], up2, fwd2, 0.3, { c: SK }, 0.09);
  };
  const device = (p: [number, number, number], part: number) => { g.box(0.09, 0.18, 0.02, p[0], p[1] + 0.05, p[2] + 0.04, { c: 0x101418, part }); g.box(0.075, 0.15, 0.022, p[0], p[1] + 0.05, p[2] + 0.028, { c: 0x5fe0ff, part }); g.blob(0.016, p[0], p[1] + 0.11, p[2] + 0.055, { c: 0xff2a3a, em: EM.rec, part }); };
  limb(0.27, -1, 0.1, -1, 0.3, BODY.high); device(limb(-0.27, 1, 0.35, 1, 0.1, BODY.high), BODY.high); // a phone goes up: impossible to miss
  limb(0.24, -0.5, 1, 0.55, 1, BODY.phone, 1); device(limb(-0.24, -0.5, 1, 0.55, 1, BODY.phone, 1), BODY.phone);
  limb(0.27, 1, 0.05, 1, 0, BODY.hands); limb(-0.27, 1, 0.05, 1, 0, BODY.hands);
  limb(0.27, -1, 0.1, -1, 0.3, BODY.point); limb(-0.27, 0.1, 1, 0.1, 1, BODY.point);
  { const p = limb(-0.27, 0.25, 1, 0.35, 1, BODY.selfie); limb(0.27, -1, 0.1, -0.2, 1, BODY.selfie); g.box(0.025, 0.025, 0.62, p[0], p[1] + 0.14, p[2] + 0.26, { c: 0x202226, part: BODY.selfie, rx: -0.45 }); device([p[0], p[1] + 0.24, p[2] + 0.52], BODY.selfie); }
  { limb(-0.24, -0.4, 1, 1, 0.5, BODY.camera, 0.4); limb(0.24, -0.4, 1, 0.9, 0.6, BODY.camera, 1); const o = { part: BODY.camera }; g.box(0.17, 0.2, 0.46, -0.24, 1.66, 0.16, { c: 0x1b1e24, ...o }); g.cyl(0.075, 0.16, -0.24, 1.66, 0.46, { c: 0x2b3440, rx: Math.PI / 2, ...o }, 8); g.box(0.05, 0.08, 0.22, -0.24, 1.82, 0.12, { c: 0xef3340, ...o }); g.blob(0.022, -0.17, 1.74, 0.38, { c: 0xff2a3a, em: EM.rec, ...o }); }
  g.half(0.175, 0, 1.7, -0.01, { c: 0xef3340, part: BODY.cap }); g.box(0.24, 0.02, 0.16, 0, 1.71, 0.19, { c: 0xef3340, part: BODY.cap });
  g.box(0.46, 0.46, 0.29, 0, 1.22, 0, { c: 0x1a4aa8, part: BODY.press }); for (const z of [0.15, -0.15]) g.box(0.32, 0.1, 0.01, 0, 1.3, z, { c: 0xffffff, part: BODY.press });
  g.box(0.32, 0.1, 0.31, 0, 1.6, 0.01, { c: 0x16181d, part: BODY.bandana }); g.half(0.178, 0, 1.7, -0.01, { c: 0x16181d, part: BODY.bandana });
  g.box(0.36, 0.72, 0.03, 0, 0.98, 0.15, { c: 0xfff2d5, part: BODY.apron }); g.torus(0.16, 0.03, 0, 1.76, 0, { c: 0xef3340, rx: Math.PI / 2, part: BODY.apron });
  g.cyl(0.2, 0.09, 0, 1.79, -0.01, { c: 0x10213a, part: BODY.officer }, 10); g.cyl(0.24, 0.05, 0, 1.85, 0, { c: 0x10213a, part: BODY.officer }, 10); g.blob(0.035, 0, 1.82, 0.2, { c: 0xffd23f, part: BODY.officer }); for (const k of [1, -1]) g.box(0.13, 0.03, 0.15, k * 0.2, 1.48, 0, { c: 0xffd23f, part: BODY.officer });
  g.box(0.14, 0.24, 0.3, 0.33, 0.78, 0.1, { c: 0xd0356a, part: BODY.loot }); g.torus(0.09, 0.015, 0.33, 0.95, 0.1, { c: 0x7a1f3b, part: BODY.loot });
  g.cyl(0.02, 0.2, -0.27, 1.44, 0.66, { c: 0x202226, part: BODY.mic, rx: 0.9 }, 6); g.blob(0.05, -0.27, 1.52, 0.74, { c: 0xef3340, part: BODY.mic });
  return g.build();
}
function radial(inner: string, outer: string) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, inner); r.addColorStop(0.45, inner.replace(/[\d.]+\)$/, (m) => `${parseFloat(m) * 0.5})`)); r.addColorStop(1, outer); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1);

/** Draws every vehicle and pedestrian with one draw call per model. */
export class Fleet {
  readonly group = new THREE.Group();
  private batches = new Map<VType, Batch>();
  private lod = new Batch(lodGeometry(), 90);
  private peds = [0, 1, 2].map((k) => new Batch(pedGeometry(k as 0 | 1 | 2), k === 2 ? 40 : 90));
  private shadows: THREE.InstancedMesh; private beams: THREE.InstancedMesh;
  private sN = 0; private bN = 0;
  drawn = 0;
  constructor() {
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.shadows = new THREE.InstancedMesh(flat, new THREE.MeshBasicMaterial({ map: radial('rgba(0,0,0,0.62)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 190);
    this.beams = new THREE.InstancedMesh(flat, new THREE.MeshBasicMaterial({ map: radial('rgba(255,236,190,0.75)', 'rgba(255,236,190,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -3 }), 120);
    for (const m of [this.shadows, this.beams]) { m.frustumCulled = false; m.count = 0; m.renderOrder = 1; this.group.add(m); }
    this.group.add(this.lod.mesh, ...this.peds.map((p) => p.mesh));
  }
  private batch(t: VType) {
    let b = this.batches.get(t);
    if (!b) { b = new Batch(vehicleGeometry(t), t.startsWith('boss') ? 1 : CAP[t] ?? 34); this.batches.set(t, b); this.group.add(b.mesh); }
    return b;
  }
  /** Build every model up front so nothing hitches mid-duty. */
  warm() { for (const t of VTYPES) this.batch(t); }

  private put(b: Batch, m: THREE.Matrix4, c: number, c2: number, a: [number, number, number, number], s: [number, number, number, number], parts: number, uv: [number, number, number, number]) {
    if (b.n >= b.cap) return;
    const i = b.n++; b.mesh.setMatrixAt(i, m);
    const k = lin(c), k2 = lin(c2);
    b.color.setXYZ(i, k[0], k[1], k[2]); b.anim.setXYZW(i, ...a); b.state.setXYZW(i, ...s); b.misc.setXYZW(i, parts, k2[0], k2[1], k2[2]); b.uv.setXYZW(i, ...uv);
  }
  private blob(x: number, y: number, z: number, h: number, w: number, l: number) { if (this.sN >= 190) return; E.set(0, h, 0); M.compose(V.set(x, y, z), Q.setFromEuler(E), S.set(w, 1, l)); this.shadows.setMatrixAt(this.sN++, M); S.set(1, 1, 1); }
  beam(x: number, z: number, h: number, w: number, l: number, off: number) { if (this.bN >= 120) return; E.set(0, h, 0); M.compose(V.set(x + Math.sin(h) * off, 0.09, z + Math.cos(h) * off), Q.setFromEuler(E), S.set(w, 1, l)); this.beams.setMatrixAt(this.bN++, M); S.set(1, 1, 1); }

  update(w: World, a: number, cam: THREE.Camera, night: number, time: number, lodAt: number, clear = 0, subject: { x: number; z: number } | null = null) {
    cam.getWorldDirection(V); const fx = V.x, fz = V.z, fl = Math.hypot(fx, fz) || 1, cx = cam.position.x, cz = cam.position.z;
    this.sN = this.bN = 0; this.drawn = 0;
    const hidden = (x: number, z: number, r: number) => { const dx = x - cx, dz = z - cz; return (dx * fx + dz * fz) / fl < -r - 1; };
    for (const v of w.traffic.list) {
      if (!v.on) continue;
      const x = lerp(v.px, v.x, a), z = lerp(v.pz, v.z, a), h = lerpAngle(v.ph, v.h, a), y = lerp(v.py, v.y, a), d = Math.hypot(x - cx, z - cz);
      if (hidden(x, z, v.spec.l) || d > 300 || d < clear + v.spec.l * 0.5) continue;
      // the news photo keeps its subject in view even if something drove past after the recording
      if (subject) { const D = Math.hypot(subject.x - cx, subject.z - cz) || 1, t = clamp(((x - cx) * (subject.x - cx) + (z - cz) * (subject.z - cz)) / (D * D), 0, 1); if (v.spec.h > lerp(cam.position.y, 0.9, t) && segHitsObb(cx, cz, subject.x, subject.z, x, z, v.spec.l / 2, v.spec.w / 2, h)) continue; }
      this.drawn++; this.vehicle(w, v, x, y, z, h, d, night, time, lodAt);
    }
    for (const p of w.peds.list) this.ped(p, a, cx, cz, hidden);
    if (w.sv) for (const p of w.sv.actors.list) this.actor(p, a, cx, cz, hidden, time);
    for (const b of this.batches.values()) b.flush(); this.lod.flush(); for (const p of this.peds) p.flush();
    this.shadows.count = this.sN; this.shadows.instanceMatrix.needsUpdate = true; this.beams.count = this.bN; this.beams.instanceMatrix.needsUpdate = true; this.beams.visible = night > 0.15; (this.beams.material as THREE.MeshBasicMaterial).opacity = night * 0.5;
  }
  private vehicle(w: World, v: Vehicle, x: number, y: number, z: number, h: number, d: number, night: number, time: number, lodAt: number) {
    const L = v.spec.l, W = v.spec.w, paint = PAINT[v.type] ?? [0xffffff], c = v.role === 'vip' ? 0x0c0d10 : v.type === 'news' ? paint[v.name % 5] : paint[v.color % paint.length];
    const shake = v.sp < 0.5 && v.mode !== 'parked' ? Math.sin(time * 38 + v.i) * 0.0035 : Math.sin(v.roll * 1.7) * 0.004, bike = v.spec.bike;
    // exaggerated body language: squat, dive, lean and wobble
    const pitch = clamp(-v.acc * (bike ? 0.012 : 0.0085), -0.07, 0.07) + shake, roll = bike ? clamp(v.steer * v.sp * 0.14, -0.5, 0.5) : clamp(-v.steer * v.sp * 0.03, -0.09, 0.09) + (v.type === 'bus' || v.boss === 1 ? Math.sin(v.roll * 0.35) * 0.018 : 0);
    E.set(pitch, h, -roll); M.compose(V.set(x, y + (v.boss >= 0 ? 0.01 : 0), z), Q.setFromEuler(E), S);
    const head = Math.max(night, w.fog * 0.8, w.rain * 0.5), flash = v.role === 'ambulance' || v.role === 'vip' ? 1 : 0;
    if (d > lodAt && v.boss < 0 && v.role !== 'news') { M.scale(V.set(W, v.spec.h * 0.96, L)); this.put(this.lod, M, v.type === 'cng' ? 0x0c7a3e : v.type === 'truck' ? 0xb5803e : c, 0xffffff, [v.roll, 0, 0, 0], [head, v.brake ? 1 : 0, 0, 0], 0, [0, 0, 0, 0]); }
    else {
      const news = v.role === 'news' ? w.press.vans.find((n) => n.v === v) : undefined;
      const name = v.type === 'bus' || v.type === 'coach' || v.type === 'minibus' || v.boss === 1 ? cellShift(CELL.bus, CELL.bus + (v.name % 8)) : v.type === 'news' ? cellShift(CELL.channel, CELL.channel + (v.name % 5)) : v.type === 'van' ? cellShift(CELL.shop, CELL.shop + (v.name % 32)) : [0, 0] as [number, number];
      const pl = cellShift(CELL.plate, CELL.plate + v.plate);
      const turret = news ? lerpAngle(news.pyaw, news.yaw, 0.5) - h : 0;
      this.put(this.batch(v.type), M, c, CLOTHES[(v.color * 3 + v.i) % CLOTHES.length], [v.roll, v.steer, turret, 0], [head, v.brake ? 1 : 0, v.ind === 2 ? 2 : v.ind === 1 ? 1 : v.ind === -1 ? -1 : 0, news ? (news.rec ? 1 : 0) : flash], v.parts, [name[0], name[1], pl[0], pl[1]]);
    }
    this.blob(x, 0.06, z, h, W * 1.45, L * 1.18);
    if (night > 0.15 && d < 110 && v.type !== 'rickshaw' && v.type !== 'fruit') this.beam(x, z, h, W * 1.9, 11, L / 2 + 5);
  }
  private ped(p: Ped, a: number, cx: number, cz: number, hidden: (x: number, z: number, r: number) => boolean) {
    const x = lerp(p.px, p.x, a), z = lerp(p.pz, p.z, a);
    if (Math.hypot(x - cx, z - cz) > 130 || hidden(x, z, 1)) return;
    const moving = p.st !== 'wait', road = p.st === 'cross', y = road ? 0.03 : 0.16;
    E.set(0, lerpAngle(p.ph, p.h, a), 0); M.compose(V.set(x, y + (moving ? Math.abs(Math.sin(p.phase)) * 0.035 : 0), z), Q.setFromEuler(E), S);
    const kind = p.kid ? 2 : p.look % 3 === 1 ? 1 : 0, A = [0xe8e2cc, 0x7aa0b8, 0xc85a4a, 0x5a8a5a, 0xe8c36a, 0xb05a9a, 0x3a8ac0, 0xef9a4a], B = [0x3a4356, 0x5a4a3a, 0x2b5a7a, 0x8a3a5a, 0x4a6a4a, 0x7a5a9a];
    this.put(this.peds[kind], M, kind === 2 ? 0xffffff : A[p.look % 8], kind === 2 ? 0x24446a : B[(p.look >> 2) % 6], [0, 0, moving && !p.busy ? 0.6 : 0, p.phase], [0, 0, 0, p.cam === 2 ? 1 : 0], p.cam === 2 ? BODY.phone : p.cam === 1 ? BODY.high : BODY.swing, [0, 0, 0, 0]);
    this.blob(x, y + 0.02, z, 0, 0.75, 0.75);
  }
  /** Thieves, victims, camera people, crowds. Poses switch whole arms; legs keep their shader swing. */
  private actor(p: Actor, a: number, cx: number, cz: number, hidden: (x: number, z: number, r: number) => boolean, time: number) {
    const x = lerp(p.px, p.x, a), z = lerp(p.pz, p.z, a); if (Math.hypot(x - cx, z - cz) > 120 || hidden(x, z, 1)) return;
    const run = p.sp > 3, go = p.sp > 0.25 && p.pose !== 'ride', beat = Math.sin(time * 9 + p.id * 1.7) > 0; let arms: number = BODY.swing, y = p.y || 0.12, roll = 0, pitch = run ? 0.14 : 0, sw = go ? Math.min(1, 0.35 + p.sp * 0.14) : 0;
    switch (p.pose) {
      case 'raise': arms = BODY.high; break; case 'phone': arms = BODY.phone; break; case 'selfie': arms = BODY.selfie; break; case 'camera': arms = BODY.camera; break;
      case 'hands': arms = BODY.hands; break; case 'kneel': arms = BODY.hands; y -= 0.42; sw = 0; break; case 'point': arms = BODY.point; break; case 'wave': arms = beat ? BODY.hands : BODY.point; break;
      case 'fist': arms = beat ? BODY.hands : BODY.point; y += beat ? 0.05 : 0; break; case 'talk': arms = Math.sin(time * 2.3 + p.id) > 0.2 ? BODY.point : BODY.swing; break;
      case 'ride': arms = BODY.point; y = 0.42; pitch = 0.2; sw = 0; break; case 'dizzy': roll = Math.sin(time * 6 + p.id) * 0.28; pitch = Math.cos(time * 6 + p.id) * 0.14; break; case 'sit': y -= 0.4; sw = 0; break;
    }
    const c = p.cast; if (c === 'press' || c === 'invest') arms |= BODY.press; if (c === 'press' && arms & BODY.camera) arms = BODY.press | BODY.point | BODY.mic; if (c === 'fb' || c === 'short') arms |= BODY.cap; if (c === 'thief' || c === 'pocket' || c === 'rider' || c === 'extort') arms |= BODY.bandana; if (c === 'bag') arms |= BODY.bandana | BODY.loot; if (c === 'shop' || c === 'keeper' || c === 'food') arms |= BODY.apron; if (c === 'senior') arms |= BODY.officer;
    E.set(pitch, lerpAngle(p.ph, p.h, a), roll); M.compose(V.set(x, y + (go ? Math.abs(Math.sin(p.phase)) * (run ? 0.07 : 0.035) : 0), z), Q.setFromEuler(E), S);
    const A = [0xe8e2cc, 0x7aa0b8, 0xc85a4a, 0x5a8a5a, 0xe8c36a, 0xb05a9a, 0x3a8ac0, 0xef9a4a], B = [0x3a4356, 0x5a4a3a, 0x2b5a7a, 0x8a3a5a, 0x4a6a4a, 0x7a5a9a], lady = p.lady && !(arms & (BODY.bandana | BODY.officer));
    this.put(this.peds[lady ? 1 : 0], M, c === 'senior' ? 0x9db8cc : c === 'extort' ? 0x7a1f8a : A[p.look % 8], c === 'senior' ? 0x1c2c48 : B[(p.look >> 2) % 6], [0, 0, sw, p.phase], [0, 0, 0, p.pose === 'phone' || p.pose === 'selfie' || p.pose === 'camera' ? 1 : 0], arms, [0, 0, 0, 0]);
    this.blob(x, 0.16, z, 0, 0.8, 0.8);
  }
  extraShadow(x: number, z: number, h: number, w: number, l: number) { this.blob(x, 0.07, z, h, w, l); this.shadows.count = this.sN; }
  setBlobOpacity(o: number) { (this.shadows.material as THREE.MeshBasicMaterial).opacity = o; }
  dispose() { for (const b of [...this.batches.values(), this.lod, ...this.peds]) b.dispose(); for (const m of [this.shadows, this.beams]) { m.geometry.dispose(); const t = m.material as THREE.MeshBasicMaterial; t.map?.dispose(); t.dispose(); m.dispose(); } }
}
