/**
 * GLASS YOU CAN SEE THROUGH, AND CAN SEE (art report F11).
 *
 * A sheet of outdoor glass that is nearly clear by day: a faint green tint, a
 * greener cut edge, one soft streak of sky, and rain splash and dust along the
 * foot. A row of small printed lozenges at eye height tells a person walking
 * that there is something there. It is one sheet and one draw; the alpha of each
 * part rides in the vertex colour.
 *
 * The bus shelter's back and the petrol shop's front use it. Both were a
 * near-white film, so the people and the shop behind it stood in fog.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface PaneLook {
  /** Height of the printed row above the pane's foot; none when left out. */
  band?: number;
  /** Height the dust reaches above the pane's foot. */
  dust?: number;
  /** Where each streak of sky crosses the foot, 0 to 1 across the pane. */
  streak?: readonly number[];
  /** Width of the green cut edge; 0 where the frame covers it. */
  edge?: number;
}

const TINT = [new THREE.Color('#6f8a80'), 0.055] as const;
const EDGE = [new THREE.Color('#3f7a68'), 0.62] as const;
const SKY = [new THREE.Color('#e4eef2'), 0.2] as const;
const DUST = [new THREE.Color('#a59f8c'), 0.3] as const;
const PRINT = [new THREE.Color('#efe9d8'), 0.86] as const;

/** A pane in the XY plane, facing +Z, its foot at y 0 and its middle at x 0. */
export function clearPane(
  width: number,
  height: number,
  look: PaneLook = {}
): THREE.BufferGeometry {
  const { band, dust = 0.5, streak = [], edge = 0.014 } = look;
  const position: number[] = [];
  const colour: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const x0 = -width / 2;
  const x1 = width / 2;
  // The parts lie in one plane and are drawn in this order; the material writes no depth.
  const quad = (
    corners: readonly (readonly [x: number, y: number, alpha: number])[],
    [paint]: readonly [THREE.Color, number]
  ) => {
    const base = position.length / 3;
    for (const [x, y, alpha] of corners) {
      position.push(x, y, 0);
      colour.push(paint.r, paint.g, paint.b, alpha);
      uv.push((x - x0) / width, y / height);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const sheet = (
    a: number,
    b: number,
    y0: number,
    y1: number,
    part: readonly [THREE.Color, number],
    foot = part[1],
    top = part[1]
  ) =>
    quad(
      [
        [a, y0, foot],
        [b, y0, foot],
        [b, y1, top],
        [a, y1, top],
      ],
      part
    );

  sheet(x0, x1, 0, height, TINT);
  // Splash and dust: thick at the foot, gone in two steps.
  sheet(x0, x1, 0, dust * 0.3, DUST, DUST[1], DUST[1] * 0.4);
  sheet(x0, x1, dust * 0.3, dust, DUST, DUST[1] * 0.4, 0);
  for (const from of streak) {
    // A slanting reflection of open sky with soft sides, inside the pane from foot to head.
    const lean = Math.min(0.42 * height, 0.3 * width);
    const wide = Math.min(0.32, width * 0.14);
    const at = x0 + from * width;
    const strip = (left: number, right: number, a: number, b: number) =>
      quad(
        [
          [at + left, dust, 0],
          [at + right, dust, 0],
          [at + right + lean, height, b],
          [at + left + lean, height, a],
        ],
        SKY
      );
    strip(0, wide, 0, SKY[1]);
    strip(wide, wide * 2, SKY[1], SKY[1]);
    strip(wide * 2, wide * 3, SKY[1], 0);
    strip(wide * 3.6, wide * 4, 0, SKY[1] * 0.7);
    strip(wide * 4, wide * 4.4, SKY[1] * 0.7, 0);
  }
  if (edge > 0) {
    sheet(x0, x0 + edge, 0, height, EDGE);
    sheet(x1 - edge, x1, 0, height, EDGE);
    sheet(x0 + edge, x1 - edge, height - edge, height, EDGE);
    sheet(x0 + edge, x1 - edge, 0, edge, EDGE);
  }
  if (band !== undefined) {
    const step = 0.13;
    const count = Math.floor((width - 0.16) / step);
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * step;
      quad(
        [
          [x, band - 0.042, PRINT[1]],
          [x + 0.03, band, PRINT[1]],
          [x, band + 0.042, PRINT[1]],
          [x - 0.03, band, PRINT[1]],
        ],
        PRINT
      );
    }
    for (const y of [band - 0.075, band + 0.075])
      sheet(x0 + 0.05, x1 - 0.05, y - 0.005, y + 0.005, PRINT);
  }
  const geometry = new THREE.BufferGeometry().setIndex(index);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      position.map((_, i) => (i % 3 === 2 ? 1 : 0)),
      3
    )
  );
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 4));
  return geometry;
}

let glass: THREE.MeshStandardMaterial | undefined;
/** Shared by every clear pane; made when the first one is. */
export function clearGlassMaterial(): THREE.MeshStandardMaterial {
  return (glass ??= new THREE.MeshStandardMaterial({
    name: 'clear-outdoor-glass',
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    // Rough enough that the moon is a sheen in it and not a disc.
    roughness: 0.34,
    metalness: 0,
  }));
}

/**
 * The petrol shop's front and its open door's leaf, in station-local metres, as one
 * sheet. The front stands behind the mullions (x -7.97) and faces the pumps (+x);
 * `door` is the leaf's glass as the old box had it: its middle and its size.
 */
export function stationShopGlass(door: {
  position: readonly [number, number, number];
  size: readonly [number, number, number];
}): THREE.BufferGeometry {
  const front = clearPane(9.6, 4.82, { dust: 0.62, streak: [0.05, 0.56], edge: 0 });
  front.rotateY(Math.PI / 2).translate(-8.04, 0.18, 0);
  const [, tall, wide] = door.size;
  const leaf = clearPane(wide, tall, { band: 1.16, dust: 0.45, streak: [0.1], edge: 0 });
  leaf
    .rotateY(Math.PI / 2)
    .translate(door.position[0], door.position[1] - tall / 2, door.position[2]);
  const glass = mergeGeometries([front, leaf])!;
  front.dispose();
  leaf.dispose();
  return glass;
}

let shelter: THREE.BufferGeometry | undefined;
/** The bus shelter's back, 3.9 by 2.5 m; the printed row passes over a seated head. */
export const shelterBackGlass = (width: number, height: number): THREE.BufferGeometry =>
  (shelter ??= clearPane(width, height, { band: 1.4, dust: 0.55, streak: [0.3] }));
