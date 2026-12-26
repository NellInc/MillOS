/**
 * The stalks and spires of the garden plants that are still plain shapes, through
 * the year (E17). They were built into each plot's one stone and iron mesh, which
 * has no year, so in January green poles stood in the snow. With E17 on a plot
 * hands them over with their place of rooting, `PlantedBeds` gives them the plot's
 * place, and `waysideSeason` draws them with the other flowers that die back.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isDullLeaf, isLeafGreen, isPetal, MARK_STRIDE, paintOf, PLANT } from './plantMarks';

/** No stalk is thicker than this, in metres; a green rail or post is. */
const THIN = 0.06;
/** The largest flower head on a stalk, across, and how far from it one stands. */
const HEAD = 0.17,
  BESIDE_STALK = 0.09;
/** How far from the middle of a mound its stalks may come up. */
const REACH = 0.45;

interface Sized {
  parameters?: Partial<
    Record<'radius' | 'radiusTop' | 'radiusBottom' | 'width' | 'height' | 'depth', number>
  > & { radialSegments?: number };
}

/** A thin upright green thing, or a slim cone in a flower's colour. */
function isStem(part: THREE.BufferGeometry): boolean {
  const { parameters: p } = part as Sized;
  const colour = part.getAttribute('color');
  if (!p || !colour) return false;
  const paint = paintOf(colour.getX(0), colour.getY(0), colour.getZ(0));
  if (part.type === 'ConeGeometry')
    return (
      (p.radialSegments ?? 9) <= 6 &&
      (p.radius ?? 1) < 0.1 &&
      paint.s > 0.22 &&
      // Lavender too dark for `isPetal`, which leaves it in the plot.
      (isPetal(paint) || (paint.h > 240 && paint.h < 300))
    );
  // The town's ironwork is a bluer green than any stalk.
  if (paint.h > 148 || (!isLeafGreen(paint) && !isDullLeaf(paint))) return false;
  if (part.type === 'CylinderGeometry')
    return Math.max(p.radiusTop ?? 1, p.radiusBottom ?? 1) * 2 <= THIN;
  return part.type === 'BoxGeometry' && Math.max(p.width ?? 1, p.depth ?? 1) <= THIN;
}

/** The middle of a part's lowest points: where it comes out of the ground. */
function footOf(part: THREE.BufferGeometry): THREE.Vector3 {
  const at = part.getAttribute('position');
  let low = Infinity;
  for (let i = 0; i < at.count; i++) low = Math.min(low, at.getY(i));
  const foot = new THREE.Vector3();
  let n = 0;
  for (let i = 0; i < at.count; i++)
    if (at.getY(i) < low + 0.02) {
      foot.x += at.getX(i);
      foot.z += at.getZ(i);
      n++;
    }
  return foot.set(foot.x / n, low, foot.z / n);
}

/**
 * Takes the stalks out of what `takePlants` left. `marks` are the plants found
 * there: a stalk belongs to a garden only if leaves grow at its foot.
 */
export function takeStems(
  parts: readonly THREE.BufferGeometry[],
  marks: readonly number[]
): { rest: THREE.BufferGeometry[]; stems: THREE.BufferGeometry | null } {
  const taken: THREE.BufferGeometry[] = [];
  const stalks: { readonly foot: THREE.Vector3; readonly top: THREE.Vector3 }[] = [];
  const take = (part: THREE.BufferGeometry, foot: THREE.Vector3) => {
    const stem = part.index ? part.toNonIndexed() : part.clone();
    const { count } = stem.getAttribute('position');
    const root = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) foot.toArray(root, i * 3);
    stem.setAttribute('seasonRoot', new THREE.BufferAttribute(root, 3));
    taken.push(stem);
    part.dispose();
  };
  const beside = parts.filter((part) => {
    if (!isStem(part)) return true;
    const foot = footOf(part);
    let grows = false;
    for (let m = 0; m < marks.length && !grows; m += MARK_STRIDE)
      grows =
        marks[m] === PLANT.leaf &&
        Math.abs(marks[m + 3] - foot.y) < 0.7 &&
        Math.hypot(marks[m + 2] - foot.x, marks[m + 4] - foot.z) < REACH;
    if (!grows) return true;
    part.computeBoundingBox();
    const top = part.boundingBox!.getCenter(new THREE.Vector3()).multiplyScalar(2).sub(foot);
    stalks.push({ foot, top: top.setY(part.boundingBox!.max.y) });
    take(part, foot);
    return false;
  });
  // The heads that `takePlants` left on those stalks, or they would hang in the air.
  const rest = beside.filter((part) => {
    if (part.type !== 'DodecahedronGeometry' && part.type !== 'IcosahedronGeometry') return true;
    part.computeBoundingBox();
    const { min, max } = part.boundingBox!;
    if (max.x - min.x > HEAD || max.y - min.y > HEAD || max.z - min.z > HEAD) return true;
    const at = part.boundingBox!.getCenter(new THREE.Vector3());
    const on = stalks.find(({ foot, top }) => {
      const t = (at.y - foot.y) / Math.max(1e-3, top.y - foot.y);
      if (t < 0 || at.y > top.y + 0.1) return false;
      const along = Math.min(1, t);
      return (
        Math.hypot(
          at.x - foot.x - (top.x - foot.x) * along,
          at.z - foot.z - (top.z - foot.z) * along
        ) < BESIDE_STALK
      );
    });
    if (!on) return true;
    take(part, on.foot);
    return false;
  });
  if (!taken.length) return { rest, stems: null };
  const stems = mergeGeometries(taken)!;
  // `waysideFlowers` are indexed, and the two are joined.
  stems.setIndex(Array.from({ length: stems.getAttribute('position').count }, (_, i) => i));
  return { rest, stems };
}

/** The stalks a planted plot's geometry carries. */
export const stemsOf = (geometry: THREE.BufferGeometry): THREE.BufferGeometry | null =>
  (geometry.userData.stems as THREE.BufferGeometry | undefined) ?? null;

/** `carryGarden` for the stalks: each goes where its foot goes, or goes altogether. */
export function moveStems(
  from: THREE.BufferGeometry,
  where: (x: number, y: number, z: number) => readonly [number, number, number] | null
): THREE.BufferGeometry | null {
  const moved = from.clone();
  const { position, seasonRoot } = moved.attributes;
  const index: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [seasonRoot.getX(i), seasonRoot.getY(i), seasonRoot.getZ(i)];
    const to = where(x, y, z);
    if (!to) continue;
    index.push(i);
    seasonRoot.setXYZ(i, ...(to as [number, number, number]));
    position.setXYZ(
      i,
      position.getX(i) + to[0] - x,
      position.getY(i) + to[1] - y,
      position.getZ(i) + to[2] - z
    );
  }
  moved.setIndex(index);
  return index.length ? moved : null;
}
