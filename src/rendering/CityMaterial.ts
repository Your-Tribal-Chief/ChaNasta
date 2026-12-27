import * as THREE from 'three';
import { atlas } from './Atlas';

/** Uniforms shared by every material, updated once per frame. */
export const U = { uNight: { value: 0 }, uPower: { value: 1 }, uTime: { value: 0 }, uWet: { value: 0 } };

const VERT_HEAD = /* glsl */ `
attribute vec4 aData; attribute vec4 aJoint;
#ifdef FLEET
attribute vec3 iColor; attribute vec4 iUv; attribute vec4 iAnim; attribute vec4 iState; attribute vec4 iMisc;
#endif
uniform float uNight, uPower, uTime;
varying vec3 vEmis; varying float vMul;
mat2 r2(float a){ float s=sin(a), c=cos(a); return mat2(c,s,-s,c); }
#ifdef FLEET
vec3 joint(vec3 p, bool dir){
  float k = aJoint.w; if (k < 0.5) return p;
  vec3 o = dir ? vec3(0.0) : aJoint.xyz; p -= o;
  if (k < 2.5) { float a = iAnim.x / max(aJoint.y, 0.05); p.yz = r2(a) * p.yz; if (k > 1.5) p.xz = r2(-iAnim.y) * p.xz; }
  else if (k < 3.5) p.xz = r2(-iAnim.y) * p.xz;
  else if (k < 4.5) p.xz = r2(-iAnim.z) * p.xz;
  else if (k < 5.5) p.yz = r2(sin(iAnim.x * 1.7 + (aJoint.x > 0.0 ? 0.0 : 3.1416)) * 0.55) * p.yz;
  else p.yz = r2(sin(iAnim.w + (aJoint.x * (aJoint.y > 1.0 ? -1.0 : 1.0) > 0.0 ? 0.0 : 3.1416)) * iAnim.z) * p.yz;
  return p + o;
}
#endif
`;
const VERT_EMIS = /* glsl */ `
vEmis = vec3(0.0); vMul = 0.0;
{
  float em = aData.y, blink = step(0.5, fract(uTime * 1.5));
#ifdef FLEET
  if (em > 0.5 && em < 1.5) vEmis = vec3(1.0, 0.93, 0.74) * iState.x * 1.7;
  else if (em > 1.5 && em < 2.5) vEmis = vec3(1.0, 0.06, 0.04) * (0.35 * iState.x + 1.5 * iState.y);
  else if (em > 2.5 && em < 3.5) vEmis = vec3(1.0, 0.5, 0.05) * blink * step(0.5, iState.z) * 1.6;
  else if (em > 3.5 && em < 4.5) vEmis = vec3(1.0, 0.5, 0.05) * blink * (step(1.5, iState.z) + step(iState.z, -0.5)) * 1.6;
  else if (em > 4.5 && em < 5.5) vEmis = vec3(0.12, 0.35, 1.0) * iState.w * step(0.5, fract(uTime * 3.0)) * 2.6;
  else if (em > 5.5 && em < 6.5) vEmis = vec3(1.0, 0.08, 0.06) * iState.w * step(fract(uTime * 3.0), 0.5) * 2.6;
  else if (em > 9.5 && em < 10.5) vEmis = vec3(1.0, 0.05, 0.05) * iState.w * (0.4 + 0.6 * step(0.4, fract(uTime * 1.2))) * 2.4;
  else if (em > 10.5 && em < 11.5) vEmis = vec3(1.0, 0.85, 0.55) * uNight * 0.55;
  else
#endif
  if (em > 6.5 && em < 7.5) vEmis = mix(vec3(1.0, 0.76, 0.4), vec3(0.75, 0.9, 1.0), step(0.72, fract(aData.w * 7.3))) * step(aData.w, 0.52) * smoothstep(0.15 + aData.w * 0.5, 0.35 + aData.w * 0.5, uNight) * uPower * 0.95;
  else if (em > 7.5 && em < 8.5) vEmis = vec3(1.0, 0.84, 0.52) * smoothstep(0.3, 0.5, uNight) * uPower * 1.8;
  else if (em > 8.5 && em < 9.5) { vEmis = vec3(0.85) * smoothstep(0.25, 0.55, uNight) * uPower; vMul = 1.0; }
}
`;
const patch = (mat: THREE.Material, fleet: boolean) => {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    if (fleet) s.defines = { ...(s.defines ?? {}), FLEET: '' };
    s.vertexShader = (fleet ? '#define FLEET\n' : '') + s.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_HEAD)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n' + (fleet ? 'float tk = floor(aData.x / 4.0 + 0.01); if (tk > 1.5) vMapUv += iUv.zw; else if (tk > 0.5) vMapUv += iUv.xy;' : ''))
      .replace('#include <color_vertex>', '#include <color_vertex>\n' + (fleet ? 'float pk = mod(aData.x, 4.0); if (pk > 0.5 && pk < 1.5) vColor.rgb *= iColor; else if (pk > 1.5) vColor.rgb *= iMisc.yzw;' : '') + VERT_EMIS)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + (fleet ? 'objectNormal = joint(objectNormal, true);' : ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (fleet ? 'transformed = joint(transformed, false); if (aData.z > 0.5 && (int(iMisc.x + 0.5) & int(aData.z + 0.5)) == 0) transformed = vec3(0.0);' : ''));
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEmis; varying float vMul; uniform float uWet;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vEmis * mix(vec3(1.0), diffuseColor.rgb, vMul);');
  };
  mat.customProgramCacheKey = () => `chanasta-${fleet ? 'fleet' : 'city'}`;
  return mat;
};
let city: THREE.MeshLambertMaterial | null = null, fleet: THREE.MeshLambertMaterial | null = null;
export const cityMaterial = () => (city ??= patch(new THREE.MeshLambertMaterial({ vertexColors: true, map: atlas() }), false) as THREE.MeshLambertMaterial);
export const fleetMaterial = () => (fleet ??= patch(new THREE.MeshLambertMaterial({ vertexColors: true, map: atlas() }), true) as THREE.MeshLambertMaterial);
