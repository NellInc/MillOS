/**
 * What lies and what comes up under the trees (E17): leaves in autumn, two
 * draws for those that lie and one for those still falling, and daffodils in spring, one. None the rest of the year.
 */
import * as THREE from 'three';
import { RENDER_ORDER } from '../../constants/renderLayers';
import { KIND_SIZE, placeTree } from '../scenery/valleyTrees/placing';
import { KIND_YEARS } from '../scenery/valleyTrees/treeSeason';
import { treeStands, treeStandsVersion } from '../scenery/valleyTrees/treeStands';
import { daffodilMesh, daffodilPlaces, drawNearDaffodils, type OnGrass } from './daffodils';
import { FALLING, fallingLeaves, type ShedTree } from './fallingLeaves';
import { LITTER, litterDisc, litterMaterial } from './litterMaterial';
import { driftsAlong, litterLines } from './litterLines';
import { litterUnder, type LitterPlace } from './litterPlaces';

/** Metres over the ground: clear of the village's flags and turf, which stand 6 cm proud. */
const LIFT = 0.07;
const _at = new THREE.Vector3();
const _matrix = new THREE.Matrix4();
const _colour = new THREE.Color();
const _other = new THREE.Color();

/** Every place leaves lie, from the trees that stand in the valley now, and the trees that shed. */
export function litterPlaces(segments: number) {
  const places: LitterPlace[] = [];
  const shed: ShedTree[] = [];
  for (const { anchor, trees } of treeStands()) {
    anchor.updateWorldMatrix(true, false);
    for (const tree of trees) {
      _at.set(...tree.position).applyMatrix4(anchor.matrixWorld);
      const { x, y, z } = _at;
      const { kind, scale } = placeTree(tree, x, z);
      const crown = KIND_SIZE[kind][0] * Math.max(scale[0], scale[2]);
      const under = litterUnder({ x, y, z, kind, crown }, segments);
      places.push(...under);
      if (under.length) shed.push({ x, y, z, kind, crown, height: KIND_SIZE[kind][1] * scale[1] });
    }
  }
  for (const line of litterLines()) places.push(...driftsAlong(line, segments));
  return { places, shed };
}

function lay(places: readonly LitterPlace[], geometry: THREE.BufferGeometry, name: string) {
  const shape = new Float32Array(places.length * 2);
  const mesh = new THREE.InstancedMesh(geometry, litterMaterial(), places.length);
  mesh.name = name;
  places.forEach(({ x, y, z, reach, slope, kind, heap, drift }, i) => {
    // Sheared to the ground's fall, not turned: the plan stays the plan.
    const along = drift ? Math.cos(drift.angle) : 1,
      across = drift ? Math.sin(drift.angle) : 0,
      out = drift?.out ?? reach;
    const [xx, zx, xz, zz] = [along * reach, across * reach, -across * out, along * out];
    _matrix.set(
      ...([xx, 0, xz, x] as const),
      ...([slope[0] * xx + slope[1] * zx, 1, slope[0] * xz + slope[1] * zz, y + LIFT] as const),
      ...([zx, 0, zz, z] as const),
      ...([0, 0, 0, 1] as const)
    );
    mesh.setMatrixAt(i, _matrix);
    const [a, b] = KIND_YEARS[kind].turned;
    mesh.setColorAt(i, _colour.set(a).lerp(_other.set(b), 0.5));
    shape[i * 2] = heap;
    shape[i * 2 + 1] = (x * 0.37 + z * 0.61) % 1;
  });
  geometry.setAttribute('litterShape', new THREE.InstancedBufferAttribute(shape, 2));
  mesh.receiveShadow = true;
  // The square's setts are drawn as a blend, and would come down over them.
  mesh.renderOrder = RENDER_ORDER.floorDeposits;
  mesh.userData.dynamic = true;
  mesh.raycast = () => undefined;
  mesh.computeBoundingSphere();
  return mesh;
}

export class UnderTheTrees {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];
  private daffodils: THREE.InstancedMesh | null = null;
  private falling: THREE.InstancedMesh | null = null;
  private heaps: THREE.InstancedMesh | null = null;
  private laid = '';

  constructor(private readonly onGrass: OnGrass) {
    this.group.name = 'under-the-trees';
  }
  /** Once a frame. Lays them the first time they are wanted, and again when the trees change. */
  update(leaves: boolean, flowers: boolean, segments: number, eye: THREE.Vector3) {
    this.group.visible = leaves || flowers;
    if (!this.group.visible) return;
    if (this.daffodils) drawNearDaffodils(this.daffodils, eye);
    // On bare trees nothing is left to fall: no draw for it.
    if (this.falling) this.falling.visible = FALLING.value > 0;
    // The shader has let a heap go before then: nor any for it.
    if (this.heaps) this.heaps.visible = LITTER.value > 0.28;
    const want = `${treeStandsVersion()}-${segments}-${leaves}`;
    if (want === this.laid) return;
    this.laid = want;
    this.clear();
    const { places, shed } = litterPlaces(segments);
    const skirts = places.filter(({ heap }) => heap === 0),
      heaps = places.filter(({ heap }) => heap > 0);
    if (flowers) {
      const drifts = daffodilPlaces(
        skirts.filter(({ drift }) => !drift),
        this.onGrass
      );
      if (drifts.length) this.meshes.push((this.daffodils = daffodilMesh(drifts)));
    }
    if (leaves && skirts.length)
      this.meshes.push(lay(skirts, litterDisc(1, 8), 'fallen-leaves-skirts'));
    if (leaves && heaps.length)
      this.meshes.push((this.heaps = lay(heaps, litterDisc(3, 10), 'fallen-leaves-heaps')));
    if (leaves && shed.length) this.meshes.push((this.falling = fallingLeaves(shed)));
    for (const mesh of this.meshes) this.group.add(mesh);
  }
  private clear() {
    for (const mesh of this.meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.meshes = [];
    this.daffodils = null;
    this.falling = null;
    this.heaps = null;
  }
  dispose() {
    this.clear();
    this.laid = '';
  }
}
