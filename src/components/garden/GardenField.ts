/**
 * Draws every garden plant in the valley with three meshes (art entry E3):
 * leaves close by, leaves further off, and flowers. The lists are written again
 * only when the camera has moved or turned.
 */
import * as THREE from 'three';
import { DISTANCE_LOD } from '../performance/DistanceLod';
import { inPlanView, planView } from '../scenery/valleyTrees/ValleyForest';
import { LEAF_SEASON } from '../scenery/valleyTrees/leafSeason';
import { flowerHead, leafMound } from './gardenShapes';
import { gardenMaterials } from './gardenMaterial';
import type { Garden } from './gardens';
import { LEAF_TONE, PETAL_TONE, SHEET_COLUMNS, SHEET_ROWS } from './gardenSheet';
import { WIDEST_HEAD } from './plantHabits';
import { MARK_STRIDE, PLANT, placeChance } from './plantMarks';
import { artOn } from '../../runtime/artSwitches';

export interface GardenTier {
  /** Metres to which a plant has all its leaves. */
  readonly near: number;
  /** A plant is left out once it is smaller than this against its distance. */
  readonly least: number;
  readonly shade: boolean;
}
export const GARDEN_TIERS: Record<string, GardenTier> = {
  low: { near: 9, least: 0.0032, shade: false },
  medium: { near: 20, least: 0.0021, shade: true },
  high: { near: 30, least: 0.0015, shade: true },
  ultra: { near: 34, least: 0.0013, shade: true },
};

const NEAR = 0,
  FAR = 1,
  BLOOM = 2;

const _matrix = new THREE.Matrix4();
const _local = new THREE.Matrix4();
const _turn = new THREE.Quaternion();
const _spin = new THREE.Quaternion();
const _at = new THREE.Vector3();
const _size = new THREE.Vector3();
const _axis = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** One plant's matrix in its bed's frame; no flower head's half width is over `widest`. */
export function plantMatrix(marks: Float32Array, i: number, out: THREE.Matrix4, widest = Infinity) {
  const m = i * MARK_STRIDE;
  const kind = marks[m];
  _at.set(marks[m + 2], marks[m + 3], marks[m + 4]);
  _size.set(marks[m + 5], marks[m + 6], marks[m + 7]);
  const chance = placeChance(_at.x + _at.y * 3.1, _at.z);
  if (kind === PLANT.leaf) {
    // A long mound keeps its line; a round one may stand any way about.
    const long = Math.max(_size.x, _size.z) > 1.3 * Math.min(_size.x, _size.z);
    _turn.setFromAxisAngle(UP, long ? Math.round(chance) * Math.PI : chance * Math.PI * 2);
    // One that climbs leans off its cane, this way or that.
    if (_size.y > 1.15 * Math.max(_size.x, _size.z)) {
      const lean = placeChance(_at.z - _at.y * 2.3, _at.x) - 0.5;
      _turn.premultiply(_spin.setFromAxisAngle(_axis.set(0.6, 0, 0.8), lean * 1.1));
      _turn.premultiply(_spin.setFromAxisAngle(_axis.set(-0.8, 0, 0.6), lean * 1.1));
    }
    _size.multiplyScalar(1.12);
  } else {
    _axis.set(marks[m + 11], marks[m + 12], marks[m + 13]).normalize();
    _turn.setFromUnitVectors(UP, _axis);
    _turn.multiply(_spin.setFromAxisAngle(UP, chance * Math.PI * 2));
    if (kind !== PLANT.spike)
      _size.setScalar(
        Math.min(kind === PLANT.far ? Infinity : widest, Math.max(_size.x, _size.y, _size.z) * 1.12)
      );
  }
  return out.compose(_at, _turn, _size);
}

const PANSIES = artOn('E17');
/** The columns of the sheet that hold daisies and trusses, the flowers of the middle. */
const isPansy = (u: number) => PANSIES && u > 0.2 && u < 0.6;

export class GardenField {
  readonly group = new THREE.Group();
  private readonly meshes: THREE.InstancedMesh[] = [];
  private readonly cells: THREE.InstancedBufferAttribute[] = [];
  private count = 0;
  /** 0 leaves, 1 a flower, 2 one of a bunch, 3 the one that stands for it from afar. */
  private bloom = new Uint8Array(0);
  /** x, y, z, half size. */
  private place = new Float32Array(0);
  private matrices = new Float32Array(0);
  private colours = new Float32Array(0);
  private uv = new Float32Array(0);
  private readonly last = new Float64Array(10);
  private stale = true;

  constructor() {
    this.group.name = 'garden-plants';
  }

  private room(leaves: number, blooms: number) {
    const { plant, depth } = gardenMaterials();
    const shapes = [
      () => leafMound(15, 0.62, 'garden-leaves'),
      () => leafMound(6, 0.84, 'garden-leaves-far'),
      flowerHead,
    ];
    for (let k = 0; k < 3; k++) {
      const needed = Math.max(1, k === BLOOM ? blooms : leaves);
      const old = this.meshes[k];
      if (old && old.instanceMatrix.count >= needed) continue;
      const capacity = Math.ceil((needed * 1.25) / 64) * 64;
      const geometry = old?.geometry ?? shapes[k]();
      if (old) {
        this.group.remove(old);
        old.dispose();
      }
      const cell = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
      geometry.setAttribute('gardenCell', cell.setUsage(THREE.DynamicDrawUsage));
      const mesh = new THREE.InstancedMesh(geometry, plant, capacity);
      mesh.name = geometry.name;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.customDepthMaterial = depth;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.raycast = () => undefined;
      mesh.count = 0;
      mesh.visible = false;
      this.meshes[k] = mesh;
      this.cells[k] = cell;
      this.group.add(mesh);
    }
  }

  plant(gardens: Iterable<Garden>) {
    const beds = [...gardens];
    this.count = beds.reduce((n, { marks }) => n + marks.length / MARK_STRIDE, 0);
    this.bloom = new Uint8Array(this.count);
    this.place = new Float32Array(this.count * 4);
    this.matrices = new Float32Array(this.count * 16);
    this.colours = new Float32Array(this.count * 3);
    this.uv = new Float32Array(this.count * 2);
    // ART finShops: always, when finShops is on for good.
    const widest = artOn('finShops') ? WIDEST_HEAD : Infinity;
    let at = 0,
      blooms = 0;
    for (const { marks, place } of beds)
      for (let i = 0; i < marks.length / MARK_STRIDE; i++, at++) {
        const m = i * MARK_STRIDE,
          flower = marks[m] !== PLANT.leaf;
        _matrix.multiplyMatrices(place, plantMatrix(marks, i, _local, widest));
        _matrix.toArray(this.matrices, at * 16);
        this.bloom[at] = marks[m] === PLANT.near ? 2 : marks[m] === PLANT.far ? 3 : flower ? 1 : 0;
        blooms += flower ? 1 : 0;
        const e = _matrix.elements;
        this.place.set([e[12], e[13], e[14], _matrix.getMaxScaleOnAxis()], at * 4);
        const tone = 1 / (flower ? PETAL_TONE : LEAF_TONE);
        for (let c = 0; c < 3; c++) this.colours[at * 3 + c] = marks[m + 8 + c] * tone;
        const cell = marks[m + 1];
        this.uv[at * 2] = (cell % SHEET_COLUMNS) / SHEET_COLUMNS;
        this.uv[at * 2 + 1] = Math.floor(cell / SHEET_COLUMNS) / SHEET_ROWS;
      }
    if (this.count) this.room(this.count - blooms, blooms);
    this.stale = true;
  }

  refresh() {
    this.stale = true;
  }

  /** Once a frame. Returns true when the lists were written again. */
  update(camera: THREE.Camera, tier: GardenTier): boolean {
    if (!this.count) {
      for (const mesh of this.meshes) mesh.visible = false;
      return false;
    }
    const e = camera.matrixWorld.elements,
      lens = camera.projectionMatrix.elements,
      { last } = this;
    const tanX = 1 / lens[0],
      tanY = 1 / lens[5];
    // No flowers once the trees are bare.
    const inFlower = LEAF_SEASON.uLeafDensity.value > 0.35 ? 1 : 2;
    const moved =
      (e[12] - last[0]) ** 2 + (e[13] - last[1]) ** 2 + (e[14] - last[2]) ** 2 > 0.04 ||
      e[8] * last[3] + e[9] * last[4] + e[10] * last[5] < 0.9994 ||
      Math.abs(tanX - last[9]) + Math.abs(tanY - last[6]) > 1e-4 ||
      last[7] !== (DISTANCE_LOD.enabled ? 1 : 2) ||
      last[8] !== inFlower;
    if (!moved && !this.stale) return false;
    last[0] = e[12];
    last[1] = e[13];
    last[2] = e[14];
    last[3] = e[8];
    last[4] = e[9];
    last[5] = e[10];
    last[6] = tanY;
    last[7] = DISTANCE_LOD.enabled ? 1 : 2;
    last[8] = inFlower;
    last[9] = tanX;
    this.stale = false;

    const view = planView(_axis.set(-e[8], -e[9], -e[10]), tanX, tanY);
    const zoom = Math.max(0.3, Math.min(1.6, tanY / 0.53));
    const { place, meshes, cells } = this;
    for (const mesh of meshes) mesh.count = 0;
    for (let i = 0; i < this.count; i++) {
      // ART E17: daisies and bunches are winter pansies then (`gardenSeason`); every other flower is over.
      if (this.bloom[i] && inFlower === 2 && !isPansy(this.uv[i * 2])) continue;
      const dx = place[i * 4] - e[12],
        dy = place[i * 4 + 1] - e[13],
        dz = place[i * 4 + 2] - e[14],
        size = place[i * 4 + 3];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) * zoom;
      if (DISTANCE_LOD.enabled && size < tier.least * d) continue;
      // Some way before the simpler leaves a bunch becomes one head.
      if (
        this.bloom[i] > 1 &&
        (this.bloom[i] === 2) !== (!DISTANCE_LOD.enabled || d < tier.near * 0.6)
      )
        continue;
      if (!inPlanView(view, dx, dz, size + 1.5, 0.12)) continue;
      // Large plants keep their leaves for longer: what counts is how big they look.
      const k = this.bloom[i] ? BLOOM : d < tier.near * Math.min(2, 0.5 + size * 3) ? NEAR : FAR;
      const mesh = meshes[k],
        to = mesh.count++;
      const matrix = mesh.instanceMatrix.array,
        colour = mesh.instanceColor!.array,
        cell = cells[k].array;
      for (let c = 0; c < 16; c++) matrix[to * 16 + c] = this.matrices[i * 16 + c];
      for (let c = 0; c < 3; c++) colour[to * 3 + c] = this.colours[i * 3 + c];
      cell[to * 2] = this.uv[i * 2];
      cell[to * 2 + 1] = this.uv[i * 2 + 1];
    }
    for (let k = 0; k < 3; k++) {
      const mesh = meshes[k];
      mesh.visible = mesh.count > 0;
      mesh.castShadow = tier.shade && k === NEAR;
      for (const [attribute, size] of [
        [mesh.instanceMatrix, 16],
        [mesh.instanceColor!, 3],
        [cells[k], 2],
      ] as const) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, mesh.count * size);
        attribute.needsUpdate = true;
      }
    }
    return true;
  }

  dispose() {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.meshes.length = 0;
    this.group.clear();
  }
}
