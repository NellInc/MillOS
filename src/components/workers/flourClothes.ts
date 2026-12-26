import * as THREE from 'three';
import { flourGrain, flourOn } from '../../utils/flourOn';

/**
 * FLOUR ON THE PACKING CREW (B4): forearms and gloves white from the sacks, a dusting
 * where a sack is held against the apron, knees and boots pale from the floor. It
 * goes into the colours of the clothes they already have, so nobody costs a draw more.
 */
export type FlouredCloth = 'apron' | 'arms' | 'gloves' | 'sleeves' | 'trousers' | 'boots';

const smooth = THREE.MathUtils.smoothstep;
const HAND = /^(Wrist|Hand|Thumb|Index|Middle|Ring|Pinky)\d*[LR]$/;

/** The share of each corner that moves with bones of these names. */
function follows(mesh: THREE.SkinnedMesh, names: RegExp): (i: number) => number {
  const joints = mesh.geometry.getAttribute('skinIndex');
  const weights = mesh.geometry.getAttribute('skinWeight');
  const wanted = new Set<number>();
  mesh.skeleton.bones.forEach((bone, index) => {
    if (names.test(bone.name.replace(/[._]/g, ''))) wanted.add(index);
  });
  return (i) => {
    let share = 0;
    for (let k = 0; k < 4; k++)
      if (wanted.has(joints.getComponent(i, k))) share += weights.getComponent(i, k);
    return share;
  };
}

/** `amount` 1 is a morning at the spouts. The geometry must be this person's own. */
export function flourClothes(mesh: THREE.SkinnedMesh, cloth: FlouredCloth, amount = 1): void {
  const { geometry } = mesh;
  const material = mesh.material as THREE.MeshStandardMaterial;
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const height = Math.max(1e-4, box.max.y - box.min.y);
  const middle = (box.min.x + box.max.x) / 2;
  const half = Math.max(1e-4, (box.max.x - box.min.x) / 2);
  const normal = geometry.getAttribute('normal');
  const up = (y: number) => (y - box.min.y) / height;
  // Metres of the rig do not matter: the grain is set by the garment's own height.
  const grain = (x: number, y: number, z: number, lumps: number) =>
    flourGrain((x / height) * lumps, (y / height) * lumps, (z / height) * lumps);
  let cover: (x: number, y: number, z: number, i: number) => number;
  if (cloth === 'apron')
    cover = (x, y, z) => {
      const across = (x - middle) / half;
      const v = up(y);
      // Where a sack is hugged, and where the hands are wiped below it on both sides.
      const held = Math.exp(-(((v - 0.55) / 0.17) ** 2) - (across / 0.62) ** 2);
      const wiped = Math.exp(-(((v - 0.3) / 0.13) ** 2) - ((Math.abs(across) - 0.5) / 0.24) ** 2);
      const hem = 0.35 * smooth(0.16 - v, 0, 0.16);
      const lumps = grain(x, y, z, 4) * 0.55 + grain(z, x, y, 11) * 0.45;
      const thick = 1.05 * held + 0.95 * wiped + hem;
      return amount * (0.07 + 0.82 * smooth(thick + (lumps - 0.5) * 1.7, 0.45, 1.15));
    };
  else if (cloth === 'gloves') {
    const hand = follows(mesh, HAND);
    cover = (x, y, z, i) => {
      const lumps = grain(x, y, z, 9) * 0.6 + grain(z, x, y, 21) * 0.4;
      // White all over, a little less where they bend: blotches alone would read as a pattern.
      return amount * hand(i) * (0.5 + 0.36 * smooth(lumps, 0.2, 0.75));
    };
  } else if (cloth === 'arms' || cloth === 'sleeves') {
    const hand = follows(mesh, HAND);
    const forearm = follows(mesh, /^LowerArm[LR]$/);
    // C7: a glove's cuff stands off the wrist and out of the flour, so its hem stays a line.
    const cuff = (mesh.geometry.userData.workerCuffFrom as number | undefined) ?? Infinity;
    cover = (x, y, z, i) => {
      const lumps = grain(x, y, z, 5) * 0.6 + grain(z, x, y, 13) * 0.4;
      const thick = 0.95 * hand(i) + 0.72 * forearm(i);
      const spared = i < cuff ? 0.86 : 0.24;
      return amount * spared * smooth(thick + (lumps - 0.5) * 0.9, 0.3, 1.05);
    };
  } else if (cloth === 'trousers')
    cover = (x, y, z, i) => {
      const v = up(y);
      const front = smooth(normal?.getZ(i) ?? 0, -0.1, 0.7);
      const lumps = grain(x, y, z, 3) * 0.6 + grain(z, x, y, 9) * 0.4;
      const knee = 0.75 * front * Math.exp(-(((v - 0.44) / 0.15) ** 2));
      const cuff = 0.8 * smooth(0.26 - v, 0, 0.26);
      return amount * 0.62 * smooth(knee + cuff + (lumps - 0.5) * 1.6, 0.4, 1.2);
    };
  else
    cover = (x, y, z, i) => {
      const lumps = grain(x, y, z, 1.1) * 0.55 + grain(z, x, y, 2.6) * 0.45;
      const top = smooth(normal?.getY(i) ?? 0, -0.1, 0.75);
      const welt = smooth(0.3 - up(y), 0, 0.3);
      return amount * 0.62 * smooth(0.5 * top + 0.6 * welt + (lumps - 0.5) * 1.4, 0.3, 1.25);
    };
  flourOn(geometry, cover, material.color);
  material.vertexColors = true;
}
