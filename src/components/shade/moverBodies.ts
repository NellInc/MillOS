import * as THREE from 'three';
import { TRUCK_WHEEL_LAYOUT } from '../truckbay/OptimizedTruckBay';
import { TIPPER_WHEEL_LAYOUT } from '../truckbay/tipperBody';
import { CREATURE_SHADE, findSoles, type ForkliftParts, type Sole } from './shadeStamps';

/**
 * Finds what moves in the world and stands on the ground: people, forklifts,
 * lorries, the train, the farm's animals and the bird on the fountain. The
 * scene is walked a little every frame, so a body that mounts late (a far part
 * of the site, a passer-by) is found within half a second and no component has
 * to announce itself. A body that leaves the scene is dropped.
 */
export type Mover = { root: THREE.Object3D; x: number; z: number } & (
  | { kind: 'person'; left: THREE.Object3D; right: THREE.Object3D }
  | { kind: 'creature'; species: string; soles: Sole[] }
  | { kind: 'perched' }
  | { kind: 'flock' }
  | { kind: 'sheep' }
  | { kind: 'forklift'; parts: ForkliftParts; near: number }
  | { kind: 'truck'; wheels: THREE.InstancedMesh }
  | { kind: 'lorry' }
  | { kind: 'tractor' }
  | { kind: 'rail'; length: number }
  | { kind: 'coaches' }
  | { kind: 'player'; left: THREE.Object3D; right: THREE.Object3D }
);

const NODES_A_FRAME = 700;
/** How many wheels a yard lorry's tyres are drawn as: the articulated one, and the grain tipper (D6). */
const TRUCK_WHEEL_COUNTS = new Set<number>([TRUCK_WHEEL_LAYOUT.length, TIPPER_WHEEL_LAYOUT.length]);

/** Whoever sits in one of these is part of it, and `CommunityLife` lends its own people. */
const HOLDS_ITS_PEOPLE = new Set([
  'forklift-1',
  'forklift-2',
  'shipping-truck',
  'receiving-truck',
  'mill-lorry',
  'yard-tractor',
  'railway-train',
  'community-autonomous-village-bus',
  'valley-traffic',
  'world-personnel',
]);

const FORKLIFT_TYRE = 0.05;

export class MoverFinder {
  readonly movers: Mover[] = [];
  private readonly known = new WeakSet<THREE.Object3D>();
  private readonly stack: THREE.Object3D[] = [];

  /** Looks through a few hundred nodes; the whole scene takes about 15 frames. */
  search(scene: THREE.Object3D, nodes = NODES_A_FRAME): void {
    const { stack } = this;
    if (!stack.length) stack.push(scene);
    for (let i = 0; i < nodes && stack.length; i++) {
      const node = stack.pop()!;
      if (node.name && !this.known.has(node) && this.take(node)) {
        this.known.add(node);
        // One new body a frame: finding an animal's feet reads its whole mesh.
        i = nodes;
      }
      const { children } = node;
      for (let c = 0; c < children.length; c++) stack.push(children[c]);
    }
  }

  /** Whether a mover shows; drops it when it has left the scene. */
  shows(index: number, scene: THREE.Object3D): boolean {
    let at: THREE.Object3D = this.movers[index].root;
    let visible = at.visible;
    while (at.parent) {
      at = at.parent;
      visible &&= at.visible;
    }
    if (at === scene) return visible;
    this.known.delete(this.movers[index].root);
    this.movers[index] = this.movers[this.movers.length - 1];
    this.movers.pop();
    return false;
  }

  private take(root: THREE.Object3D): boolean {
    const found = describe(root);
    if (!found) return false;
    this.movers.push(found);
    return true;
  }
}

function describe(root: THREE.Object3D): Mover | null {
  const at = { root, x: 0, z: 0 };
  switch (root.name) {
    case 'authored-worker': {
      if (heldBy(root)) return null;
      const left = root.getObjectByName('FootL');
      const right = root.getObjectByName('FootR');
      return left && right ? { ...at, kind: 'person', left, right } : null;
    }
    // ART H2: the player's own body on foot (`onFoot/playerPose.ts`).
    case 'player-body': {
      const left = root.getObjectByName('player-sole-left');
      const right = root.getObjectByName('player-sole-right');
      return left && right ? { ...at, kind: 'player', left, right } : null;
    }
    case 'forklift-1':
    case 'forklift-2':
      return { ...at, kind: 'forklift', parts: { wheels: [] }, near: 0 };
    case 'shipping-truck':
    case 'receiving-truck': {
      let wheels: THREE.InstancedMesh | undefined;
      root.traverse((object) => {
        const mesh = object as THREE.InstancedMesh;
        if (mesh.isInstancedMesh && !mesh.name && TRUCK_WHEEL_COUNTS.has(mesh.count))
          wheels ??= mesh;
      });
      return wheels ? { ...at, kind: 'truck', wheels } : null;
    }
    case 'mill-lorry':
      return { ...at, kind: 'lorry' };
    case 'yard-tractor':
      return { ...at, kind: 'tractor' };
    case 'railway-engine':
      return { ...at, kind: 'rail', length: 10.6 };
    case 'railway-goods-van':
      return { ...at, kind: 'rail', length: 6.6 };
    case 'railway-coaches':
      return (root as THREE.InstancedMesh).isInstancedMesh ? { ...at, kind: 'coaches' } : null;
    // ART G2: the flocks' own instanced meshes (`birds/flockMesh.ts`).
    case 'mill-pigeons':
    case 'field-rooks':
    case 'field-gulls':
      return { ...at, kind: 'flock' };
    // ART G4: the sheep behind the barn (`flock/flockDraw.ts`).
    case 'field-sheep':
    case 'field-sheep-near':
      return { ...at, kind: 'sheep' };
    case 'fountain-bird-motion':
      return { ...at, kind: 'perched' };
  }
  if (!root.name.startsWith('creature-')) return null;
  const species = root.name.slice('creature-'.length);
  if (!CREATURE_SHADE[species]) return null;
  return { ...at, kind: 'creature', species, soles: findSoles(root, species !== 'chicken') };
}

function heldBy(root: THREE.Object3D): boolean {
  for (let at = root.parent; at; at = at.parent) if (HOLDS_ITS_PEOPLE.has(at.name)) return true;
  return false;
}

/**
 * The parts of a forklift as it is drawn now: near and far it is two different
 * models, so this is asked again whenever a wheel has left the vehicle.
 */
export function refreshForklift(root: THREE.Object3D, parts: ForkliftParts): void {
  parts.wheels.length = 0;
  parts.pallet = undefined;
  root.traverse((object) => {
    if (object.name === 'forklift-flour-pallet') parts.pallet = object;
    if (
      typeof object.userData.radius === 'number' &&
      object.userData.radius > FORKLIFT_TYRE &&
      parts.wheels.length < 4
    )
      parts.wheels.push(object);
  });
}
