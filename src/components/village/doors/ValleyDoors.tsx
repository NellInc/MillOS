import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EXTERIOR_LAYERS } from '../../../constants/renderLayers';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { layOutDoors } from '../../../simulation/communityLife';
import {
  doorOpen,
  DOORS_NOW,
  DOORS_OPEN,
  DOORWAY_IDS,
  DOORWAYS,
  type DoorwayId,
} from '../../../simulation/doorways';
import { firstPersonPose } from '../../../utils/firstPersonPose';
import { audioManager } from '../../../utils/audioManager';
import { EXTERIOR_LAMP_LEVEL } from '../../exterior/ExteriorLighting';
import { paintedCraft } from '../square/SquareFronts';
import { keepShopHours, SHOP_LAMPS, SHOPS_KEEP_HOURS } from '../square/shopHours';
import { squarePrint } from '../square/squarePrint';
import { intoVillage } from './doorCuts';
import { leavesOf, type HungLeaf } from './doorLeaves';
import { roomBehind } from './doorRooms';

type Set = 'village' | 'meadow';
const MEADOW: readonly DoorwayId[] = ['fruiterer', 'daily-loaf'];

/** From the world to the group each set is drawn in. */
function frameOf(set: Set) {
  if (set === 'meadow') return new THREE.Matrix4().makeTranslation(0, -EXTERIOR_LAYERS.ground, 0);
  return intoVillage();
}

interface Swinging extends HungLeaf {
  /** Where its corners are in the one mesh. */
  readonly from: number;
  readonly at: Float32Array;
  readonly out: Float32Array;
  shown: number;
}

const _turn = new THREE.Matrix4();
const _normal = new THREE.Matrix3();
const _v = new THREE.Vector3();

/** Lay a leaf's corners where it hangs at `open`, 0 to 1. */
function hang(leaf: Swinging, open: number, position: Float32Array, normal: Float32Array) {
  leaf.shown = open;
  // A bell rings twice as the door goes past it, and hangs still at either end.
  const turn = leaf.turns === 'z' ? leaf.wide * Math.sin(open * Math.PI * 4) : leaf.wide * open;
  if (leaf.turns === 'z') _turn.makeRotationZ(turn);
  else _turn.makeRotationY(leaf.turns === 'y' ? turn : 0);
  _turn.premultiply(leaf.hinge);
  _normal.getNormalMatrix(_turn);
  for (let i = 0; i < leaf.at.length; i += 3) {
    _v.fromArray(leaf.at, i)
      .applyMatrix4(_turn)
      .toArray(position, leaf.from + i);
    _v.fromArray(leaf.out, i)
      .applyMatrix3(_normal)
      .normalize()
      .toArray(normal, leaf.from + i);
  }
}

function build(set: Set) {
  layOutDoors();
  const ids = DOORWAY_IDS.filter((id) => MEADOW.includes(id) === (set === 'meadow'));
  const into = frameOf(set);
  const leaves: Swinging[] = [];
  let from = 0;
  const hung = ids.flatMap((id) => leavesOf(id, into));
  for (const leaf of hung) {
    const at = (leaf.shape.attributes.position.array as Float32Array).slice();
    const out = (leaf.shape.attributes.normal.array as Float32Array).slice();
    leaves.push({ ...leaf, from, at, out, shown: -1 });
    from += at.length;
  }
  const shapes = hung.map(({ shape }) => shape);
  const all = mergeGeometries(shapes)!;
  shapes.forEach((shape) => shape.dispose());
  const position = all.attributes.position as THREE.BufferAttribute;
  const normal = all.attributes.normal as THREE.BufferAttribute;
  position.setUsage(THREE.DynamicDrawUsage);
  normal.setUsage(THREE.DynamicDrawUsage);
  for (const leaf of leaves)
    hang(leaf, 0, position.array as Float32Array, normal.array as Float32Array);
  all.computeBoundingSphere();
  // A leaf wide open stays inside this.
  all.boundingSphere!.radius += 1.3;

  const parts = ids.map((id) => roomBehind(id, into)).filter((room) => room !== null);
  const rooms = mergeGeometries(parts)!;
  parts.forEach((part) => part.dispose());
  rooms.computeBoundingSphere();
  const { day, night } = squarePrint();
  return {
    leaves,
    all,
    position,
    normal,
    rooms,
    /** For whoever walks up to a shop: how far each of its doors has been opened, 0 to 1. */
    walkedUp: new Map(ids.filter((id) => DOORWAYS[id].open).map((id) => [id, 0])),
    wood: paintedCraft(),
    room: byTheClock(
      set,
      new THREE.MeshStandardMaterial({
        name: 'door-rooms',
        map: day,
        vertexColors: true,
        roughness: 0.6,
        emissive: '#ffffff',
        emissiveMap: night,
        emissiveIntensity: ROOM_GLOW.day,
      })
    ),
  };
}
/**
 * The rooms behind the square's shops go dark with the shops (finShops). The Meadow row
 * keeps its windows lit all night, and so its fruiterer keeps the lamp on.
 */
const byTheClock = (set: Set, material: THREE.MeshStandardMaterial) =>
  SHOPS_KEEP_HOURS ? keepShopHours(material, set === 'village' ? SHOP_LAMPS : ALWAYS) : material;
const ALWAYS = { value: 1 };

/** The lamps behind the doors are always lit: by day they hold the room up against the street. */
const ROOM_GLOW = { day: 0.5, night: 0.62 } as const;

const built: Partial<Record<Set, ReturnType<typeof build>>> = {};
/** Drawn with its corners rewritten: a batch would keep the first shape. */
const ownDraw = () => {};

/** Somebody on foot in front of a shop's door, or in its lobby. */
function atTheDoor(id: DoorwayId) {
  if (!firstPersonPose.active) return false;
  const { foot, yaw, lobby = 0, width } = DOORWAYS[id];
  const [x, z] = [firstPersonPose.x - foot[0], firstPersonPose.z - foot[2]];
  const across = x * Math.cos(yaw) - z * Math.sin(yaw);
  const out = x * Math.sin(yaw) + z * Math.cos(yaw);
  return out > -lobby - 0.6 && out < 1.9 && Math.abs(across) < (out > 0 ? 0.95 : width / 2 + 0.3);
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * The doors the village's people use, each on its hinges, and the rooms behind them
 * (C15). One mesh holds every leaf of a place, another every room; a leaf's corners are
 * written again only while it moves.
 */
export function ValleyDoors({ set }: { set: Set }) {
  return DOORS_OPEN ? <Doors set={set} /> : null;
}

function Doors({ set }: { set: Set }) {
  const d = useMemo(() => (built[set] ??= build(set)), [set]);
  const previousHour = useRef<number | null>(null);
  const reduced = useReducedMotion();
  useFrame((_, delta) => {
    const { day, night } = ROOM_GLOW;
    d.room.emissiveIntensity = day + (night - day) * EXTERIOR_LAMP_LEVEL.value;
    for (const [id, was] of d.walkedUp) {
      const here = atTheDoor(id);
      const step = reduced ? 1 : Math.min(0.1, Math.max(0, delta)) / (here ? 0.75 : 1.6);
      d.walkedUp.set(id, Math.max(0, Math.min(1, was + (here ? step : -step))));
    }
    const hour = ((DOORS_NOW.hour % 24) + 24) % 24;
    const elapsed =
      previousHour.current === null ? Infinity : (hour - previousHour.current + 24) % 24;
    previousHour.current = hour;
    let moved = false;
    for (const leaf of d.leaves) {
      if (leaf.turns === 'none') continue;
      const people = DOORS_NOW.still || DOORS_NOW.hour < 0 ? 0 : doorOpen(leaf.door, hour);
      const open = Math.max(people, smooth(d.walkedUp.get(leaf.door) ?? 0));
      if (Math.abs(open - leaf.shown) < 1e-4) continue;
      // A square shop has one swinging bell. The fruiterer's single door has none.
      const bell = leaf.turns === 'z';
      if (elapsed < 0.1 && (bell || leaf.door === 'fruiterer')) {
        const [x, y, z] = DOORWAYS[leaf.door].foot;
        audioManager.playShopDoor(x, y, z, leaf.shown, open, bell);
      }
      hang(leaf, open, d.position.array as Float32Array, d.normal.array as Float32Array);
      d.position.addUpdateRange(leaf.from, leaf.at.length);
      d.normal.addUpdateRange(leaf.from, leaf.at.length);
      moved = true;
    }
    if (moved) d.position.needsUpdate = d.normal.needsUpdate = true;
  });
  return (
    <group name={`${set}-doors`} dispose={null}>
      <mesh
        name={`${set}-door-leaves`}
        geometry={d.all}
        material={d.wood}
        userData={{ noStaticBatch: true, dynamic: true }}
        onBeforeRender={ownDraw}
        castShadow
        receiveShadow
      />
      <mesh
        name={`${set}-door-rooms`}
        geometry={d.rooms}
        material={d.room}
        userData={{ noStaticBatch: true }}
        // The sun may not reach a hallway floor through the back of its house.
        castShadow
        receiveShadow
      />
    </group>
  );
}

/** Triangles in a place's leaves and rooms, for the test that holds the budget. */
export function doorTriangles(set: Set) {
  const d = (built[set] ??= build(set));
  return { leaves: d.all.index!.count / 3, rooms: d.rooms.index!.count / 3 };
}
