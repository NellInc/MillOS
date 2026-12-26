import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { MILL_PALLET_SACK_SCALE, MILL_SACK } from '../../utils/millSack';
import { ARM, TINED_HANDS } from './sackArmMotion';

const YELLOW = '#d79a1e';
const DARK = '#262d32';
const STEEL = '#a9b2b6';
const RUBBER = '#1c2124';

/** The bones, in order. Each part is authored about its own joint. */
export const ARM_BONES: readonly string[] = [
  'turret',
  'lower',
  'upper',
  'hand',
  ...(TINED_HANDS ? ['jaw-left', 'jaw-right'] : []),
];

const SACK_HALF = (MILL_SACK.height * MILL_PALLET_SACK_SCALE) / 2;
/**
 * A jaw of the tined hand: five tines bent to an arc about the shaft they turn on,
 * so they slide in under a sack and out again without sweeping any lower. `x` and
 * `y` are the shaft's, from the wrist pin; `open` is how far it turns, in radians.
 */
export const JAW = {
  x: 0.2,
  radius: 0.32,
  y: -ARM.hand - SACK_HALF - 0.006 + 0.32,
  tines: 5,
  /** The rollers' own pitch, and half a pitch off them. */
  pitch: 0.105,
  from: -0.4,
  to: -1.86,
  open: 1.42,
} as const;

/** A link: round bosses at both joints with a tapering web between, chamfered. Runs up y. */
function link(length: number, bigR: number, smallR: number, thick: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // The straight sides touch both circles.
  const lean = Math.asin((bigR - smallR) / length);
  shape.absarc(0, 0, bigR, Math.PI - lean, 2 * Math.PI + lean, false);
  shape.absarc(0, length, smallR, lean, Math.PI - lean, false);
  shape.closePath();
  const bevel = 0.018;
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: thick - 2 * bevel,
    curveSegments: 9,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
  });
  g.clearGroups();
  // Drawn in x and y; the arm bends in y and z.
  g.translate(0, 0, -(thick - 2 * bevel) / 2).rotateY(Math.PI / 2);
  return g;
}

const across = (radius: number, length: number, x: number, y: number, z: number, sides = 16) =>
  new THREE.CylinderGeometry(radius, radius, length, sides).rotateZ(Math.PI / 2).translate(x, y, z);

const hose = (points: readonly (readonly [number, number, number])[], radius: number) =>
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
    14,
    radius,
    7
  );

/** One jaw about its shaft, `side` the way it closes from. */
function addJaw(jaw: PlotGeometry, side: 1 | -1): void {
  const { radius, tines, pitch, from, to } = JAW;
  const at = (angle: number, z: number, r: number = radius): [number, number, number] => [
    side * r * Math.cos(angle),
    r * Math.sin(angle),
    z,
  ];
  jaw.add(new THREE.CylinderGeometry(0.022, 0.022, 0.6, 8).rotateX(Math.PI / 2), STEEL);
  for (const z of [-0.295, 0.295]) jaw.beam(at(from, z, 0), at(from, z), 0.034, YELLOW);
  const back = at(from, 0);
  jaw.box([0.045, 0.045, 0.62], back, YELLOW);
  for (let i = 0; i < tines; i++) {
    const z = (i - (tines - 1) / 2) * pitch - pitch / 2;
    const points = Array.from(
      { length: 6 },
      (_, k) => new THREE.Vector3(...at(from + ((to - from) * k) / 5, z))
    );
    jaw.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 9, 0.011, 5), STEEL);
  }
}

/**
 * The arm as one skinned geometry of four rigid parts, so it is one draw. Its
 * shape is a palletiser's: a turret on a post, two links with the rods that
 * keep the wrist level, and a suction plate the size of two sacks.
 */
export function createSackArmGeometry(): THREE.BufferGeometry {
  const plots = ARM_BONES.map(() => new PlotGeometry());
  const [turret, lower, upper, hand, ...jaws] = plots;

  // Turret. Its joint is the foot of the arm, on the floor; forward is +z.
  const s = ARM.shoulderY;
  const f = ARM.shoulderForward;
  turret.add(new THREE.CylinderGeometry(0.29, 0.29, 0.1, 20).translate(0, s - 0.52, 0), DARK);
  turret.add(new THREE.CylinderGeometry(0.27, 0.3, 0.14, 20).translate(0, s - 0.4, 0), YELLOW);
  for (const side of [-1, 1]) {
    turret.rolled([0.09, 0.5, 0.5], [side * 0.185, s - 0.12, f - 0.06], YELLOW, 0.03);
    turret.add(across(0.16, 0.03, side * 0.245, s, f, 18), DARK);
    turret.add(across(0.035, 0.03, side * 0.268, s, f, 8), STEEL);
  }
  turret.rolled([0.32, 0.2, 0.42], [0, s - 0.28, -0.05], YELLOW, 0.03);
  // Shoulder motor on one side, cabinet of valves behind.
  turret.add(across(0.095, 0.26, -0.4, s - 0.01, f, 14), DARK);
  turret.add(across(0.07, 0.05, -0.55, s - 0.01, f, 14), STEEL);
  turret.rolled([0.3, 0.3, 0.16], [0, s - 0.06, -0.25], DARK, 0.02);

  // Lower link, with the rod that runs beside it.
  lower.add(link(ARM.lower, 0.17, 0.14, 0.17), YELLOW);
  lower.add(across(0.125, 0.24, 0, ARM.lower, 0, 16), DARK);
  lower.add(across(0.03, 0.29, 0, ARM.lower, 0, 8), STEEL);
  lower.beam([0.13, 0.02, -0.2], [0.13, ARM.lower + 0.02, -0.2], 0.034, STEEL);
  lower.box([0.05, 0.09, 0.24], [0.13, ARM.lower + 0.02, -0.1], DARK);
  lower.box([0.05, 0.09, 0.24], [0.13, 0.02, -0.1], DARK);
  // A pressed recess down the link's side, and the hose clipped to it.
  for (const side of [-1, 1])
    lower.box([0.004, ARM.lower * 0.52, 0.09], [side * 0.087, ARM.lower * 0.47, 0], DARK);
  lower.add(
    hose(
      [
        [-0.12, -0.05, -0.16],
        [-0.13, 0.35, -0.15],
        [-0.13, ARM.lower * 0.7, -0.13],
        [-0.1, ARM.lower, -0.18],
      ],
      0.024
    ),
    RUBBER
  );

  // Upper link: a stub behind the elbow carries its motor.
  upper.add(link(ARM.upper, 0.145, 0.075, 0.13), YELLOW);
  upper.rolled([0.2, 0.36, 0.2], [0, -0.2, 0], YELLOW, 0.03);
  upper.add(new THREE.CylinderGeometry(0.085, 0.085, 0.24, 14).translate(0, -0.48, 0), DARK);
  upper.add(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 14).translate(0, -0.61, 0), STEEL);
  upper.beam([0.1, 0.02, 0.15], [0.1, ARM.upper - 0.01, 0.13], 0.028, STEEL);
  upper.add(across(0.07, 0.2, 0, ARM.upper, 0, 14), DARK);
  for (const side of [-1, 1])
    upper.box([0.004, ARM.upper * 0.5, 0.055], [side * 0.067, ARM.upper * 0.44, 0], DARK);
  upper.add(
    hose(
      [
        [-0.1, 0, -0.16],
        [-0.1, 0.5, -0.15],
        [-0.1, 1.2, -0.13],
        [-0.09, ARM.upper - 0.05, -0.1],
      ],
      0.024
    ),
    RUBBER
  );

  // The hand hangs from the wrist pin and stays level.
  const plate = -ARM.hand + (MILL_SACK.height * MILL_PALLET_SACK_SCALE) / 2 + 0.02;
  hand.rolled([0.14, 0.2, 0.2], [0, -0.06, 0], YELLOW, 0.02);
  hand.add(new THREE.CylinderGeometry(0.065, 0.065, 0.12, 14).translate(0, -0.2, 0), DARK);
  hand.add(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 16).translate(0, plate + 0.1, 0), STEEL);
  hand.box([0.09, -0.26 - plate - 0.1, 0.09], [0, (-0.26 + plate + 0.1) / 2, 0], DARK);
  hand.rolled([0.7, 0.05, 0.56], [0, plate + 0.055, 0], STEEL, 0.012);
  if (TINED_HANDS) {
    // Two pads that steady the pair from above, and a cylinder to each jaw's shaft.
    for (const x of [-0.19, 0.19]) hand.box([0.2, 0.05, 0.5], [x, plate + 0.006, 0], RUBBER);
    for (const z of [-0.31, 0.31]) hand.box([0.52, 0.07, 0.025], [0, JAW.y, z], DARK);
    hand.box([0.05, 0.05, 0.62], [0, JAW.y, 0], DARK);
    jaws.forEach((jaw, i) => addJaw(jaw, i ? 1 : -1));
  }
  for (const x of TINED_HANDS ? [] : [-0.2, 0.2]) {
    hand.rolled([0.12, 0.05, 0.5], [x, plate + 0.1, 0], DARK, 0.012);
    for (const z of [-0.19, 0, 0.19])
      hand.add(
        new THREE.CylinderGeometry(0.035, 0.062, 0.05, 10).translate(x, plate + 0.006, z),
        RUBBER
      );
  }
  hand.add(
    hose(
      [
        [-0.08, 0.02, -0.12],
        [-0.2, -0.1, -0.16],
        [-0.24, -0.26, -0.1],
        [-0.2, plate + 0.12, -0.04],
      ],
      0.024
    ),
    RUBBER
  );

  const merged = new PlotGeometry();
  const bones: number[] = [];
  plots.forEach((plot, bone) => {
    const part = plot.finish({ keepIndices: true });
    merged.parts.push(part);
    for (let i = part.getAttribute('position').count; i > 0; i--) bones.push(bone, 0, 0, 0);
  });
  const geometry = merged.finish({ keepIndices: true });
  geometry.name = 'sack-arm';
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bones, 4));
  const weights = new Float32Array(bones.length);
  for (let i = 0; i < weights.length; i += 4) weights[i] = 1;
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  return geometry;
}
