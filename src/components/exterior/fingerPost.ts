/**
 * The arms of the finger post by the mill's bus stop (finishing round, station 12):
 * pointed boards with the names painted on both sides, where there were three nearly
 * parallel bars with a brown dash on each. Two short arms along the pavement send the
 * valley walk on, north to the lake and south to the wheat, so that the walk needs no
 * second post here.
 */
import * as THREE from 'three';
import { mergeQuads, sheetQuad, type SheetCell } from './stationSheet';

type AddPart = (geometry: THREE.BufferGeometry, colour: string) => unknown;

/** The way each arm points, over the ground, as [x, z]: the farm is east, the village west. */
const ARMS: readonly {
  cell: SheetCell;
  y: number;
  to: readonly [number, number];
  long: number;
}[] = [
  { cell: 'mill', y: 2.56, to: [-0.8, -0.6], long: 0.96 },
  { cell: 'farm', y: 2.35, to: [0.97, -0.24], long: 0.96 },
  { cell: 'village', y: 2.14, to: [-0.98, -0.2], long: 0.96 },
  { cell: 'lake', y: 1.93, to: [0, -1], long: 0.62 },
  { cell: 'wheat', y: 1.93, to: [0, 1], long: 0.62 },
];
const HIGH = 0.19;
const THICK = 0.034;
const FROM = 0.055;

export function addFingerPost(add: AddPart, [x, z]: readonly [number, number]): void {
  for (const { y, to, long } of ARMS) {
    const outline = new THREE.Shape();
    const h = HIGH / 2;
    outline.moveTo(FROM, -h);
    outline.lineTo(FROM + long - 0.07, -h);
    outline.lineTo(FROM + long + 0.03, 0);
    outline.lineTo(FROM + long - 0.07, h);
    outline.lineTo(FROM, h);
    const arm = new THREE.ExtrudeGeometry(outline, { depth: THICK, bevelEnabled: false });
    const yaw = Math.atan2(-to[1], to[0]);
    add(
      arm
        .translate(0, 0, -THICK / 2)
        .rotateY(yaw)
        .translate(x, y, z),
      '#1d4a39'
    );
    // The clip that holds it to the post.
    add(new THREE.CylinderGeometry(0.086, 0.086, 0.05, 12).translate(x, y, z), '#1a2421');
  }
}

/** The names, both sides of each arm. */
export const FINGER_POST_ARMS = (() => {
  let made: THREE.BufferGeometry | null = null;
  return ([x, z]: readonly [number, number]): THREE.BufferGeometry =>
    (made ??= mergeQuads(
      ARMS.flatMap(({ cell, y, to, long }) => {
        const yaw = Math.atan2(-to[1], to[0]);
        const out = FROM + long / 2 - 0.015;
        return [1, -1].map((side) => {
          const lift = side * (THICK / 2 + 0.002);
          return sheetQuad(
            cell,
            [
              x + Math.cos(yaw) * out + Math.sin(yaw) * lift,
              y,
              z - Math.sin(yaw) * out + Math.cos(yaw) * lift,
            ],
            side > 0 ? yaw : yaw + Math.PI,
            0.96
          );
        });
      }),
      'finger-post-names'
    ));
})();
