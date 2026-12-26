/**
 * Draws every branching tree in the valley (art entry E2).
 *
 * Each kind has four levels built from one tree (`treeLevels.ts`), and a mesh
 * per level holds whichever trees stand at that distance. All of them share one
 * material. The lists are written again only when the camera has moved or
 * turned, and a mesh is uploaded only when its own list changed.
 *
 * A tree crosses from one level to the next over a stretch of ground, not at a
 * line: both levels are drawn there and the sprays pass from one to the other
 * one at a time (`treeFade` in `leafSeason.ts`).
 *
 * Trees outside the view are left out by the view's outline on the PLAN, so the
 * mirrored cameras of the water, which look along the same bearing, find every
 * tree they need. Shadows have lists of their own, by distance alone, because a
 * tree behind the camera can throw its shade in front of it.
 */

import * as THREE from 'three';
import { DISTANCE_LOD } from '../../performance/DistanceLod';
import { growLime, growPollard } from './grownTrees';
import { treeMaterials, type TreeMaterials } from './leafMaterial';
import { artOn } from '../../../runtime/artSwitches';
import type { SunCrowns } from '../../environment/sunReachBake';
import { KIND_UNIFORMS, kindAttribute, TREE_YEARS } from './treeSeason';
import { placeTree } from './placing';
import { buildTreeLevel } from './treeLevels';
import { TREE_KINDS, type KindSpec, type TreeKind } from './treeKinds';
import type { TreeShape } from './treeShape';
import type { Stand } from './treeStands';

export const KINDS = Object.keys(TREE_KINDS) as readonly TreeKind[];
const LEVELS = ['close', 'near', 'mid', 'far'] as const;
type Level = 0 | 1 | 2 | 3;
/** Built in this order: what the whole valley needs first. */
const BUILD_ORDER: readonly Level[] = [3, 2, 1, 0];

export interface ForestTier {
  /** Metres to which each level is drawn; the far level has no end. */
  readonly reach: readonly [close: number, near: number, mid: number];
  /** Trees drawn at the closest level at once. */
  readonly closest: number;
  /** Metres within which trees cast, and within which the finer shadow is used. */
  readonly shade: readonly [far: number, fine: number];
}
export const FOREST_TIERS: Record<string, ForestTier> = {
  low: { reach: [0, 16, 48], closest: 0, shade: [0, 0] },
  medium: { reach: [12, 28, 74], closest: 5, shade: [130, 26] },
  high: { reach: [15, 38, 105], closest: 8, shade: [150, 40] },
  ultra: { reach: [15, 38, 105], closest: 8, shade: [150, 40] },
};
/** Share of a level's reach over which a tree passes to the next level. */
export const HANDOVER = 0.16;

/** Per-instance numbers a mesh holds, and the last list written to it. */
class Slot {
  readonly mesh: THREE.InstancedMesh;
  readonly fade: THREE.InstancedBufferAttribute | null;
  /** Trees in the mesh, in order. */
  readonly list: Int32Array;
  count = 0;
  changed = false;
  /** Casts, and draws nothing in the main pass. */
  readonly shade: boolean;

  constructor(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    capacity: number,
    shade: THREE.MeshDepthMaterial | null,
    name: string,
    kind: number
  ) {
    // The arrays are the kind's; only the per-tree fade is this mesh's own.
    const own = new THREE.BufferGeometry();
    own.setIndex(geometry.index);
    for (const [key, attribute] of Object.entries(geometry.attributes))
      own.setAttribute(key, attribute);
    own.boundingSphere = geometry.boundingSphere;
    own.boundingBox = geometry.boundingBox;
    this.fade = shade ? null : new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    if (this.fade) own.setAttribute('treeFade', this.fade.setUsage(THREE.DynamicDrawUsage));
    if (TREE_YEARS) own.setAttribute('treeKind', kindAttribute(kind));
    this.list = new Int32Array(capacity);
    this.shade = shade !== null;
    const mesh = new THREE.InstancedMesh(own, material, capacity);
    mesh.name = name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.raycast = () => undefined;
    mesh.castShadow = this.shade;
    mesh.receiveShadow = !this.shade;
    if (shade) {
      mesh.customDepthMaterial = shade;
      // Only the shadow pass sees its trees: the main pass finds a count of 0
      // and makes no draw call.
      mesh.onBeforeShadow = () => {
        mesh.count = this.count;
      };
      mesh.onAfterShadow = () => {
        mesh.count = 0;
      };
    }
    this.mesh = mesh;
  }

  begin() {
    this.count = 0;
    this.changed = false;
  }
  add(tree: number, fade: number) {
    const at = this.count++;
    if (this.list[at] !== tree) {
      this.list[at] = tree;
      this.changed = true;
    }
    if (this.fade && this.fade.array[at] !== fade) {
      this.fade.array[at] = fade;
      this.changed = true;
    }
  }
  /** Entries past the count keep their old numbers here and on the card, so only a change is sent. */
  end(matrices: Float32Array) {
    const { mesh, count } = this;
    mesh.visible = count > 0;
    if (!this.shade) mesh.count = count;
    if (!this.changed) return;
    const out = mesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < count; i++) {
      const from = this.list[i] * 16;
      for (let k = 0; k < 16; k++) out[i * 16 + k] = matrices[from + k];
    }
    mesh.instanceMatrix.clearUpdateRanges();
    mesh.instanceMatrix.addUpdateRange(0, count * 16);
    mesh.instanceMatrix.needsUpdate = true;
    if (this.fade) {
      this.fade.clearUpdateRanges();
      this.fade.addUpdateRange(0, count);
      this.fade.needsUpdate = true;
    }
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    // The kind's arrays belong to its other meshes too: take them out first, or
    // disposing of this one would delete them on the card.
    const { geometry } = this.mesh;
    geometry.setIndex(null);
    for (const key of Object.keys(geometry.attributes))
      if (key !== 'treeFade') geometry.deleteAttribute(key);
    geometry.dispose();
  }
}

/** Shapes and levels outlive a remount: a change of quality builds nothing twice. */
const shapes = new Map<TreeKind, TreeShape>();
const geometries = new Map<string, THREE.BufferGeometry>();
export function setTreeShape(kind: TreeKind, shape: TreeShape) {
  if (!shapes.has(kind)) shapes.set(kind, shape);
}
/** The two kinds no model covers, and the lime where a model could not be had. */
export function growTreeShape(kind: TreeKind) {
  if (!shapes.has(kind)) shapes.set(kind, kind === 'pollard' ? growPollard() : growLime());
}
export const hasTreeShape = (kind: TreeKind) => shapes.has(kind);

export function treeLevel(kind: TreeKind, level: Level): THREE.BufferGeometry | null {
  const key = `${kind}-${level}`;
  const made = geometries.get(key);
  if (made) return made;
  const shape = shapes.get(kind);
  if (!shape) return null;
  const spec: KindSpec = TREE_KINDS[kind];
  const geometry = buildTreeLevel(
    shape,
    spec.dress,
    spec[LEVELS[level]],
    KINDS.indexOf(kind) + 1.5
  );
  geometries.set(key, geometry);
  return geometry;
}

const _camera = new THREE.Vector3();
const _look = new THREE.Vector3();
const _place = new THREE.Vector3();
const _size = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const _matrix = new THREE.Matrix4();
const _frame = new THREE.Matrix4();
const _inverse = new THREE.Matrix4();

const drawn = (object: THREE.Object3D) => {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  return true;
};

/** How a camera sees the plan: its bearing, and how far either side of it. */
export interface PlanView {
  readonly fx: number;
  readonly fz: number;
  /** Half the opening on the plan, radians; Infinity when it sees all round. */
  readonly half: number;
}
/** The view's outline on the plan: the widest bearing of its four corner rays. */
export function planView(
  look: { readonly x: number; readonly y: number; readonly z: number },
  tanX: number,
  tanY: number
): PlanView {
  const level = Math.hypot(look.x, look.z);
  // A corner ray's way along the bearing, least where the view tips most.
  const along = level - tanY * Math.abs(look.y);
  if (level < 1e-3 || along < 0.12) return { fx: 0, fz: -1, half: Infinity };
  return { fx: look.x / level, fz: look.z / level, half: Math.atan2(tanX, along) };
}
/** Whether a circle on the plan touches the view's outline, `extra` radians wider. */
export function inPlanView(view: PlanView, dx: number, dz: number, radius: number, extra = 0) {
  const half = view.half + extra;
  if (half >= Math.PI / 2 - 0.05) return true;
  const along = dx * view.fx + dz * view.fz;
  const across = Math.abs(dx * view.fz - dz * view.fx);
  return along > -radius && along * Math.sin(half) - across * Math.cos(half) > -radius;
}

export class ValleyForest {
  readonly group = new THREE.Group();
  private readonly materials: TreeMaterials = treeMaterials();
  private readonly slots = new Map<string, Slot>();
  private count = 0;
  private kind = new Uint8Array(0);
  private matrices = new Float32Array(0);
  /** x, y of the crown's middle, z, reach on the plan. */
  private place = new Float32Array(0);
  private distance = new Float32Array(0);
  private readonly perKind = new Int32Array(KINDS.length);
  private stands: readonly Stand[] = [];
  private shown: boolean[] = [];
  private stale = true;
  private readonly last = new Float32Array(9);
  private bearing = 0;
  private readonly nearest = new Float32Array(16);

  constructor() {
    this.group.name = 'valley-trees';
    this.group.matrixAutoUpdate = false;
    this.group.userData.civicOccluders = () => this.boles();
    if (artOn('B13')) {
      this.group.userData.sunCrowns = () => this.crowns();
      this.group.userData.sunCrownKey = () => this.crownKey();
    }
  }

  /**
   * Every tree's bark without its leaves, wherever the camera looks: what the
   * square's lamp shadows are baked from (`exportCivicOccluders`).
   */
  boles(): THREE.InstancedMesh[] {
    return KINDS.flatMap((kind, k) => {
      const tree = this.perKind[k] ? treeLevel(kind, 1) : null;
      if (!tree) return [];
      const at = tree.getAttribute('position'),
        seed = tree.getAttribute('leafSeed');
      const bark = Array.from(tree.index!.array).filter((v) => seed.getX(v) < -0.5);
      const solid = new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          bark.flatMap((v) => [at.getX(v), at.getY(v), at.getZ(v)]),
          3
        )
      );
      const mesh = new THREE.InstancedMesh(solid, undefined, this.perKind[k]);
      mesh.name = `valley-tree-${kind}-bole`;
      let n = 0;
      for (let i = 0; i < this.count; i++)
        if (this.kind[i] === k) mesh.setMatrixAt(n++, _matrix.fromArray(this.matrices, i * 16));
      mesh.matrixWorld.copy(this.group.matrixWorld);
      return [mesh];
    });
  }

  /**
   * ART B13: every tree whole, wherever the camera looks: what Low's sun shade is surveyed from
   * (`sunReachBake.ts`). The caller puts its own material on them and disposes of them.
   */
  private crowns(): SunCrowns {
    const meshes: THREE.InstancedMesh[] = [];
    const leaves: number[] = [];
    KINDS.forEach((kind, k) => {
      const tree = this.perKind[k] ? treeLevel(kind, 2) : null;
      if (!tree) return;
      const mesh = new THREE.InstancedMesh(tree, undefined, this.perKind[k]);
      let n = 0;
      for (let i = 0; i < this.count; i++)
        if (this.kind[i] === k) mesh.setMatrixAt(n++, _matrix.fromArray(this.matrices, i * 16));
      mesh.matrixWorld.copy(this.group.matrixWorld);
      meshes.push(mesh);
      leaves.push(this.leavesLeft(k));
    });
    return { meshes, leaves, sheet: this.materials.depth.map! };
  }
  private leavesLeft(kind: number): number {
    return TREE_YEARS ? KIND_UNIFORMS.uKindNow.value[kind].y : 1;
  }
  /**
   * Changes with the trees that stand and have their shape, and by thirds with the whole wood's
   * leaves. Asked of each kind by itself, one autumn was thirty new surveys of Low's sun shade.
   */
  private crownKey(): number {
    let stand = 0;
    let trees = 0;
    let leaves = 0;
    KINDS.forEach((kind, k) => {
      if (!shapes.has(kind)) return;
      stand += this.perKind[k] * (k + 1);
      trees += this.perKind[k];
      leaves += this.perKind[k] * this.leavesLeft(k);
    });
    return stand * 4 + Math.round((3 * leaves) / Math.max(1, trees));
  }

  get trees() {
    return this.count;
  }
  /** Draws and triangles of the main pass and of one shadow pass, as last listed. */
  cost() {
    const cost = { draws: 0, triangles: 0, shadeDraws: 0, shadeTriangles: 0 };
    for (const slot of this.slots.values()) {
      if (!slot.count) continue;
      const triangles = ((slot.mesh.geometry.index?.count ?? 0) / 3) * slot.count;
      if (slot.shade) {
        cost.shadeDraws++;
        cost.shadeTriangles += triangles;
      } else {
        cost.draws++;
        cost.triangles += triangles;
      }
    }
    return cost;
  }

  /** Read the stands' trees into the forest's own frame. */
  plant(stands: Iterable<Stand>) {
    this.stands = [...stands];
    this.shown = this.stands.map((stand) => drawn(stand.anchor));
    const trees = this.stands.filter((_, i) => this.shown[i]);
    this.count = trees.reduce((sum, stand) => sum + stand.trees.length, 0);
    this.kind = new Uint8Array(this.count);
    this.matrices = new Float32Array(this.count * 16);
    this.place = new Float32Array(this.count * 4);
    this.distance = new Float32Array(this.count);
    this.perKind.fill(0);
    this.group.updateWorldMatrix(true, false);
    _inverse.copy(this.group.matrixWorld).invert();
    let n = 0;
    for (const { anchor, trees: list } of trees) {
      anchor.updateWorldMatrix(true, false);
      _frame.multiplyMatrices(_inverse, anchor.matrixWorld);
      for (const tree of list) {
        _place.set(...tree.position).applyMatrix4(anchor.matrixWorld);
        const { kind, scale, yaw } = placeTree(tree, _place.x, _place.z);
        _turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
        _matrix
          .compose(_place.set(...tree.position), _turn, _size.set(...scale))
          .premultiply(_frame)
          .toArray(this.matrices, n * 16);
        this.kind[n] = KINDS.indexOf(kind);
        this.perKind[this.kind[n]]++;
        n++;
      }
    }
    this.stale = true;
    // Room for the trees there are now; a mesh that has it already is kept.
    for (const [key, slot] of this.slots) {
      const kind = Number(key.split('-')[0]);
      if (slot.list.length >= this.perKind[kind]) {
        slot.list.fill(-1);
        continue;
      }
      slot.dispose();
      this.slots.delete(key);
    }
    this.measure();
  }

  /** Where each tree's crown is and how far it reaches, once its shape is known. */
  private measure() {
    const { place, matrices } = this;
    for (let i = 0; i < this.count; i++) {
      const shape = shapes.get(KINDS[this.kind[i]]);
      const m = i * 16;
      const wide = Math.hypot(matrices[m], matrices[m + 1], matrices[m + 2]),
        tall = Math.hypot(matrices[m + 4], matrices[m + 5], matrices[m + 6]);
      place[i * 4] = matrices[m + 12];
      place[i * 4 + 1] = matrices[m + 13] + (shape ? shape.height * 0.45 : 4) * tall;
      place[i * 4 + 2] = matrices[m + 14];
      place[i * 4 + 3] = (shape ? shape.radius + 0.6 : 6) * wide;
    }
  }

  /** Whether a level still has to be built for trees that stand. */
  private buildNext(finest: Level): boolean {
    for (const level of BUILD_ORDER) {
      if (level < finest) break;
      for (let k = 0; k < KINDS.length; k++) {
        if (!this.perKind[k] || geometries.has(`${KINDS[k]}-${level}`) || !shapes.has(KINDS[k]))
          continue;
        treeLevel(KINDS[k], level);
        return true;
      }
    }
    return false;
  }

  /** The mesh for a kind and level, or for the next coarser level that is ready. */
  private slot(kind: number, level: number, shade: boolean): Slot | null {
    for (let l = level; l < 4; l++) {
      const key = `${kind}-${l}${shade ? '-shade' : ''}`;
      const made = this.slots.get(key);
      if (made) return made;
      const geometry = geometries.get(`${KINDS[kind]}-${l}`);
      if (!geometry) continue;
      const slot = new Slot(
        geometry,
        shade ? this.materials.shadow : this.materials.tree,
        // Room to spare, for stands that arrive after the first.
        Math.ceil((this.perKind[kind] * 1.25) / 32) * 32,
        shade ? this.materials.depth : null,
        `valley-tree-${KINDS[kind]}-${LEVELS[l]}${shade ? '-shadow' : ''}`,
        kind
      );
      slot.list.fill(-1);
      this.slots.set(key, slot);
      this.group.add(slot.mesh);
      return slot;
    }
    return null;
  }

  /** Write the lists again next frame, for a change of tier. */
  refresh() {
    this.stale = true;
  }

  /** Once a frame. Returns true when the lists were written again. */
  update(camera: THREE.Camera, tier: ForestTier): boolean {
    for (let i = 0; i < this.stands.length; i++)
      if (drawn(this.stands[i].anchor) !== this.shown[i]) {
        this.plant(this.stands);
        break;
      }
    if (this.count === 0) {
      if (this.stale) for (const slot of this.slots.values()) slot.mesh.visible = false;
      this.stale = false;
      return false;
    }
    if (this.buildNext(tier.closest > 0 ? 0 : 1)) {
      this.measure();
      this.stale = true;
    }

    const e = camera.matrixWorld.elements;
    const lens = camera.projectionMatrix.elements;
    const tanX = 1 / lens[0],
      tanY = 1 / lens[5];
    // A move of a hand's breadth or a turn of half a degree is worth a new list.
    const { last } = this;
    const moved =
      (e[12] - last[0]) ** 2 + (e[13] - last[1]) ** 2 + (e[14] - last[2]) ** 2 > 0.01 ||
      e[8] * last[3] + e[9] * last[4] + e[10] * last[5] < 0.99996 ||
      Math.abs(tanX - last[6]) + Math.abs(tanY - last[7]) > 1e-4 ||
      last[8] !== (DISTANCE_LOD.enabled ? 1 : 2);
    if (!moved && !this.stale) return false;
    last[0] = e[12];
    last[1] = e[13];
    last[2] = e[14];
    last[3] = e[8];
    last[4] = e[9];
    last[5] = e[10];
    last[6] = tanX;
    last[7] = tanY;
    last[8] = DISTANCE_LOD.enabled ? 1 : 2;
    this.stale = false;
    this.list(tier, tanX, tanY);
    return true;
  }

  private list(tier: ForestTier, tanX: number, tanY: number) {
    const { last, place, distance, count } = this;
    _camera.set(last[0], last[1], last[2]);
    _look.set(-last[3], -last[4], -last[5]);
    // The forest's own frame, which is the scene's unless somebody moves it.
    const view = planView(_look, tanX, tanY);
    const bearing = Math.atan2(view.fz, view.fx);
    // The list is for the frame that is about to be drawn, but the camera may
    // still turn in it: leave room for as much again as it turned since the last.
    const swing = Math.abs(
      Math.atan2(Math.sin(bearing - this.bearing), Math.cos(bearing - this.bearing))
    );
    this.bearing = bearing;
    const extra = 0.07 + Math.min(0.6, swing);
    // A long lens brings trees nearer; 28 degrees either side of level is plain sight.
    const zoom = Math.max(0.3, Math.min(1.6, tanY / 0.53));
    const all = !DISTANCE_LOD.enabled;

    // The nearest few trees may be drawn whole; the reach shrinks to keep it so.
    let [closeReach] = tier.reach;
    const { nearest } = this;
    const most = Math.min(tier.closest, nearest.length - 1);
    nearest.fill(Infinity);
    for (let i = 0; i < count; i++) {
      const p = i * 4;
      const dx = place[p] - _camera.x,
        dy = place[p + 1] - _camera.y,
        dz = place[p + 2] - _camera.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) * zoom;
      distance[i] = inPlanView(view, dx, dz, place[p + 3], extra) ? d : -d;
      if (distance[i] < 0 || d >= nearest[most]) continue;
      let at = most;
      while (at > 0 && nearest[at - 1] > d) {
        nearest[at] = nearest[at - 1];
        at--;
      }
      nearest[at] = d;
    }
    if (tier.closest > 0) closeReach = Math.min(closeReach, nearest[most] / (1 + HANDOVER));

    for (const slot of this.slots.values()) slot.begin();
    const [, nearReach, midReach] = tier.reach;
    const [shadeReach, fineShade] = tier.shade;
    for (let i = 0; i < count; i++) {
      const kind = this.kind[i];
      const d = Math.abs(distance[i]);
      if (distance[i] >= 0) {
        if (all) this.slot(kind, 1, false)?.add(i, 0);
        else {
          const level = d < closeReach ? 0 : d < nearReach ? 1 : d < midReach ? 2 : 3;
          // Past a level's reach the tree is still passing over from that level.
          const reach = level === 1 ? closeReach : level === 2 ? nearReach : midReach;
          const passed = level === 0 || reach <= 0 ? 1 : (d - reach) / (reach * HANDOVER);
          const now = this.slot(kind, level, false);
          const from = passed < 1 ? this.slot(kind, level - 1, false) : null;
          if (from && now && from !== now) {
            // 0 means "all of it", so a share is never quite 0.
            const share = Math.max(0.001, passed);
            from.add(i, share);
            now.add(i, -share);
          } else now?.add(i, 0);
        }
      }
      if (d < shadeReach) this.slot(kind, d < fineShade ? 2 : 3, true)?.add(i, 0);
    }
    for (const slot of this.slots.values()) slot.end(this.matrices);
  }

  dispose() {
    for (const slot of this.slots.values()) slot.dispose();
    this.slots.clear();
  }
}
