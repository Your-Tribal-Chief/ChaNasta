import * as THREE from 'three';
import { CELL } from './Atlas';
import { cityMaterial } from './CityMaterial';
import { EM, Geo } from './Geo';

export const BIKE_SKINS: Record<string, { body: number; stripe: number }> = {
  classic: { body: 0xf4f6f8, stripe: 0x1f5fb0 }, night: { body: 0x14181f, stripe: 0xffd23f }, rickshaw: { body: 0xd43a4e, stripe: 0xffd23f }, tea: { body: 0xa65324, stripe: 0xfff2d5 }, gold: { body: 0xe0b83a, stripe: 0x10213a },
};
/** The police motorcycle, with separately moving wheels, fork, lamps and flashers. */
export class BikeModel {
  readonly root = new THREE.Group();
  private frame = new THREE.Group(); private fork = new THREE.Group(); private wf: THREE.Mesh; private wr: THREE.Mesh;
  private lamp: THREE.Mesh; private brake: THREE.Mesh; private flashL: THREE.Mesh; private flashR: THREE.Mesh;
  private mats: THREE.MeshBasicMaterial[] = []; private geos: THREE.BufferGeometry[] = [];
  private bob = 0;
  constructor(skin: string) {
    const { body, stripe } = BIKE_SKINS[skin] ?? BIKE_SKINS.classic, D = 0x23252b, C = 0xc9ced3;
    const mesh = (p: THREE.Object3D, f: (g: Geo) => void) => { const g = new Geo(); f(g); const b = g.build(); this.geos.push(b); const m = new THREE.Mesh(b, cityMaterial()); m.castShadow = true; p.add(m); return m; };
    const glow = (p: THREE.Object3D, w: number, h: number, l: number, x: number, y: number, z: number, c: number) => { const mat = new THREE.MeshBasicMaterial({ color: c, fog: true }); this.mats.push(mat); const b = new THREE.BoxGeometry(w, h, l); this.geos.push(b); const m = new THREE.Mesh(b, mat); m.position.set(x, y, z); p.add(m); return m; };
    this.root.add(this.frame); this.frame.rotation.order = 'YXZ';
    mesh(this.frame, (g) => {
      g.body([[-0.1, 0.72], [0.42, 0.76], [0.46, 0.94], [0.2, 1.06], [-0.12, 0.9]], (y) => 0.19 - Math.max(0, y - 0.88) * 0.4, { c: body }); g.box(0.4, 0.05, 0.3, 0, 0.9, 0.16, { c: stripe });
      g.box(0.3, 0.12, 0.74, 0, 0.86, -0.42, { c: 0x17181c }); g.body([[-1.08, 0.8], [-0.4, 0.66], [-0.35, 0.8], [-1.08, 0.94]], () => 0.13, { c: body }); g.box(0.27, 0.05, 0.4, 0, 0.86, -0.86, { c: stripe });
      g.box(0.3, 0.32, 0.46, 0, 0.5, 0.02, { c: 0x5a5f66 }); for (let i = 0; i < 4; i++) g.box(0.36, 0.02, 0.3, 0, 0.42 + i * 0.07, 0.02, { c: 0x8a9096 }); g.box(0.36, 0.14, 0.26, 0, 0.4, -0.02, { c: 0x3b3f45 });
      for (const k of [1, -1]) { g.cyl(0.05, 0.95, k * 0.21, 0.36, -0.52, { c: C, rx: Math.PI / 2 - 0.08 }, 8); g.box(0.24, 0.4, 0.56, k * 0.34, 0.62, -0.82, { c: body }); g.box(0.25, 0.08, 0.57, k * 0.34, 0.66, -0.82, { c: stripe }); g.quad(0.46, 0.13, k * 0.467, 0.66, -0.82, { ry: (k * Math.PI) / 2, cell: CELL.misc + 17, em: EM.sign }); g.box(0.16, 0.03, 0.08, k * 0.24, 0.36, 0.1, { c: D }); g.box(0.05, 0.5, 0.05, k * 0.09, 0.52, -0.62, { c: C, rx: 0.3 }); }
      g.box(0.05, 0.9, 0.05, 0.24, 1.28, -1.0, { c: C }); g.quad(0.34, 0.13, 0, 0.62, -1.11, { ry: Math.PI, cell: CELL.misc + 17 });
      g.box(0.5, 0.05, 0.24, 0, 1.05, -0.96, { c: D });
    });
    this.fork.position.set(0, 0, 0.62); this.frame.add(this.fork);
    mesh(this.fork, (g) => {
      for (const k of [1, -1]) { g.box(0.05, 0.8, 0.05, k * 0.11, 0.66, 0, { c: C, rx: -0.42 }); g.box(0.16, 0.06, 0.07, k * 0.33, 1.1, -0.26, { c: 0x0e0f12 }); g.box(0.02, 0.22, 0.02, k * 0.27, 1.22, -0.22, { c: D }); g.box(0.13, 0.09, 0.02, k * 0.31, 1.34, -0.22, { c: D }); }
      g.box(0.18, 0.05, 0.56, 0, 0.68, 0.12, { c: body }); g.box(0.72, 0.045, 0.045, 0, 1.1, -0.24, { c: D }); g.body([[-0.12, 0.82], [0.12, 0.84], [0.1, 1.12], [-0.1, 1.42], [-0.14, 1.4]], (y) => 0.2 - Math.max(0, y - 1.1) * 0.12, { c: body }); g.box(0.34, 0.3, 0.02, 0, 1.36, -0.07, { c: 0x9fc4d4, rx: -0.4 }); g.quad(0.3, 0.08, 0, 1.06, 0.125, { cell: CELL.misc + 17 });
    });
    const wheel = (p: THREE.Object3D, w: number) => mesh(p, (g) => { g.axle(0.32, w, 0, 0, 0, { c: 0x1b1c20 }, 16); g.axle(0.23, w + 0.02, 0, 0, 0, { c: 0x9aa1a8 }, 12); g.axle(0.2, w + 0.03, 0, 0, 0, { c: 0x2a2d33 }, 12); for (let i = 0; i < 3; i++) g.box(w + 0.04, 0.42, 0.045, 0, 0, 0, { c: C, rx: (i * Math.PI) / 3 }); });
    this.wf = wheel(this.fork, 0.12); this.wf.position.set(0, 0.32, 0.17); this.wr = wheel(this.frame, 0.15); this.wr.position.set(0, 0.32, -0.68);
    this.lamp = glow(this.fork, 0.22, 0.17, 0.06, 0, 0.95, 0.13, 0xfff2cf); this.brake = glow(this.frame, 0.2, 0.08, 0.04, 0, 0.86, -1.1, 0x7a1018); this.flashL = glow(this.frame, 0.2, 0.12, 0.16, 0.13, 1.14, -0.96, 0x1a3aa0); this.flashR = glow(this.frame, 0.2, 0.12, 0.16, -0.13, 1.14, -0.96, 0x9a1524);
  }
  update(x: number, gy: number, z: number, h: number, lean: number, roll: number, steer: number, v: number, acc: number, braking: boolean, siren: boolean, night: number, time: number, crash: number) {
    this.bob += ((v > 1 ? Math.sin(roll * 2.3) * 0.012 + Math.sin(roll * 0.9) * 0.01 : 0) - this.bob) * 0.4;
    const pitch = Math.max(-0.09, Math.min(0.09, -acc * 0.006 + (braking ? 0.05 : 0)));
    this.root.position.set(x, gy + this.bob, z); this.frame.rotation.set(pitch, h, lean, 'YXZ');
    if (crash > 0) { const k = Math.min(1, (1.9 - crash) * 3); this.frame.rotation.set(0, h + k * 1.4, -1.35 * k, 'YXZ'); this.root.position.y = gy + 0.15 * k; }
    this.fork.rotation.y = -steer * 0.42; this.wf.rotation.x = this.wr.rotation.x = roll / 0.32;
    const on = Math.floor(time * 7) % 2 === 0;
    this.mats[0].color.setHex(night > 0.2 ? 0xffffff : 0xe8dfc0); this.mats[1].color.setHex(braking ? 0xff2030 : night > 0.2 ? 0xa01420 : 0x7a1018); this.mats[2].color.setHex(siren && on ? 0x4a8cff : 0x1a3aa0); this.mats[3].color.setHex(siren && !on ? 0xff3a48 : 0x9a1524);
    void this.lamp; void this.brake; void this.flashL; void this.flashR;
    return { y: gy + this.bob, lean, pitch, steer };
  }
  dispose() { for (const g of this.geos) g.dispose(); for (const m of this.mats) m.dispose(); this.root.removeFromParent(); }
}
