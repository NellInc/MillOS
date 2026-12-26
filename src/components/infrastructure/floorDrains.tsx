/**
 * The washdown drains in the hall's floor (`finFloor`, part 7): one slotted steel
 * grating in a frame, a cover a metre long, drawn on a flat strip. The old ones
 * were boxes laid across a dark band every half metre and read as a strip of film.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { POLYGON_OFFSET } from '../../constants/renderLayers';
import { createColorDataTexture, getTexture } from '../../utils/textureGenerator';
import { applyWorldSurface } from '../../utils/worldSurface';

/** Each drain: its middle, what it is let into, and its length along x. */
export const FLOOR_DRAINS = [
  { id: 'packing', x: 0, y: 0.16, z: -8.25, length: 23 },
  { id: 'mills-north', x: -3, y: 0, z: 26.05, length: 51 },
  { id: 'mills-south', x: -3, y: 0, z: 33.65, length: 51 },
] as const;

/** One cover: a metre long, 0.32 m across with its frame. */
export const DRAIN_COVER = {
  length: 1,
  width: 0.32,
  /** Frame at each side, then two rows of slots with a web between them. */
  frame: 0.026,
  web: 0.024,
  pitch: 0.025,
  slot: 0.012,
  texels: [1024, 128] as const,
} as const;
/** Clear of the slab for the depth buffer; too low to show an edge. */
const LIFT = 0.012;

const hash = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Value noise that repeats after a cover's length. */
const cloud = (x: number, z: number, cells: number, salt: number) => {
  const u = x * cells;
  const v = z * cells;
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const f = (t: number) => t * t * (3 - 2 * t);
  const [a, b] = [f(u - i), f(v - j)];
  const at = (p: number, q: number) => hash(((p % cells) + cells) % cells, q + salt);
  return (
    (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) +
    (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
  );
};

/** The grating seen from above, sRGB. */
export function paintDrainCover(): Uint8Array {
  const { width, frame, web, pitch, slot, texels } = DRAIN_COVER;
  const [W, H] = texels;
  const out = new Uint8Array(W * H * 4);
  const rowHalf = (width / 2 - frame - 0.006 - web / 2) / 2;
  const rowMiddle = web / 2 + rowHalf;
  const soft = 0.0012;
  const step = (d: number) => Math.min(1, Math.max(0, 0.5 - d / soft));
  for (let y = 0; y < H; y++) {
    const z = ((y + 0.5) / H - 0.5) * width;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const k = Math.floor(u / pitch);
      const along = Math.abs(u - (k + 0.5) * pitch);
      const across = Math.abs(Math.abs(z) - rowMiddle);
      // A slot with round ends; less than 0 is open.
      const open = Math.hypot(along, Math.max(0, across - rowHalf + slot / 2)) - slot / 2;
      const inFrame = width / 2 - Math.abs(z) < frame;
      const gap = Math.abs(width / 2 - Math.abs(z) - frame - 0.0015) - 0.0015;
      const joint = Math.min(u, 1 - u) - 0.002;
      const grime = cloud(u, z + 1, 9, 3);
      const fine = hash(x, y);
      // Galvanised steel: dull grey, scuffed paler where trucks and feet cross it.
      let tone = (inFrame ? 118 : 126) + 26 * (grime - 0.5) + 12 * (fine - 0.5);
      let warm = 0;
      if (!inFrame) {
        // The lip of each slot is worn bright; the web and the bars between are not.
        tone += 34 * Math.exp(-Math.max(0, open) / 0.0016) * (0.4 + 0.6 * grime);
        // Flour trodden into the bars.
        const flour = Math.max(0, cloud(u, z + 1, 5, 41) - 0.52) * 0.9;
        tone += (206 - tone) * flour;
        warm = 14 * flour;
      }
      // Down in the slot it is dark, now and then half full of damp flour.
      const full = hash(k, z > 0 ? 7 : 8);
      const bed = full > 0.86 ? 92 + 40 * fine : 20 + 10 * fine;
      const hole = inFrame ? 0 : step(open);
      tone += (bed - tone) * hole;
      const dark = Math.max(step(gap), step(joint));
      tone += (26 - tone) * dark;
      const o = (y * W + x) * 4;
      out[o] = Math.max(0, Math.min(255, tone + warm * 0.4));
      out[o + 1] = Math.max(0, Math.min(255, tone + 1));
      out[o + 2] = Math.max(0, Math.min(255, tone + 3 - warm));
      out[o + 3] = 255;
    }
  }
  return out;
}

/** The three strips as one mesh. */
export function buildFloorDrains(): THREE.BufferGeometry {
  const strips = FLOOR_DRAINS.map(({ x, y, z, length }) => {
    const strip = new THREE.PlaneGeometry(length, DRAIN_COVER.width, 1, 1)
      .rotateX(-Math.PI / 2)
      .translate(x, y + LIFT, z);
    const uv = strip.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * length) / DRAIN_COVER.length);
    return strip;
  });
  const merged = mergeGeometries(strips);
  strips.forEach((strip) => strip.dispose());
  if (!merged) throw new Error('The floor drains must have matching attributes');
  return merged;
}

export function FloorDrains() {
  const geometry = useMemo(buildFloorDrains, []);
  const material = useMemo(() => {
    const map = getTexture('floor-drain-cover-v1', () => {
      const made = createColorDataTexture(paintDrainCover(), ...DRAIN_COVER.texels);
      made.wrapT = THREE.ClampToEdgeWrapping;
      made.anisotropy = 8;
      return made;
    });
    return applyWorldSurface(
      new THREE.MeshStandardMaterial({
        map,
        roughness: 0.62,
        metalness: 0.25,
        polygonOffset: true,
        polygonOffsetFactor: POLYGON_OFFSET.standard.factor,
        polygonOffsetUnits: POLYGON_OFFSET.standard.units,
      }),
      'painted',
      { indoorBounce: 0.85 }
    );
  }, []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material]
  );
  return (
    <mesh
      name="floor-drains"
      geometry={geometry}
      material={material}
      receiveShadow
      dispose={null}
    />
  );
}
