/**
 * Both banks in the canal below the lock (ART G5): the quay wall, and over it the
 * village on the one side and the towpath's trees and the mill on the other.
 *
 * Nothing is drawn twice. `canal-banks.webp` is a picture of the two banks taken once
 * from the middle of the water (`_audit/art-build-2026-12-24/jobs/lake/g5/quay.py`):
 * 160 m of the canal across, and upwards the TANGENT of the elevation, so that a house
 * 30 m back and a willow at the wall both stand at the height at which the water sees
 * them. Four strips from the bottom: west and east at noon, west and east at 22:00.
 */
import * as THREE from 'three';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { visualTerm } from '../runtime/visualTerms';

/** z of the picture's ends, and how far back most of what it shows stands, west and east. */
export const CANAL_BANKS = { from: -112, to: 48, back: [17, 24], strips: 4 } as const;
/** How strongly the banks stand in the canal; 0 takes them out between two held frames. */
export const CANAL_BANKS_STRENGTH = visualTerm('artG5banks');

/** `v` goes up with every new picture: caches keep the old one under the old address. */
const CANAL_BANKS_URL = `${import.meta.env.BASE_URL}textures/canal-banks.webp?v=1`;

let picture: THREE.Texture | undefined;
/**
 * Asked for once, with a manager of its own: the game does not wait for it. Until it is
 * there the texture is empty and the banks are only their wall.
 */
export function canalBanksPicture(): THREE.Texture {
  if (picture) return picture;
  picture = new THREE.TextureLoader(new THREE.LoadingManager()).load(CANAL_BANKS_URL);
  picture.colorSpace = THREE.SRGBColorSpace;
  picture.wrapS = picture.wrapT = THREE.ClampToEdgeWrapping;
  return picture;
}

const f = (v: number) => v.toFixed(2);
const { from, to, back, strips } = CANAL_BANKS;

/** Needs `millosWaterNoise`, `uBankRadii`, `uDaylight` and `uCanalLamps`. */
export const canalQuayGLSL = (copingTop: number) => /* glsl */ `
uniform sampler2D uBanksPicture;
uniform float uBanksMirror;
vec3 millosCanalBanks(vec3 water, vec3 body, vec3 p, vec3 ray, float pixel, float jitter,
                      float reflectance, float light) {
  float place = smoothstep(${f(from + 2)}, ${f(from + 14)}, p.z) * (1.0 - smoothstep(${f(to - 14)}, ${f(to - 5)}, p.z));
  if (uBanksMirror <= 0.0 || ray.y <= 0.0 || place <= 0.0) return water;
  float side = ray.x < 0.0 ? -1.0 : 1.0;
  float run = max(abs(ray.x), 0.015);
  float climb = ray.y / run, along = ray.z / run;
  float across = side * (p.x - (${f(SITE_LAYOUT.exteriorFeatures.canal.position[0])}));
  float spread = 0.010 + 0.55 * jitter;
  // The wall of the quay: courses of stone, the waterline dark with weed.
  float gap = max(uBankRadii.x - across, 0.0);
  float high = p.y + climb * gap;
  float soft = 0.02 + 0.5 * pixel + spread * gap / run;
  float wall = 1.0 - smoothstep(${f(copingTop)} - soft, ${f(copingTop)} + soft, high);
  // Blocks of 0.86 by 0.29 m in shifted courses, their joints dark for as long as they can be told apart.
  vec2 block = vec2((p.z + along * gap) / 0.86, (high - 0.05) / 0.29);
  float course = floor(block.y);
  block.x += 0.5 * course;
  float stone = millosWaterNoise(vec2(floor(block.x) * 7.3, course * 3.1));
  float told = 1.0 / (1.0 + 60.0 * soft * soft);
  vec2 joint = abs(fract(block) - 0.5);
  float gapped = max(smoothstep(0.45 - soft, 0.5, joint.x), smoothstep(0.40 - soft * 2.0, 0.5, joint.y));
  vec3 quay = mix(vec3(0.105, 0.102, 0.088), vec3(0.370, 0.300, 0.200), mix(0.5, smoothstep(0.15, 0.85, stone), told));
  quay *= 1.0 - 0.62 * gapped * told;
  quay *= mix(0.36, 1.0, smoothstep(0.15, 0.50, high)) * (0.72 * light + 0.05 * uCanalLamps);
  // What stands behind it.
  float back = side < 0.0 ? ${f(back[0])} : ${f(back[1])};
  float reach = back - across;
  float u = (p.z + along * reach - (${f(from)})) / ${f(to - from)};
  float v = climb * reach / back;
  float lod = log2(1.0 + 128.0 * (spread / run + 0.6 * pixel / back));
  float strip = side < 0.0 ? 0.0 : ${f(1 / strips)};
  vec2 at = vec2(u, clamp(v, 0.004, 0.996) * ${f(1 / strips)} + strip);
  vec4 day = textureLod(uBanksPicture, at, lod);
  vec4 night = textureLod(uBanksPicture, at + vec2(0.0, 0.5), lod);
  float lamps = (1.0 - uDaylight) * uCanalLamps;
  vec4 bank = vec4(mix(day.rgb * light, night.rgb, lamps), day.a);
  bank.a *= smoothstep(0.0, 0.05, u) * (1.0 - smoothstep(0.95, 1.0, u)) * (1.0 - smoothstep(0.8, 1.0, v));
  vec4 seen = vec4(mix(bank.rgb, quay, wall), max(bank.a, wall));
  seen.a *= smoothstep(0.0, 0.03, ray.y) * place * min(uBanksMirror, 1.0);
  return mix(water, mix(body, seen.rgb, max(0.24, reflectance)), seen.a);
}
`;
