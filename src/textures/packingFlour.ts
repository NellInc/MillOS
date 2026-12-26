import * as THREE from 'three';
import { createColorDataTexture, getTexture } from '../utils/textureGenerator';
import { PALLET_LINE } from '../constants/palletLineLayout';
import { artOn } from '../runtime/artSwitches';
import { FLOUR_SHEET, paintPackingFlour } from './packingFlourPaint';

/** The hand packers' sacks stand on a scale, not on the floor (`handPacker.ts`). */
const RAISED = PALLET_LINE && artOn('endHall');

/** The packing floor's flour (B4) as a colour map with cover in its alpha, painted once. */
export const getPackingFlour = (): THREE.DataTexture =>
  getTexture(`packing-flour-v1${PALLET_LINE ? '-ring' : ''}${RAISED ? '-raised-thin' : ''}`, () => {
    const texture = createColorDataTexture(
      paintPackingFlour(PALLET_LINE, RAISED),
      FLOUR_SHEET.width,
      FLOUR_SHEET.height
    );
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.anisotropy = 8;
    texture.name = 'packing-flour';
    return texture;
  });
