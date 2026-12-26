/**
 * Light a leaf the same from both sides (art entry E15).
 *
 * A petal or a blade here is one flat card seen from front and back, and its
 * normal is the plant's, not the card's: straight up, or out of the bush. Three
 * turns that normal over on the far face, so the half of every plant whose cards
 * face away was lit from under the ground and came out black.
 */
import * as THREE from 'three';

/** The normal is the plant's, whichever side of a card shows. */
export const NORMAL_BOTH_SIDES = THREE.ShaderChunk.normal_fragment_begin.replace(
  'float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;',
  'float faceDirection = 1.0;'
);

/** The caller owns the cache key, and changes it when this is on. */
export function lightBothSides<T extends THREE.Material>(material: T): T {
  const host = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  material.onBeforeCompile = (shader, renderer) => {
    host?.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      NORMAL_BOTH_SIDES
    );
  };
  return material;
}
