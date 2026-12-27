import * as THREE from 'three';
import { WHITE_UV, cellUV } from './Atlas';

/** Emissive behaviours understood by the shared material. */
export const EM = { none: 0, head: 1, tail: 2, blinkL: 3, blinkR: 4, blue: 5, red: 6, window: 7, lamp: 8, sign: 9, rec: 10, cabin: 11, beam: 12 } as const;
/** Procedural joints evaluated in the vertex shader. */
export const JOINT = { none: 0, wheel: 1, steerWheel: 2, steer: 3, turret: 4, pedal: 5, limb: 6 } as const;

export interface Opt {
  c?: number; em?: number; paint?: 0 | 1 | 2; text?: 0 | 1 | 2; part?: number;
  joint?: number; pivot?: [number, number, number]; rx?: number; ry?: number; rz?: number; rnd?: number;
}
const m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), t = new THREE.Vector3(), nm = new THREE.Matrix3(), v = new THREE.Vector3(), col = new THREE.Color();
const cache = new Map<string, THREE.BufferGeometry>();
const prim = (k: string, f: () => THREE.BufferGeometry) => { let g = cache.get(k); if (!g) { g = f(); if (g.index) g = g.toNonIndexed(); g.computeVertexNormals(); cache.set(k, g); } return g; };

/** Collects low-poly primitives into one interleaved-by-attribute mesh. +Z is forward, +X is the vehicle's left. */
export class Geo {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private u: number[] = []; private d: number[] = []; private j: number[] = [];
  /** transform applied to everything added (used to place street furniture) */
  base: THREE.Matrix4 | null = null;
  get empty() { return this.p.length === 0; }
  get tris() { return this.p.length / 9; }

  place(x: number, y: number, z: number, h: number) { this.base = new THREE.Matrix4().makeRotationY(h).setPosition(x, y, z); return this; }

  add(g: THREE.BufferGeometry, x: number, y: number, z: number, o: Opt = {}, sx = 1, sy = 1, sz = 1) {
    e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0); q.setFromEuler(e);
    m.compose(t.set(x, y, z), q, one).scale(v.set(sx, sy, sz));
    if (this.base) m.premultiply(this.base);
    nm.getNormalMatrix(m);
    const P = g.getAttribute('position'), N = g.getAttribute('normal');
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P as THREE.BufferAttribute, i).applyMatrix4(m); this.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N as THREE.BufferAttribute, i).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
    }
    this.meta(P.count, o);
    return this;
  }
  private meta(n: number, o: Opt, uv?: number[]) {
    col.setHex(o.c ?? 0xffffff);
    const pv = o.pivot ?? [0, 0, 0];
    for (let i = 0; i < n; i++) {
      this.c.push(col.r, col.g, col.b);
      if (uv) this.u.push(uv[i * 2], uv[i * 2 + 1]); else this.u.push(WHITE_UV[0], WHITE_UV[1]);
      this.d.push((o.paint ?? 0) + (o.text ?? 0) * 4, o.em ?? 0, o.part ?? 0, o.rnd ?? 0);
      this.j.push(pv[0], pv[1], pv[2], o.joint ?? 0);
    }
  }
  box(w: number, h: number, l: number, x: number, y: number, z: number, o: Opt = {}) { return this.add(prim('box', () => new THREE.BoxGeometry(1, 1, 1)), x, y, z, o, w, h, l); }
  /** cylinder whose axis is Y by default */
  cyl(r: number, h: number, x: number, y: number, z: number, o: Opt = {}, seg = 8, top = 1) { return this.add(prim(`cyl${seg}/${top}`, () => new THREE.CylinderGeometry(top, 1, 1, seg)), x, y, z, o, r, h, r); }
  /** cylinder along X (axles, wheels) */
  axle(r: number, w: number, x: number, y: number, z: number, o: Opt = {}, seg = 10) { return this.cyl(r, w, x, y, z, { ...o, rz: Math.PI / 2 }, seg); }
  ball(r: number, x: number, y: number, z: number, o: Opt = {}, sy = 1, sz = 1) { return this.add(prim('ball', () => new THREE.IcosahedronGeometry(1, 1)), x, y, z, o, r, r * sy, r * sz); }
  blob(r: number, x: number, y: number, z: number, o: Opt = {}, sy = 1) { return this.add(prim('blob', () => new THREE.IcosahedronGeometry(1, 0)), x, y, z, o, r, r * sy, r); }
  cone(r: number, h: number, x: number, y: number, z: number, o: Opt = {}, seg = 8) { return this.add(prim(`cone${seg}`, () => new THREE.ConeGeometry(1, 1, seg)), x, y, z, o, r, h, r); }
  torus(r: number, tube: number, x: number, y: number, z: number, o: Opt = {}, arc = Math.PI * 2) { return this.add(prim(`tor${tube / r}/${arc}`, () => new THREE.TorusGeometry(1, tube / r, 5, 12, arc)), x, y, z, o, r, r, r); }
  half(r: number, x: number, y: number, z: number, o: Opt = {}, sy = 1, sz = 1) { return this.add(prim('half', () => new THREE.SphereGeometry(1, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2)), x, y, z, o, r, r * sy, r * sz); }

  /**
   * Extrude a side profile ([z,y] points, counter-clockwise when viewed from +X) across the X axis.
   * `wide(y)` gives the half-width at each height, which is what makes a body taper towards the roof.
   */
  body(profile: [number, number][], wide: (y: number) => number, o: Opt = {}, x = 0) {
    const tri: number[] = [], pts = profile.map(([z, y]) => new THREE.Vector2(z, y));
    const P = (i: number, s: number) => [x + wide(profile[i][1]) * s, profile[i][1], profile[i][0]];
    const area = THREE.ShapeUtils.area(pts), flip = area < 0;
    for (const f of THREE.ShapeUtils.triangulateShape(pts, [])) {
      const [a, b, c] = flip ? [f[0], f[2], f[1]] : f;
      tri.push(...P(c, 1), ...P(b, 1), ...P(a, 1), ...P(a, -1), ...P(b, -1), ...P(c, -1));
    }
    for (let i = 0; i < profile.length; i++) {
      const k = (i + 1) % profile.length, [a, b] = flip ? [k, i] : [i, k];
      tri.push(...P(a, 1), ...P(b, 1), ...P(b, -1), ...P(a, 1), ...P(b, -1), ...P(a, -1));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3)); g.computeVertexNormals();
    // make sure faces point outward whichever way the profile was wound
    const n = g.getAttribute('normal'), pp = g.getAttribute('position');
    if (n.getX(0) * Math.sign(pp.getX(0) - x || 1) < 0) { const a = pp.array as Float32Array; for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const s = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = s; } g.computeVertexNormals(); }
    return this.add(g, 0, 0, 0, o);
  }
  /** A flat rectangle. At ry = 0 it faces +Z. With `cell`, it shows that atlas cell. */
  quad(w: number, h: number, x: number, y: number, z: number, o: Opt & { cell?: number; cw?: number; ch?: number } = {}) {
    e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, 'YXZ'); q.setFromEuler(e); e.order = 'XYZ';
    m.compose(t.set(x, y, z), q, one);
    if (this.base) m.premultiply(this.base);
    const c = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], idx = [0, 1, 2, 0, 2, 3];
    v.set(0, 0, 1).transformDirection(m); const n = [v.x, v.y, v.z];
    for (const i of idx) { v.set(c[i][0], c[i][1], 0).applyMatrix4(m); this.p.push(v.x, v.y, v.z); this.n.push(...n); }
    let uv: number[] | undefined;
    if (o.cell !== undefined) { const [u0, v0, u1, v1] = cellUV(o.cell, o.cw, o.ch), k = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; uv = idx.flatMap((i) => k[i]); }
    this.meta(6, o, uv);
    return this;
  }
  /** Raw triangle list (x,y,z…) with one upward-ish normal per face. */
  tri(a: number[], o: Opt = {}) {
    for (let i = 0; i < a.length; i += 9) {
      const ux = a[i + 3] - a[i], uy = a[i + 4] - a[i + 1], uz = a[i + 5] - a[i + 2], wx = a[i + 6] - a[i], wy = a[i + 7] - a[i + 1], wz = a[i + 8] - a[i + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz) || 1;
      for (let k = 0; k < 9; k += 3) { this.p.push(a[i + k], a[i + k + 1], a[i + k + 2]); this.n.push(nx / l, ny / l, nz / l); }
    }
    this.meta(a.length / 3, o);
    return this;
  }
  wheel(r: number, w: number, x: number, z: number, front = false, hub = 0xb9bec4) {
    const o = { joint: front ? JOINT.steerWheel : JOINT.wheel, pivot: [x, r, z] as [number, number, number] };
    this.axle(r, w, x, r, z, { ...o, c: 0x1b1c20 }, 12);
    const s = Math.sign(x) || 1;
    for (const k of x === 0 ? [1, -1] : [s]) { this.axle(r * 0.6, 0.03, x + (w / 2) * k, r, z, { ...o, c: hub }, 8); this.box(0.035, r * 1.05, r * 0.2, x + (w / 2 + 0.01) * k, r, z, { ...o, c: 0x6d737b }); this.box(0.035, r * 0.2, r * 1.05, x + (w / 2 + 0.01) * k, r, z, { ...o, c: 0x6d737b }); }
    return this;
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), f = (a: number[], n: number) => new THREE.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('uv', f(this.u, 2)); g.setAttribute('aData', f(this.d, 4)); g.setAttribute('aJoint', f(this.j, 4));
    g.computeBoundingSphere();
    return g;
  }
}
