/**
 * The neck of a lorry's trailer (endCars, crit-2). The box ended behind the tractor's
 * drive wheels, so nothing seemed to carry its front end. Its floor is lower than those
 * tyres are high, so a step-frame's answer: the upper box runs on over the drive axle,
 * a bolster under it stands on the tractor's turning plate, and below it the floor stops
 * short of the tyres, which cut into its corner in every turn. The tail at the dock, the
 * load and the point it all turns about stay where they are.
 *
 * Trailer-local metres, as in `hollowTrailerParts.ts`. Parked trailers do without: a
 * yard tractor takes those by the pin under their floor.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import {
  hollowTrailerMatte,
  hollowTrailerMetal,
  hollowTrailerSkin,
  joinParts,
  neckedTrailerMatte,
  neckedTrailerMetal,
  TRAILER_BODY,
} from './hollowTrailerParts';

export const TRAILER_NECK = {
  /** Over the drive axle (z 0.4) and short of the exhaust (z 1.17) at any angle of the turn. */
  front: 0.85,
  /** Where the low part begins: clear of the inner tyres at 43 degrees of lock. */
  floorFront: -1,
  corner: 0.2,
  /** Clear of the guards over the drive tyres, whose tops are at 1.215. */
  bottom: 1.32,
  under: 1.25,
} as const;
/** The top of the tractor's turning plate, and half the width between its tyres. */
const PLATE = { y: 1.05, z: 0.05, half: 0.44 } as const;

/** Down one side, round the front and back up the other, seen from above. */
function outline(half: number, front: number, corner: number, back: number) {
  const points: THREE.Vector2[] = [new THREE.Vector2(half, back)];
  for (const [side, from] of [
    [1, 0],
    [-1, Math.PI / 2],
  ] as const)
    for (let i = 0; i <= 5; i += 1) {
      const a = from + (i / 5) * (Math.PI / 2);
      points.push(
        new THREE.Vector2(
          side * (half - corner) + Math.cos(a) * corner,
          front - corner + Math.sin(a) * corner
        )
      );
    }
  points.push(new THREE.Vector2(-half, back));
  return points;
}

/** A plate of that outline between two heights. */
function plate(half: number, front: number, corner: number, back: number, y0: number, y1: number) {
  const shape = new THREE.Shape(outline(half, front, corner, back));
  // Drawn in x and z, pushed up: +y of the drawing becomes +z, and the push goes down.
  return new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false })
    .rotateX(Math.PI / 2)
    .translate(0, y1, 0);
}

/** The walls of that outline between two heights, facing out. */
function walls(front: number, corner: number, bottom: number, top: number): THREE.BufferGeometry {
  const { halfWidth, rear } = TRAILER_BODY;
  const ring = outline(halfWidth, front, corner, rear);
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const middle = front - corner;
  const out = (p: THREE.Vector2) => {
    const x = Math.max(Math.abs(p.x) - (halfWidth - corner), 0) * Math.sign(p.x);
    const z = Math.max(p.y - middle, 0);
    const length = Math.hypot(x, z) || 1;
    return [x / length, 0, z / length] as const;
  };
  for (let i = 0; i + 1 < ring.length; i += 1) {
    const [a, b] = [ring[i], ring[i + 1]];
    const [na, nb] = [out(a), out(b)];
    for (const [p, y, n] of [
      [a, bottom, na],
      [b, top, nb],
      [b, bottom, nb],
      [a, bottom, na],
      [a, top, na],
      [b, top, nb],
    ] as const) {
      position.push(p.x, y, p.y);
      normal.push(...n);
      uv.push(p.x + p.y, y);
    }
  }
  const skin = new THREE.BufferGeometry();
  skin.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  skin.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  skin.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return skin;
}

/** The body: the long upper box, the low one, and the fenders and skirts of the old. */
function neckedSkin(): THREE.BufferGeometry {
  const { bottom, top } = TRAILER_BODY;
  const { front, floorFront, corner, bottom: neck } = TRAILER_NECK;
  const parts = [
    walls(front, corner, neck, top),
    walls(floorFront, 0.05, bottom, neck),
    ...[-1, 1].flatMap((side) => [
      new THREE.BoxGeometry(0.35, 0.16, 2.9).translate(side * 1.42, 1.25, -8.35),
      new THREE.BoxGeometry(0.05, 0.64, 4.2).translate(side * 1.29, 0.64, -4.6),
    ]),
  ];
  return joinParts(parts, 'hollow-trailer-skin');
}

function neckMetal(): THREE.BufferGeometry {
  const { halfWidth, rear, top } = TRAILER_BODY;
  const { front, floorFront, corner, bottom, under } = TRAILER_NECK;
  const g = new PlotGeometry();
  const steel = '#ffffff';
  // The roof's own cap carried forward, and the frame under the neck, 2 cm proud all round.
  g.add(plate(1.31, front + 0.02, corner + 0.02, rear - 0.05, 4.56, 4.68), steel);
  g.add(
    plate(halfWidth + 0.02, front + 0.02, corner + 0.02, floorFront - 0.1, under, bottom + 0.05),
    steel
  );
  // The bolster on the turning plate, and two ribs that spread its weight.
  g.box(
    [PLATE.half * 2, under - PLATE.y + 0.01, 0.92],
    [0, (under + PLATE.y - 0.002) / 2, PLATE.z],
    steel
  );
  // Bands across the front, as on the old front.
  for (const y of [1.95, 2.95, 3.95])
    g.box([2 * (halfWidth - corner), 0.07, 0.03], [0, y, front + 0.012], steel);
  for (const side of [-1, 1])
    g.box(
      [0.05, top - bottom, 0.02],
      [side * (halfWidth - corner - 0.01), (top + bottom) / 2, front + 0.006],
      steel
    );
  // Where the air and light lines plug in.
  g.box([0.7, 0.16, 0.05], [0, 1.78, front + 0.02], steel);
  const metal = g.finish();
  metal.deleteAttribute('color');
  return metal;
}

const NECKED = artOn('endCars');
const once = <T>(make: () => T): (() => T) => {
  let made: T | undefined;
  return () => (made ??= make());
};
/** The trailer a lorry tows, one draw each as before. Shared; never dispose. */
export const lorryTrailerSkin = once(() => (NECKED ? neckedSkin() : hollowTrailerSkin()));
export const lorryTrailerMetal = once(() =>
  NECKED
    ? joinParts([neckedTrailerMetal(TRAILER_NECK.floorFront), neckMetal()], 'hollow-trailer-metal')
    : hollowTrailerMetal()
);
export const lorryTrailerMatte = once(() =>
  NECKED ? neckedTrailerMatte(TRAILER_NECK.floorFront) : hollowTrailerMatte()
);
