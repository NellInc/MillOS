/**
 * Far oaks and birches that join up (art entry A5).
 *
 * Past 40 m a planted oak or birch lost its limbs and kept a flat-topped bole;
 * past 60 m its far crown kept the largest six masses in ten, which are the
 * upper ones. What was left between them was a post standing in the grass with
 * a crown hanging over it. Here the far crown also keeps its lowest masses, and
 * the far bole runs on up inside the crown and closes to a point.
 */

import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { TREE_MATERIALS } from '../../utils/sharedMaterials';
import { applyWorldSurface } from '../../utils/worldSurface';
import { createLeafCloud, type CrownClump, type CrownHabit } from './leafCloud';

/** Lowest masses a joined far crown keeps besides the largest ones. */
export const JOINED_LOW_CLUMPS = 2;

/** The largest six masses in ten, as `createFarCloud` keeps, and the lowest two of the rest. */
export function joinedFarClumps(clumps: readonly CrownClump[]): CrownClump[] {
  const bySize = [...clumps].sort((a, b) => b.r - a.r);
  const kept = bySize.slice(0, Math.ceil(clumps.length * 0.6));
  const low = bySize
    .slice(kept.length)
    .sort((a, b) => a.y - b.y)
    .slice(0, JOINED_LOW_CLUMPS);
  return [...kept, ...low];
}

/** `createFarCloud` with the crown's underside left on. */
export function createJoinedFarCloud(habit: CrownHabit): THREE.BufferGeometry {
  return createLeafCloud({
    ...habit,
    clumps: joinedFarClumps(habit.clumps),
    shellCards: 3,
    innerCards: 1,
    cardScale: 1.25,
  });
}

/** The far bole: flare, knee, the old top, then a taper to a point at `reach`. */
export function createJoinedFarTrunk(
  profile: readonly (readonly [number, number])[],
  knee: number,
  /** Height above the foot at which the bole closes, metres: inside the crown. */
  reach: number,
  segments = 8
): THREE.BufferGeometry {
  const foot = profile[0][1];
  const [topRadius, topY] = profile[profile.length - 2];
  const height = topY - foot;
  const points = [
    [profile[1][0], 0],
    [profile[knee][0], profile[knee][1] - foot],
    [topRadius, height],
    [topRadius * 0.55, (height + reach) / 2],
    [0, reach],
  ] as const;
  const geometry = new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    segments
  );
  // Bark laid by height over the old bole's length, as the near trunk lays it.
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, Math.min(1, position.getY(i) / height));
  return geometry;
}

/**
 * The same bark one stop lighter. The shared oak tint over the already dark
 * bark map left a shaded bole at about 1% reflectance, which drew as black
 * against any lit grass. Same program, another tint.
 */
export function liftedBark(source: THREE.MeshStandardMaterial, tint: string) {
  const material = new THREE.MeshStandardMaterial({
    color: tint,
    roughness: source.roughness,
    map: source.map,
    normalMap: source.normalMap,
    normalScale: source.normalScale,
    roughnessMap: source.roughnessMap,
  });
  return applyWorldSurface(material, 'vegetation');
}
export const LIFTED_OAK_BARK = '#a39786';

/** The oak bole's bark, for every planted tree. ART A5: the old tint goes when A5 is on for good. */
export const OAK_BARK = artOn('A5')
  ? liftedBark(TREE_MATERIALS.trunk, LIFTED_OAK_BARK)
  : TREE_MATERIALS.trunk;
