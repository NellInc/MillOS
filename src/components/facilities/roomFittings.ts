/**
 * Lamps and chairs for the hall's rooms (B19): shades open underneath with a
 * lit bulb inside, and dining chairs whose back legs run up to carry the back.
 * Shapes only; `facilityGeometry.ts` bakes them into the rooms.
 */
import * as THREE from 'three';
import { bar, bentBar, lampShade, lathe, ring, softBox, turned, type V3 } from './roomCraft';

type Draw = (
  key: 'oak' | 'satin' | 'metal' | 'fabric' | 'lamp',
  geometry: THREE.BufferGeometry,
  colour: string,
  /** How much lamplight falls on it, where a lamp's own face is the thing lit. */
  glow?: number
) => void;

const BULB = '#ffe9bd';
const SHADE_INSIDE = '#fff0d2';
/** The white inside of a shade a hand's breadth from its own bulb. */
const NEAR_BULB = 4.6;

/** A shade on its flex from the ceiling. `lip` is the height of its open edge. */
export function drawPendant(
  draw: Draw,
  x: number,
  z: number,
  lip: number,
  ceiling: number,
  colour: string
) {
  const at: V3 = [x, lip, z];
  const shade = lampShade(at);
  draw('satin', shade.outside, colour);
  draw('satin', shade.inside, SHADE_INSIDE, NEAR_BULB);
  draw('metal', shade.holder, '#b08d57');
  draw('lamp', shade.bulb, BULB);
  draw('metal', bar([x, lip + 0.2, z], [x, ceiling - 0.02, z], 0.0045, 6), '#2b2d30');
  // The rose: a turned cup against the ceiling.
  draw(
    'satin',
    lathe(
      [x, ceiling, z],
      [
        [0.008, -0.036],
        [0.022, -0.034],
        [0.05, -0.016],
        [0.056, 0],
      ],
      18
    ),
    '#e9e3d5'
  );
}

/** A floor lamp: a linen drum open above and below, on a brass stem. */
export function drawFloorLamp(draw: Draw, at: V3) {
  const [x, y, z] = at;
  draw(
    'metal',
    lathe(
      at,
      [
        [0.152, 0],
        [0.152, 0.01],
        [0.14, 0.02],
        [0.04, 0.03],
        [0.02, 0.05],
        [0.0125, 0.09],
      ],
      24
    ),
    '#2b2d30'
  );
  draw('metal', bar([x, y + 0.04, z], [x, y + 1.4, z], 0.012, 10), '#b08d57');
  const low = y + 1.31,
    high = y + 1.57;
  const [r0, r1] = [0.2, 0.145];
  // Light comes through the cloth, most at the height of the bulb.
  const cloth = (inside: boolean) => {
    const rows: [number, number][] = [];
    for (let i = 0; i <= 5; i++) {
      const t = inside ? 1 - i / 5 : i / 5;
      rows.push([r0 + (r1 - r0) * t - (inside ? 0.004 : 0), low + (high - low) * t]);
    }
    return lathe([x, 0, z], rows, 28);
  };
  draw('fabric', cloth(false), '#f1ddb5', 3.4);
  draw('fabric', cloth(true), SHADE_INSIDE, NEAR_BULB);
  for (const [h, r] of [
    [low, r0],
    [high, r1],
  ])
    draw('fabric', ring([x, h, z], r - 0.002, 0.005, 28), '#b98a4e');
  // Three wires hold the drum to the stem below the bulb.
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3;
    draw(
      'metal',
      bar(
        [x, y + 1.4, z],
        [x + Math.cos(a) * 0.186, low + 0.05, z + Math.sin(a) * 0.186],
        0.0022,
        5
      ),
      '#b08d57'
    );
  }
  draw('metal', turned([x, y + 1.395, z], 0.018, 0.02, 0.045, 12), '#b08d57');
  draw(
    'lamp',
    lathe(
      [x, y + 1.44, z],
      [
        [0.016, 0],
        [0.02, 0.016],
        [0.035, 0.042],
        [0.036, 0.062],
        [0.024, 0.086],
        [0, 0.094],
      ],
      14
    ),
    BULB
  );
}

/** A desk lamp's head, its lip at `at`. */
export function drawDeskLampHead(draw: Draw, at: V3, colour: string) {
  const shade = lampShade(at, 0.44);
  draw('satin', shade.outside, colour);
  draw('satin', shade.inside, SHADE_INSIDE, NEAR_BULB);
  draw('metal', shade.holder, '#b08d57');
  draw('lamp', shade.bulb, BULB);
}

/** A shell bent to the back of whoever sits in it: the middle set back by `hollow`. */
function backShell(width: number, height: number, depth: number, hollow: number) {
  const g = new THREE.BoxGeometry(width, height, depth, 6, 4, 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / (width / 2),
      v = p.getY(i) / (height / 2);
    // Round the corners off, and curve it round the sitter.
    const corner = Math.max(0, Math.abs(u) - 0.72) / 0.28;
    p.setY(i, p.getY(i) * (1 - 0.13 * corner * corner * Math.abs(v)));
    p.setX(i, p.getX(i) * (1 - 0.05 * v * v));
    p.setZ(i, p.getZ(i) - hollow * (1 - u * u));
  }
  g.computeVertexNormals();
  return g;
}

/**
 * A dining chair in its own frame: seat centre at the origin, facing +z. The
 * two back legs are one bent piece from the floor to the top of the back.
 */
export function drawDiningChair(
  draw: Draw,
  shell: string,
  floor: number,
  oak: string,
  /** Off where the worn shells of `softThings.ts` go on instead. */
  shells = true
) {
  const foot = (x: number, z: number) =>
    draw('satin', turned([x, floor, z], 0.015, 0.0155, 0.014, 8), '#2b2d30');
  for (const s of [-1, 1]) {
    draw('oak', turned([s * 0.185, floor + 0.012, 0.175], 0.0135, 0.0175, 0.43, 10), oak);
    foot(s * 0.185, 0.175);
    draw(
      'oak',
      bentBar(
        [
          [s * 0.19, floor + 0.012, -0.225],
          [s * 0.186, 0.25, -0.196],
          [s * 0.182, 0.45, -0.19],
          [s * 0.176, 0.62, -0.208],
          [s * 0.168, 0.835, -0.256],
        ],
        0.0155,
        8,
        7
      ),
      oak
    );
    draw('oak', new THREE.IcosahedronGeometry(0.0175, 1).translate(s * 0.168, 0.835, -0.256), oak);
    foot(s * 0.19, -0.225);
    // The rail under the side of the seat ties front leg to back.
    draw('oak', new THREE.BoxGeometry(0.02, 0.034, 0.36).translate(s * 0.183, 0.427, -0.008), oak);
  }
  draw('oak', new THREE.BoxGeometry(0.35, 0.034, 0.02).translate(0, 0.427, 0.176), oak);
  draw('oak', new THREE.BoxGeometry(0.35, 0.034, 0.02).translate(0, 0.427, -0.19), oak);
  if (!shells) return;
  draw('satin', softBox([0.44, 0.034, 0.42], [0, 0.459, 0.004], 0.014), shell);
  draw('fabric', softBox([0.385, 0.028, 0.365], [0, 0.488, 0.012], 0.011), '#e9dfcc');
  draw(
    'satin',
    backShell(0.43, 0.27, 0.018, 0.026).rotateX(-0.215).translate(0, 0.705, -0.193),
    shell
  );
}
