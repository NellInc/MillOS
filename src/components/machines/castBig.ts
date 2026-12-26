import * as THREE from 'three';

/**
 * A MACHINE THROWS ITS SHADOW WITH ITS BIG PIECES ALONE (`endHall`). `bigFirst` puts
 * them at the head of the index and notes how far they reach (`userData.casting`,
 * in corners); the two hooks draw only that far into the shadow map. No draw more.
 */
export function bigFirst(
  parts: THREE.BufferGeometry[],
  casts: (part: THREE.BufferGeometry) => boolean
): { parts: THREE.BufferGeometry[]; casting: number } {
  const big = parts.filter(casts);
  const kept = new Set(big);
  let casting = 0;
  for (const part of big) casting += part.index?.count ?? part.getAttribute('position').count;
  return { parts: [...big, ...parts.filter((part) => !kept.has(part))], casting };
}

export const castBigPieces: THREE.Mesh['onBeforeShadow'] = (_r, _o, _c, _s, geometry) => {
  if (geometry.userData.casting) geometry.setDrawRange(0, geometry.userData.casting);
};
export const drawAll: THREE.Mesh['onAfterShadow'] = (_r, _o, _c, _s, geometry) =>
  geometry.setDrawRange(0, Infinity);
