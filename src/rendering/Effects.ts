import * as THREE from 'three';

interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; g: number; life: number; max: number; s: number; grow: number; spin: number; r: number; c: THREE.Color; flat: boolean }
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), QS = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);

/** Pooled particles, rain and ground markers. */
export class Effects {
  readonly group = new THREE.Group();
  private soft: THREE.InstancedMesh; private hard: THREE.InstancedMesh; private A: P[] = []; private B: P[] = [];
  private rain: THREE.LineSegments; private rainU = { t: { value: 0 }, c: { value: new THREE.Vector3() }, o: { value: 0 } };
  private ring: THREE.Mesh; private arrow: THREE.Mesh; private marks: THREE.InstancedMesh; private cones: THREE.Mesh[] = []; private halo: THREE.InstancedMesh | null = null;
  scale = 1; private steamT = 0;
  constructor() {
    const quad = new THREE.PlaneGeometry(1, 1), c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d')!, r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32);
    this.soft = new THREE.InstancedMesh(quad, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.55 }), 150);
    this.hard = new THREE.InstancedMesh(quad.clone(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 200);
    for (const m of [this.soft, this.hard]) { m.frustumCulled = false; m.count = 0; m.setColorAt(0, new THREE.Color()); this.group.add(m); }
    const n = 700, pos = new Float32Array(n * 6), end = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const x = Math.random() * 40, y = Math.random() * 18, z = Math.random() * 40; pos.set([x, y, z, x, y, z], i * 6); end[i * 2 + 1] = 1; }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); rg.setAttribute('e', new THREE.BufferAttribute(end, 1));
    this.rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.rainU, vertexShader: 'attribute float e; uniform float t; uniform vec3 c; varying float a; void main(){ vec3 p = position; p.y = mod(p.y - t * 17.0, 18.0); p.x = mod(p.x - c.x + 20.0, 40.0) - 20.0 + c.x; p.z = mod(p.z - c.z + 20.0, 40.0) - 20.0 + c.z; p.y += e * 0.75; p.x += e * 0.1; a = 1.0 - e * 0.7; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }', fragmentShader: 'uniform float o; varying float a; void main(){ gl_FragColor = vec4(0.78, 0.86, 0.95, a * o * 0.5); }' }));
    this.rain.frustumCulled = false; this.rain.visible = false; this.group.add(this.rain);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.7, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
    this.marks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.2), new THREE.MeshBasicMaterial(), 40); this.marks.frustumCulled = false; this.marks.count = 0; this.marks.setColorAt(0, new THREE.Color());
    this.group.add(this.ring, this.arrow, this.marks);
    const fan = new THREE.CircleGeometry(1, 20, Math.PI / 2 - 0.66, 1.33).rotateX(-Math.PI / 2).rotateY(Math.PI);
    for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(fan, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.14, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5 })); m.visible = false; m.renderOrder = 2; this.cones.push(m); this.group.add(m); }
  }
  private add(list: P[], cap: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s: number, c: number, o: Partial<P> = {}) {
    if (list.length >= cap * this.scale) return;
    list.push({ x, y, z, vx, vy, vz, g: 0, life, max: life, s, grow: 0, spin: 0, r: Math.random() * 6, c: new THREE.Color(c), flat: false, ...o });
  }
  dust(x: number, z: number, c = 0xc8b89a) { const r = () => Math.random() - 0.5; this.add(this.A, 150, x + r() * 0.4, 0.2, z + r() * 0.4, r(), 0.5 + Math.random() * 0.5, r(), 0.8, 0.5, c, { grow: 1.6 }); }
  /** little sleep puffs drifting off a very convincing nap */
  doze(x: number, y: number, z: number) { this.add(this.A, 150, x, y, z, 0.25, 0.55, 0.05, 1.5, 0.12, 0x9fd8ff, { grow: 0.3 }); }
  /** cartoon stars for a cartoon bonk */
  stars(x: number, y: number, z: number) { const r = () => Math.random() - 0.5; for (let i = 0; i < 14; i++) this.add(this.B, 200, x, y, z, r() * 6, 1.5 + Math.random() * 3, r() * 6, 0.8, 0.15, i % 3 ? 0xffd23f : 0xffffff, { g: 9, spin: 10 }); }
  steam(x: number, y: number, z: number) { this.add(this.A, 150, x, y, z, 0.05, 0.42, 0.03, 1.9, 0.16, 0xffffff, { grow: 0.32 }); }
  splash(x: number, z: number) { const r = () => Math.random() - 0.5; for (let i = 0; i < 3; i++) this.add(this.A, 150, x, 0.15, z, r() * 3, 1.6 + Math.random(), r() * 3, 0.45, 0.22, 0xcfe4f2, { g: 6 }); }
  sparks(x: number, z: number) { const r = () => Math.random() - 0.5; for (let i = 0; i < 16; i++) this.add(this.B, 200, x, 0.6, z, r() * 9, 2 + Math.random() * 4, r() * 9, 0.6, 0.09, i % 2 ? 0xffd23f : 0xff7a2a, { g: 14, spin: 12 }); for (let i = 0; i < 6; i++) this.dust(x, z); }
  money(x: number, z: number, n: number) { const r = () => Math.random() - 0.5; for (let i = 0; i < n; i++) this.add(this.B, 200, x + r(), 1.4, z + r(), r() * 4, 3.4 + Math.random() * 2.6, r() * 4, 1.5, 0.24, [0x12b76a, 0x3fae74, 0xffd23f, 0xd96f9a][i % 4], { g: 6, spin: 7 }); }
  confetti(x: number, z: number) { const r = () => Math.random() - 0.5; for (let i = 0; i < 60; i++) this.add(this.B, 200, x + r() * 3, 3 + Math.random() * 2, z + r() * 3, r() * 3, 1 + Math.random() * 3, r() * 3, 2.4, 0.13, [0xef3340, 0xffd23f, 0x12b76a, 0x3a8ac0, 0xffffff][i % 5], { g: 3, spin: 9 }); }
  setCone(i: number, on: boolean, x = 0, z = 0, yaw = 0, range = 1, sees = false, danger = false, wide = 1, y = 0.07) { const m = this.cones[i]; if (!m) return; m.visible = on; if (!on) return; m.position.set(x, y, z); m.rotation.y = yaw; m.scale.set(range * wide, 1, range); const t = m.material as THREE.MeshBasicMaterial; t.color.setHex(danger ? 0xff1a2e : sees ? 0xff6a4a : 0xffffff); t.opacity = danger ? 0.34 : sees ? 0.22 : 0.12; }
  target(on: boolean, x = 0, z = 0, len = 1, hgt = 1, chase = false, t = 0) { this.ring.visible = this.arrow.visible = on; if (!on) return; const c = chase ? 0xef3340 : 0xffd23f, s = len * 0.62 * (1 + Math.sin(t * 5) * 0.04); this.ring.position.set(x, 0.08, z); this.ring.scale.set(s, 1, s); this.arrow.position.set(x, hgt + 0.9 + Math.sin(t * 5) * 0.18, z); this.arrow.rotation.y = t * 2; (this.ring.material as THREE.MeshBasicMaterial).color.setHex(c); (this.arrow.material as THREE.MeshBasicMaterial).color.setHex(c); }
  private mk = 0; private col = new THREE.Color();
  beginMarks() { this.mk = 0; }
  mark(x: number, y: number, z: number, c: number, t: number, s = 1) { if (this.mk >= 40) return; M.makeRotationY(t * 3).scale(S.set(s, s * 1.35, s)).setPosition(x, y + Math.sin(t * 4 + x) * 0.08, z); this.marks.setMatrixAt(this.mk, M); this.marks.setColorAt(this.mk++, this.col.setHex(c)); }
  endMarks() { this.marks.count = this.mk; this.marks.instanceMatrix.needsUpdate = true; if (this.marks.instanceColor) this.marks.instanceColor.needsUpdate = true; }
  /** Fake pools of light under the street lamps. */
  setLamps(p: [number, number, number][]) {
    if (this.halo) { this.group.remove(this.halo); this.halo.geometry.dispose(); (this.halo.material as THREE.Material).dispose(); this.halo.dispose(); }
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: (this.soft.material as THREE.MeshBasicMaterial).map, color: 0xffcf80, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -3 }), Math.max(1, p.length));
    p.forEach(([x, y, z], i) => { const s = y > 4 ? 15 : 6; M.makeScale(s, 1, s).setPosition(x, 0.18, z); m.setMatrixAt(i, M); }); m.renderOrder = 1; m.computeBoundingSphere(); this.halo = m; this.group.add(m);
  }
  update(dt: number, cam: THREE.Camera, rain: number, time: number, lampGlow: number, steam: [number, number, number][]) {
    if (this.halo) { this.halo.visible = lampGlow > 0.02; (this.halo.material as THREE.MeshBasicMaterial).opacity = lampGlow * 0.8; }
    if ((this.steamT -= dt) <= 0) { this.steamT = 0.16; for (const s of steam) if (Math.abs(s[0] - cam.position.x) < 30 && Math.abs(s[2] - cam.position.z) < 30) this.steam(...s); }
    for (const [list, mesh, billboard] of [[this.A, this.soft, true], [this.B, this.hard, false]] as const) {
      let n = 0;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]; p.life -= dt; if (p.life <= 0) { list[i] = list[list.length - 1]; list.pop(); continue; }
        p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.06) { p.y = 0.06; p.vy = 0; p.vx *= 0.8; p.vz *= 0.8; } p.r += p.spin * dt;
      }
      for (const p of list) { const k = p.life / p.max, s = (p.s + p.grow * (1 - k)) * Math.min(1, k * 3); Q.copy(cam.quaternion); if (!billboard) { QS.setFromAxisAngle(V.set(Math.sin(p.r), 1, 0.3).normalize(), p.r); Q.copy(QS); } else Q.multiply(QS.setFromAxisAngle(Z, p.r)); M.compose(V.set(p.x, p.y, p.z), Q, S.set(billboard ? s : s * 1.7, s, s)); mesh.setMatrixAt(n, M); mesh.setColorAt(n++, p.c); }
      mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.rain.visible = rain > 0.04; this.rainU.t.value = time; this.rainU.c.value.copy(cam.position); this.rainU.o.value = rain;
  }
  setRainDensity(k: number) { this.rain.geometry.setDrawRange(0, Math.floor(700 * k) * 2); }
  dispose() { this.group.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) { o.geometry.dispose(); const m = o.material as THREE.MeshBasicMaterial; m.map?.dispose(); m.dispose(); } }); }
}
