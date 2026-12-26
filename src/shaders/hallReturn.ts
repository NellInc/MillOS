import type * as THREE from 'three';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { onVisualTerm } from '../runtime/visualTerms';
import { useGraphicsStore } from '../stores/graphicsStore';
import { distanceTerm } from './distanceFields';
import { hallDistance } from './hallDistance';

// Same metre cells as bake-hall-light.mjs. Two RGBA slabs hold seven solar
// directions and sky shielding. Only the first seven channels transport light.
const W = 80,
  H = 12,
  D = 32,
  STRIDE = W * H * D * 4;
const row = SITE_LAYOUT.factory.zones.milling;
const diagonal = 1 / Math.sqrt(3);
const rays = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
for (const x of [-diagonal, diagonal])
  for (const y of [-diagonal, diagonal])
    for (const z of [-diagonal, diagonal]) rays.push([x, y, z]);

// One additional diffuse bounce. Trace the first hit on each ray, then gather
// the baked incident light on its *near* side. No transfer across a solid, no
// recursive feedback and no new per-frame shader samples. The receiving slab
// does not occur in the field, so intersect it explicitly.
export function bakeHallReturn(primary: Uint8Array) {
  if (primary.length !== 2 * STRIDE) throw new Error('Unexpected hall orbit dimensions');
  const result = primary.slice();
  const energy = new Float32Array(7);
  for (let k = 0; k < D; k++)
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const x = i + 0.5 - W / 2,
          y = j + 0.5,
          z = k + 0.5 + row - D / 2;
        const gap = hallDistance(x, y, z);
        if (gap < 0.03) continue;
        energy.fill(0);
        for (const [dx, dy, dz] of rays) {
          let t = Math.min(gap, y);
          for (let step = 0; step < 8 && t < 5; step++) {
            const h = y + t * dy;
            const d = Math.min(h, hallDistance(x + t * dx, h, z + t * dz));
            if (d > 0.07) {
              t += d;
              continue;
            }
            const back = Math.max(0, t - 0.52);
            const u = Math.round(i + back * dx),
              v = Math.round(j + back * dy),
              w = Math.round(k + back * dz);
            if (u < 0 || u >= W || v < 0 || v >= H || w < 0 || w >= D) break;
            const source = 4 * (u + W * (v + w * H));
            // Approximate diffuse reflectance of slab or painted equipment. The
            // return is bounded by half the brightest incident probe per channel.
            const weight = (h <= 0.2 ? 0.36 : 0.5) / (rays.length * (1 + 0.065 * t * t));
            for (let c = 0; c < 7; c++)
              energy[c] += weight * primary[source + (c < 4 ? c : STRIDE + c - 4)];
            break;
          }
        }
        const cell = 4 * (i + W * (j + k * H));
        for (let c = 0; c < 7; c++) {
          const dest = cell + (c < 4 ? c : STRIDE + c - 4);
          result[dest] = Math.min(255, Math.round(primary[dest] + energy[c]));
        }
      }
  return result;
}

// One renderer-owned orbit texture, shared by all material clones. Switching
// the field off restores the exact original bytes, including at night.
export function bindHallReturn(texture: THREE.Data3DTexture) {
  const primary = texture.image.data as Uint8Array;
  const strength = distanceTerm('sdfBounce');
  let bounced: Uint8Array | undefined;
  function sync() {
    const bytes = strength.value > 0 ? (bounced ??= bakeHallReturn(primary)) : primary;
    if (texture.image.data !== bytes) {
      texture.image.data = bytes;
      texture.needsUpdate = true;
    }
  }
  const endProbe = onVisualTerm('sdfBounce', sync);
  const endSettings = useGraphicsStore.subscribe(sync);
  texture.addEventListener('dispose', function release() {
    endProbe();
    endSettings();
    texture.removeEventListener('dispose', release);
  });
}
