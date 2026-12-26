/**
 * Where the village's own models are opened behind their doors (C15): each box in the
 * model's frame, in metres. The first is the doorway itself, with whatever leaf,
 * handle and black recess stood in it; a second is the room behind, where a model has
 * a footing or a slab that would show above its floor.
 */
import * as THREE from 'three';
import { DOORS_OPEN, DOORWAYS, LOAF_PASSAGE, type Doorway } from '../../../simulation/doorways';
import { MEADOW_ROW } from '../../../constants/meadowWay';
import { SITE_LAYOUT } from '../../../constants/siteLayout';
import { cutOpening, type CutBox } from './cutOpening';

const home = (depth: number): readonly CutBox[] => [
  [
    [-0.47, 0.0905, depth / 2 - 0.4],
    [0.47, 2.06, depth / 2 + 0.34],
  ],
  [
    [-1.1, 0.0905, depth / 2 - 2.35],
    [1.3, 2.5, depth / 2 - 0.02],
  ],
];
const fruit = DOORWAYS.fruiterer;

const CUTS = {
  pub: [
    [
      [-0.612, 0.1675, 2.6],
      [0.612, 2.437, 3.35],
    ],
    [
      [-1.75, 0.1675, 0.1],
      [1.75, 2.95, 2.96],
    ],
  ],
  townhall: [
    [
      [-1.2635, 0.8426, 4.6],
      [1.2635, 4.263, 5.3],
    ],
    [
      [-2.7, 0.8426, 0.9],
      [2.7, 4.6, 4.95],
    ],
  ],
  // The pulls and the kickplate are on the leaves now.
  'townhall-craft': [
    [
      [-1.2635, 0.8426, 5.04],
      [1.2635, 4.263, 5.3],
    ],
  ],
  'home-1': home(4.5),
  'home-2': home(4.2),
  allotment: [
    [
      [-3.73, 0.021, -3.4],
      [-2.87, 1.88, -2.9],
    ],
    // The old lintel, and the shed's inside.
    [
      [-3.8, 1.72, -3.12],
      [-2.8, 1.96, -2.95],
    ],
    [
      [-4.5, 0.021, -5.2],
      [-2.1, 2.0, -3.17],
    ],
  ],
  'meadow-row': [
    [
      [MEADOW_ROW.front - 0.3, 0.031, fruit.foot[2] - fruit.width / 2],
      [MEADOW_ROW.front + 0.25, 0.03 + fruit.height, fruit.foot[2] + fruit.width / 2],
    ],
  ],
  'meadow-passage': [
    [
      [LOAF_PASSAGE.x - LOAF_PASSAGE.width / 2, -0.1, MEADOW_ROW.start - 0.1],
      [LOAF_PASSAGE.x + LOAF_PASSAGE.width / 2, LOAF_PASSAGE.height, MEADOW_ROW.start + 0.45],
    ],
  ],
} as const satisfies Record<string, readonly CutBox[]>;

/** The model with its doorway open, or as it is where C15 is off or it has none. */
export function openDoorway(name: string, model: THREE.BufferGeometry): THREE.BufferGeometry {
  const boxes = DOORS_OPEN ? CUTS[name as keyof typeof CUTS] : undefined;
  return boxes ? cutOpening(model, boxes) : model;
}

const opened = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** The same for a model that is kept for good, cut once. */
export function openedDoorway(name: string, model: THREE.BufferGeometry): THREE.BufferGeometry {
  let cut = opened.get(model);
  if (!cut) opened.set(model, (cut = openDoorway(name, model)));
  return cut;
}

/** A place in a doorway's own frame. */
export const doorPlace = (door: Doorway) =>
  new THREE.Matrix4().makeRotationY(door.yaw).setPosition(...door.foot);

/** From the world to the village's own group. */
export function intoVillage() {
  const { position, rotation, scale } = SITE_LAYOUT.landmarks.village;
  return new THREE.Matrix4()
    .compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
      new THREE.Vector3(scale, scale, scale)
    )
    .invert();
}

/** The two shops whose people come from the back, and that wall in their door's frame. */
export const SHOPS_WITH_A_BACK = ['baker', 'provisions'] as const;
export const SHOP_BACK = -2.42;

/** The square's rooms with the way through to the back of those two. */
export function openedShopRooms(rooms: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!DOORS_OPEN) return rooms;
  return SHOPS_WITH_A_BACK.reduce((model, id) => {
    const place = intoVillage().multiply(doorPlace(DOORWAYS[id])).invert();
    const cut = cutOpening(
      model,
      [
        [
          [-0.4, 0.004, SHOP_BACK - 0.25],
          [0.4, 2.02, SHOP_BACK + 0.25],
        ],
      ],
      place
    );
    if (cut !== model) model.dispose();
    return cut;
  }, rooms);
}
