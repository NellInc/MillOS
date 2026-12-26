/**
 * The trees' sprays as one picture with its smaller copies (art entry E2). The
 * startup workers paint it (`utils/startupTextureRecipes.ts`), so nothing here may
 * bring React, a material or the scene with it.
 */
import * as THREE from 'three';
import { SEASONS } from '../../../shaders/seasonShade';
import { FOLIAGE_ALPHA_TEST } from '../../../textures/foliage';
import { getTexture } from '../../../utils/textureGenerator';
import { SHORT_BARS, SMALL_LEAVES, sprayLevels, type SprayLevel } from './sprayPixels';

/** A picture that is cut at its alpha, with smaller copies whose cover was weighed by hand. */
export function cutSheet(name: string, levels: SprayLevel[]): THREE.DataTexture {
  const [{ data, width, height }] = levels;
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.name = name;
  texture.mipmaps = levels;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** With the year (E17) the sheet is twice as wide: the same twigs without their leaves. */
export const valleySprays = (): THREE.DataTexture =>
  getTexture(
    `valley-tree-sprays${SEASONS ? '-year-v6' : '-v1'}${SHORT_BARS ? '-bars' : ''}${SMALL_LEAVES ? '-boughs4' : ''}`,
    () => cutSheet('valley-tree-sprays', sprayLevels(FOLIAGE_ALPHA_TEST, SEASONS))
  );
