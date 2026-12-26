/**
 * LAMPLIGHT ON A MODEL, WITHOUT A LIGHT (art entries D8 and D17): the parts of a
 * vertex-coloured shape that its own lamps reach, as a second shape whose
 * colours are the paint times the light on it. Drawn once more over the first,
 * additively and only after dark, it adds what the lamps would, and nothing in
 * the scene has to be compiled for one more light.
 */
import * as THREE from 'three';
import { POLYGON_OFFSET } from '../constants/renderLayers';

export interface CopyLamp {
  readonly at: readonly [number, number, number];
  /** Light on a white wall a metre off, facing it. */
  readonly power: number;
}

/** Filament and warm-white tube alike, linear. */
const WARM = [1, 0.72, 0.42] as const;

const p = new THREE.Vector3();
const n = new THREE.Vector3();
const to = new THREE.Vector3();

/**
 * One geometry from `parts` (position, normal, colour, index), holding only the
 * triangles that get at least `least` of light. `keep` can leave places out.
 */
export function lampLitCopy(
  parts: readonly THREE.BufferGeometry[],
  lamps: readonly CopyLamp[],
  { least = 0.012, keep }: { least?: number; keep?: (at: THREE.Vector3) => boolean } = {}
): THREE.BufferGeometry {
  const position: number[] = [];
  const colour: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const part of parts) {
    const [at, facing, paint, map] = ['position', 'normal', 'color', 'uv'].map(
      (name) => part.getAttribute(name) as THREE.BufferAttribute | undefined
    );
    if (!at || !facing) continue;
    const light = new Float32Array(at.count);
    for (let i = 0; i < at.count; i += 1) {
      p.fromBufferAttribute(at, i);
      if (keep && !keep(p)) continue;
      n.fromBufferAttribute(facing, i);
      for (const lamp of lamps) {
        to.set(...lamp.at).sub(p);
        const d2 = to.lengthSq();
        const towards = to.dot(n) / Math.sqrt(d2 + 1e-6);
        if (towards > 0) light[i] += (lamp.power * towards) / (0.05 + d2);
      }
    }
    const placed = new Map<number, number>();
    const place = (i: number) => {
      const known = placed.get(i);
      if (known !== undefined) return known;
      const vertex = position.length / 3;
      position.push(at.getX(i), at.getY(i), at.getZ(i));
      const c = paint ? [paint.getX(i), paint.getY(i), paint.getZ(i)] : [1, 1, 1];
      colour.push(...WARM.map((w, k) => w * c[k] * light[i]));
      uv.push(map?.getX(i) ?? 0, map?.getY(i) ?? 0);
      placed.set(i, vertex);
      return vertex;
    };
    const count = part.index?.count ?? at.count;
    const corner = (k: number) => part.index?.getX(k) ?? k;
    for (let k = 0; k + 2 < count; k += 3) {
      const [a, b, c] = [corner(k), corner(k + 1), corner(k + 2)];
      if (Math.max(light[a], light[b], light[c]) < least) continue;
      index.push(place(a), place(b), place(c));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

/** What draws such a copy; its opacity is how far the lamps are up. */
export const lampLitMaterial = (name: string, map: THREE.Texture | null = null) =>
  new THREE.MeshBasicMaterial({
    name,
    map,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.exteriorOverlay.factor,
    polygonOffsetUnits: POLYGON_OFFSET.exteriorOverlay.units,
  });
