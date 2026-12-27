import * as THREE from 'three';
import { lerp, smooth } from '../core/math';

interface Key { h: number; top: number; hor: number; sun: number; si: number; ai: number; amb: number; gnd: number; night: number }
/** Sky keyframes through 24 hours; everything between them is interpolated, so changes are always gradual. */
const K: Key[] = [
  { h: 0, top: 0x070d22, hor: 0x1c2748, sun: 0x9db4ff, si: 1.0, ai: 2.5, amb: 0x7f92d0, gnd: 0x4c4a60, night: 1 },
  { h: 4.4, top: 0x0a1230, hor: 0x26335c, sun: 0x9db4ff, si: 0.95, ai: 2.5, amb: 0x8496d4, gnd: 0x4c4a60, night: 1 },
  { h: 5.1, top: 0x27407c, hor: 0x7b7fae, sun: 0xc9c4ff, si: 0.9, ai: 2.1, amb: 0x98a8de, gnd: 0x5a5868, night: 0.8 },
  { h: 5.7, top: 0x4a78b8, hor: 0xffb48a, sun: 0xffb070, si: 1.5, ai: 1.7, amb: 0xb8b6dc, gnd: 0x6a5a50, night: 0.35 },
  { h: 6.4, top: 0x5d9bd8, hor: 0xffd9ae, sun: 0xffd29a, si: 2.4, ai: 1.8, amb: 0xcfd8ee, gnd: 0x84725e, night: 0 },
  { h: 9.5, top: 0x3f8fd6, hor: 0xcfe6f0, sun: 0xfff1d6, si: 3.1, ai: 1.9, amb: 0xd6e6f6, gnd: 0x9a8a70, night: 0 },
  { h: 13, top: 0x2f83d2, hor: 0xd9e9ee, sun: 0xfffaf0, si: 3.4, ai: 2, amb: 0xdceaf6, gnd: 0xa3937a, night: 0 },
  { h: 15.6, top: 0x3d86c8, hor: 0xeee2c6, sun: 0xffe9bd, si: 3.2, ai: 1.85, amb: 0xdcdfe4, gnd: 0xa08a68, night: 0 },
  { h: 16.8, top: 0x4a7db8, hor: 0xffcf8c, sun: 0xffc873, si: 2.9, ai: 1.65, amb: 0xd2c6c2, gnd: 0x94755a, night: 0.05 },
  { h: 17.5, top: 0x4a5f9c, hor: 0xff9450, sun: 0xff9550, si: 2.2, ai: 1.5, amb: 0xc2a6b2, gnd: 0x7a5a50, night: 0.4 },
  { h: 18.1, top: 0x2d3a74, hor: 0xd86a5a, sun: 0xff8a60, si: 1.3, ai: 2, amb: 0xa79ac8, gnd: 0x645666, night: 0.75 },
  { h: 19, top: 0x111a3c, hor: 0x3a3a66, sun: 0x9db4ff, si: 1.0, ai: 2.4, amb: 0x8292d0, gnd: 0x4c4a60, night: 1 },
  { h: 24, top: 0x070d22, hor: 0x1c2748, sun: 0x9db4ff, si: 1.0, ai: 2.5, amb: 0x7f92d0, gnd: 0x4c4a60, night: 1 },
];
const A = new THREE.Color(), B = new THREE.Color(), GREY = new THREE.Color(0x8d99a3), NGREY = new THREE.Color(0x2a3140);
const mix = (out: THREE.Color, a: number, b: number, t: number) => out.copy(A.setHex(a)).lerp(B.setHex(b), t);

export class Lighting {
  readonly group = new THREE.Group();
  readonly sun = new THREE.DirectionalLight(0xffffff, 3); readonly hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 2);
  readonly fog = new THREE.Fog(0xffffff, 60, 330);
  private sky: THREE.Mesh; private u = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, night: { value: 0 }, time: { value: 0 }, cloud: { value: 0 } };
  night = 0; flash = 0; viewFar = 400;
  constructor() {
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 d; uniform vec3 top, hor, sunDir, sunCol; uniform float night, time, cloud;
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
        void main(){ vec3 n = normalize(d); float y = max(n.y, 0.0); vec3 c = mix(hor, top, pow(y, 0.55));
          float s = max(dot(n, sunDir), 0.0); c += sunCol * (pow(s, 6.0) * 0.18 + pow(s, 60.0) * 0.35) * (1.0 - cloud * 0.8); c = mix(c, mix(vec3(1.0,0.96,0.84), sunCol, 0.3), smoothstep(0.9975, 0.9985, s) * (1.0 - cloud));
          if (n.y > 0.03) { vec2 q = n.xz / (n.y + 0.18) * 1.6 + time * 0.004; float k = ns(q) * 0.55 + ns(q * 2.1) * 0.3 + ns(q * 4.3) * 0.15; float m = smoothstep(0.55 - cloud * 0.35, 0.82, k) * smoothstep(0.03, 0.25, n.y); c = mix(c, mix(vec3(1.0), hor, 0.35) * mix(1.0, 0.2, night), m * mix(0.6, 0.25, night)); }
          vec2 g = floor(n.xz / (n.y + 0.4) * 90.0); c += step(0.9965, h2(g)) * smoothstep(0.1, 0.4, n.y) * night * (1.0 - cloud) * 0.8;
          gl_FragColor = vec4(c, 1.0); 
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 14), mat); this.sky.frustumCulled = false; this.sky.renderOrder = -10;
    this.group.add(this.sky, this.sun, this.sun.target, this.hemi);
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.06;
  }
  setShadow(size: number) {
    this.sun.castShadow = size > 0;
    if (!size) return;
    this.sun.shadow.mapSize.set(size, size); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    const c = this.sun.shadow.camera, R = 46; c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = 190; c.updateProjectionMatrix();
  }
  update(hour: number, rain: number, fog: number, x: number, z: number, cam: THREE.Vector3, time: number) {
    let i = 1; while (i < K.length - 1 && K[i].h < hour) i++;
    const a = K[i - 1], b = K[i], t = smooth((hour - a.h) / (b.h - a.h)), U = this.u;
    this.night = lerp(a.night, b.night, t); const grey = Math.max(rain * 0.75, fog * 0.55);
    mix(U.top.value, a.top, b.top, t); mix(U.hor.value, a.hor, b.hor, t);
    const g = this.night > 0.5 ? NGREY : GREY; U.top.value.lerp(g, grey); U.hor.value.lerp(g, grey * 0.9);
    mix(this.sun.color, a.sun, b.sun, t); this.sun.intensity = lerp(a.si, b.si, t) * (1 - rain * 0.6) * (1 - fog * 0.5) + this.flash * 3;
    mix(this.hemi.color, a.amb, b.amb, t); mix(this.hemi.groundColor, a.gnd, b.gnd, t); this.hemi.intensity = lerp(a.ai, b.ai, t) * (1 - rain * 0.1) + this.flash * 2; this.flash *= 0.86;
    const isDay = hour > 5.4 && hour < 18.4, k = isDay ? (hour - 5.4) / 13 : ((hour + 5.6) % 24) / 11, el = Math.sin(k * Math.PI) * 0.95 + 0.16, az = k * Math.PI * 1.05 - 0.2;
    U.sunDir.value.set(Math.cos(az) * 0.8, el, 0.42 - k * 0.25).normalize(); U.sunCol.value.copy(this.sun.color); U.night.value = this.night; U.time.value = time; U.cloud.value = Math.max(rain, fog * 0.6);
    const D = U.sunDir.value, S = 2 / 46 * 46, sx = Math.round(x / S) * S, sz = Math.round(z / S) * S;
    this.sun.position.set(sx + D.x * 95, D.y * 95 + 4, sz + D.z * 95); this.sun.target.position.set(sx, 0, sz); this.sun.target.updateMatrixWorld();
    this.fog.color.copy(U.hor.value); const F = this.viewFar; this.fog.near = lerp(lerp(F * 0.24, 40, rain), 8, fog); this.fog.far = lerp(lerp(F, Math.min(F, 190), rain), 74, fog);
    this.sky.position.copy(cam);
  }
  dispose() { this.sky.geometry.dispose(); (this.sky.material as THREE.Material).dispose(); this.sun.shadow.map?.dispose(); this.sun.dispose(); }
}
