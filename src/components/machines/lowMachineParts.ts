/**
 * What makes the hall's machines recognisable, on Low (art entry B13).
 *
 * Low left out every fitting, so the packers stood as plain green blocks, the sifters as
 * grey boxes without their frames, and no machine had its number. Medium draws three meshes
 * for each of the two; here each kind has the same parts, painted, in one mesh and one draw.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { artOn } from '../../runtime/artSwitches';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { dressLivery } from './liveryFinish';
import { MACHINE_FINISH_GEOMETRY } from './machineFinishGeometry';
import { PACKER_FITTINGS, SIFTER_FITTINGS } from './machineLivery';

// ART B13: the test goes when B13 is on for good.
const LOW_PARTS = artOn('B13');

/** The paints of `machineSurfaces.ts` as one colour each. */
const MOTOR = '#385c68';
const PACKER = '#346d6c';
const STEEL = '#a8b2b4';

let sifter: THREE.BufferGeometry | undefined;
let packer: THREE.BufferGeometry | undefined;

/** Pieces no larger than this either way, bolts and hinge pins, are left out. Metres. */
const SMALLEST = 0.2;

/** The mesh without its smallest pieces: triangles that share a corner are one piece. */
export function withoutSmallPieces(
  geometry: THREE.BufferGeometry,
  smallest = SMALLEST
): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const at = flat.attributes.position;
  const owner = new Map<string, number>();
  const parent: number[] = [];
  const root = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const corner = Array.from({ length: at.count }, (_, i) => {
    const key = [at.getX(i), at.getY(i), at.getZ(i)].map((v) => Math.round(v * 1e4)).join();
    let own = owner.get(key);
    if (own === undefined) {
      owner.set(key, (own = parent.length));
      parent.push(own);
    }
    return own;
  });
  for (let i = 0; i < at.count; i += 3)
    for (const j of [i + 1, i + 2]) parent[root(corner[j])] = root(corner[i]);
  const boxes = new Map<number, THREE.Box3>();
  const p = new THREE.Vector3();
  corner.forEach((own, i) => {
    const piece = root(own);
    if (!boxes.has(piece)) boxes.set(piece, new THREE.Box3());
    boxes.get(piece)?.expandByPoint(p.fromBufferAttribute(at, i));
  });
  const kept: number[] = [];
  for (let i = 0; i < at.count; i += 3) {
    const size = boxes.get(root(corner[i]))?.getSize(p);
    if (size && Math.max(size.x, size.y, size.z) > smallest) kept.push(i, i + 1, i + 2);
  }
  flat.setIndex(kept);
  const less = flat.toNonIndexed();
  if (flat !== geometry) flat.dispose();
  else flat.setIndex(null);
  return less;
}

const joined = (
  fittings: THREE.BufferGeometry,
  parts: readonly (readonly [THREE.BufferGeometry, string])[]
) => {
  const g = new PlotGeometry();
  for (const [part, paint] of parts) g.add(part.clone(), paint);
  const painted = dressLivery(g.finish());
  const all = mergeGeometries([fittings, painted]);
  painted.dispose();
  const less = withoutSmallPieces(all);
  all.dispose();
  return less;
};

/** A sifter's posts, bands and flanges. The machine's own place is their origin. */
export const lowSifterParts = () =>
  (sifter ??= joined(SIFTER_FITTINGS, [[MACHINE_FINISH_GEOMETRY.sifterHardware, MOTOR]]));

/** A packer's covers, seams, louvres and hopper bands. */
export const lowPackerParts = () =>
  (packer ??= joined(PACKER_FITTINGS, [
    [MACHINE_FINISH_GEOMETRY.packerCovers, PACKER],
    [MACHINE_FINISH_GEOMETRY.packerHardware, STEEL],
  ]));

/** Whether the machines wear these; the tiers above draw the full set. */
export const useLowMachineParts = (): boolean =>
  useGraphicsStore(
    ({ graphics }) =>
      LOW_PARTS &&
      graphics.quality === 'low' &&
      !graphics.enableMachineDetail &&
      !graphics.perfDebug.disableMachineFinish
  );

/** Whether the machines carry their numbers and plates. */
export const useMachinePlates = (): boolean =>
  useGraphicsStore(
    ({ graphics }) => graphics.enableMachineDetail || (LOW_PARTS && graphics.quality === 'low')
  );
