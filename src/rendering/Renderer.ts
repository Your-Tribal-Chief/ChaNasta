import * as THREE from 'three';
import { clamp, damp, lerp, lerpAngle } from '../core/math';
import type { World } from '../game/World';
import type { Vehicle } from '../game/types';
import type { Obstacle } from '../systems/EventSystem';
import { BikeModel } from './BikeModel';
import { CameraController } from './CameraController';
import { buildCity, type CityView } from './CityMesh';
import { U, cityMaterial } from './CityMaterial';
import { CELL } from './Atlas';
import { Effects } from './Effects';
import { Fleet } from './Fleet';
import { EM, Geo } from './Geo';
import { Lighting } from './Lighting';
import { OfficerModel, PLAIN, type Outfit } from './OfficerModel';
import { WITNESS } from '../survival/Witnesses';

export type Quality = 'auto' | 'low' | 'medium' | 'high';
export interface GfxSettings { quality: Quality; shadows: 'auto' | 'off' | 'low' | 'high'; particles: number; detail: number; shake: boolean; reduced: boolean }
export type Shot = 'play' | 'menu' | 'news' | 'face';

/** Owns the WebGL context and everything drawn with it. Purely a view: it never changes the simulation. */
export class Renderer {
  readonly gl: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new CameraController(); readonly fx = new Effects(); readonly light = new Lighting();
  private fleet = new Fleet(); private city: CityView | null = null; private cityKey = ''; private officer: OfficerModel; private bike: BikeModel; private outfit = PLAIN; private skin = 'classic';
  private lamps: THREE.InstancedMesh | null = null; private lampState: number[] = []; private obs = new Map<Obstacle, THREE.Mesh>(); private obsGeo = new Map<string, THREE.BufferGeometry>();
  private droneM: THREE.Mesh | null = null; private dozeT = 0; private trainT = 0; private time = 0; private w = 1; private h = 1; private maxDpr = 2; private dpr = 1; private stale = false; private slow = 0; private fast = 0; private lodAt = 80; private viewFar = 400; private detailFar = 120; tier: 'low' | 'medium' | 'high' = 'medium';
  lost = false; private gy = 0.03; private by = 0.03; private lastV = 0; private acc = 0; private v3 = new THREE.Vector3(); shotT = 0; fps = 60;
  onLost: (() => void) | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance' });
    this.gl.outputColorSpace = THREE.SRGBColorSpace; this.gl.toneMapping = THREE.ACESFilmicToneMapping; this.gl.toneMappingExposure = 0.92; this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.officer = new OfficerModel(); this.bike = new BikeModel('classic');
    this.scene.fog = this.light.fog; this.scene.add(this.light.group, this.fleet.group, this.fx.group, this.officer.root, this.bike.root);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.onLost?.(); });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; });
  }
  configure(s: GfxSettings) {
    const cores = navigator.hardwareConcurrency || 4, mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 4, touch = matchMedia('(pointer: coarse)').matches;
    this.tier = s.quality === 'auto' ? (touch ? (cores >= 8 && mem >= 6 ? 'medium' : 'low') : cores >= 6 ? 'high' : 'medium') : s.quality;
    const t = this.tier, sh = s.shadows === 'auto' ? { low: 0, medium: 1024, high: 2048 }[t] : { off: 0, low: 1024, high: 2048 }[s.shadows];
    this.maxDpr = { low: 1.15, medium: 1.5, high: 2 }[t]; this.dpr = Math.min(this.maxDpr, window.devicePixelRatio || 1); this.viewFar = { low: 170, medium: 260, high: 400 }[t]; this.detailFar = { low: 45, medium: 85, high: 150 }[t] * (0.5 + s.detail * 0.5); this.light.viewFar = this.viewFar;
    this.lodAt = { low: 45, medium: 75, high: 120 }[t] * (0.6 + s.detail * 0.6);
    if (this.gl.shadowMap.enabled !== sh > 0) { this.gl.shadowMap.enabled = sh > 0; this.scene.traverse((o) => { if (o instanceof THREE.Mesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => (m.needsUpdate = true)); }); }
    this.light.setShadow(sh); this.fleet.setBlobOpacity(sh ? 0.45 : 1); this.fx.scale = s.particles; this.fx.setRainDensity(0.3 + s.particles * 0.7); this.camera.shakeOn = s.shake; this.camera.reduced = s.reduced; this.resize(this.w, this.h);
  }
  setCosmetics(o: Outfit, skin: string) {
    if (JSON.stringify(o) !== JSON.stringify(this.outfit)) { this.officer.dispose(); this.officer = new OfficerModel(o); this.outfit = { ...o }; this.scene.add(this.officer.root); }
    if (skin !== this.skin) { this.bike.dispose(); this.bike = new BikeModel(skin); this.skin = skin; this.scene.add(this.bike.root); }
  }
  resize(w: number, h: number) { this.w = Math.max(1, w); this.h = Math.max(1, h); this.gl.setPixelRatio(this.dpr); this.gl.setSize(this.w, this.h, false); this.camera.cam.aspect = this.w / this.h; this.camera.cam.updateProjectionMatrix(); }

  /** Is this map already built? Then a restart needs no loading screen. */
  holds(map: string, festive: boolean) { return this.cityKey === `${map}/${festive ? 1 : 0}`; }
  /** Bind a world. City geometry is rebuilt only when the map or festival dressing changes. */
  attach(w: World) {
    const key = `${w.def.id}/${w.mode === 'eid' ? 1 : 0}`;
    if (key !== this.cityKey) {
      if (this.city) { this.scene.remove(this.city.group); this.city.dispose(); }
      if (this.lamps) { this.scene.remove(this.lamps); this.lamps.geometry.dispose(); (this.lamps.material as THREE.Material).dispose(); this.lamps.dispose(); }
      this.city = buildCity(w.net, w.city, w.def, w.mode === 'eid'); this.cityKey = key; this.scene.add(this.city.group); this.fx.setLamps(this.city.lampPos);
      const n = this.city.signalPos.length * 3; this.lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial(), Math.max(1, n)); this.lampState = [];
      const m = new THREE.Matrix4(); this.city.signalPos.forEach((s, i) => { for (let k = 0; k < 3; k++) { m.makeTranslation(s.x, s.y + 0.36 - k * 0.36, s.z); this.lamps!.setMatrixAt(i * 3 + k, m); this.lamps!.setColorAt(i * 3 + k, new THREE.Color(0x222222)); } }); this.lamps.computeBoundingSphere(); this.scene.add(this.lamps);
    }
    for (const m of this.obs.values()) this.scene.remove(m); this.obs.clear();
    this.fleet.warm(); this.camera.reset(w.officer.h); this.trainT = 0; this.shotT = 0; this.lastV = 0;
  }

  private signals(w: World) {
    if (!this.city || !this.lamps) return; let dirty = false; const c = new THREE.Color();
    this.city.signalPos.forEach((s, i) => {
      const dead = w.signals.failed && !w.signals.controlled(s.node), st = dead ? (Math.floor(this.time * 1.4) % 2 && w.power ? 4 : 3) : w.signals.state(s.node, s.app);
      if (this.lampState[i] === st) return; this.lampState[i] = st; dirty = true;
      const lit = [st === 2, st === 1 || st === 4, st === 0]; [0xff2a30, 0xffb400, 0x2aff70].forEach((h, k) => { c.setHex(lit[k] ? h : 0x1d1f22); if (lit[k]) c.multiplyScalar(1.5); this.lamps!.setColorAt(i * 3 + k, c); });
    });
    if (dirty) this.lamps.instanceColor!.needsUpdate = true;
  }
  private obstacles(w: World) {
    for (const [o, m] of this.obs) if (!w.obstacles.includes(o)) { this.scene.remove(m); this.obs.delete(o); }
    for (const o of w.obstacles) {
      let m = this.obs.get(o);
      if (!m) { m = new THREE.Mesh(this.obstacleGeo(o), cityMaterial()); m.castShadow = true; this.obs.set(o, m); this.scene.add(m); }
      const walk = o.k === 'cow' || o.k === 'goat'; m.position.set(o.x, walk ? 0.03 + Math.abs(Math.sin(this.time * 6 + o.v)) * 0.04 : 0.03, o.z); m.rotation.y = o.h; if (walk) m.rotation.z = Math.sin(this.time * 6 + o.v) * 0.04;
    }
  }
  private obstacleGeo(o: Obstacle) {
    const k = `${o.k}${o.k === 'stall' ? o.v % 3 : o.k === 'barrier' ? (o.v === 0 ? 'a' : 'b') : ''}`; let g = this.obsGeo.get(k);
    if (g) return g; const b = new Geo();
    if (o.k === 'cow' || o.k === 'goat') { const s = o.k === 'cow' ? 1 : 0.55, c = o.k === 'cow' ? 0xc9a077 : 0x4a3a30; b.box(0.62 * s, 0.7 * s, 1.6 * s, 0, 1.0 * s, 0, { c }); b.box(0.64 * s, 0.4 * s, 0.6 * s, 0, 1.05 * s, -0.3 * s, { c: 0xf4ecdc }); for (const x of [0.2, -0.2]) for (const z of [0.6, -0.6]) b.box(0.15 * s, 0.68 * s, 0.17 * s, x * s, 0.34 * s, z * s, { c }); b.box(0.34 * s, 0.36 * s, 0.55 * s, 0, 1.42 * s, 1.02 * s, { c, rx: 0.3 }); b.box(0.24 * s, 0.2 * s, 0.12 * s, 0, 1.3 * s, 1.32 * s, { c: 0xe8b8a0 }); for (const x of [1, -1]) { b.cone(0.05 * s, 0.32 * s, x * 0.16 * s, 1.74 * s, 0.9 * s, { c: 0xf4ecdc, rz: -x * 0.5 }, 5); b.box(0.2 * s, 0.09 * s, 0.05 * s, x * 0.26 * s, 1.52 * s, 0.9 * s, { c }); b.blob(0.035 * s, x * 0.18 * s, 1.5 * s, 1.18 * s, { c: 0x111111 }); } b.torus(0.24 * s, 0.05 * s, 0, 1.25 * s, 0.8 * s, { c: 0xef3340, rx: 0.4 }); b.box(0.05 * s, 0.6 * s, 0.05 * s, 0, 1.0 * s, -0.85 * s, { c, rx: -0.2 }); }
    else if (o.k === 'barrier') { b.box(2.6, 0.3, 0.12, 0, 0.95, 0, { c: 0xffffff }); for (let i = 0; i < 4; i++) b.box(0.32, 0.31, 0.13, -1.05 + i * 0.7, 0.95, 0, { c: 0xef3340 }); for (const x of [1, -1]) { b.box(0.1, 1, 0.5, x * 1.1, 0.5, 0, { c: 0xffd23f }); b.blob(0.12, x * 1.1, 1.2, 0, { c: 0xff8a1a, em: EM.lamp }); b.cone(0.22, 0.7, x * 1.5, 0.37, 0.5, { c: 0xff6a1a }, 8); } if (o.v === 0) b.quad(2, 0.5, 0, 1.5, -0.05, { ry: Math.PI, cell: CELL.misc + 9, em: EM.sign }); else { b.blob(0.7, 0.2, 0.2, 1, { c: 0x9a7a52 }, 0.6); b.box(0.3, 0.3, 1.4, -0.7, 0.2, 0.9, { c: 0x6a6e74 }); } }
    else { b.box(1.5, 0.8, 1.1, 0, 0.55, 0, { c: 0x9a6a30 }); b.quad(1.45, 0.36, 0, 0.6, 0.56, { cell: CELL.shop + (o.v * 5) % 32, em: EM.sign }); for (let i = 0; i < 12; i++) b.blob(0.12, -0.55 + (i % 4) * 0.36, 1.02, -0.3 + Math.floor(i / 4) * 0.3, { c: [0xef3340, 0xffd23f, 0x3a8ac0, 0x12b76a, 0xff8ab0][(i + o.v) % 5] }); for (const x of [0.7, -0.7]) b.box(0.06, 2, 0.06, x, 1.1, -0.45, { c: 0x6b4a30 }); b.cone(1.15, 0.5, 0, 2.3, 0, { c: [0xef3340, 0x12b76a, 0x2a6ab0][o.v % 3] }, 4); b.blob(0.12, 0, 1.85, 0.2, { c: 0xffe08a, em: EM.lamp }); }
    g = b.build(); this.obsGeo.set(k, g); return g;
  }

  frame(w: World, a: number, dt: number, shot: Shot, menuPos?: { x: number; z: number; h: number }) {
    if (this.lost || !this.city) return;
    if (this.stale) { this.stale = false; this.resize(this.w, this.h); } // resizing clears the canvas, so only ever do it right before drawing
    this.time += dt; this.shotT += dt; const o = w.officer, b = w.bike, cam = this.camera, portrait = this.h > this.w;
    const x = lerp(o.px, o.x, a), z = lerp(o.pz, o.z, a), h = lerpAngle(o.ph, o.h, a), bx = lerp(b.px, b.x, a), bz = lerp(b.pz, b.z, a), bh = lerpAngle(b.ph, b.h, a), lean = lerp(b.plean, b.lean, a);
    // --- camera first, so culling and billboards use this frame's view
    if (shot === 'menu' && menuPos) cam.menu(menuPos.x, menuPos.z, menuPos.h, this.time, portrait);
    else if (shot === 'news' && w.sv?.caughtBy) { const n = w.sv.caughtBy, d = Math.hypot(n.x - x, n.z - z) || 1, k = Math.max(n.kind === 'under' ? 3.6 : d - 0.75, 3) / d; cam.news(x + (n.x - x) * k, Math.max(1.5, n.y), z + (n.z - z) * k, x, z, this.shotT); }
    else if (shot === 'news') { const n = w.press.vans.find((v) => v.proof) ?? w.press.vans[0]; if (n) cam.news(n.v.x, 2.95, n.v.z, x, z, this.shotT); else cam.face(x, z, h, this.shotT, portrait); }
    else if (shot === 'face') cam.face(x, z, h, this.shotT, portrait);
    else cam.update(w, dt, x, z, h, o.sp > 0.6, portrait);
    cam.cam.updateMatrixWorld();
    const c = cam.cam.position;
    this.light.update(w.hour, w.rain, w.fog, shot === 'menu' && menuPos ? menuPos.x : x, shot === 'menu' && menuPos ? menuPos.z : z, c, this.time);
    const night = this.light.night; U.uNight.value = night; U.uTime.value = this.time; U.uPower.value += ((w.power ? 1 : 0) - U.uPower.value) * damp(9, dt);
    this.fleet.update(w, a, cam.cam, night, this.time, this.lodAt, shot === 'menu' ? 7.5 : shot === 'face' ? 3.4 : 0, shot === 'news' ? { x, z } : null);
    const far = this.viewFar, near = this.detailFar;
    for (const m of this.city.cells) m.mesh.visible = Math.hypot(m.x - c.x, m.z - c.z) - m.r < (m.small ? near : far);
    // --- hero models
    this.acc += ((b.v - this.lastV) / Math.max(dt, 0.001) - this.acc) * 0.15; this.lastV = b.v;
    this.gy += (w.groundY(x, z) - this.gy) * damp(16, dt); this.by += (w.groundY(bx, bz) - this.by) * damp(16, dt);
    const pose = this.bike.update(bx, this.by, bz, bh, lean, b.roll, b.steer, b.v, clamp(this.acc, -12, 12), b.brake, b.siren, night, this.time, b.crash);
    const riding = o.mode === 'bike';
    if (riding && b.crash > 0) this.officer.tumble(bx, bz, b.vh, clamp((1.9 - b.crash) / 1.2, 0, 1));
    else if (shot === 'menu' && menuPos) this.officer.update(w, dt, menuPos.x, menuPos.z, menuPos.h, null, w.groundY(menuPos.x, menuPos.z), true);
    else this.officer.update(w, dt, riding ? bx : x, riding ? bz : z, riding ? bh : h, riding ? pose : null, this.gy);
    this.fleet.extraShadow(bx, bz, bh, 1, 2.3); if (!riding) this.fleet.extraShadow(shot === 'menu' && menuPos ? menuPos.x : x, shot === 'menu' && menuPos ? menuPos.z : z, 0, 1, 1);
    // --- effects
    if (riding && b.skid > 0.5 && dt > 0) this.fx.dust(bx - Math.sin(bh) * 0.7, bz - Math.cos(bh) * 0.7, w.rain > 0.3 ? 0xcfe0ee : 0xd8cbb4);
    if (w.rain > 0.3 && dt > 0) { if (riding && b.v > 5 && Math.random() < 0.5) this.fx.splash(bx, bz); const v = w.traffic.list[Math.floor(Math.random() * w.traffic.list.length)]; if (v.on && v.sp > 4 && Math.hypot(v.x - c.x, v.z - c.z) < 40) this.fx.splash(v.x - Math.sin(v.h) * v.spec.l * 0.4, v.z - Math.cos(v.h) * v.spec.l * 0.4); if (Math.random() < 0.0015) this.light.flash = 1; }
    for (const v of w.traffic.list) if (v.on && (v.boss === 0 || (v.mode === 'flee' && v.sp > 7)) && Math.random() < 0.3 && Math.hypot(v.x - c.x, v.z - c.z) < 60) this.fx.dust(v.x - Math.sin(v.h) * v.spec.l * 0.6, v.z - Math.cos(v.h) * v.spec.l * 0.6, v.boss === 0 ? 0xff9a3a : 0x9a9488);
    const play = shot === 'play', t = play ? w.cases.target : null; const tx = t ? lerp(t.px, t.x, a) : 0, tz = t ? lerp(t.pz, t.z, a) : 0;
    this.fx.target(!!t && !w.cases.focus, tx, tz, t?.spec.l ?? 1, t?.spec.h ?? 1, !!w.chase.v && t === w.chase.v, this.time);
    this.fx.beginMarks();
    if (play) for (const v of w.traffic.list) if (v.on && v !== t && !v.done) { const d = Math.hypot(v.x - x, v.z - z); if (v.boss >= 0) this.fx.mark(lerp(v.px, v.x, a), v.spec.h + 1.4, lerp(v.pz, v.z, a), 0xff2a50, this.time, 2.4); else if (v.ev & v.off && d < 48) this.fx.mark(lerp(v.px, v.x, a), v.spec.h + 0.5, lerp(v.pz, v.z, a), 0xffb400, this.time); }
    if (w.sv) this.survival(w, a, dt, play, x, z, h, clamp(this.gy, 0, 1));
    if (play && w.missions.amb) this.fx.mark(w.missions.amb.x, 3.6, w.missions.amb.z, 0x40c8ff, this.time, 2.2);
    if (play && w.breakdown) this.fx.mark(w.breakdown.x, w.breakdown.spec.h + 0.7, w.breakdown.z, 0x12e07a, this.time, 1.6);
    this.fx.endMarks();
    if (w.sv) this.lenses(w, a, play); else for (let i = 0; i < 9; i++) { const n = play ? w.press.vans[i] : undefined; this.fx.setCone(i, !!n && n.rec, n?.v.x, n?.v.z, n ? lerpAngle(n.pyaw, n.yaw, a) : 0, w.press.range, n?.sees, n?.sees && w.cases.fakeWindow); }
    this.fx.update(dt, cam.cam, w.rain, this.time, night * U.uPower.value, this.city.steam);
    this.signals(w); this.obstacles(w);
    for (const g of this.city.gates) { const k = w.missions.gateOpen(g.road); g.arms[0].rotation.y = k * 1.5; g.arms[1].rotation.y = -k * 1.5; }
    if (this.city.train) { const { mesh, path } = this.city.train, p = [0, 0, 0]; this.trainT = (this.trainT + dt * 13) % (path.len + 420); const s = this.trainT - 60; mesh.visible = s > 30 && s < path.len - 36; if (mesh.visible) { path.at(s, p); mesh.position.set(p[0], 9.4, p[1]); mesh.rotation.y = p[2]; } }
    this.gl.render(this.scene, cam.cam);
  }

  /** Pointers, stars, sleep puffs and the drone: everything only the survival season needs. */
  private survival(w: World, a: number, dt: number, play: boolean, x: number, z: number, h: number, gy: number) {
    const s = w.sv!, r = s.crime.runner, t = this.time;
    if (play) {
      if (r) this.fx.mark(lerp(r.a.px, r.a.x, a), 2.35, lerp(r.a.pz, r.a.z, a), r.st === 'blend' ? 0xffb400 : 0xff2a50, t, 1.7);
      if (s.crime.bike) this.fx.mark(w.bike.x, 2.3, w.bike.z, s.crime.bike.st === 'ride' ? 0xff2a50 : 0xffb400, t, 1.8);
      if (s.chaos.brakeless) this.fx.mark(s.chaos.brakeless.x, s.chaos.brakeless.spec.h + 0.8, s.chaos.brakeless.z, 0xff7a1a, t, 2);
      if (s.vip.convoy?.cars[0]?.v.on) this.fx.mark(s.vip.convoy.cars[0].v.x, 2.9, s.vip.convoy.cars[0].v.z, 0xffd23f, t, 1.9);
      const p = s.prompt; if (p?.x !== undefined && p.id === 'teabill') this.fx.mark(p.x, 2.4, p.z!, 0xffd23f, t, 1.3);
    }
    for (const m of s.actors.list) if (m.pose === 'dizzy') for (let i = 0; i < 3; i++) { const u = t * 5 + i * 2.1; this.fx.mark(m.x + Math.sin(u) * 0.32, 2.02, m.z + Math.cos(u) * 0.32, 0xffd23f, t * 2, 0.5); }
    if (w.officer.act === 'sleep' && (this.dozeT -= dt) <= 0) { this.dozeT = 0.42; this.fx.doze(x + Math.cos(h) * 0.2, gy + 1.85, z - Math.sin(h) * 0.2); }
    const d = s.witnesses.list.find((n) => n.kind === 'drone');
    if (d) {
      if (!this.droneM) { const g = new Geo(); g.box(0.5, 0.16, 0.5, 0, 0, 0, { c: 0xe8eef2 }); g.box(1.3, 0.05, 0.08, 0, 0.06, 0, { c: 0x202226, ry: 0.785 }); g.box(1.3, 0.05, 0.08, 0, 0.06, 0, { c: 0x202226, ry: -0.785 }); for (const [i, k] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) g.cyl(0.32, 0.015, i * 0.46, 0.13, k * 0.46, { c: 0x9fb0c0 }, 10); g.ball(0.14, 0, -0.14, 0.1, { c: 0x141519 }); g.blob(0.05, 0, -0.16, 0.24, { c: 0xff2a3a, em: EM.lamp }); this.droneM = new THREE.Mesh(g.build(), cityMaterial()); this.droneM.castShadow = true; this.scene.add(this.droneM); }
      this.droneM.visible = true; this.droneM.scale.setScalar(1.5); this.droneM.position.set(d.x, d.y + Math.sin(t * 3) * 0.12, d.z); this.droneM.rotation.set(d.vz * 0.03, d.yaw, -d.vx * 0.03); this.fleet.extraShadow(d.x, d.z, 0, 1.6, 1.6);
    } else if (this.droneM) this.droneM.visible = false;
  }
  /** The visible reach of every active camera near the officer. White watches, orange sees you, red is collecting evidence. */
  private lenses(w: World, a: number, play: boolean) {
    const W = w.sv!.witnesses, act = !!w.sv!.risky; let i = 0;
    if (play) for (const n of [...W.list].filter((n) => n.kind !== 'under' && n.rec).sort((p, q) => W.dist(p) - W.dist(q)).slice(0, 9)) { const f = WITNESS[n.kind].fov / 2, van = n.v; this.fx.setCone(i, true, van ? lerp(van.px, van.x, a) : n.x, van ? lerp(van.pz, van.z, a) : n.z, n.yaw, W.range(n.kind), n.sees, n.sees && act, f > 1.02 ? 1.5 : Math.tan(f) / Math.tan(0.665), 0.07 + i * 0.004); i++; }
    for (; i < 9; i++) this.fx.setCone(i, false);
  }

  /** Lower or raise the internal resolution to hold the frame budget. */
  adapt(ms: number, budget: number) {
    this.fps += (1000 / Math.max(ms, 1) - this.fps) * 0.05;
    if (ms > budget * 1.35) { this.slow++; this.fast = 0; } else if (ms < budget * 1.08) { this.fast++; this.slow = Math.max(0, this.slow - 1); }
    if (this.slow > 40 && this.dpr > 0.62) { this.dpr = Math.max(0.6, this.dpr * 0.87); this.slow = 0; this.stale = true; }
    else if (this.fast > 420 && this.dpr < Math.min(this.maxDpr, window.devicePixelRatio || 1)) { this.dpr = Math.min(this.maxDpr, this.dpr * 1.1); this.fast = 0; this.stale = true; }
  }
  project(x: number, y: number, z: number): { x: number; y: number; ok: boolean } { const v = this.v3.set(x, y, z).project(this.camera.cam); return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h, ok: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 }; }
  pick(w: World, sx: number, sy: number): Vehicle | null {
    let best: Vehicle | null = null, bd = 60;
    for (const v of w.traffic.list) { if (!v.on || v.done || Math.hypot(v.x - w.officer.x, v.z - w.officer.z) > 36) continue; const p = this.project(v.x, v.spec.h * 0.5, v.z); if (!p.ok) continue; const d = Math.hypot(p.x - sx, p.y - sy); if (d < bd) { bd = d; best = v; } }
    return best;
  }
  /** Copy the frame that was just drawn (must be called right after frame()). */
  snapshot(w = 640): string { const c = document.createElement('canvas'), r = this.canvas.height / this.canvas.width; c.width = w; c.height = Math.round(w * Math.min(r, 0.75)); const g = c.getContext('2d')!, sh = this.canvas.width * (c.height / c.width); g.drawImage(this.canvas, 0, (this.canvas.height - sh) / 2, this.canvas.width, sh, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.82); }
  get info() { return { calls: this.gl.info.render.calls, tris: this.gl.info.render.triangles, geos: this.gl.info.memory.geometries, tex: this.gl.info.memory.textures, dpr: this.dpr, fps: this.fps, drawn: this.fleet.drawn }; }
}
