import * as THREE from 'three';
import { clamp, damp, lerp, segHitsObb, wrap } from '../core/math';
import type { World } from '../game/World';

export type CamMode = 0 | 1 | 2;
/** Smooth third-person camera for walking, riding, paperwork, the menu and the breaking-news shot. */
export class CameraController {
  readonly cam = new THREE.PerspectiveCamera(58, 1, 0.3, 1200);
  yaw = 0; pitch = 0.2; mode: CamMode = 0;
  private pos = new THREE.Vector3(); private look = new THREE.Vector3(); private dragT = 0; private shakeA = 0; private lift = 0; private init = false; private bossT = 0; private pan = 0; private tilt = 0; private swing = 0; leftHanded = false;
  private p = { x: 0, z: 0 }; shakeOn = true; reduced = false;
  /** held: glance over the shoulder */
  back = false; private backK = 0; private homeT = 0; private deskOf = -1; private deskSide = 0.85;
  /** Swing round behind the officer and level the view. */
  recenter() { this.homeT = 0.6; this.dragT = 0; }
  drag(dx: number, dy: number) { this.yaw = wrap(this.yaw - dx * 0.0052); this.pitch = clamp(this.pitch + dy * 0.0035, -0.05, 0.95); this.dragT = 2.2; }
  shake(a: number) { if (this.shakeOn && !this.reduced) this.shakeA = Math.min(1, this.shakeA + a); }
  bossPeek() { if (!this.reduced) this.bossT = 1.3; }
  reset(yaw: number) { this.yaw = yaw; this.pitch = 0.2; this.init = false; this.shakeA = 0; this.bossT = 0; }

  update(w: World, dt: number, x: number, z: number, h: number, moving: boolean, portrait: boolean) {
    const c = this.cam, o = w.officer, bike = o.mode === 'bike', f = w.cases.focus;
    if (this.homeT > 0) { this.homeT -= dt; this.yaw += wrap(h - this.yaw) * damp(9, dt); this.pitch += (0.2 - this.pitch) * damp(9, dt); }
    this.backK += ((this.back ? 1 : 0) - this.backK) * damp(14, dt); const yaw = this.yaw + Math.PI * (this.backK < 0.01 ? 0 : this.backK > 0.99 ? 1 : this.backK);
    this.dragT -= dt; this.shakeA = Math.max(0, this.shakeA - dt * 2.2); this.bossT = Math.max(0, this.bossT - dt);
    if (bike) { if (this.dragT <= 0) this.yaw += wrap(h - this.yaw) * damp(4.2, dt); }
    else if (moving && this.dragT <= 0) this.yaw += wrap(h - this.yaw) * damp(Math.cos(h - this.yaw) < -0.5 ? 0.15 : 0.9, dt);
    let dist = bike ? 6.6 + Math.min(3.2, Math.abs(w.bike.v) * 0.14) : 6.3, height = 2.1, aimY = 1.45, fov = bike ? 60 + Math.min(16, Math.abs(w.bike.v) * 0.62) : 56, side = 0;
    if (this.mode === 1) { dist *= 0.62; height = 1.75; } else if (this.mode === 2) { dist *= 1.6; height = 9.5; }
    if (portrait) { fov += 12; dist *= 1.12; }
    // the panel covers part of the screen, so stand back far enough that the officer and the car both fit in the rest
    const desk = f && !bike && w.sv; if (f && !bike) { if (!desk) { dist = 5.4; height = 2.4; side = 1.1; fov -= 4; } else if (portrait) { dist = 9.6; height = 3.9; fov = 66; } else { dist = 7; height = 3; fov = 54; }
      // look across the pair at an angle: side by side they would not fit next to the panel, in line one would hide the other
      if (desk && this.dragT <= 0 && !moving) { const to = Math.atan2(f.x - x, f.z - z), key = f.i * 1e6 + f.gen; if (this.deskOf !== key) { this.deskOf = key; const near = wrap(this.yaw - to) < 0 ? -1 : 1, open = (k: number) => this.room(w, x, z, to + k, dist) + (Math.sign(k) === near ? 0.6 : 0); this.deskSide = (portrait ? [0.85, -0.85, 1.35, -1.35, 0.3, -0.3, 1.8, -1.8] : [0.5, -0.5, 0.9, -0.9, 1.35, -1.35]).reduce((b, k) => (open(k) > open(b) + (portrait ? 0.3 : 1) ? k : b), near * (portrait ? 0.85 : 0.5)); }
        const want = to + this.deskSide; this.yaw = wrap(this.yaw + wrap(want - this.yaw) * damp(3.2, dt)); } }
    const crowd = w.sv?.crowd.chasing, run = !bike && o.sp > 4.2; if (crowd) { dist += 1.5; height += 0.5; fov += 5; } if (run && !this.reduced) fov += 4;
    if (this.bossT > 0) fov += Math.sin((this.bossT / 1.3) * Math.PI) * 9;
    const cp = Math.cos(this.pitch * 0.8), px = x - Math.sin(yaw) * dist * cp + Math.cos(yaw) * side, pz = z - Math.cos(yaw) * dist * cp - Math.sin(yaw) * side;
    this.p.x = px; this.p.z = pz; w.net.confine(this.p, 2.1);
    // back against a wall: swing round to the open side while standing still, and look from higher up meanwhile
    const room = Math.hypot(this.p.x - x, this.p.z - z);
    if (!bike && !moving && !desk && this.dragT <= 0 && room < dist * 0.72) { const d = this.room(w, x, z, this.yaw + 0.5, dist) - this.room(w, x, z, this.yaw - 0.5, dist); if (Math.abs(d) > 0.05) this.swing = Math.sign(d); this.yaw = wrap(this.yaw + (this.swing || 1) * dt * 1.7); } else this.swing = 0;
    // rise above anything tall that would hide the officer
    let block = false; w.traffic.near(x, z, 16, (v) => { if (v.spec.h > 1.6 && segHitsObb(this.p.x, this.p.z, x, z, v.x, v.z, v.spec.l / 2, v.spec.w / 2, v.h)) block = true; });
    this.lift += ((block ? 2.6 : 0) - this.lift) * damp(3, dt);
    const py = height + this.pitch * dist * 0.75 + this.lift + Math.max(0, 4 - room) * 0.8;
    const k = this.init ? damp(bike ? 11 : 9, dt) : 1; this.init = true;
    this.pos.x += (this.p.x - this.pos.x) * k; this.pos.y += (py - this.pos.y) * k; this.pos.z += (this.p.z - this.pos.z) * k;
    const ahead = bike ? 3.5 : 0.8;
    this.look.set(x + Math.sin(yaw) * ahead, aimY, z + Math.cos(yaw) * ahead);
    if (f && !bike) this.look.set(lerp(x, f.x, desk ? 0.5 : 0.3), desk ? 1.2 : 1.35, lerp(z, f.z, desk ? 0.5 : 0.3));
    c.position.copy(this.pos);
    if (this.shakeA > 0) { const s = this.shakeA * this.shakeA * 0.35; c.position.x += (Math.random() - 0.5) * s; c.position.y += (Math.random() - 0.5) * s; c.position.z += (Math.random() - 0.5) * s; }
    c.lookAt(this.look); this.pan += ((f && !portrait ? (this.leftHanded ? 1 : -1) * (desk && !portrait ? 0.46 + Math.abs(this.deskSide) * 0.08 : 0.2) : 0) - this.pan) * damp(6, dt); c.rotateY(this.pan); this.tilt += ((f && portrait ? (desk ? -0.2 : -0.3) : 0) - this.tilt) * damp(6, dt); c.rotateX(this.tilt); c.rotation.z += bike ? w.bike.lean * -0.1 * (this.reduced ? 0 : 1) : 0;
    this.setFov(lerp(c.fov, fov, damp(5, dt)));
  }
  private room(w: World, x: number, z: number, yaw: number, d: number) { const q = { x: x - Math.sin(yaw) * d, z: z - Math.cos(yaw) * d }; w.net.confine(q, 2.1); return Math.hypot(q.x - x, q.z - z); }
  /** The journalist's own view of the offence, with a slow comedic zoom. */
  news(cx: number, cy: number, cz: number, x: number, z: number, t: number) { this.cam.position.set(cx, cy, cz); this.cam.lookAt(x, 1.25, z); const d = Math.hypot(cx - x, cz - z), end = clamp((Math.atan(1.7 / d) * 2 * 180) / Math.PI, 5, 50); this.setFov(this.reduced ? end * 1.3 : lerp(46, end, clamp(t / 1.5, 0, 1) ** 0.6)); this.init = false; }
  face(x: number, z: number, h: number, t: number, portrait: boolean) { const a = h + 0.5 - Math.min(0.5, t * 0.1), d = portrait ? 4.2 : 3.3; this.cam.position.set(x + Math.sin(a) * d, 1.65, z + Math.cos(a) * d); this.cam.lookAt(x, 1.3, z); this.setFov(44); this.init = false; }
  menu(x: number, z: number, h: number, t: number, portrait: boolean) {
    const a = h + 0.42 + Math.sin(t * 0.13) * 0.16, d = portrait ? 6.6 : 5.6, s = portrait ? 0 : -1.75;
    this.cam.position.set(x + Math.sin(a) * d, 1.75 + Math.sin(t * 0.2) * 0.12, z + Math.cos(a) * d);
    this.cam.lookAt(x + Math.cos(a) * s, portrait ? 0.9 : 1.4, z - Math.sin(a) * s); this.setFov(portrait ? 58 : 46); this.init = false;
  }
  private setFov(f: number) { if (Math.abs(this.cam.fov - f) > 0.01) { this.cam.fov = f; this.cam.updateProjectionMatrix(); } }
}
