import type * as THREE from 'three';
import { layUprightSackPrint, type MillSackProduct } from '../../utils/millSack';
import { PACKER_SACK_GEOMETRY, PACKER_SACK_LAYOUT } from './machineFinishGeometry';

const sacks = new Map<MillSackProduct, THREE.BufferGeometry>();

/** The sack standing at the fill spout, in the mill's own print. Same outline, same unit frame. */
export function getPackerPrintedSack(product: MillSackProduct): THREE.BufferGeometry {
  let sack = sacks.get(product);
  if (!sack) {
    sack = layUprightSackPrint(PACKER_SACK_GEOMETRY, PACKER_SACK_LAYOUT.scale, product);
    sacks.set(product, sack);
  }
  return sack;
}
