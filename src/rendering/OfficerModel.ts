import * as THREE from 'three';
import { damp, wrap } from '../core/math';
import type { World } from '../game/World';
import { CELL } from './Atlas';
import { cityMaterial } from './CityMaterial';
import { Geo } from './Geo';

const SKIN = 0xa06a46, SHIRT = 0x9db8cc, PANTS = 0x1c2c48, VEST = 0xc6f02a, SILVER = 0xe8eef2, NAVY = 0x10213a, GOLD = 0xffd23f, BLACK = 0x141519;
export interface Outfit { cap: string; glasses: string; coat: string; cup: string; book: string }
export const PLAIN: Outfit = { cap: 'navy', glasses: 'none', coat: 'none', cup: 'white', book: 'yellow' };

type J = 'body' | 'torso' | 'head' | 'armL' | 'foreL' | 'armR' | 'foreR' | 'legL' | 'shinL' | 'legR' | 'shinR';
const JOINTS: J[] = ['body', 'torso', 'head', 'armL', 'foreL', 'armR', 'foreR', 'legL', 'shinL', 'legR', 'shinR'];
type Pose = Partial<Record<J, [number, number, number]>> & { y?: number; z?: number };

/**
 * The traffic mama: an articulated low-poly figure with a procedural skeleton.
 * Every joint is its own mesh; poses are targets that the joints ease towards.
 */
export class OfficerModel {
  readonly root = new THREE.Group();
  private j = {} as Record<J, THREE.Group>;
  private props = {} as Record<'ticket' | 'book' | 'pen' | 'cup' | 'snack' | 'doc' | 'whistle' | 'phone' | 'stamp' | 'cash' | 'baton', THREE.Mesh>;
  private brows: THREE.Mesh[] = []; private lids: THREE.Mesh[] = []; private mouth!: THREE.Mesh; private cheeks!: THREE.Mesh; private sweat!: THREE.Mesh;
  private y = 0; private phase = 0; private blink = 2; private t = 0; private meshes: THREE.Mesh[] = [];

  constructor(o: Outfit = PLAIN) {
    const grp = (n: J, p: THREE.Object3D, x: number, y: number, z: number) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.order = 'YXZ'; p.add(g); this.j[n] = g; return g; };
    const mesh = (p: THREE.Object3D, f: (g: Geo) => void) => { const g = new Geo(); f(g); const m = new THREE.Mesh(g.build(), cityMaterial()); m.castShadow = true; p.add(m); this.meshes.push(m); return m; };
    const coat = o.coat === 'rain', coatC = 0xf2c21a, sleeve = coat ? coatC : SHIRT;
    const body = grp('body', this.root, 0, 0.88, 0);
    mesh(body, (g) => { g.box(0.42, 0.22, 0.3, 0, 0, 0, { c: PANTS }); g.box(0.46, 0.08, 0.34, 0, 0.12, 0, { c: BLACK }); g.box(0.1, 0.08, 0.02, 0, 0.12, 0.175, { c: GOLD }); g.box(0.09, 0.2, 0.09, -0.25, 0.02, 0.02, { c: BLACK }); });
    const torso = grp('torso', body, 0, 0.14, 0);
    mesh(torso, (g) => {
      g.body([[-0.15, 0], [0.19, 0], [0.25, 0.16], [0.17, 0.46], [-0.14, 0.5]], (y) => 0.23 + Math.sin(Math.min(1, y * 2.2) * 3.1) * 0.03, { c: coat ? coatC : SHIRT }); // honest tea-and-snacks belly
      g.box(0.5, 0.12, 0.3, 0, 0.47, 0.0, { c: coat ? coatC : SHIRT });
      // reflective vest
      g.body([[-0.175, 0.03], [0.215, 0.03], [0.275, 0.17], [0.2, 0.47], [-0.165, 0.5]], (y) => 0.235 + Math.sin(Math.min(1, y * 2.2) * 3.1) * 0.03, { c: VEST });
      for (const y of [0.14, 0.27]) g.body([[-0.185, y], [0.275 - Math.abs(y - 0.17) * 0.2, y], [0.275 - Math.abs(y - 0.13) * 0.2, y + 0.045], [-0.185, y + 0.045]], () => 0.272, { c: SILVER });
      for (const k of [1, -1]) { g.box(0.05, 0.36, 0.03, k * 0.14, 0.34, 0.215, { c: SILVER, rx: -0.24 }); g.box(0.14, 0.03, 0.14, k * 0.25, 0.53, 0, { c: NAVY }); g.blob(0.025, k * 0.25, 0.555, 0.03, { c: GOLD }); }
      g.quad(0.4, 0.1, 0, 0.37, -0.182, { ry: Math.PI, cell: CELL.misc });
      g.box(0.08, 0.16, 0.05, 0.19, 0.32, 0.235, { c: BLACK }); g.box(0.015, 0.16, 0.015, 0.21, 0.46, 0.235, { c: BLACK }); g.blob(0.015, 0.17, 0.41, 0.25, { c: 0x40ff70 }); // walkie-talkie
      g.torus(0.13, 0.008, 0, 0.47, 0.12, { c: 0xef3340, rx: 1.1 }); g.box(0.12, 0.05, 0.02, -0.14, 0.4, 0.23, { c: 0xffffff });
    });
    const head = grp('head', torso, 0, 0.6, 0.02);
    mesh(head, (g) => {
      g.cyl(0.075, 0.12, 0, -0.03, 0, { c: SKIN }, 8); g.ball(0.185, 0, 0.17, 0, { c: SKIN }, 1.08, 0.98); g.box(0.24, 0.12, 0.2, 0, 0.07, 0.03, { c: SKIN });
      g.blob(0.045, 0, 0.155, 0.195, { c: 0x94603e }, 1.1); for (const k of [1, -1]) { g.blob(0.045, k * 0.185, 0.16, 0, { c: 0x94603e }, 1.3); g.ball(0.043, k * 0.072, 0.205, 0.152, { c: 0xffffff }, 1.15, 0.6); g.ball(0.021, k * 0.07, 0.205, 0.178, { c: 0x1a120c }, 1.1, 0.5); }
      // the moustache of authority
      for (const k of [1, -1]) { g.box(0.1, 0.038, 0.045, k * 0.045, 0.1, 0.195, { c: 0x17110d, rz: k * -0.28 }); g.box(0.045, 0.028, 0.035, k * 0.105, 0.1, 0.175, { c: 0x17110d, rz: k * 0.5 }); }
      g.half(0.19, 0, 0.2, -0.015, { c: 0x17130f }, 0.9);
      if (o.cap === 'helmet') { g.half(0.225, 0, 0.21, -0.01, { c: 0xffffff }, 1.05); g.box(0.3, 0.02, 0.12, 0, 0.23, 0.2, { c: NAVY }); g.box(0.02, 0.2, 0.38, 0, 0.36, 0, { c: 0x2a6ab0 }); }
      else if (o.cap === 'gamcha') { g.half(0.2, 0, 0.21, -0.015, { c: 0xef3340 }, 0.95); g.torus(0.195, 0.035, 0, 0.24, -0.01, { c: 0xffffff, rx: Math.PI / 2 }); g.box(0.12, 0.3, 0.03, -0.12, 0.1, -0.19, { c: 0xef3340, rx: 0.2 }); }
      else if (o.cap === 'topi') { g.cyl(0.185, 0.13, 0, 0.32, -0.01, { c: 0xffffff }, 12, 0.96); g.torus(0.185, 0.012, 0, 0.3, -0.01, { c: 0x12b76a, rx: Math.PI / 2 }); }
      else if (o.cap === 'crown') { g.cyl(0.19, 0.1, 0, 0.3, -0.01, { c: GOLD }, 12); for (let i = 0; i < 6; i++) g.cone(0.045, 0.13, Math.sin(i * 1.047) * 0.17, 0.4, Math.cos(i * 1.047) * 0.17, { c: GOLD }, 5); g.blob(0.03, 0, 0.31, 0.19, { c: 0xef3340 }); }
      else { const cc = o.cap === 'white' ? 0xf4f4f0 : NAVY; g.cyl(0.198, 0.09, 0, 0.28, -0.01, { c: cc }, 14); g.cyl(0.25, 0.07, 0, 0.355, -0.005, { c: cc }, 14, 1.04); g.cyl(0.201, 0.03, 0, 0.27, -0.01, { c: GOLD }, 14); g.body([[0.12, 0.23], [0.31, 0.2], [0.31, 0.215], [0.12, 0.25]], () => 0.15, { c: BLACK }); g.cyl(0.035, 0.03, 0, 0.345, 0.25, { c: GOLD, rx: Math.PI / 2 }, 8); g.box(0.02, 0.025, 0.01, 0, 0.345, 0.27, { c: 0xa65324 }); }
      if (o.glasses !== 'none') { const c = o.glasses === 'gold' ? 0x6a4a10 : o.glasses === 'pink' ? 0xd6176c : 0x101216; for (const k of [1, -1]) { g.box(0.105, 0.075, 0.03, k * 0.07, 0.205, 0.185, { c }); g.box(0.012, 0.02, 0.18, k * 0.17, 0.22, 0.09, { c: o.glasses === 'gold' ? GOLD : BLACK }); } g.box(0.05, 0.02, 0.02, 0, 0.22, 0.195, { c: o.glasses === 'gold' ? GOLD : BLACK }); }
    });
    for (const k of [1, -1]) { this.brows.push(mesh(head, (g) => g.box(0.085, 0.024, 0.03, 0, 0, 0, { c: 0x17110d }))); this.brows[this.brows.length - 1].position.set(k * 0.072, 0.268, 0.172); this.lids.push(mesh(head, (g) => g.box(0.092, 0.05, 0.03, 0, 0, 0, { c: 0x94603e }))); this.lids[this.lids.length - 1].position.set(k * 0.072, 0.235, 0.166); }
    this.mouth = mesh(head, (g) => g.box(0.085, 0.03, 0.02, 0, 0, 0, { c: 0x6a1f1f })); this.mouth.position.set(0, 0.055, 0.135);
    this.cheeks = mesh(head, (g) => { for (const k of [1, -1]) g.blob(0.045, k * 0.115, 0.11, 0.13, { c: 0xe0604a }); });
    this.sweat = mesh(head, (g) => { for (const [x, y] of [[0.22, 0.3], [-0.23, 0.24], [0.26, 0.16]]) g.blob(0.025, x, y, 0.1, { c: 0x8fd4ff }, 1.6); });
    for (const [k, s] of [['L', 1], ['R', -1]] as const) {
      const a = grp(`arm${k}` as J, torso, s * 0.29, 0.46, 0);
      mesh(a, (g) => { g.ball(0.085, 0, 0, 0, { c: sleeve }); g.cyl(0.072, 0.27, 0, -0.14, 0, { c: sleeve }, 7, 1.05); g.box(0.15, 0.03, 0.15, 0, -0.2, 0, { c: coat ? SILVER : 0x7f9cb2 }); });
      const f = grp(`fore${k}` as J, a, 0, -0.27, 0);
      mesh(f, (g) => { g.ball(0.062, 0, 0, 0, { c: coat ? coatC : SKIN }); g.cyl(0.056, 0.22, 0, -0.12, 0, { c: coat ? coatC : SKIN }, 7, 1.1); g.box(0.085, 0.1, 0.05, 0, -0.27, 0, { c: 0xffffff }); g.box(0.03, 0.06, 0.035, s * -0.05, -0.25, 0.02, { c: 0xffffff }); g.box(0.07, 0.03, 0.07, 0, -0.21, 0, { c: k === 'L' ? BLACK : 0xffffff }); });
      const l = grp(`leg${k}` as J, body, s * 0.115, -0.06, 0);
      mesh(l, (g) => { g.cyl(0.095, 0.42, 0, -0.21, 0, { c: PANTS }, 8, 1.12); });
      const sh = grp(`shin${k}` as J, l, 0, -0.41, 0);
      mesh(sh, (g) => { g.cyl(0.078, 0.36, 0, -0.17, 0, { c: PANTS }, 8, 1.15); g.box(0.13, 0.09, 0.27, 0, -0.37, 0.05, { c: BLACK }); g.box(0.12, 0.05, 0.1, 0, -0.31, 0.02, { c: BLACK }); });
    }
    const hand = (p: J, f: (g: Geo) => void, x = 0, y = -0.3, z = 0.04) => { const m = mesh(this.j[p], f); m.position.set(x, y, z); m.visible = false; return m; };
    const bookC = { yellow: 0xffd23f, red: 0xef3340, green: 0x12b76a, gold: 0xd9b84a }[o.book] ?? 0xffd23f, cupC = { white: 0xffffff, clay: 0xb5623e, glass: 0xd8eef0, gold: 0xffd23f }[o.cup] ?? 0xffffff;
    this.props.book = hand('foreL', (g) => { g.box(0.2, 0.03, 0.28, 0, 0, 0.06, { c: bookC }); g.box(0.18, 0.02, 0.26, 0, 0.022, 0.06, { c: 0xffffff }); for (let i = 0; i < 4; i++) g.box(0.13, 0.005, 0.012, 0, 0.034, -0.02 + i * 0.05, { c: 0x5a6a7a }); });
    this.props.pen = hand('foreR', (g) => g.cyl(0.011, 0.17, 0, -0.03, 0.03, { c: 0x1a4aa8, rx: 0.5 }, 5)); this.props.stamp = hand('foreR', (g) => { g.cyl(0.03, 0.1, 0, 0, 0, { c: 0x6b3a1c }, 7); g.box(0.1, 0.03, 0.08, 0, -0.06, 0, { c: 0xef3340 }); });
    this.props.ticket = hand('foreR', (g) => { g.box(0.13, 0.22, 0.008, 0, -0.08, 0.03, { c: 0xfff2d5 }); g.box(0.1, 0.02, 0.012, 0, -0.02, 0.03, { c: 0xef3340 }); }); this.props.doc = hand('foreR', (g) => { g.box(0.17, 0.23, 0.01, 0.04, -0.05, 0.04, { c: 0xdff2e4 }); g.box(0.06, 0.07, 0.014, 0, 0, 0.04, { c: 0x5a7a9a }); });
    this.props.cup = hand('foreR', (g) => { g.cyl(0.045, 0.08, 0, 0, 0.05, { c: cupC }, 9, 1.25); g.torus(0.025, 0.008, 0.07, 0, 0.05, { c: cupC }); g.cyl(0.05, 0.01, 0, 0.036, 0.05, { c: 0xa65324 }, 9); }); this.props.snack = hand('foreR', (g) => g.cone(0.07, 0.11, 0, 0, 0.05, { c: 0xd8943a }, 3)); this.props.whistle = hand('foreR', (g) => { g.cyl(0.03, 0.04, 0, -0.02, 0.05, { c: 0xe8eef2, rz: Math.PI / 2 }, 8); g.box(0.03, 0.025, 0.07, 0, -0.005, 0.09, { c: 0xe8eef2 }); });
    this.props.cash = hand('foreR', (g) => { for (let i = 0; i < 4; i++) g.box(0.17, 0.09, 0.006, 0.01 * i, -0.02 + i * 0.012, 0.03 + i * 0.012, { c: [0x12b76a, 0x3fae74, 0xd96f9a, 0x8ac46a][i], rz: i * 0.13 - 0.2 }); });
    this.props.baton = hand('foreR', (g) => { g.cyl(0.035, 0.62, 0, -0.02, 0.32, { c: 0xffd23f, rx: Math.PI / 2 }, 8, 1.5); for (const z of [0.2, 0.42]) g.cyl(0.05, 0.06, 0, -0.02, z, { c: 0xef3340, rx: Math.PI / 2 }, 8); g.ball(0.075, 0, -0.02, 0.64, { c: 0xef3340 }); }); // a foam bat, frankly
    this.props.phone = hand('foreL', (g) => { g.box(0.075, 0.16, 0.015, 0, 0, 0.03, { c: BLACK }); g.box(0.062, 0.13, 0.017, 0, 0, 0.032, { c: 0x5fe0ff }); });
  }

  private show(k: keyof OfficerModel['props'] | null, k2: keyof OfficerModel['props'] | null = null) { for (const p in this.props) this.props[p as 'pen'].visible = p === k || p === k2; }

  private face(brow: number, tilt: number, mouthW: number, mouthH: number, lid: number, red: number, sweat: boolean) {
    this.brows.forEach((b, i) => { b.position.y += (0.268 + brow - b.position.y) * 0.3; b.rotation.z = (i ? 1 : -1) * tilt; });
    this.lids.forEach((l) => { l.position.y = 0.255 - lid * 0.045; l.visible = lid > 0.15; l.scale.y = 0.5 + lid; });
    this.mouth.scale.set(mouthW, mouthH, 1); this.cheeks.visible = red > 0.4; this.sweat.visible = sweat;
  }

  update(w: World, dt: number, x: number, z: number, h: number, visibleBikeLean: { y: number; lean: number; pitch: number; steer: number } | null, gy = 0.03, menu = false) {
    const o = w.officer, J = this.j, act = o.act, k = o.actLen ? 1 - o.actT / o.actLen : 0;
    this.t += dt; this.blink -= dt; if (this.blink < -0.12) this.blink = 1.5 + Math.random() * 3;
    const t = this.t; let p: Pose = {}, rate = 13; this.root.visible = true;
    let brow = 0, tilt = 0.12, mw = 1, mh = 0.55, red = 0, sweat = false, lid = this.blink < 0 ? 1 : 0;
    this.show(null);
    const riding = !!visibleBikeLean;
    if (riding) {
      const s = visibleBikeLean.steer; p = { body: [0.12, 0, 0], torso: [0.2, 0, 0], head: [-0.22, -s * 0.35, 0], armL: [-1.12, 0, 0.12 - s * 0.1], foreL: [-0.32, 0, 0], armR: [-1.12, 0, -0.12 - s * 0.1], foreR: [-0.32, 0, 0], legL: [-1.25, 0.28, 0], shinL: [1.35, 0, 0], legR: [-1.25, -0.28, 0], shinR: [1.35, 0, 0] };
      if (act === 'signal' || act === 'wave') { p.armR = [-2.4, 0, -0.3]; p.foreR = [-0.1, 0, 0]; }
    } else {
      const sp = o.sp;
      if (sp > 0.3) {
        const run = sp > 3.6; this.phase += sp * dt * (run ? 1.9 : 2.5); const c = Math.sin(this.phase), A = run ? 0.95 : 0.55;
        p = { body: [run ? 0.16 : 0.04, 0, c * 0.03], torso: [0, c * 0.12, 0], head: [run ? -0.1 : 0, 0, 0], legL: [-c * A, 0, 0], shinL: [Math.max(0, Math.sin(this.phase + 1.2)) * A * 1.5, 0, 0], legR: [c * A, 0, 0], shinR: [Math.max(0, -Math.sin(this.phase + 1.2)) * A * 1.5, 0, 0], armL: [c * A * 0.9, 0, 0.12], foreL: [run ? -1.4 : -0.35, 0, 0], armR: [-c * A * 0.9, 0, -0.12], foreR: [run ? -1.4 : -0.35, 0, 0], y: Math.abs(Math.cos(this.phase)) * (run ? 0.07 : 0.03) }; rate = 18; if (run) { mh = 1.2; sweat = o.stamina < 35; }
      } else {
        const b = Math.sin(t * 1.9), look = Math.sin(t * 0.45) * 0.45 + Math.sin(t * 1.1) * 0.15;
        p = { torso: [b * 0.018, 0, 0], head: [0.02 + b * 0.01, look, 0], armL: [0.05, 0, 0.16 + b * 0.012], foreL: [-0.25, 0, 0], armR: [0.05, 0, -0.16 - b * 0.012], foreR: [-0.25, 0, 0], legL: [0, 0, 0.05], legR: [0, 0, -0.05], y: b * 0.004 };
        if (Math.sin(t * 0.21) > 0.6 && !menu) { p.armL = [0.45, 0, 0.7]; p.foreL = [-0.4, 0, -1.6]; p.armR = [0.45, 0, -0.7]; p.foreR = [-0.4, 0, 1.6]; } // hands on hips
      }
      if (menu) { const c = (Math.sin(t * 0.8) + 1) / 2; this.show('cup'); p.armR = [-0.75 - c * 0.7, 0, 0.15]; p.foreR = [-1.35 - c * 0.45, 0, 0.35]; p.head = [c > 0.8 ? -0.18 : 0.02, Math.sin(t * 0.4) * 0.35, 0]; mh = c > 0.8 ? 0.3 : 0.5; mw = 1.4; brow = 0.012; }
      const press = w.press.watching(), phone = !!w.cases.phone;
      switch (act) {
        case 'signal': if (k < 0.6) { p.armR = [-1.62, 0, -0.05]; p.foreR = [-0.02, 0, 0]; p.armL = [0.1, 0, 0.3]; } else { p.armR = [-1.5, 0.25, -0.12]; p.foreR = [-0.05, 0, 0]; p.armL = [-0.2, 0, 1.4]; } tilt = 0.45; brow = -0.012; mh = 1.6; rate = 20; break;
        case 'whistle': this.show('whistle'); p.armR = [-1.25, 0, 0.35]; p.foreR = [-1.95, 0, 0.3]; p.head = [-0.06, 0, 0]; p.armL = [-0.3, 0, 1.2]; p.foreL = [-0.6, 0, 0]; red = 1; tilt = 0.35; mw = 0.5; rate = 22; break;
        case 'check': this.show('doc'); p.armR = [-0.85, 0, 0.25]; p.foreR = [-1.15, 0, 0.2]; p.armL = [-0.8, 0, -0.25]; p.foreL = [-1.2, 0, -0.2]; p.head = [0.32, Math.sin(k * 9) * 0.16, 0]; tilt = 0.35; break;
        case 'write': { const st = k > 0.72; this.show('book', st ? 'stamp' : 'pen'); p.armL = [-0.72, 0, -0.18]; p.foreL = [-1.05, 0, -0.35]; const s = Math.sin(t * 34) * 0.07; p.armR = [-0.72 + (st ? (k < 0.86 ? -0.55 : 0.12) : s), 0, 0.25]; p.foreR = [-1.05 + (st ? 0 : Math.cos(t * 27) * 0.07), 0, 0.42]; p.head = [0.42, 0.05, 0]; tilt = 0.3; mw = 0.8; rate = st ? 30 : 16; if (w.cases.act?.k === 'fake') { p.head = [0.28, Math.sin(t * 7) * 0.55, 0]; sweat = true; tilt = -0.2; brow = 0.02; } break; }
        case 'handover': this.show('ticket'); p.armR = [-1.4, 0, 0.05]; p.foreR = [-0.25, 0, 0]; p.head = [0, 0.1, 0.1]; mw = 1.5; mh = 0.8; brow = 0.02; break;
        case 'mount': p.y = Math.sin(k * Math.PI) * 0.35; p.legR = [-0.4, 0, -1.2 * Math.sin(k * Math.PI)]; p.armL = [-1, 0, 0.2]; p.armR = [-1, 0, -0.2]; break;
        case 'dismount': p.y = Math.sin(k * Math.PI) * 0.22; p.legL = [0, 0, 0.9 * Math.sin(k * Math.PI)]; p.armL = [-0.5, 0, 0.6]; p.armR = [-0.5, 0, -0.6]; break;
        case 'drink': this.show('cup'); { const s = Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5); p.armR = [-1.35 * s, 0, 0.3]; p.foreR = [-1.95 * s, 0, 0.35]; p.head = [-0.35 * s, 0, 0]; } mh = 0.4; brow = 0.02; tilt = -0.1; break;
        case 'eat': this.show('snack'); p.armR = [-1.2, 0, 0.35]; p.foreR = [-2.05 + Math.sin(t * 16) * 0.12, 0, 0.35]; p.head = [Math.sin(t * 16) * 0.07, 0, 0]; mh = 0.8 + Math.sin(t * 16) * 0.8; brow = 0.018; break;
        case 'wave': p.armR = [-2.5, 0, -0.35 + Math.sin(t * 14) * 0.35]; p.foreR = [-0.4, 0, 0]; mw = 1.6; mh = 0.8; brow = 0.02; break;
        case 'celebrate': { const c = Math.abs(Math.sin(t * 7)); p.y = c * 0.22; p.armL = [-2.75, 0, 0.35]; p.armR = [-2.75, 0, -0.35]; p.foreL = [-0.3 - c * 0.4, 0, 0]; p.foreR = [-0.3 - c * 0.4, 0, 0]; p.legL = [-0.3 * c, 0, 0.12]; p.legR = [0.2 * c, 0, -0.12]; p.head = [-0.2, Math.sin(t * 3.5) * 0.3, 0]; p.torso = [0, Math.sin(t * 3.5) * 0.25, 0]; mw = 1.9; mh = 1.8; brow = 0.03; tilt = -0.12; break; }
        case 'shame': p.armL = [-1.7, 0, -0.35]; p.foreL = [-1.75, 0, -0.5]; p.armR = [-1.7, 0, 0.35]; p.foreR = [-1.75, 0, 0.5]; p.head = [0.42, Math.sin(t * 9) * 0.12, 0]; p.torso = [0.2, 0, 0]; red = 1; sweat = true; tilt = -0.55; brow = 0.03; mw = 0.7; mh = 1.6; break;
        case 'ask': p.armR = [-0.95, 0, 0.1]; p.foreR = [-0.75 + Math.sin(t * 16) * 0.16, 0, 0.1]; p.head = [0.05, 0, 0.2]; brow = 0.035; tilt = -0.15; mw = 1.5; mh = 0.5; break;
        case 'take': { this.show(k > 0.55 ? 'cash' : null); const s = Math.sin(t * 5.5); p.armR = [-0.8, 0, 0.05]; p.foreR = [k > 0.55 ? -1.55 : -0.5, 0, k > 0.55 ? 0.7 : 0.05]; p.armL = [0.2, 0, 0.25]; p.head = [0.04, s * 0.85, 0]; p.torso = [0.06, s * 0.12, 0]; brow = 0.02; tilt = -0.15; mw = 1.4; sweat = true; rate = 16; break; }
        case 'pocket': this.show(k < 0.5 ? 'cash' : null); p.armR = [k < 0.5 ? -0.6 : 0.15, 0, k < 0.5 ? 0.35 : -0.2]; p.foreR = [k < 0.5 ? -1.7 : -1.1, 0, 0.5]; p.head = [-0.08, Math.sin(k * 9) * 0.3, 0]; brow = 0.02; mw = 1.7; mh = 0.5; tilt = -0.1; break;
        case 'count': this.show('cash'); p.armR = [-0.75, 0, 0.3]; p.foreR = [-1.4 + Math.sin(t * 26) * 0.1, 0, 0.35]; p.armL = [-0.75, 0, -0.3]; p.foreL = [-1.4, 0, -0.35 + Math.sin(t * 26) * 0.14]; p.head = [0.35, 0, 0]; mw = 1.7; mh = 0.6; brow = 0.02; break;
        case 'lookaway': p.head = [-0.28, 1.05 + Math.sin(t * 2.2) * 0.12, 0]; p.armL = [0.35, 0, 0.1]; p.foreL = [-0.6, 0, -1.1]; p.armR = [0.35, 0, -0.1]; p.foreR = [-0.6, 0, 1.1]; p.torso = [-0.05, 0.25, 0]; p.y = Math.sin(t * 6) * 0.01; brow = 0.035; tilt = -0.1; mw = 0.45; mh = 0.9; break;
        case 'sleep': { const b = Math.sin(t * 2.7); p.head = [0.5 + b * 0.05, 0.12, 0.3]; p.torso = [0.12 + b * 0.025, 0, 0.05]; p.armL = [-0.4, 0, -0.45]; p.foreL = [-1.6, 0, -0.5]; p.armR = [-0.4, 0, 0.45]; p.foreR = [-1.6, 0, 0.5]; lid = 1; mh = 0.9 + b * 0.9; mw = 0.8; tilt = -0.2; rate = 7; break; }
        case 'wake': p.y = Math.sin(Math.min(1, k * 2.4) * Math.PI) * 0.18; p.head = [-0.2, Math.sin(k * 14) * 0.5, 0]; p.armL = [-0.5, 0, 0.9]; p.armR = [-2.3, 0, -0.1]; p.foreR = [-1.3, 0, 0.5]; brow = 0.045; tilt = -0.3; mh = 2; rate = 22; break;
        case 'baton': this.show('baton'); { const s = k < 0.4 ? k / 0.4 : 1 - (k - 0.4) / 0.6; p.armR = [k < 0.4 ? -2.7 * s : -2.7 + (1 - s) * 2.2, 0, -0.15]; p.foreR = [k < 0.4 ? -0.9 : -0.15, 0, 0]; p.torso = [k < 0.4 ? -0.15 : 0.28, 0, 0]; p.armL = [-0.5, 0, 0.7]; } red = 1; tilt = 0.5; mh = 1.8; mw = 1.3; rate = 30; break;
        case 'grab': p.armL = [-1.35, 0, -0.25]; p.armR = [-1.35, 0, 0.25]; p.foreL = [-0.35, 0, 0]; p.foreR = [-0.35, 0, 0]; p.torso = [0.3, 0, 0]; tilt = 0.45; mh = 1.7; rate = 24; break;
        case 'panic': case 'mobbed': { const s = Math.sin(t * 17); p.armL = [-2.6 + s * 0.2, 0, 0.5]; p.armR = [-2.6 - s * 0.2, 0, -0.5]; p.foreL = [-0.7, 0, 0]; p.foreR = [-0.7, 0, 0]; p.head = [-0.12, s * 0.35, 0]; p.y = Math.abs(s) * 0.09; p.legL = [s * 0.35, 0, 0.05]; p.legR = [-s * 0.35, 0, -0.05]; brow = 0.045; tilt = -0.45; mh = 2.1; mw = 1.2; sweat = true; rate = 22; break; }
        case 'suspended': p.head = [0.2 + Math.sin(t * 1.4) * 0.03, 0, 0.06]; p.torso = [0.22, 0, 0]; p.armL = [0.05, 0, 0.05]; p.armR = [0.05, 0, -0.05]; p.foreL = [-0.12, 0, 0]; p.foreR = [-0.12, 0, 0]; brow = 0.02; tilt = -0.55; mw = 0.9; mh = 0.35; rate = 5; break;
        case 'point': p.armR = [-1.5, 0, -0.1]; break;
        default:
          if (phone) { this.show('phone'); p.armL = [-1.15, 0, 0.35]; p.foreL = [-2.15, 0, -0.35]; p.head = [0.05, 0.1, -0.18]; brow = 0.03; tilt = -0.35; sweat = true; mh = 1.1; }
          else if (w.sv?.crowd.chasing && o.sp > 0.3) { p.head = [-0.1, Math.sin(t * 3) * 0.7, 0]; sweat = true; brow = 0.04; tilt = -0.35; mh = 1.8; }
          else if (press && o.sp < 0.3) { const T = w.sv?.witnesses.threat()?.n, v = w.press.nearest()?.van.v, n = T ?? v; if (n) p.head = [0, Math.max(-1.1, Math.min(1.1, wrap(Math.atan2(n.x - x, n.z - z) - h))), 0]; p.armR = [-2.5, 0, 0.55]; p.foreR = [-1.2, 0, 0.8]; brow = 0.035; tilt = -0.3; mh = 1.7; mw = 0.8; sweat = true; }
      }
      if (o.stumble > 0) { p.torso = [0.5, 0, Math.sin(t * 20) * 0.2]; p.armL = [-1.5, 0, 1]; p.armR = [-1.5, 0, -1]; mh = 2; }
    }
    const f = damp(rate, dt);
    for (const n of JOINTS) { const a = p[n] ?? [0, 0, 0], r = J[n].rotation; r.x += (a[0] - r.x) * f; r.y += (a[1] - r.y) * f; r.z += (a[2] - r.z) * f; }
    this.y += ((p.y ?? 0) - this.y) * f;
    this.face(brow, tilt, mw, mh, lid, red, sweat);
    if (visibleBikeLean) { J.body.position.y = 0; this.root.rotation.set(visibleBikeLean.pitch, h, visibleBikeLean.lean, 'YXZ'); this.root.position.set(x, visibleBikeLean.y, z); J.body.position.set(0, 0.94, -0.28); }
    else { J.body.position.set(0, 0.88 + this.y, 0); this.root.rotation.set(0, h, 0, 'YXZ'); this.root.position.set(x, gy + 0.025, z); }
  }
  /** Freeze-frame helper for the crash tumble. */
  tumble(x: number, z: number, h: number, k: number) { this.root.position.set(x + Math.sin(h) * k * 1.6, 0.25 + Math.sin(k * Math.PI) * 0.9, z + Math.cos(h) * k * 1.6); this.root.rotation.set(k * 5.6, h, 0.4, 'YXZ'); this.face(0.04, -0.4, 1, 2.2, 0, 0, true); }
  headWorld(v: THREE.Vector3) { return this.j.head.getWorldPosition(v); }
  dispose() { for (const m of this.meshes) m.geometry.dispose(); this.root.removeFromParent(); }
}
