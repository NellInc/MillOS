import * as THREE from 'three';
import { RAILWAY } from '../../../constants/railwayLayout';
import { RailwayGeometry, type V3 } from '../railwayGeometry';
import { CAST_LETTERS } from './castLetters';
import { ENGINE } from './engineLayout';

/**
 * The shapes of the branch engine (D10), merged by material: everything that
 * stands still in a body and its fittings, one wheelset for the three coupled axles, one
 * carrying wheelset for the trailing axle and the coaches, and the fire.
 * Sizes and places come from `engineLayout.ts`.
 */
const C = {
  green: '#2f5d3a',
  greenDark: '#234a2e',
  black: '#1c1e1f',
  soot: '#121314',
  red: '#9e2622',
  plate: '#7d1f1c',
  brass: '#c9a14a',
  copper: '#a5623a',
  steel: '#3a3d3f',
  bright: '#aab0b3',
  tyre: '#80868a',
  lining: '#e0b84a',
  buff: '#b99f6d',
  dial: '#ebe6d6',
  coal: '#141517',
  wood: '#5b4029',
  carriageWheel: '#46302a',
} as const;

/** Shape axes for a sheet that faces sideways: u is backwards, v is up, thickness goes to +x. */
const SIDEWAYS = new THREE.Matrix4().makeBasis(
  new THREE.Vector3(0, 0, -1),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(1, 0, 0)
);
const sideways = (x: number) => new THREE.Matrix4().makeTranslation(x, 0, 0).multiply(SIDEWAYS);
const facing = (z: number) => new THREE.Matrix4().makeTranslation(0, 0, z);

/** A closed outline whose corners are rounded by `r` where one is given. */
function outline(
  points: readonly (readonly [number, number, number?])[],
  into = new THREE.Shape()
) {
  const n = points.length;
  const at = (i: number) => points[(i + n) % n];
  const towards = (a: readonly number[], b: readonly number[], d: number) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l] as const;
  };
  for (let i = 0; i < n; i++) {
    const p = at(i) as readonly number[];
    const r = p[2] ?? 0;
    const start = towards(p, at(i - 1) as readonly number[], r);
    if (i === 0) into.moveTo(start[0], start[1]);
    else into.lineTo(start[0], start[1]);
    if (r) {
      const end = towards(p, at(i + 1) as readonly number[], r);
      into.quadraticCurveTo(p[0], p[1], end[0], end[1]);
    }
  }
  into.closePath();
  return into;
}
const ring = (x: number, y: number, r: number) => {
  const path = new THREE.Path();
  path.absarc(x, y, r, 0, Math.PI * 2, true);
  return path;
};

/**
 * A turned part: its outline as [radius, along] pairs, laid along an axis, its
 * outside on the right as the outline goes along. `crisp` keeps the edges between
 * the rows sharp, as on a tyre.
 */
function turned(
  batch: RailwayGeometry,
  profile: readonly (readonly [number, number])[],
  at: V3,
  colour: string,
  segments: number,
  axis: 'x' | 'y' | 'z' = 'y',
  crisp = false
) {
  if (crisp) {
    for (let i = 0; i < profile.length - 1; i++)
      turned(batch, [profile[i], profile[i + 1]], at, colour, segments, axis);
    return;
  }
  const geometry = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segments
  );
  if (axis === 'x') geometry.rotateZ(-Math.PI / 2);
  if (axis === 'z') geometry.rotateX(Math.PI / 2);
  batch.add(geometry.translate(...at), colour);
}

/** A thin painted line round a panel, 5 mm proud of the side it is on. */
function lineOut(
  batch: RailwayGeometry,
  x: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  colour: string,
  w = 0.024
) {
  const side = Math.sign(x);
  const rounded = (inset: number, r: number) =>
    outline([
      [-side * z0 - side * inset, y0 + inset, r],
      [-side * z1 + side * inset, y0 + inset, r],
      [-side * z1 + side * inset, y1 - inset, r],
      [-side * z0 - side * inset, y1 - inset, r],
    ]);
  const frame = rounded(0, 0.07);
  frame.holes.push(rounded(w, 0.05));
  const flat = new THREE.ShapeGeometry(frame, 3).rotateY((side * Math.PI) / 2);
  batch.add(flat.translate(x + side * 0.005, 0, 0), colour);
}

export const ENGINE_NAME = 'WHEATEAR';
export const ENGINE_NUMBER = '14';

/** Cast letters standing on a plate, centred, read from outside. `turn` faces them about y. */
function castWords(
  batch: RailwayGeometry,
  words: string,
  height: number,
  at: V3,
  turn: number,
  spacing = 0.1
) {
  let width = -spacing;
  for (const letter of words) width += CAST_LETTERS[letter].advance / 1000 + spacing;
  let x = -width / 2;
  for (const letter of words) {
    const { advance, contours } = CAST_LETTERS[letter];
    const paths = contours.map((flat, i) => {
      const path = i === 0 ? new THREE.Shape() : new THREE.Path();
      for (let k = 0; k < flat.length; k += 2)
        path[k ? 'lineTo' : 'moveTo'](flat[k] / 1000, flat[k + 1] / 1000 - 0.5);
      return path.closePath();
    });
    const shape = paths[0] as THREE.Shape;
    shape.holes.push(...paths.slice(1));
    const geometry = new THREE.ShapeGeometry(shape, 1)
      .translate(x, 0, 0)
      .scale(height, height, 1)
      .rotateY(turn)
      .translate(...at);
    batch.add(geometry, C.brass);
    x += advance / 1000 + spacing;
  }
}

/** A cast plate on a side: brass rim, red field, brass letters. */
function sidePlate(
  batch: RailwayGeometry,
  side: number,
  skin: number,
  centre: readonly [y: number, z: number],
  size: readonly [height: number, length: number],
  words: string,
  letters: number
) {
  const [y, z] = centre;
  const [h, l] = size;
  const corners = (dy: number, dz: number, r: number) =>
    outline([
      [-z - dz, y - dy, r],
      [-z + dz, y - dy, r],
      [-z + dz, y + dy, r],
      [-z - dz, y + dy, r],
    ]);
  const inner = side > 0 ? skin : -skin;
  // `off` keeps the field's back clear of the rim's, which lies on the tank.
  const put = (dy: number, dz: number, r: number, off: number, thick: number, colour: string) =>
    batch.extrude(
      corners(dy, dz, r),
      thick,
      sideways(side > 0 ? inner + off : inner - off - thick),
      colour
    );
  put(h / 2, l / 2, 0.045, 0, 0.02, C.brass);
  put(h / 2 - 0.022, l / 2 - 0.022, 0.03, 0.005, 0.021, C.plate);
  castWords(batch, words, letters, [side * (skin + 0.034), y, z], (side * Math.PI) / 2);
}

function buffersAndCoupling(body: RailwayGeometry, fine: RailwayGeometry, z: number, sign: 1 | -1) {
  for (const x of [-0.85, 0.85]) {
    body.cylinder(0.115, 0.1, 0.17, [x, 1.1, z + sign * 0.085], C.black, 14, 'z');
    body.cylinder(0.055, 0.055, 0.12, [x, 1.1, z + sign * 0.22], C.bright, 10, 'z');
    turned(
      body,
      sign > 0
        ? [
            [0.05, -0.02],
            [0.2, -0.012],
            [0.2, 0.012],
            [0.12, 0.036],
            [0, 0.045],
          ]
        : [
            [0, -0.045],
            [0.12, -0.036],
            [0.2, -0.012],
            [0.2, 0.012],
            [0.05, 0.02],
          ],
      [x, 1.1, z + sign * 0.28],
      C.steel,
      14,
      'z'
    );
  }
  // Hook, the links hanging from it, and the vacuum hose on its standpipe.
  const near = Math.min(z, z + sign * 0.14);
  fine.span([-0.035, 1.03, near], [0.035, 1.17, near + 0.14], C.steel);
  for (const [y, dz] of [
    [0.95, 0.12],
    [0.79, 0.1],
  ] as const)
    for (const x of [-0.05, 0.05])
      fine.span(
        [x - 0.014, y - 0.09, z + sign * dz - 0.014],
        [x + 0.014, y + 0.09, z + sign * dz + 0.014],
        C.steel
      );
  fine.cylinder(0.03, 0.03, 0.62, [0.36 * sign, 1.2, z + sign * 0.07], C.black, 8);
  fine.sphere(0.05, [0.36 * sign, 1.53, z + sign * 0.07], C.black, [1, 0.8, 1], 1);
  fine.cylinder(0.035, 0.035, 0.5, [0.36 * sign, 1.22, z + sign * 0.15], C.soot, 8);
}

/** Cylinders, guides, brake gear and steps: what fills the space under the footplate. */
function runningGear(body: RailwayGeometry, fine: RailwayGeometry) {
  const { cylinder, guide, drivers, wheelRadius: axleY, drivingX, trailing } = ENGINE;
  // Plate frames between the wheels, with a stretcher at each axle.
  for (const x of [-0.62, 0.62]) {
    body.span([x - 0.02, 0.9, -4.85], [x + 0.02, 1.3, 4.85], C.black);
    body.span([x - 0.015, 0.5, -4.5], [x + 0.015, 0.92, 4.3], C.black);
  }
  body.span([-0.6, 0.86, -4.8], [0.6, 1.28, 4.8], C.soot);
  for (const side of [-1, 1] as const) {
    const x = side * drivingX;
    const { z0, z1, radius } = cylinder;
    // Lagged barrel, bright covers with their nuts, the steam chest above.
    body.cylinder(radius, radius, z1 - z0 - 0.1, [x, axleY, (z0 + z1) / 2], C.green, 20, 'z');
    for (const z of [z0 + 0.14, z1 - 0.14])
      fine.cylinder(radius + 0.006, radius + 0.006, 0.022, [x, axleY, z], C.brass, 20, 'z');
    for (const [z, out] of [
      [z0 + 0.03, -1],
      [z1 - 0.03, 1],
    ] as const) {
      fine.cylinder(radius + 0.018, radius + 0.018, 0.045, [x, axleY, z], C.black, 20, 'z');
      fine.cylinder(0.15, 0.17, 0.05, [x, axleY, z + out * 0.045], C.bright, 20, 'z');
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4 + 0.2;
        fine.cylinder(
          0.016,
          0.016,
          0.024,
          [x + Math.cos(a) * 0.21, axleY + Math.sin(a) * 0.21, z + out * 0.032],
          C.bright,
          6,
          'z'
        );
      }
    }
    body.span([side * 0.64, 0.83, z0 + 0.06], [side * 1.27, 1.3, z1 - 0.06], C.black);
    // Drain cocks under the barrel: the steam at starting comes from here.
    for (const z of [z0 + 0.12, z1 - 0.12])
      fine.cylinder(0.022, 0.022, 0.09, [x, axleY - radius - 0.04, z], C.copper, 8);
    // Guides, hung from the footplate at the back by a plate clear of the rods.
    for (const s of [-1, 1])
      fine.span(
        [x - 0.045, axleY + s * guide.half - 0.02, guide.z0],
        [x + 0.045, axleY + s * guide.half + 0.02, guide.z1],
        C.bright
      );
    fine.span(
      [side * (drivingX + 0.05), axleY - guide.half - 0.05, guide.z0 - 0.02],
      [side * (drivingX + 0.085), 1.3, guide.z0 + 0.08],
      C.black
    );
    fine.span(
      [side * 0.64, axleY + guide.half + 0.02, guide.z0 - 0.02],
      [side * (drivingX + 0.05), axleY + guide.half + 0.14, guide.z0 + 0.08],
      C.black
    );
    // Brake blocks on their hangers, behind each coupled wheel.
    for (const z of drivers) {
      const back = z - axleY - 0.07;
      fine.span([side * 0.79, axleY - 0.05, back - 0.02], [side * 0.86, 1.3, back + 0.02], C.black);
      fine.span(
        [side * 0.77, axleY - 0.14, back - 0.03],
        [side * 0.89, axleY + 0.14, back + 0.05],
        C.steel
      );
    }
    // Sand pipe to the front wheel and the injector's copper pipe under the tank.
    fine.cylinder(0.018, 0.018, 0.9, [side * 0.82, 0.62 + 0.24, 3.18], C.copper, 8);
    fine.cylinder(0.024, 0.024, 3.6, [side * 1.2, 1.2, -0.65], C.copper, 8, 'z');
    fine.sphere(0.075, [side * 1.18, 1.17, -2.45], C.brass, [0.9, 0.9, 1.7], 1);
    // Steps: two treads on a hanger, at the cab door and by the smokebox.
    for (const z of [-3.2, 4.62]) {
      fine.span([side * 1.12, 0.42, z - 0.17], [side * 1.14, 1.3, z - 0.15], C.black);
      fine.span([side * 1.12, 0.42, z + 0.15], [side * 1.14, 1.3, z + 0.17], C.black);
      for (const y of [0.42, 0.86])
        fine.span([side * 1.1, y, z - 0.19], [side * 1.36, y + 0.03, z + 0.19], C.black);
    }
    // Axlebox and spring of the trailing axle, outside its wheel.
    fine.span(
      [side * 0.92, trailing.r - 0.12, trailing.z - 0.13],
      [side * 1.06, trailing.r + 0.14, trailing.z + 0.13],
      C.black
    );
    for (let k = 0; k < 4; k++)
      fine.span(
        [side * 0.95, trailing.r + 0.15 + k * 0.032, trailing.z - 0.42 + k * 0.09],
        [side * 1.03, trailing.r + 0.178 + k * 0.032, trailing.z + 0.42 - k * 0.09],
        C.steel
      );
    for (const s of [-1, 1])
      fine.span(
        [side * 0.97, trailing.r + 0.15, trailing.z + s * 0.4 - 0.015],
        [side * 1.01, 1.3, trailing.z + s * 0.4 + 0.015],
        C.steel
      );
  }
}

/** Footplate, smokebox, boiler, tanks and bunker, lined and lettered. */
function superstructure(body: RailwayGeometry, fine: RailwayGeometry) {
  body.span([-1.32, 1.3, -4.85], [1.32, 1.36, 4.85], C.black);
  for (const side of [-1, 1]) {
    // The angle under the footplate's edge, painted and lined.
    body.span([side * 1.27, 1.2, -4.85], [side * 1.3, 1.3, 4.85], C.greenDark);
    fine.span([side * 1.3, 1.215, -4.8], [side * 1.304, 1.228, 4.8], C.lining);
  }
  for (const sign of [-1, 1] as const) {
    const [z0, z1] = sign > 0 ? [4.85, 5.0] : [-5.0, -4.85];
    body.extrude(
      outline([
        [-1.32, 0.88, 0.05],
        [1.32, 0.88, 0.05],
        [1.32, 1.42, 0.05],
        [-1.32, 1.42, 0.05],
      ]),
      z1 - z0,
      facing(z0),
      C.red
    );
    buffersAndCoupling(body, fine, sign * 5.0, sign);
  }

  // Smokebox on its saddle; a dished door with its dart, hinge straps and rim.
  body.span([-0.62, 1.36, 3.42], [0.62, 1.9, 4.55], C.black);
  body.cylinder(0.8, 0.8, 1.25, [0, 2.22, 4.0], C.black, 28, 'z');
  turned(
    body,
    [
      [0.8, 0],
      [0.8, 0.03],
      [0.68, 0.035],
      [0.67, 0.06],
      [0.55, 0.095],
      [0.3, 0.125],
      [0, 0.135],
    ],
    [0, 2.22, 4.625],
    C.black,
    28,
    'z'
  );
  for (const y of [1.96, 2.48]) {
    fine.span([-0.62, y - 0.028, 4.66], [0.1, y + 0.028, 4.75], C.steel);
    fine.cylinder(0.035, 0.035, 0.1, [-0.62, y, 4.7], C.steel, 8);
  }
  fine.cylinder(0.055, 0.065, 0.05, [0, 2.22, 4.775], C.bright, 12, 'z');
  fine.box([0.03, 0.34, 0.022], [0.02, 2.12, 4.81], C.bright);
  fine.box([0.3, 0.03, 0.022], [-0.08, 2.2, 4.835], C.bright);
  // Chimney: a flared base, a slight taper and a copper-lipped cap.
  turned(
    body,
    [
      [0.42, 0],
      [0.36, 0.05],
      [0.275, 0.13],
      [0.235, 0.26],
      [0.215, 0.7],
      [0.235, 0.78],
    ],
    [0, 2.98, 4.05],
    C.black,
    22
  );
  turned(
    body,
    [
      [0.235, 0.78],
      [0.3, 0.82],
      [0.315, 0.86],
      [0.295, 0.9],
      [0.21, 0.9],
      [0.19, 0.7],
    ],
    [0, 2.98, 4.05],
    C.copper,
    22
  );
  fine.cylinder(0.2, 0.2, 0.02, [0, 3.72, 4.05], C.soot, 14);

  // Boiler with its bands, the tall dome, two safety valves and the whistle.
  body.cylinder(0.74, 0.74, 4.4, [0, 2.22, 1.15], C.green, 28, 'z');
  for (const z of [-0.6, 0.9, 2.4, 3.3])
    fine.cylinder(0.752, 0.752, 0.05, [0, 2.22, z], C.lining, 28, 'z');
  turned(
    body,
    [
      [0.47, 0],
      [0.41, 0.04],
      [0.35, 0.11],
      [0.325, 0.2],
      [0.32, 0.38],
      [0.295, 0.49],
      [0.22, 0.58],
      [0.11, 0.625],
      [0, 0.635],
    ],
    [0, 2.86, 1.7],
    C.brass,
    26
  );
  fine.span([-0.2, 2.9, -0.72], [0.2, 2.99, -0.46], C.black);
  for (const x of [-0.11, 0.11]) {
    fine.cylinder(0.06, 0.075, 0.22, [x, 3.09, -0.6], C.brass, 12);
    fine.cylinder(0.075, 0.06, 0.05, [x, 3.225, -0.6], C.brass, 12);
  }
  fine.cylinder(0.035, 0.035, 0.1, [0.32, 3.62, -0.55], C.brass, 10);
  fine.cylinder(0.05, 0.05, 0.13, [0.32, 3.75, -0.55], C.brass, 10);
  fine.sphere(0.05, [0.32, 3.82, -0.55], C.brass, [1, 0.7, 1], 1);

  for (const side of [-1, 1] as const) {
    // Side tanks with a rolled top edge, a filler and the lifting eyes.
    const [near, far] = [0.72, 1.32];
    const profile = outline(
      side > 0
        ? [
            [near, 1.36],
            [far, 1.36],
            [far, 2.72, 0.09],
            [near, 2.72],
          ]
        : [
            [-far, 1.36],
            [-near, 1.36],
            [-near, 2.72],
            [-far, 2.72, 0.09],
          ]
    );
    body.extrude(profile, 4.1, facing(-0.75), C.green);
    fine.cylinder(0.17, 0.17, 0.1, [side * 1.02, 2.76, 2.75], C.black, 16);
    fine.span([side * 0.96, 2.81, 2.55], [side * 1.08, 2.83, 2.98], C.steel);
    for (const z of [-0.35, 1.9])
      fine.add(
        new THREE.TorusGeometry(0.05, 0.014, 5, 10).translate(side * 1.02, 2.76, z),
        C.steel
      );
    // Lining on tank, cab side and bunker.
    for (const [y0, y1, z0, z1] of [
      [1.46, 2.6, -0.62, 3.23],
      [1.46, 2.18, -2.72, -0.92],
      [1.46, 2.68, -4.73, -3.87],
    ] as const)
      lineOut(fine, side * far, y0, y1, z0, z1, C.lining);
    // Boiler handrail on its knobs, above the tank tops.
    fine.cylinder(0.018, 0.018, 4.0, [side * 0.43, 2.92, 1.5], C.bright, 8, 'z');
    for (const z of [-0.35, 1.0, 2.35, 3.4])
      fine.span([side * 0.4, 2.78, z - 0.014], [side * 0.45, 2.92, z + 0.014], C.steel);
    sidePlate(fine, side, far, [2.05, 1.35], [0.27, 1.72], ENGINE_NAME, 0.15);
    sidePlate(fine, side, far, [2.1, -4.3], [0.34, 0.5], ENGINE_NUMBER, 0.22);
  }
  // The number again, over the smokebox door.
  fine.extrude(
    outline([
      [-0.2, 2.76, 0.03],
      [0.2, 2.76, 0.03],
      [0.2, 2.94, 0.03],
      [-0.2, 2.94, 0.03],
    ]),
    0.02,
    facing(4.655),
    C.plate
  );
  castWords(fine, ENGINE_NUMBER, 0.12, [0, 2.85, 4.679], 0);

  // Bunker: a steel box with a flared top, heaped with coal.
  body.span([-1.32, 1.36, -4.85], [1.32, 2.8, -4.8], C.green);
  for (const side of [-1, 1])
    body.span([side * 1.29, 1.36, -4.85], [side * 1.32, 2.8, -3.75], C.green);
  body.span([-1.29, 1.36, -4.8], [1.29, 2.62, -3.75], C.soot);
  for (const side of [-1, 1])
    body.cylinder(0.022, 0.022, 1.1, [side * 1.31, 2.81, -4.3], C.green, 8, 'z');
  body.cylinder(0.022, 0.022, 2.62, [0, 2.81, -4.83], C.green, 8, 'x');
  for (let i = 0; i < 46; i++) {
    // Lumps set by the golden angle, higher towards the middle.
    const r = Math.sqrt((i + 0.5) / 46);
    const a = i * 2.39996;
    const x = Math.cos(a) * r * 1.16;
    const z = -4.28 + Math.sin(a) * r * 0.42;
    const size = 0.11 + 0.055 * Math.abs(Math.sin(i * 7.3));
    const y = 2.62 + 0.3 * (1 - r * r);
    fine.add(
      new THREE.IcosahedronGeometry(size, 0)
        .scale(1.2, 0.8, 1)
        .rotateY(i * 1.7)
        .rotateX(i * 0.9)
        .translate(x, y, z),
      i % 5 ? C.coal : '#25272a'
    );
  }
  body.span([-1.1, 2.55, -4.72], [1.1, 2.72, -3.8], C.coal);
  // Lamp irons, front and back.
  fine.span([-0.02, 3.0, 4.6], [0.02, 3.2, 4.63], C.black);
  for (const x of [-1.0, 1.0]) fine.span([x - 0.02, 1.42, 4.93], [x + 0.02, 1.62, 4.95], C.black);
}

/** An open cab: sheets with real thickness, a roof, and everything the crew uses. */
function cab(body: RailwayGeometry, fine: RailwayGeometry) {
  const { back, front, half, sill, head } = ENGINE.cab;
  const floor = ENGINE.floorY;
  for (const side of [-1, 1] as const) {
    const sheet = outline([
      [-front, floor],
      [-front, 3.5],
      [-back, 3.5],
      [-back, floor],
      [-back - 0.18, floor],
      [-back - 0.18, head, 0.14],
      [1.28, head, 0.14],
      [1.28, sill, 0.14],
      [2.86, sill, 0.16],
      [2.86, floor],
    ]);
    body.extrude(sheet, 0.03, sideways(side > 0 ? half - 0.03 : -half), C.green);
    // A wooden rest along the sill, a brass strip on the edge, the door's two rails.
    fine.span(
      [side * (half - 0.1), sill - 0.005, -2.7],
      [side * (half + 0.03), sill + 0.035, -1.42],
      C.wood
    );
    for (const z of [back + 0.1, -2.93])
      fine.cylinder(0.016, 0.016, 1.15, [side * (half + 0.045), 2.02 - 0.05, z], C.bright, 8);
    for (const [z, y] of [
      [back + 0.1, 1.42],
      [back + 0.1, 2.52],
      [-2.93, 1.42],
    ] as const)
      fine.span(
        [side * (half - 0.005), y - 0.015, z - 0.015],
        [side * (half + 0.05), y + 0.015, z + 0.015],
        C.bright
      );
    // Buff paint inside, so the crew stand against something light.
    body.span(
      [side * (half - 0.036), floor, front - 0.02],
      [side * (half - 0.03), 3.46, -1.29],
      C.buff
    );
  }
  // An angle in each front corner, where the sheets are riveted together.
  for (const side of [-1, 1])
    body.span(
      [side * (half - 0.037), floor + 0.02, front - 0.1],
      [side * (half - 0.09), 3.46, front - 0.044],
      C.greenDark
    );
  // Front sheet with two round spectacles; back sheet with two barred windows.
  const frontSheet = outline([
    [-half, floor],
    [half, floor],
    [half, 3.5],
    [-half, 3.5],
  ]);
  const backSheet = outline([
    [-half, 2.62],
    [half, 2.62],
    [half, 3.5],
    [-half, 3.5],
  ]);
  for (const side of [-1, 1]) {
    frontSheet.holes.push(ring(side * 0.86, 3.08, 0.2));
    backSheet.holes.push(ring(side * 0.62, 3.14, 0.2));
  }
  body.extrude(frontSheet, 0.03, facing(front - 0.03), C.green);
  body.extrude(backSheet, 0.03, facing(back), C.green);
  const buffFront = outline([
    [-half + 0.03, floor],
    [half - 0.03, floor],
    [half - 0.03, 3.47],
    [-half + 0.03, 3.47],
  ]);
  const buffBack = outline([
    [-half + 0.03, 2.62],
    [half - 0.03, 2.62],
    [half - 0.03, 3.47],
    [-half + 0.03, 3.47],
  ]);
  for (const side of [-1, 1]) {
    buffFront.holes.push(ring(side * 0.86, 3.08, 0.2));
    buffBack.holes.push(ring(side * 0.62, 3.14, 0.2));
    for (const [x, y, z] of [
      [side * 0.86, 3.08, front],
      [side * 0.62, 3.14, back],
    ] as const)
      fine.add(new THREE.TorusGeometry(0.205, 0.018, 6, 20).translate(x, y, z), C.brass);
    for (const dx of [-0.1, 0, 0.1])
      fine.cylinder(0.008, 0.008, 0.38, [side * 0.62 + dx, 3.14, back - 0.004], C.steel, 5);
  }
  body.extrude(buffFront, 0.006, facing(front - 0.037), C.buff);
  body.extrude(buffBack, 0.006, facing(back + 0.031), C.buff);

  // Roof: a shallow arch with a rain strip and a ventilator, buff below.
  const roof = new THREE.Shape();
  const swing = Math.asin(1.42 / 3.6);
  const arch = (r: number, k: number) => {
    const a = -swing + (2 * swing * k) / 14;
    return [Math.sin(a) * r, 0.19 + Math.cos(a) * r] as const;
  };
  for (let k = 0; k <= 14; k++) roof[k ? 'lineTo' : 'moveTo'](...arch(3.6, k));
  for (let k = 14; k >= 0; k--) roof.lineTo(...arch(3.56, k));
  roof.closePath();
  body.extrude(roof, 3.4, facing(-3.98), C.black);
  body.span([-1.29, 3.47, back + 0.03], [1.29, 3.485, front - 0.03], C.buff);
  for (const z of [back, front - 0.03]) {
    // The sheets run up under the arch.
    const gable = new THREE.Shape();
    gable.moveTo(-half, 3.5);
    gable.lineTo(half, 3.5);
    for (let k = 14; k >= 0; k--) {
      const [x, y] = arch(3.565, k);
      gable.lineTo(Math.max(-half, Math.min(half, x)), y);
    }
    gable.closePath();
    body.extrude(gable, 0.03, facing(z), C.green);
  }
  body.span([-0.42, 3.77, -2.75], [0.42, 3.84, -1.85], C.black);
  for (const side of [-1, 1])
    body.span([side * 1.3, 3.506, -3.95], [side * 1.325, 3.56, -0.62], C.black);

  // Floor boards, the shovelling plate and the coal door in the bunker.
  body.span([-1.275, floor, back + 0.02], [1.275, floor + 0.02, front - 0.04], C.wood);
  for (let x = -1.12; x < 1.2; x += 0.16)
    fine.span(
      [x - 0.004, floor + 0.012, back + 0.64],
      [x + 0.004, floor + 0.022, front - 0.05],
      C.soot
    );
  // A half door in each doorway, lined out like the tanks, and a chain over it.
  for (const side of [-1, 1]) {
    const [x0, x1] = [side * (half - 0.03), side * (half - 0.012)];
    fine.span([x0, floor + 0.04, back + 0.19], [x1, floor + 0.64, -2.87], C.green);
    fine.span(
      [side * (half - 0.036), floor + 0.64, back + 0.19],
      [side * (half - 0.004), floor + 0.665, -2.87],
      C.brass
    );
    for (const y of [floor + 0.12, floor + 0.54])
      fine.span([x1, y, back + 0.27], [x1 + side * 0.003, y + 0.014, -2.946], C.brass);
    for (const z of [back + 0.27, -2.96])
      fine.span([x1, floor + 0.134, z], [x1 + side * 0.003, floor + 0.54, z + 0.014], C.brass);
    const links = 13;
    const sag = (t: number) => 2.24 - 0.36 * t * (1 - t);
    for (let k = 0; k < links; k++) {
      const [t0, t1] = [k / links, (k + 1) / links];
      const [z0, z1] = [back + 0.17 + 0.73 * t0, back + 0.17 + 0.73 * t1];
      const rise = sag(t1) - sag(t0);
      fine.add(
        new THREE.TorusGeometry(0.017, 0.0055, 4, 8)
          .scale(1.9, 1, 1)
          .rotateX(k % 2 ? Math.PI / 2 : 0)
          .rotateY(Math.PI / 2)
          .rotateX(-Math.atan2(rise, z1 - z0))
          .translate(side * (half - 0.02), (sag(t0) + sag(t1)) / 2, (z0 + z1) / 2),
        C.bright
      );
    }
  }
  fine.span([-0.5, floor + 0.02, back + 0.02], [0.5, floor + 0.03, back + 0.62], C.steel);
  body.span([-0.42, floor + 0.03, back - 0.01], [0.42, floor + 0.62, back + 0.02], C.soot);
  for (let i = 0; i < 12; i++)
    fine.add(
      new THREE.IcosahedronGeometry(0.06 + 0.02 * (i % 3), 0)
        .rotateY(i * 1.3)
        .translate(
          -0.34 + ((i * 0.37) % 0.68),
          floor + 0.08 + 0.04 * (i % 3),
          back + 0.08 + 0.05 * (i % 4)
        ),
      C.coal
    );
  body.span([-1.28, floor + 0.005, back + 0.0], [-0.44, 2.62, back + 0.03], C.greenDark);
  body.span([0.44, floor + 0.005, back + 0.0], [1.28, 2.62, back + 0.03], C.greenDark);
  body.span([-0.44, floor + 0.62, back + 0.0], [0.44, 2.62, back + 0.03], C.greenDark);

  // Boiler back plate: gauges, water glasses, pipes, the regulator and the firehole ring.
  body.cylinder(0.7, 0.72, 0.16, [0, 2.22, front - 0.31], C.soot, 24, 'z');
  const face = front - 0.39;
  fine.add(
    new THREE.TorusGeometry(0.2, 0.03, 6, 20).translate(ENGINE.fire.x, ENGINE.fire.y, face),
    C.steel
  );
  // Two sliding doors, drawn back as far as the shovel needs.
  for (const side of [-1, 1])
    fine.span([side * 0.095, 1.76, face - 0.05], [side * 0.36, 2.2, face - 0.025], C.steel);
  fine.span([-0.42, 1.735, face - 0.055], [0.42, 1.76, face - 0.01], C.black);
  for (const [x, y, r] of [
    [-0.24, 2.7, 0.085],
    [0.02, 2.76, 0.105],
    [0.28, 2.7, 0.085],
  ] as const) {
    fine.cylinder(r, r, 0.05, [x, y, face - 0.01], C.brass, 18, 'z');
    fine.cylinder(r - 0.014, r - 0.014, 0.012, [x, y, face - 0.034], C.dial, 18, 'z');
    fine.add(
      new THREE.BoxGeometry(0.008, r * 1.1, 0.006)
        .translate(0, r * 0.25, 0)
        .rotateZ(x * 3 - 0.6)
        .translate(x, y, face - 0.044),
      C.soot
    );
  }
  for (const x of [-0.42, 0.42]) {
    fine.cylinder(0.018, 0.018, 0.34, [x, 2.42, face - 0.03], C.dial, 8);
    for (const y of [2.24, 2.6]) fine.box([0.06, 0.05, 0.08], [x, y, face - 0.02], C.brass);
  }
  fine.cylinder(0.018, 0.018, 0.95, [-0.6, 1.95, face + 0.02], C.copper, 8);
  fine.cylinder(0.018, 0.018, 0.95, [0.6, 1.95, face + 0.02], C.copper, 8);
  fine.cylinder(0.014, 0.014, 1.1, [0, 2.93, face - 0.01], C.copper, 8, 'x');
  // Regulator: a long handle across the plate to the driver's right hand.
  fine.cylinder(0.05, 0.05, 0.08, [0.06, 2.52, face - 0.04], C.brass, 12, 'z');
  fine.add(
    new THREE.BoxGeometry(0.62, 0.032, 0.022)
      .translate(0.3, 0, 0)
      .rotateZ(-0.12)
      .translate(0.06, 2.52, face - 0.08),
    C.red
  );
  // Reverser: a wheel on its column by the driver's knee.
  fine.cylinder(0.035, 0.045, 0.6, [0.93, floor + 0.305, front - 0.42], C.black, 10);
  fine.add(
    new THREE.TorusGeometry(0.15, 0.014, 6, 20)
      .rotateX(-0.35)
      .translate(0.93, floor + 0.66, front - 0.46),
    C.bright
  );
  fine.box([0.28, 0.018, 0.018], [0.93, floor + 0.66, front - 0.46], C.bright);
  // The driver's perch, and a box under his boots.
  const { perch } = ENGINE;
  fine.span(
    [perch.x - 0.2, perch.top - 0.05, perch.z - 0.19],
    [perch.x + 0.2, perch.top, perch.z + 0.19],
    C.wood
  );
  fine.cylinder(
    0.035,
    0.05,
    perch.top - floor - 0.05,
    [perch.x, (perch.top + floor) / 2 - 0.02, perch.z],
    C.black,
    10
  );
  fine.span(
    [perch.x - 0.24, floor + 0.02, perch.z + 0.28],
    [perch.x + 0.24, floor + 0.155, perch.z + 0.78],
    C.wood
  );
}

/**
 * Everything on the engine that stands still, in two: the body, which a visitor
 * sees from across the valley and which throws the shadow, and the fittings,
 * which are finer than a pixel from much beyond the next platform.
 */
export function buildOpenEngine(): { body: THREE.BufferGeometry; fittings: THREE.BufferGeometry } {
  const body = new RailwayGeometry();
  const fine = new RailwayGeometry();
  runningGear(body, fine);
  superstructure(body, fine);
  cab(body, fine);
  addLampCases(body);
  return {
    body: body.finish('railway-engine-open-body'),
    fittings: fine.finish('railway-engine-fittings'),
  };
}

/** The fire seen through the firehole, a dished disc. */
export function buildFireGeometry(): THREE.BufferGeometry {
  const fire = new RailwayGeometry();
  const { x, y, z } = ENGINE.fire;
  fire.add(new THREE.CircleGeometry(0.19, 20).rotateY(Math.PI).translate(x, y, z), '#ffffff');
  const geometry = fire.finish('railway-engine-fire');
  // White hot in the middle, red at the brick.
  const at = geometry.getAttribute('position');
  const colour = geometry.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < at.count; i++)
    if (Math.hypot(at.getX(i) - x, at.getY(i) - y) > 0.1) colour.setXYZ(i, 0.62, 0.22, 0.08);
  return geometry;
}

/**
 * Where firelight falls in the cab after dark: floor, roof, the bunker front and
 * the insides of the side sheets, brighter the nearer and the more they face it.
 * It is laid over the paint and added to it, so it needs no lamp of its own.
 */
export function buildFirelight(): THREE.BufferGeometry {
  const parts = new RailwayGeometry();
  const { back, front, half, sill } = ENGINE.cab;
  const floor = ENGINE.floorY + 0.036;
  const long = front - back;
  const middle = (front + back) / 2;
  const sheet = (w: number, h: number) => new THREE.PlaneGeometry(w, h, 8, 8);
  parts.add(
    sheet(2.5, long)
      .rotateX(-Math.PI / 2)
      .translate(0, floor, middle),
    '#ffffff'
  );
  parts.add(
    sheet(2.5, long)
      .rotateX(Math.PI / 2)
      .translate(0, 3.46, middle),
    '#ffffff'
  );
  parts.add(sheet(2.5, 1.2).translate(0, floor + 0.61, back + 0.036), '#ffffff');
  for (const side of [-1, 1])
    parts.add(
      sheet(1.9, sill - floor)
        .rotateY((-side * Math.PI) / 2)
        .translate(side * (half - 0.042), (sill + floor) / 2, -1.86),
      '#ffffff'
    );
  const geometry = parts.finish('railway-engine-firelight');
  const at = geometry.getAttribute('position');
  const facing = geometry.getAttribute('normal');
  const colour = geometry.getAttribute('color') as THREE.BufferAttribute;
  const to = new THREE.Vector3();
  const n = new THREE.Vector3();
  const { x, y, z } = ENGINE.fire;
  for (let i = 0; i < at.count; i++) {
    to.set(x, y, z - 0.05).sub(n.fromBufferAttribute(at, i));
    const d = to.length();
    // The hole faces back, so what lies beside it gets little.
    const out = Math.max(0, to.z / d);
    const lit = Math.max(0, to.dot(n.fromBufferAttribute(facing, i)) / d);
    const level = (lit * (0.15 + 0.85 * out)) / (0.35 + d * d);
    colour.setXYZ(i, level, level * 0.36, level * 0.09);
  }
  return geometry;
}

/** Two head lamps, lit with every other exterior lens. */
export function buildHeadLamps(): THREE.BufferGeometry {
  const lamps = new RailwayGeometry();
  for (const [x, y, z] of [
    [0, 3.12, 4.72],
    [-1.0, 1.66, 5.02],
    [1.0, 1.66, 5.02],
  ] as const)
    lamps.cylinder(0.075, 0.075, 0.03, [x, y, z + 0.11], '#ffffff', 14, 'z');
  return lamps.finish('railway-engine-lamps');
}

/** The lamp cases, in the body's paint. */
function addLampCases(body: RailwayGeometry) {
  for (const [x, y, z] of [
    [0, 3.12, 4.72],
    [-1.0, 1.66, 5.02],
    [1.0, 1.66, 5.02],
  ] as const) {
    body.box([0.19, 0.24, 0.19], [x, y, z], C.black);
    body.cylinder(0.06, 0.085, 0.08, [x, y + 0.16, z], C.black, 10);
    body.cylinder(0.095, 0.095, 0.03, [x, y, z + 0.1], C.brass, 14, 'z');
  }
}

const TREAD = RAILWAY.gauge / 2 + 0.03;

/**
 * One coupled axle in real metres, turning about x. Open spokes, a bright tyre
 * with its flange inside, the crank boss and its pin, and a crescent balance
 * weight across from it. The left crank hangs down at rest, the right one
 * stands ahead: `sampleRods` says the same.
 */
export function buildDrivingWheelset(): THREE.BufferGeometry {
  const wheels = new RailwayGeometry();
  const r = ENGINE.wheelRadius;
  const t = ENGINE.crank;
  for (const side of [-1, 1] as const) {
    const x = side * TREAD;
    const out = side;
    // Tyre: tread, flange towards the middle, inner face.
    const profile: (readonly [number, number])[] = [
      [r - 0.075, 0.06 * out],
      [r - 0.012, 0.062 * out],
      [r, 0.045 * out],
      [r, -0.035 * out],
      [r + 0.028, -0.045 * out],
      [r + 0.028, -0.065 * out],
      [r - 0.075, -0.065 * out],
    ];
    turned(wheels, out > 0 ? [...profile].reverse() : profile, [x, 0, 0], C.tyre, 28, 'x', true);
    for (const row of [
      [
        [r - 0.075, 0.045],
        [r - 0.13, 0.04],
      ],
      [
        [r - 0.13, 0.04],
        [r - 0.13, -0.04],
      ],
      [
        [r - 0.13, -0.04],
        [r - 0.075, -0.045],
      ],
    ] as const)
      turned(wheels, row, [x, 0, 0], C.green, 28, 'x');
    for (let k = 0; k < 13; k++) {
      const spoke = new THREE.CylinderGeometry(0.021, 0.034, r - 0.22, 6, 1, true)
        .scale(1.1, 1, 1)
        .translate(0, (r - 0.22) / 2 + 0.1, 0)
        .rotateX((k * Math.PI * 2) / 13);
      wheels.add(spoke.translate(x, 0, 0), C.green);
    }
    wheels.cylinder(0.125, 0.125, 0.13, [x, 0, 0], C.green, 18, 'x');
    wheels.cylinder(0.075, 0.075, 0.02, [x + out * 0.072, 0, 0], C.steel, 14, 'x');
    // Boss and pin: down on the left (+x), ahead on the right.
    const [py, pz] = side > 0 ? [-t, 0] : [0, t];
    wheels.box(
      [0.13, side > 0 ? t : 0.17, side > 0 ? 0.17 : t],
      [x + out * 0.004, py / 2, pz / 2],
      C.green
    );
    wheels.cylinder(0.095, 0.095, 0.14, [x + out * 0.004, py, pz], C.green, 14, 'x');
    wheels.cylinder(
      0.045,
      0.045,
      0.16,
      [side * (ENGINE.wheelFace + 0.05), py, pz],
      C.bright,
      12,
      'x'
    );
    // Balance weight: the segment cut off by a chord, across from the crank.
    const wide = 0.62;
    const weight = new THREE.Shape();
    const rw = r - 0.1;
    for (let k = 0; k <= 10; k++) {
      const a = Math.PI / 2 - wide + (2 * wide * k) / 10;
      weight[k ? 'lineTo' : 'moveTo'](Math.cos(a) * rw, Math.sin(a) * rw);
    }
    weight.closePath();
    const slab = new THREE.ExtrudeGeometry(weight, { depth: 0.1, bevelEnabled: false })
      .translate(0, 0, -0.05)
      .rotateY(Math.PI / 2);
    // It is made pointing up; on the right it has to point back.
    if (side < 0) slab.rotateX(-Math.PI / 2);
    wheels.add(slab.translate(x, 0, 0), C.green);
  }
  wheels.cylinder(0.08, 0.08, TREAD * 2, [0, 0, 0], C.steel, 10, 'x');
  return wheels.finish('railway-driving-wheelset');
}

/**
 * A carrying axle at unit radius (the instance scales it): solid carriage wheels
 * with teak segments between tyre and boss, and a ring of bolts to show them turn.
 */
export function buildCarryingWheelset(): THREE.BufferGeometry {
  const wheels = new RailwayGeometry();
  for (const side of [-1, 1] as const) {
    const x = side * TREAD;
    const face: (readonly [number, number])[] = [
      [0.86, 0.045],
      [1, 0.045],
      [1, -0.05],
      [1.05, -0.06],
    ];
    const place = (rows: (readonly [number, number])[]) =>
      side > 0 ? [...rows].reverse() : rows.map(([r, along]) => [r, -along] as const);
    turned(wheels, place(face), [x, 0, 0], C.tyre, 18, 'x', true);
    wheels.cylinder(0.87, 0.87, 0.07, [x, 0, 0], C.carriageWheel, 18, 'x');
    wheels.cylinder(0.3, 0.3, 0.1, [x + side * 0.01, 0, 0], C.steel, 12, 'x');
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      wheels.box(
        [0.02, 0.09, 0.09],
        [x + side * 0.042, Math.sin(a) * 0.66, Math.cos(a) * 0.66],
        C.steel
      );
    }
  }
  wheels.cylinder(0.16, 0.16, TREAD * 2, [0, 0, 0], C.steel, 8, 'x');
  return wheels.finish('railway-carrying-wheelset');
}

/** The rods of both sides in one geometry, and which vertices belong to what. */
export interface RodsGeometry {
  geometry: THREE.BufferGeometry;
  /** For each side (left, right): first vertex of coupling rod, connecting rod, crosshead, end. */
  ranges: readonly {
    side: 1 | -1;
    coupling: number;
    connecting: number;
    crosshead: number;
    end: number;
  }[];
  rest: Float32Array;
}

/**
 * Bright steel rods with real forks and bosses. The coupling rod is made about
 * the axles, the connecting rod about its big end and pointing ahead, the
 * crosshead about its own pin: `placeRods` carries each one to its place.
 */
export function buildRods(): RodsGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const ranges: {
    side: 1 | -1;
    coupling: number;
    connecting: number;
    crosshead: number;
    end: number;
  }[] = [];
  let count = 0;
  const { drivers, couplingX, drivingX, rodLength, guide } = ENGINE;
  const take = (batch: RailwayGeometry, name: string) => {
    const g = batch.finish(name);
    parts.push(g);
    count += g.getAttribute('position').count;
  };
  for (const side of [1, -1] as const) {
    const range = { side, coupling: count, connecting: 0, crosshead: 0, end: 0 };
    const x = side * couplingX;
    const coupling = new RailwayGeometry();
    for (let i = 0; i < 2; i++) {
      const [a, b] = [drivers[i + 1], drivers[i]];
      // A fluted bar: two flanges and a web, thicker at the middle.
      coupling.box([0.028, 0.06, b - a - 0.12], [x, 0, (a + b) / 2], C.steel);
      for (const y of [-0.036, 0.036])
        coupling.box([0.05, 0.02, b - a - 0.12], [x, y, (a + b) / 2], C.bright);
    }
    for (const z of drivers) {
      coupling.cylinder(0.088, 0.088, 0.06, [x, 0, z], C.bright, 18, 'x');
      coupling.cylinder(0.04, 0.048, 0.022, [x + side * 0.038, 0, z], C.steel, 10, 'x');
      coupling.cylinder(0.026, 0.03, 0.05, [x, 0.095, z], C.brass, 8);
    }
    take(coupling, 'coupling-rod');
    range.connecting = count;
    const connecting = new RailwayGeometry();
    const cx = side * drivingX;
    const bar = new THREE.BoxGeometry(0.045, 1, rodLength - 0.2, 1, 1, 1);
    const p = bar.getAttribute('position');
    // Deeper at the big end.
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (p.getZ(i) < 0 ? 0.115 : 0.082));
    connecting.add(bar.translate(cx, 0, rodLength / 2), C.bright);
    connecting.box([0.052, 0.05, rodLength - 0.42], [cx, 0, rodLength / 2], C.steel);
    connecting.box([0.07, 0.2, 0.2], [cx, 0, 0], C.bright);
    connecting.cylinder(0.075, 0.075, 0.085, [cx, 0, 0], C.brass, 16, 'x');
    connecting.cylinder(0.042, 0.042, 0.24, [cx - side * 0.07, 0, 0], C.steel, 12, 'x');
    connecting.cylinder(0.07, 0.07, 0.06, [cx, 0, rodLength], C.bright, 16, 'x');
    connecting.cylinder(0.026, 0.03, 0.05, [cx, 0.125, 0], C.brass, 8);
    take(connecting, 'connecting-rod');
    range.crosshead = count;
    const crosshead = new RailwayGeometry();
    for (const s of [-1, 1])
      crosshead.box([0.1, 0.03, 0.24], [cx, s * (guide.half - 0.036), 0], C.brass);
    for (const s of [-1, 1])
      crosshead.box([0.022, guide.half * 2 - 0.08, 0.15], [cx + s * 0.046, 0, 0], C.bright);
    crosshead.cylinder(0.034, 0.034, 0.125, [cx, 0, 0], C.steel, 12, 'x');
    crosshead.box([0.07, 0.08, 0.05], [cx, 0, 0.1], C.bright);
    crosshead.cylinder(0.03, 0.03, 0.95, [cx, 0, 0.58], C.bright, 12, 'z');
    take(crosshead, 'crosshead');
    range.end = count;
    ranges.push(range);
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, size] of [
    ['position', 3],
    ['normal', 3],
    ['uv', 2],
    ['color', 3],
  ] as const) {
    const all = new Float32Array(count * size);
    let at = 0;
    for (const part of parts) {
      const values = part.getAttribute(name).array;
      all.set(values, at);
      at += values.length;
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(all, size));
  }
  parts.forEach((part) => part.dispose());
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  position.setUsage(THREE.DynamicDrawUsage);
  geometry.name = 'railway-engine-rods';
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.7, 1.7), 3.2);
  geometry.boundingBox = new THREE.Box3(
    new THREE.Vector3(-1.3, 0.1, -1.2),
    new THREE.Vector3(1.3, 1.3, 4.4)
  );
  return { geometry, ranges, rest: new Float32Array(position.array) };
}
