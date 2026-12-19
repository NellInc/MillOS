import * as THREE from 'three';
import { POLYGON_OFFSET } from '../../constants/renderLayers';
import { createLinearDataTexture } from '../../utils/textureGenerator';

// One soft mask for a whole fleet. The brighter centre is broad enough to
// join a tyre to the road; zero value and zero slope where the quad ends.
const size = 64;
const data = new Uint8Array(size * size * 4).fill(255);
for (let i = 0; i < size * size; i++) {
  const u = (2 * ((i % size) + 0.5)) / size - 1;
  const v = (2 * (Math.floor(i / size) + 0.5)) / size - 1;
  data[i * 4 + 3] = Math.round(255 * Math.max(0, 1 - u * u - v * v) ** 2);
}
const mask = createLinearDataTexture(data, size, size);
mask.wrapS = mask.wrapT = THREE.ClampToEdgeWrapping;

export const tyreShade = new THREE.MeshBasicMaterial({
  color: '#160f1d',
  map: mask,
  vertexColors: true,
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.exteriorOverlay.factor,
  polygonOffsetUnits: POLYGON_OFFSET.exteriorOverlay.units,
});

export function roadLight() {
  const light = tyreShade.clone();
  light.color.setHex(0xffffff);
  light.blending = THREE.AdditiveBlending;
  light.opacity = 0;
  return light;
}

// Radii are in vehicle coordinates. A positive taper lets a headlight
// spread towards +Z; the projected shape still takes just two triangles.
type Patch = readonly [
  x: number,
  z: number,
  rx: number,
  rz: number,
  opacity: number,
  paint?: string,
  taper?: number,
  receiverY?: number,
];
export function footprint(...patches: Patch[]) {
  const pos: number[] = [],
    uv: number[] = [],
    rgba: number[] = [];
  for (const [x, z, rx, rz, opacity, paint = '#ffffff', taper = 0, y = 0] of patches) {
    const tint = new THREE.Color(paint);
    for (const corner of [0, 2, 1, 1, 2, 3]) {
      const u = corner & 1,
        v = corner >> 1;
      pos.push(x + rx * (2 * u - 1) * (1 + (2 * v - 1) * taper), y, z + rz * (2 * v - 1));
      uv.push(u, v);
      rgba.push(tint.r, tint.g, tint.b, opacity);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}
