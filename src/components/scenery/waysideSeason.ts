/**
 * The flowers of the towpath's beds, the bridge's troughs and the lanterns' baskets
 * through the year (E17), and the stalks of the gardens. They used to be part of
 * each place's one stone and iron mesh, which has no year; with E17 on
 * `waysideFlowers` and `PlantedBeds` hand them here, and they are a few meshes of
 * their own that `Seasons` mounts, in the scene's frame.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applySeasonGrowth } from '../../shaders/seasonShade';
import { applyWorldSurface } from '../../utils/worldSurface';

const beds = new Set<THREE.BufferGeometry>();
const group = new THREE.Group();
group.name = 'wayside-beds';
let material: THREE.MeshStandardMaterial | null = null;
/** Whether a bed has come or gone since the meshes were last joined. */
let stale = false;
/** West of this line the village, the canal and the castle are one mesh; east of it the mill and the farm. */
const WEST = -70;

/** Take a bed's flowers, whose own frame stands at `place` in the scene. Gives the way to take them back. */
export function keepPlantedBed(geometry: THREE.BufferGeometry, place: THREE.Matrix4): () => void {
  geometry.applyMatrix4(place);
  (geometry.getAttribute('seasonRoot') as THREE.BufferAttribute).applyMatrix4(place);
  geometry.computeBoundingSphere();
  beds.add(geometry);
  stale = true;
  return () => {
    if (beds.delete(geometry)) stale = true;
  };
}
/** The same for a bed that stands `at` metres from the scene's middle. */
export function keepWaysideBed(geometry: THREE.BufferGeometry, [x, z]: readonly [number, number]) {
  keepPlantedBed(geometry, new THREE.Matrix4().makeTranslation(x, 0, z));
}

/** The Meadow way's flowers. Its lamps shine on them, so they are drawn there (`MeadowWay.tsx`). */
export const MEADOW_FLOWERS: THREE.BufferGeometry[] = [];

/** Metres beyond which a flower's shadow, and then the flower, is a pixel or two. */
const SHADOWS = 30,
  SEEN = 150;

/** All of them. Ask again every frame: gardens arrive late, and are joined to the rest then. */
export function waysideBeds(eye?: THREE.Vector3): THREE.Group {
  if (eye)
    for (const mesh of group.children) {
      let near = Infinity;
      for (const { center } of mesh.userData.spots as THREE.Sphere[])
        near = Math.min(near, center.distanceToSquared(eye));
      mesh.castShadow = near < SHADOWS * SHADOWS;
      mesh.visible = near < SEEN * SEEN;
    }
  if (!stale) return group;
  stale = false;
  if (!material) {
    // What the stone round them wears: in summer they are as they were.
    material = applyWorldSurface(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.76, metalness: 0 }),
      'masonry',
      { lichen: 0 }
    );
    material.name = 'wayside-beds';
    applySeasonGrowth(material, 'planted');
  }
  const sides: THREE.BufferGeometry[][] = [[], []];
  for (const bed of beds) sides[bed.boundingSphere!.center.x < WEST ? 0 : 1].push(bed);
  for (const old of group.children) (old as THREE.Mesh).geometry.dispose();
  group.clear();
  for (const parts of sides) {
    if (!parts.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    mesh.name = 'wayside-bed';
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.noStaticBatch = true;
    mesh.userData.spots = parts.map((bed) => bed.boundingSphere!);
    mesh.raycast = () => undefined;
    group.add(mesh);
  }
  return group;
}
