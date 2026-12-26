/**
 * The machinery the old mill left behind (art report B20): an engine flywheel
 * and its shaft, the line shaft overhead with its hangers and flat belts, the
 * small motor that keeps them turning, and a pair of burr stones with the
 * runner swung off its bed for dressing.
 *
 * Four meshes. Two stand still: iron, and everything that is stone, oak, brick
 * or leather. Two turn: the flywheel's shaft and the line shaft, each drawn
 * about its own axis (z) so a single angle turns it.
 */
import * as THREE from 'three';
import {
  FLAGS_TOP,
  FLYWHEEL,
  FLYWHEEL_RAIL,
  LINE_SHAFT,
  MILLSTONES,
  OLD_MOTOR,
} from '../../../constants/oldMillLayout';
import { artOn } from '../../../runtime/artSwitches';
import { PlotGeometry } from '../../../utils/authoredPlotGeometry';
import { Ironwork, lathe, rod, TAU, turned, type Point } from './ironwork';
import { MOTOR_BELT, WHEEL_BELT, type BeltRun } from './turning';

/** `endHall`: the wheel runs in a pit, its joint is a casting, and the beam is strapped to its columns. */
const MENDED = artOn('endHall');

const GREEN = '#1f3f31',
  DEEP = '#14291f',
  LAKE = '#6c291f',
  LAKE_DEEP = '#551a14',
  LINING = '#d9b777',
  STEEL = '#a3a9a8',
  WORN = '#69706f',
  BRASS = '#c08a45',
  OAK = '#6b4a2c',
  OAK_DARK = '#4e3520',
  LEATHER = '#4d2b17',
  LEATHER_EDGE = '#6b4529',
  // Bands forged on to the stones, black with age.
  BAND = '#35322f',
  RUST = '#5a3018',
  BRICK = ['#8a4632', '#7d3e2d', '#944f39', '#83452f'] as const,
  FLAG = ['#87857d', '#7c7b74', '#908d83', '#827f76'] as const,
  // French burr: grey, cream and honey quartz, no two blocks of one colour.
  BURR = [
    '#a8a294',
    '#b9b0a0',
    '#97938a',
    '#c1b9a8',
    '#aa9d87',
    '#9f9c94',
    '#b5a78f',
    '#8f8a80',
  ] as const;

/** A cast arm: an oval bar that bows sideways between the hub and the rim. */
function arm(
  from: number,
  to: number,
  wide: readonly [number, number],
  deep: number,
  bow: number,
  steps: number,
  sides: number
) {
  const positions: number[] = [],
    index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const r = from + (to - from) * t,
      off = bow * Math.sin(Math.PI * t),
      lean = Math.atan2(bow * Math.PI * Math.cos(Math.PI * t), to - from);
    // The arm swells where it meets the hub and again at the rim.
    const swell = 1 + 0.5 * Math.max(0, 1 - t * 6) + 0.6 * Math.max(0, 1 - (1 - t) * 7);
    const w = (wide[0] + (wide[1] - wide[0]) * t) * 0.5 * swell;
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * TAU;
      const across = w * Math.cos(a);
      positions.push(
        r - across * Math.sin(lean),
        off + across * Math.cos(lean),
        deep * 0.5 * Math.sin(a)
      );
      if (i < steps) {
        const p = i * sides + k,
          q = i * sides + ((k + 1) % sides);
        index.push(p, p + sides, q, q, p + sides, q + sides);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2)
  );
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A flat-belt pulley in halves, bolted together across its boss. */
function pulley(g: Ironwork, z: number, radius: number, width: number, round = 32) {
  const sides = g.fine ? round : 14;
  const w = width / 2,
    skin = 0.02;
  // The face is crowned and polished by the belt; the inside keeps its paint.
  g.add(
    turned(
      [
        [radius - 0.006, z - w],
        [radius, z],
        [radius - 0.006, z + w],
      ],
      sides
    ),
    WORN
  );
  g.add(
    turned(
      [
        [radius - 0.006, z + w],
        [radius - skin, z + w],
        [radius - skin, z + w],
        [radius - skin, z - w],
        [radius - skin, z - w],
        [radius - 0.006, z - w],
      ],
      sides
    ),
    LAKE
  );
  const arms = radius > 0.4 ? 6 : 4;
  for (let i = 0; i < arms; i++)
    g.add(
      arm(
        0.05,
        radius - skin + 0.004,
        [0.055, 0.042],
        0.03,
        0.1 * radius,
        g.fine ? 4 : 2,
        g.fine ? 5 : 3
      )
        .rotateZ((i / arms) * TAU)
        .translate(0, 0, z),
      LAKE
    );
  g.add(rod(0.075, z - 0.07, z + 0.07, 12), LAKE_DEEP);
  for (const s of [1, -1])
    for (const dz of [0.04, -0.04]) g.nut([s * 0.082, 0, z + dz], 0.014, 'y', WORN);
}

/**
 * Where the rim's two halves meet: a pair of cast lugs grown out of the rim, a
 * hair's breadth of dark between them, and two bolts through both with washers
 * that have wept a little rust.
 */
function rimJoint(g: Ironwork, turn: number, inner: number) {
  const put = (geometry: THREE.BufferGeometry, colour: string) =>
    g.add(geometry.rotateZ(turn), colour);
  const deep = 0.098;
  for (const s of [1, -1]) {
    // Seen along the shaft: thick at the seam, running out into the rim.
    const lug = new THREE.Shape();
    lug.moveTo(inner + 0.01, 0);
    lug.lineTo(inner - deep, 0);
    lug.lineTo(inner - deep, 0.034);
    lug.bezierCurveTo(inner - deep * 0.9, 0.075, inner - 0.02, 0.09, inner + 0.01, 0.19);
    lug.closePath();
    const cast = new THREE.ExtrudeGeometry(lug, {
      depth: 0.13,
      bevelEnabled: true,
      bevelSize: 0.006,
      bevelThickness: 0.006,
      bevelSegments: 1,
      curveSegments: 5,
    }).translate(0, 0, -0.065);
    put(s > 0 ? cast.translate(0, 0.004, 0) : cast.rotateX(Math.PI).translate(0, -0.004, 0), LAKE);
    for (const dz of [0.037, -0.037]) {
      const at = inner - 0.052;
      put(new THREE.CylinderGeometry(0.026, 0.028, 0.006, 10).translate(at, s * 0.07, dz), RUST);
      put(new THREE.CylinderGeometry(0.016, 0.016, 0.034, 6).translate(at, s * 0.078, dz), WORN);
    }
  }
  put(new THREE.BoxGeometry(deep, 0.009, 0.124).translate(inner - deep / 2 + 0.004, 0, 0), DEEP);
}

/** The flywheel, its shaft, its belt pulley and the crank the engine once drove. */
export function buildFlywheel(fine = true): THREE.BufferGeometry {
  const g = new Ironwork(fine);
  const R = FLYWHEEL.radius,
    at = (z: number) => z - FLYWHEEL.z;
  const half = 0.125,
    inner = R - 0.19;
  const sides = fine ? 60 : 36;
  // The rim's face, bright and very slightly crowned.
  g.add(
    turned(
      [
        [R - 0.012, -half],
        [R, -half + 0.02],
        [R, half - 0.02],
        [R - 0.012, half],
      ],
      sides
    ),
    STEEL
  );
  // Painted cheeks and the inside of the rim, with a rolled lip.
  if (!fine)
    g.add(
      turned(
        [
          [R - 0.012, half],
          [inner, half - 0.02],
          [inner, half - 0.02],
          [inner, 0.02 - half],
          [inner, 0.02 - half],
          [R - 0.012, -half],
        ],
        sides
      ),
      LAKE
    );
  else
    g.add(
      turned(
        [
          [R - 0.012, half],
          [R - 0.046, half],
          [R - 0.046, half],
          [R - 0.05, half - 0.014],
          [R - 0.05, half - 0.014],
          [inner + 0.025, half - 0.014],
          [inner + 0.025, half - 0.014],
          [inner, 0.05],
          [inner, -0.05],
          [inner + 0.025, -half + 0.014],
          [inner + 0.025, -half + 0.014],
          [R - 0.05, -half + 0.014],
          [R - 0.05, -half + 0.014],
          [R - 0.046, -half],
          [R - 0.046, -half],
          [R - 0.012, -half],
        ],
        sides
      ),
      LAKE
    );
  // A painter's line round each cheek.
  for (const s of [1, -1])
    g.add(
      new THREE.RingGeometry(R - 0.108, R - 0.094, sides, 1)
        .rotateY(s > 0 ? 0 : Math.PI)
        .translate(0, 0, s * (half - (fine ? 0.0125 : -0.004))),
      LINING
    );
  for (let i = 0; i < 6; i++) {
    const turn = (i / 6) * TAU;
    g.add(
      arm(0.2, inner + 0.005, [0.17, 0.115], 0.09, 0.15, fine ? 10 : 4, fine ? 8 : 5).rotateZ(turn),
      LAKE
    );
  }
  // The wheel came in two halves: a bolted joint in the rim between two arms, each side.
  for (const turn of fine ? [Math.PI / 6, Math.PI / 6 + Math.PI] : []) {
    if (MENDED) {
      rimJoint(g, turn, inner);
      continue;
    }
    // ART endHall: this joint's plain boxes go when endHall is on for good
    const put = (geometry: THREE.BufferGeometry, colour: string) =>
      g.add(geometry.rotateZ(turn), colour);
    put(new THREE.BoxGeometry(0.1, 0.2, 0.15).translate(inner - 0.045, 0, 0), LAKE_DEEP);
    put(new THREE.BoxGeometry(0.12, 0.006, 0.17).translate(inner - 0.045, 0, 0), DEEP);
    for (const [dx, dz] of [
      [-0.07, 0.04],
      [-0.07, -0.04],
      [-0.025, 0.04],
      [-0.025, -0.04],
    ])
      for (const s of [1, -1])
        put(
          new THREE.CylinderGeometry(0.016, 0.016, 0.02, 6).translate(inner + dx, s * 0.108, dz),
          STEEL
        );
  }
  // Boss and its bolts.
  g.add(
    turned(
      [
        [0.07, -0.2],
        [0.17, -0.2],
        [0.17, -0.2],
        [0.18, -0.19],
        [0.18, -0.1],
        [0.245, -0.075],
        [0.245, 0.075],
        [0.18, 0.1],
        [0.18, 0.19],
        [0.17, 0.2],
        [0.17, 0.2],
        [0.07, 0.2],
      ],
      fine ? 20 : 9
    ),
    LAKE_DEEP
  );
  for (const s of fine ? [1, -1] : []) {
    g.add(
      new THREE.RingGeometry(0.135, 0.146, 24, 1)
        .rotateY(s > 0 ? 0 : Math.PI)
        .translate(0, 0, s * 0.2015),
      LINING
    );
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.5) / 6) * TAU;
      g.nut(
        [0.112 * Math.cos(a), 0.112 * Math.sin(a), s * 0.208],
        0.016,
        s > 0 ? 'z' : '-z',
        STEEL
      );
    }
  }
  const [south, north] = FLYWHEEL.shaft;
  g.add(rod(0.07, at(north), at(south), fine ? 14 : 6), STEEL);
  pulley(g, at(FLYWHEEL.pulley.z), FLYWHEEL.pulley.radius, FLYWHEEL.pulley.width);
  // Collars beside the bearings.
  for (const b of fine ? FLYWHEEL.bearings : [])
    for (const s of [1, -1])
      g.add(rod(0.095, at(b) + s * 0.13 - 0.02, at(b) + s * 0.13 + 0.02, 14), WORN);
  // The crank disc: heavy on the side away from its pin.
  const crank = new THREE.Shape();
  crank.absarc(0, 0, 0.4, 0, TAU, false);
  const face = at(FLYWHEEL.bearings[0]) + 0.17;
  g.add(
    new THREE.ExtrudeGeometry(crank, {
      depth: 0.07,
      bevelEnabled: fine,
      bevelSize: 0.012,
      bevelThickness: 0.012,
      bevelSegments: 1,
      curveSegments: fine ? 18 : 8,
    }).translate(0, 0, face),
    LAKE
  );
  const front = face + 0.084;
  if (!fine) {
    g.add(rod(0.05, front - 0.02, front + 0.13, 6).translate(0.27, 0, 0), STEEL);
    return g.finish({ keepIndices: true });
  }
  g.add(rod(0.11, front, front + 0.035, 16), LAKE_DEEP);
  g.add(rod(0.07, front + 0.03, front + 0.05, 14), STEEL);
  g.add(new THREE.RingGeometry(0.35, 0.361, 36, 1).translate(0, 0, front + 0.0012), LINING);
  g.add(rod(0.085, front, front + 0.02, 14).translate(0.27, 0, 0), LAKE_DEEP);
  g.add(rod(0.045, front, front + 0.13, 12).translate(0.27, 0, 0), STEEL);
  g.add(rod(0.06, front + 0.12, front + 0.14, 12).translate(0.27, 0, 0), STEEL);
  return g.finish({ keepIndices: true });
}

/** The line shaft, drawn about its own axis with z 0 at the driving pulley. */
export function buildLineShaft(fine = true): THREE.BufferGeometry {
  const g = new Ironwork(fine);
  const at = (z: number) => z - LINE_SHAFT.driving.z;
  const [north, south] = LINE_SHAFT.shaft;
  g.add(rod(0.036, at(north), at(south), fine ? 10 : 5), STEEL);
  pulley(g, 0, LINE_SHAFT.driving.radius, LINE_SHAFT.driving.width, 24);
  pulley(g, at(LINE_SHAFT.driven.z), LINE_SHAFT.driven.radius, LINE_SHAFT.driven.width, 28);
  // A flanged coupling where two lengths of shaft meet, and a spare pulley that drives nothing now.
  const joint = at(14.72);
  if (fine) {
    g.add(rod(0.1, joint - 0.035, joint - 0.004, 16), LAKE);
    g.add(rod(0.1, joint + 0.004, joint + 0.035, 16), LAKE);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    g.nut([0.074 * Math.cos(a), 0.074 * Math.sin(a), joint + 0.042], 0.013, 'z', STEEL);
  }
  pulley(g, at(12.95), 0.26, 0.12, 20);
  return g.finish({ keepIndices: true });
}

/** A plummer block: sole, body, cap, two bolts and a brass oil cup. */
function bearing(g: Ironwork, x: number, y: number, z: number, size: number) {
  g.box([size * 3.4, size * 0.5, size * 1.7], [x, y - size * 1.1, z], DEEP);
  g.add(
    rod(size * 1.12, z - size * 0.8, z + size * 0.8, g.fine ? 12 : 8).translate(x, y, 0),
    GREEN
  );
  g.box([size * 2.3, size * 0.9, size * 1.5], [x, y - size * 0.55, z], GREEN);
  for (const s of [1, -1]) {
    g.nut([x + s * size * 1.35, y - size * 0.76, z], size * 0.24, 'y', WORN);
  }
  if (!g.fine) {
    g.box([size, size * 1.1, size], [x, y + size * 1.7, z], BRASS);
    return;
  }
  g.add(
    lathe(
      [
        [0.3, 0],
        [0.18, 0.12],
        [0.18, 0.35],
        [0.5, 0.45],
        [0.5, 1],
        [0.56, 1.02],
        [0.2, 1.2],
        [0, 1.22],
      ].map(([r, h]) => [r * size, h * size] as const),
      9
    ).translate(x, y + size * 1.05, z),
    BRASS
  );
}

/** One of the flywheel's cast stands: a tall A with a round light through it. */
function stand(g: Ironwork, z: number) {
  const top = FLYWHEEL.y - 0.16;
  const plan = new THREE.Shape();
  plan.moveTo(-0.56, 0.05);
  plan.lineTo(0.56, 0.05);
  plan.lineTo(0.56, 0.13);
  plan.bezierCurveTo(0.36, 0.3, 0.26, 0.9, 0.2, top);
  plan.lineTo(-0.2, top);
  plan.bezierCurveTo(-0.26, 0.9, -0.36, 0.3, -0.56, 0.13);
  plan.closePath();
  const arch = new THREE.Path();
  arch.moveTo(-0.27, 0.16);
  arch.bezierCurveTo(-0.2, 0.4, -0.17, 0.62, -0.13, 0.86);
  arch.absarc(0, 0.9, 0.135, Math.PI, 0, true);
  arch.bezierCurveTo(0.17, 0.62, 0.2, 0.4, 0.27, 0.16);
  arch.closePath();
  const light = new THREE.Path();
  light.absarc(0, 1.33, 0.115, 0, TAU, true);
  plan.holes.push(arch, light);
  g.add(
    new THREE.ExtrudeGeometry(plan, {
      depth: 0.11,
      bevelEnabled: g.fine,
      bevelSize: 0.012,
      bevelThickness: 0.015,
      bevelSegments: 1,
      curveSegments: g.fine ? 7 : 3,
    }).translate(FLYWHEEL.x, 0, z - 0.055),
    GREEN
  );
  g.box([1.26, 0.07, 0.4], [FLYWHEEL.x, 0.085, z], DEEP);
  g.box([0.5, 0.05, 0.26], [FLYWHEEL.x, top + 0.02, z], DEEP);
  for (const sx of [1, -1])
    for (const sz of [1, -1])
      g.nut([FLYWHEEL.x + sx * 0.55, 0.13, z + sz * 0.14], 0.026, 'y', WORN);
  bearing(g, FLYWHEEL.x, FLYWHEEL.y, z, 0.112);
}

/** The line shaft's cast column with its bell capital. */
function column(g: Ironwork, z: number) {
  const { columnX, beam } = LINE_SHAFT;
  const top = beam.y - beam.height / 2;
  g.add(
    lathe(
      [
        [0.21, 0],
        [0.21, 0.05],
        [0.21, 0.05],
        [0.15, 0.07],
        [0.13, 0.2],
        [0.145, 0.24],
        [0.13, 0.28],
        [0.095, 0.32],
        [0.078, top - 0.42],
        [0.1, top - 0.39],
        [0.1, top - 0.35],
        [0.08, top - 0.32],
        [0.09, top - 0.18],
        [0.17, top - 0.05],
        [0.17, top - 0.05],
        [0.17, top - 0.025],
      ],
      g.fine ? 14 : 8
    ).translate(columnX, 0, z),
    GREEN
  );
  g.box([0.4, 0.026, 0.36], [columnX, top - 0.013, z], DEEP);
}

/** A hanger bolted under the beam, reaching out to the shaft like a crooked finger. */
function hanger(g: Ironwork, z: number) {
  const { x, y, columnX, beam } = LINE_SHAFT;
  const top = beam.y - beam.height / 2;
  const out = x - columnX;
  const s = new THREE.Shape();
  s.moveTo(-0.1, 0);
  s.lineTo(0.1, 0);
  s.bezierCurveTo(0.12, -0.3, 0.06, -0.72, out + 0.1, y - top - 0.21);
  s.lineTo(out - 0.13, y - top - 0.21);
  s.lineTo(out - 0.13, y - top - 0.12);
  s.lineTo(out + 0.13, y - top - 0.12);
  s.bezierCurveTo(-0.02, y - top - 0.04, -0.08, -0.25, -0.1, 0);
  g.add(
    new THREE.ExtrudeGeometry(s, {
      depth: 0.05,
      bevelEnabled: false,
      curveSegments: g.fine ? 7 : 3,
    }).translate(columnX, top, z - 0.025),
    GREEN
  );
  g.box([0.3, 0.03, 0.16], [columnX, top - 0.015, z], DEEP);
  bearing(g, x, y, z, 0.066);
}

/** Post and rail round the wheel, the height of a hand. */
function rail(g: Ironwork) {
  const { minX, maxX, minZ, maxZ } = FLYWHEEL_RAIL;
  const midX = (minX + maxX) / 2,
    midZ = (minZ + maxZ) / 2;
  const posts: [number, number][] = [
    [minX, minZ],
    [midX, minZ],
    [maxX, minZ],
    [maxX, midZ],
    [maxX, maxZ],
    [midX, maxZ],
    [minX, maxZ],
    [minX, midZ],
  ];
  const top = 1.0,
    mid = 0.56;
  for (const [x, z] of posts) {
    const px = x + Math.sign(midX - x) * 0.06,
      pz = z + Math.sign(midZ - z) * 0.06;
    if (!g.fine) {
      g.add(
        lathe(
          [
            [0.07, 0],
            [0.026, 0.1],
            [0.023, top - 0.04],
            [0.05, top],
            [0, top + 0.058],
          ],
          5
        ).translate(px, 0.05, pz),
        DEEP
      );
      continue;
    }
    g.add(
      lathe(
        [
          [0.075, 0],
          [0.075, 0.03],
          [0.035, 0.08],
          [0.026, 0.2],
          [0.024, mid - 0.05],
          [0.042, mid - 0.025],
          [0.042, mid + 0.025],
          [0.024, mid + 0.05],
          [0.022, top - 0.05],
          [0.044, top - 0.02],
          [0.05, top + 0.015],
          [0.03, top + 0.05],
          [0, top + 0.058],
        ],
        8
      ).translate(px, 0.05, pz),
      DEEP
    );
  }
  const a = 0.06;
  const corners: [number, number][] = [
    [minX + a, minZ + a],
    [maxX - a, minZ + a],
    [maxX - a, maxZ - a],
    [minX + a, maxZ - a],
  ];
  corners.forEach(([x, z], i) => {
    const [u, v] = corners[(i + 1) % 4];
    g.bar([x, top + 0.05, z], [u, top + 0.05, v], 0.02, WORN);
    g.bar([x, mid + 0.05, z], [u, mid + 0.05, v], 0.014, DEEP, 6);
  });
}

/** An open-bodied motor from between the wars, and the guard over its belt. */
function motor(g: Ironwork) {
  const { x, y, z } = OLD_MOTOR;
  const at = z - 0.31;
  g.add(
    turned(
      [
        [0, -0.235],
        [0.09, -0.235],
        [0.1, -0.2],
        [0.17, -0.17],
        [0.215, -0.13],
        [0.215, -0.13],
        [0.225, -0.12],
        [0.225, 0.12],
        [0.215, 0.13],
        [0.215, 0.13],
        [0.17, 0.17],
        [0.1, 0.2],
        [0.09, 0.235],
        [0, 0.235],
      ],
      g.fine ? 18 : 10
    ).translate(x, y, at),
    GREEN
  );
  if (g.fine) {
    for (const s of [1, -1])
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + 0.3;
        g.add(
          new THREE.BoxGeometry(0.075, 0.05, 0.012)
            .translate(0.145, 0, 0)
            .rotateZ(a)
            .translate(x, y, at + s * 0.188),
          DEEP
        );
      }
    // Cooling ribs, feet, terminal box and lifting eye.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 1.3 - 0.47;
      g.add(
        new THREE.BoxGeometry(0.016, 0.012, 0.2)
          .translate(0.229, 0, 0)
          .rotateZ(a)
          .translate(x, y, at),
        DEEP
      );
    }
  }
  for (const s of [1, -1]) g.box([0.1, 0.05, 0.28], [x + s * 0.17, y - 0.195, at], DEEP);
  g.box([0.1, 0.13, 0.13], [x + 0.25, y + 0.05, at], DEEP);
  if (g.fine) g.add(new THREE.TorusGeometry(0.03, 0.009, 5, 12).translate(x, y + 0.25, at), WORN);
  g.add(rod(0.022, at + 0.2, z + 0.27, g.fine ? 8 : 5).translate(x, y, 0), STEEL);
  bearing(g, x, y, z + 0.21, 0.05);
  g.box([0.12, 0.13, 0.1], [x, y - 0.135, z + 0.21], DEEP);
  // The guard: flat bar bent round the lower end of the belt and up past head height.
  const lean = Math.atan2(LINE_SHAFT.x - x, LINE_SHAFT.y - y);
  const reach = 1.72;
  const along = (d: number, side: number, dz: number): Point => [
    x + Math.sin(lean) * d + Math.cos(lean) * side,
    y + Math.cos(lean) * d - Math.sin(lean) * side,
    z + dz,
  ];
  for (const dz of [-0.115, 0.115]) {
    const grow = (d: number) => 0.15 + (0.19 * d) / 1.7;
    g.beam(along(0.05, -grow(0), dz), along(reach, -grow(reach), dz), 0.02, DEEP);
    g.beam(along(0.05, grow(0), dz), along(reach, grow(reach), dz), 0.02, DEEP);
    for (let i = 0; g.fine && i < 9; i++) {
      const d = 0.2 + i * 0.19;
      g.bar(along(d, -grow(d), dz), along(d, grow(d), dz), 0.006, WORN, 4);
    }
  }
  for (const d of [0.05, reach]) {
    const w = 0.15 + (0.19 * d) / 1.7;
    for (const s of [-1, 1]) g.beam(along(d, s * w, -0.115), along(d, s * w, 0.115), 0.02, DEEP);
  }
  // A leg down to the plinth and a stay to the floor.
  g.beam(along(0.05, 0.15, 0.115), [x + 0.2, 0.46, z + 0.115], 0.02, DEEP);
  g.beam(along(1.5, -0.3, -0.115), [x - 0.52, 0, z - 0.115], 0.02, DEEP);
}

const stoneFrame = () => {
  const face = new THREE.Vector3(...MILLSTONES.facing).normalize();
  const pin = new THREE.Vector3(0, 1, 0).cross(face).normalize();
  return { face, pin };
};

/** The stone crane: a pillar, a jib and strap, and the screw and bails the runner hangs in. */
function crane(g: Ironwork) {
  const { crane: c, x, z, hung, radius } = MILLSTONES;
  g.add(
    lathe(
      [
        [0.34, 0],
        [0.34, 0.04],
        [0.34, 0.04],
        [0.14, 0.075],
        [0.1, 0.16],
        [0.075, 0.24],
        [0.065, c.jib + 0.22],
        [0.065, c.jib + 0.22],
        [0.085, c.jib + 0.24],
        [0.06, c.jib + 0.3],
        [0, c.jib + 0.32],
      ],
      g.fine ? 12 : 7
    ).translate(c.x, 0, c.z),
    GREEN
  );
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    g.nut([c.x + 0.27 * Math.cos(a), 0.05, c.z + 0.27 * Math.sin(a)], 0.024, 'y', WORN);
  }
  const out = new THREE.Vector3(x - c.x, 0, z - c.z);
  const reach = out.length();
  out.normalize();
  const p = (d: number, y: number): Point => [c.x + out.x * d, y, c.z + out.z * d];
  const yaw = Math.atan2(-out.z, out.x);
  for (const dy of [0.045, -0.045])
    g.box([reach + 0.24, 0.018, 0.09], p(reach / 2 + 0.02, c.jib + dy), GREEN, yaw);
  g.box([reach + 0.22, 0.09, 0.022], p(reach / 2 + 0.02, c.jib), GREEN, yaw);
  for (const y of [c.jib, 2.05])
    g.add(new THREE.CylinderGeometry(0.095, 0.095, 0.13, 12).translate(c.x, y, c.z), DEEP);
  // A curved brace, as a run of short straight bars.
  let last = p(0.08, 2.05);
  const bends = g.fine ? 7 : 4;
  for (let i = 1; i <= bends; i++) {
    const t = i / bends;
    const next = p(
      0.08 + (reach * 0.72 - 0.08) * (1 - Math.cos((t * Math.PI) / 2)),
      2.05 + (c.jib - 0.06 - 2.05) * Math.sin((t * Math.PI) / 2)
    );
    g.beam(last, next, 0.045, GREEN);
    last = next;
  }
  // Screw, hand wheel and swivel over the stone.
  const { pin } = stoneFrame();
  const bow = radius + 0.075;
  g.bar([x, hung + bow, z], [x, c.jib + 0.3, z], 0.024, STEEL, 8);
  g.add(new THREE.CylinderGeometry(0.055, 0.055, 0.12, 10).translate(x, c.jib + 0.11, z), BRASS);
  g.add(
    new THREE.TorusGeometry(0.2, 0.014, g.fine ? 6 : 3, g.fine ? 20 : 12)
      .rotateX(Math.PI / 2)
      .translate(x, c.jib + 0.27, z),
    DEEP
  );
  for (let i = 0; i < 2; i++)
    g.bar(
      [x - 0.2 * Math.cos(i * 1.57), c.jib + 0.27, z - 0.2 * Math.sin(i * 1.57)],
      [x + 0.2 * Math.cos(i * 1.57), c.jib + 0.27, z + 0.2 * Math.sin(i * 1.57)],
      0.01,
      DEEP,
      5
    );
  g.add(new THREE.CylinderGeometry(0.06, 0.045, 0.1, 10).translate(x, hung + bow + 0.03, z), DEEP);
  g.add(
    new THREE.TorusGeometry(bow, 0.024, g.fine ? 6 : 4, g.fine ? 22 : 10, Math.PI)
      .rotateY(Math.atan2(-pin.z, pin.x))
      .translate(x, hung, z),
    DEEP
  );
  for (const s of [1, -1])
    g.bar(
      [x + pin.x * s * (radius - 0.02), hung, z + pin.z * s * (radius - 0.02)],
      [x + pin.x * s * (bow + 0.05), hung, z + pin.z * s * (bow + 0.05)],
      0.028,
      STEEL,
      8
    );
}

/** Keep the part of a flat polygon where n.p >= d (or <= d when `under`). */
function clip(poly: [number, number][], nx: number, ny: number, d: number, under = false) {
  const side = (p: [number, number]) => (nx * p[0] + ny * p[1] - d) * (under ? -1 : 1);
  const out: [number, number][] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const a = side(p),
      b = side(q);
    if (a >= 0) out.push(p);
    if (a >= 0 !== b >= 0) {
      const t = a / (a - b);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  });
  return out;
}

/**
 * The dressing: ten harps of four lands, each harp's furrows running parallel
 * to its master furrow, which misses the middle by a hand's breadth. Relief is
 * twice life so that it still reads from the aisle.
 */
export function stoneLands(radius: number, eye: number) {
  const harps = 10,
    perHarp = 4,
    draft = 0.085,
    pitch = 0.092,
    furrow = 0.026;
  const disc = Array.from({ length: 60 }, (_, i): [number, number] => [
    radius * Math.cos((i / 60) * TAU),
    radius * Math.sin((i / 60) * TAU),
  ]);
  const lands: [number, number][][] = [];
  for (let h = 0; h < harps; h++) {
    const a = (h / harps) * TAU,
      b = a + TAU / harps;
    const n = [Math.cos(a + Math.PI / 2), Math.sin(a + Math.PI / 2)],
      m = [Math.cos(b + Math.PI / 2), Math.sin(b + Math.PI / 2)];
    for (let k = 0; k < perHarp; k++) {
      let land = clip(disc, n[0], n[1], draft + k * pitch + furrow / 2);
      land = clip(land, n[0], n[1], draft + (k + 1) * pitch - furrow / 2, true);
      land = clip(land, m[0], m[1], draft - furrow / 2, true);
      land = clip(land, Math.cos(a), Math.sin(a), eye * 0.95);
      if (land.length > 2) lands.push(land);
    }
  }
  return lands;
}

/** Middles of the blocks a stone is built of, seen on its face: one ring inside another. */
function burrBlocks(tint: number): [number, number][] {
  const at: [number, number][] = [];
  for (const [count, radius, turn] of [
    [5, 0.21, 0.4],
    [10, 0.47, 0.1],
  ] as const)
    for (let i = 0; i < count; i++) {
      const stray = Math.sin((i + 1) * 12.9898 + tint * 7.3 + radius * 91);
      const a = ((i + 0.24 * stray) / count) * TAU + turn + tint;
      const r = radius + 0.05 * Math.cos(i * 5.1 + tint);
      at.push([r * Math.cos(a), r * Math.sin(a)]);
    }
  return at;
}
/** Flat many-sided pieces, each a fan of triangles facing up, at height `y`. */
function paving(pieces: readonly (readonly [number, number])[][], y: number) {
  const pos: number[] = [],
    index: number[] = [];
  for (const piece of pieces) {
    const first = pos.length / 3;
    piece.forEach(([u, v]) => pos.push(u, y, -v));
    for (let i = 1; i + 1 < piece.length; i++) index.push(first, first + i, first + i + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      pos.map((_, i) => (i % 3 === 1 ? 1 : 0)),
      3
    )
  );
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(index);
  return g;
}
/** The low wall round one land, down to the floor of its furrows. */
function kerb(piece: readonly (readonly [number, number])[], depth: number) {
  const pos: number[] = [],
    nor: number[] = [],
    index: number[] = [];
  piece.forEach(([u, v], i) => {
    const [p, q] = piece[(i + 1) % piece.length];
    const long = Math.hypot(p - u, q - v) || 1;
    const at = pos.length / 3;
    pos.push(u, 0, -v, p, 0, -q, p, -depth, -q, u, -depth, -v);
    for (let k = 0; k < 4; k++) nor.push((q - v) / long, 0, (p - u) / long);
    index.push(at, at + 2, at + 1, at, at + 3, at + 2);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(index);
  return g;
}

/**
 * One stone lying with its dressed face up at y 0 and its body below: blocks of
 * burr of every size bedded in plaster, bound with iron, and one pattern of
 * furrows cut across the lot without regard for the joints.
 */
function stone(tint: number, fine: boolean) {
  const g = new PlotGeometry();
  const R = MILLSTONES.radius,
    T = MILLSTONES.thickness,
    eye = 0.125,
    relief = 0.013,
    around = fine ? 44 : 20;
  const colour = (i: number) => BURR[(i * 5 + tint * 3) % BURR.length];
  // The rim: two courses of blocks, their joints broken, plaster between them.
  g.add(
    new THREE.CylinderGeometry(R - 0.003, R - 0.003, T - relief - 0.002, around, 1, true).translate(
      0,
      -relief - (T - relief) / 2,
      0
    ),
    '#cfc7b6'
  );
  const split = 0.155;
  for (const [low, high, blocks, turn] of [
    [-split + 0.004, -relief, 10, 0.2],
    [-T + 0.004, -split - 0.004, 8, 0.75],
  ])
    for (let i = 0; i < blocks; i++) {
      const edge = (k: number) =>
        turn + tint + ((k + 0.2 * Math.sin((k % blocks) * 4.7 + blocks)) / blocks) * TAU;
      g.add(
        new THREE.CylinderGeometry(
          R,
          R,
          high - low,
          fine ? 5 : 2,
          1,
          true,
          edge(i) + 0.007,
          edge(i + 1) - edge(i) - 0.014
        ).translate(0, (low + high) / 2, 0),
        colour(i + blocks)
      );
    }
  for (const y of [-0.06, -T + 0.055])
    if (!fine)
      g.add(
        new THREE.CylinderGeometry(R + 0.008, R + 0.008, 0.038, around, 1, true).translate(0, y, 0),
        BAND
      );
    else
      g.add(
        lathe(
          [
            [R, -0.019],
            [R + 0.008, -0.018],
            [R + 0.008, -0.018],
            [R + 0.008, 0.018],
            [R + 0.008, 0.018],
            [R, 0.019],
          ],
          around
        ).translate(0, y, 0),
        BAND
      );
  // The floor of the furrows, grey with old meal, then the lands standing on it.
  g.add(
    new THREE.RingGeometry(eye, R, around, 1).rotateX(-Math.PI / 2).translate(0, -relief, 0),
    '#6f695e'
  );
  const lands = stoneLands(R - 0.004, eye);
  const blocks = burrBlocks(tint);
  blocks.forEach((middle, i) => {
    // What of each land falls on this block: nearer its middle than any other's.
    const pieces = lands
      .map((land) =>
        blocks.reduce((left, other) => {
          if (other === middle || left.length < 3) return left;
          const nx = middle[0] - other[0],
            ny = middle[1] - other[1];
          const half = (middle[0] ** 2 + middle[1] ** 2 - other[0] ** 2 - other[1] ** 2) / 2;
          return clip(left, nx, ny, half);
        }, land)
      )
      .filter((piece) => piece.length > 2);
    if (pieces.length) g.add(paving(pieces, 0), colour(i));
  });
  if (fine) for (const land of lands) g.add(kerb(land, relief), '#8d8678');
  // The eye, right through.
  g.add(
    new THREE.CylinderGeometry(eye, eye, T, fine ? 20 : 8, 1, true)
      .scale(-1, 1, 1)
      .translate(0, -T / 2, 0),
    '#5a554b'
  );
  // The back: plaster, crowned.
  g.add(
    lathe(
      [
        [eye, -T - 0.05],
        [eye + 0.06, -T - 0.055],
        [R - 0.16, -T - 0.035],
        [R, -T],
      ],
      fine ? 36 : 14
    ),
    '#c6beae'
  );
  return g;
}
const merge = (into: PlotGeometry, from: PlotGeometry, matrix: THREE.Matrix4) => {
  for (const part of from.parts) into.parts.push(part.applyMatrix4(matrix));
};

/** The belt itself: a strap with a skin, a flesh side and two pale cut edges. */
export function strap(g: PlotGeometry, run: BeltRun, z: number, width: number, turn: number) {
  const point = { x: 0, y: 0, heading: 0 };
  const thick = 0.012;
  const marks = run.marks(turn),
    pieces = marks.length;
  const ring = marks.map((along) => {
    const p = run.at(along, point);
    // Travelling clockwise, the outside of the belt is on the left of its heading.
    const nx = -Math.sin(p.heading),
      ny = Math.cos(p.heading);
    return { x: p.x, y: p.y, nx, ny };
  });
  const side = (make: (p: (typeof ring)[number]) => [Point, Point, Point], colour: string) => {
    const pos: number[] = [],
      nor: number[] = [],
      index: number[] = [];
    ring.forEach((p, i) => {
      const [a, b, n] = make(p);
      pos.push(...a, ...b);
      nor.push(...n, ...n);
      const q = ((i + 1) % pieces) * 2;
      index.push(i * 2, i * 2 + 1, q, q, i * 2 + 1, q + 1);
    });
    const s = new THREE.BufferGeometry();
    s.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    s.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    s.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pieces * 4), 2));
    s.setIndex(index);
    g.add(s, colour);
  };
  const w = width / 2,
    h = thick / 2;
  type P = (typeof ring)[number];
  const at = (p: P, out: number, dz: number): Point => [p.x + p.nx * out, p.y + p.ny * out, z + dz];
  side((p) => [at(p, h, w), at(p, h, -w), [p.nx, p.ny, 0]], LEATHER);
  side((p) => [at(p, -h, -w), at(p, -h, w), [-p.nx, -p.ny, 0]], '#3b2113');
  side((p) => [at(p, -h, w), at(p, h, w), [0, 0, 1]], LEATHER_EDGE);
  side((p) => [at(p, h, -w), at(p, -h, -w), [0, 0, -1]], LEATHER_EDGE);
}

/** Everything of iron that stands still. */
export function addOldIron(g: Ironwork) {
  for (const z of FLYWHEEL.bearings) stand(g, z);
  for (const z of LINE_SHAFT.columns) column(g, z);
  for (const z of [LINE_SHAFT.columns[0], 14.45, LINE_SHAFT.columns[1]]) hanger(g, z);
  rail(g);
  motor(g);
  crane(g);
  // The peg the spare belt hangs on.
  const { columnX, columns } = LINE_SHAFT;
  g.bar([columnX - 0.06, 1.98, columns[0]], [columnX - 0.3, 2.02, columns[0]], 0.014, DEEP, 6);
}

/** Half the pit's length and width inside its kerb, the kerb's height over the flags and its thickness. */
export const WHEEL_PIT = { length: 0.84, width: 0.25, kerb: 0.27, thick: 0.17 } as const;

/** A kerb of dressed stone round the foot of the wheel: the rim dips below it into the dark. */
function wheelPit(g: Ironwork) {
  const { length, width, kerb, thick } = WHEEL_PIT;
  const { x, z } = FLYWHEEL;
  const base = FLAGS_TOP - 0.02;
  const y = base + (kerb + 0.02) / 2;
  const block = (size: Point, at: Point, i: number) =>
    g.fine
      ? g.rolled(size, at, FLAG[(i * 3 + 1) % 4], 0.022)
      : g.box(size, at, FLAG[(i * 3 + 1) % 4]);
  const run = 2 * (length + thick);
  for (const s of [1, -1]) {
    const stones = g.fine ? 4 : 1;
    for (let i = 0; i < stones; i++)
      block(
        [run / stones - 0.008, kerb + 0.02 - (i % 2) * 0.004, thick],
        [x - run / 2 + ((i + 0.5) * run) / stones, y, z + s * (width + thick / 2)],
        i + (s > 0 ? 2 : 0)
      );
    block([thick, kerb + 0.016, 2 * width - 0.008], [x + s * (length + thick / 2), y, z], s + 2);
    // Damp and oil have blackened the inside.
    g.box([2 * length, kerb - 0.03, 0.006], [x, y - 0.012, z + s * (width - 0.002)], '#2b2621');
  }
  g.box([2 * length, 0.012, 2 * width], [x, FLAGS_TOP + 0.004, z], '#120f0c');
}

/** The stones themselves, the flags under the wheel and the motor's brick plinth. */
export function addOldStone(g: Ironwork) {
  const { fine } = g;
  // Worn flags under the wheel.
  const { minX, maxX, minZ, maxZ } = FLYWHEEL_RAIL;
  const flag = (size: Point, at: Point, colour: string, edge: number) =>
    fine ? g.rolled(size, at, colour, edge) : g.box(size, at, colour);
  const rows = 4;
  for (let r = 0; r < rows; r++) {
    const cols = r % 2 ? 4 : 5;
    const d = (maxZ - minZ) / rows,
      w = (maxX - minX) / cols;
    for (let c = 0; c < cols; c++)
      flag(
        [w - 0.012, FLAGS_TOP, d - 0.012],
        [minX + (c + 0.5) * w, FLAGS_TOP / 2 - ((r * 3 + c) % 3) * 0.0015, minZ + (r + 0.5) * d],
        FLAG[(r * 3 + c * 5) % 4],
        0.008
      );
  }
  if (MENDED) wheelPit(g);
  // Motor plinth: five courses under a stone cap.
  const { x: mx, z: mz } = OLD_MOTOR;
  if (!fine) g.box([0.66, 0.39, 0.98], [mx, 0.195, mz - 0.1], BRICK[0]);
  for (let c = 0; fine && c < 5; c++)
    for (const [along, count] of [
      [true, 4],
      [false, 3],
    ] as const) {
      const length = along ? 0.98 : 0.62;
      for (const s of [1, -1])
        for (let i = 0; i < count; i++) {
          const size = length / count - 0.01;
          const o = (i + 0.5) * (length / count) - length / 2 + (c % 2 ? 0.012 : -0.012);
          g.box(
            along ? [0.1, 0.068, size] : [size, 0.068, 0.1],
            along
              ? [mx + s * 0.28, 0.038 + c * 0.077, mz - 0.1 + o]
              : [mx + o, 0.038 + c * 0.077, mz - 0.1 + s * 0.44],
            BRICK[(c * 3 + i * 5 + (s > 0 ? 1 : 0)) % 4]
          );
        }
    }
  g.box([0.6, 0.38, 0.96], [mx, 0.19, mz - 0.1], '#9c9080');
  g.rolled([0.74, 0.07, 1.06], [mx, 0.425, mz - 0.1], FLAG[2], 0.012);

  const { x, z, bedTop, thickness, hung } = MILLSTONES;
  merge(g, stone(1, fine), new THREE.Matrix4().makeTranslation(x, bedTop, z));
  const { face, pin } = stoneFrame();
  const along = pin.clone().cross(face).negate();
  // Pins pass through the stone's middle, so it hangs balanced and can be turned over.
  const turn = new THREE.Matrix4().makeBasis(pin, face, along.negate());
  if (turn.determinant() < 0) turn.makeBasis(pin.clone().negate(), face, along);
  turn.setPosition(
    x + (face.x * thickness) / 2,
    hung + (face.y * thickness) / 2,
    z + (face.z * thickness) / 2
  );
  const runner = stone(4, fine);
  // The iron rynd across its eye.
  runner.box([0.3, 0.02, 0.055], [0, -0.014, 0], BAND);
  runner.box([0.09, 0.05, 0.09], [0, -0.02, 0], BAND);
  merge(g, runner, turn);
}

/** Oak and leather: the beam, the frame under the bedstone, the dresser's tools and the belts. */
export function addOldTimber(g: Ironwork) {
  const { fine } = g;
  // The oak beam over the shaft, chamfered, with a sag of tone at its ends.
  const { beam, columnX } = LINE_SHAFT;
  g.rolled(
    [beam.width, beam.height, beam.to - beam.from],
    [columnX, beam.y, (beam.from + beam.to) / 2],
    OAK,
    0.03
  );
  // Where a column takes it: an iron strap each side, over the top and bolted through.
  if (MENDED)
    for (const at of LINE_SHAFT.columns)
      for (const s of [1, -1]) {
        const z = at + s * 0.13;
        g.box([beam.width + 0.02, beam.height + 0.02, 0.06], [columnX, beam.y, z], BAND);
        for (const side of fine ? [1, -1] : [])
          for (const dy of [0.08, -0.08])
            g.box(
              [0.016, 0.028, 0.028],
              [columnX + side * (beam.width / 2 + 0.016), beam.y + dy, z],
              WORN
            );
      }
  // Oak frame under the bedstone: four posts, two sills, a top ring of beams.
  const { x, z, bedTop, thickness } = MILLSTONES;
  const plank = (size: Point, at: Point, colour: string, edge: number) =>
    fine ? g.rolled(size, at, colour, edge) : g.box(size, at, colour);
  const under = bedTop - thickness - 0.055;
  for (const sx of [1, -1])
    for (const sz of [1, -1])
      plank(
        [0.15, under - 0.13, 0.15],
        [x + sx * 0.44, (under - 0.13) / 2, z + sz * 0.44],
        OAK,
        0.012
      );
  for (const s of [1, -1]) {
    plank([1.2, 0.14, 0.15], [x, under - 0.07, z + s * 0.44], OAK, 0.012);
    plank([0.13, 0.12, 0.74], [x + s * 0.44, under - 0.075, z], OAK_DARK, 0.01);
    plank([1.1, 0.09, 0.07], [x, 0.16, z + s * 0.44], OAK_DARK, 0.01);
  }

  // On the bedstone: the mill bill in its turned thrift, and the proof staff red with raddle.
  const tool = new PlotGeometry();
  tool.add(
    lathe(
      [
        [0.014, 0],
        [0.02, 0.03],
        [0.015, 0.09],
        [0.019, 0.2],
        [0.016, 0.24],
        [0.036, 0.265],
        [0.038, 0.33],
        [0.03, 0.35],
        [0, 0.352],
      ],
      9
    ),
    '#9b7143'
  );
  tool.box([0.21, 0.026, 0.03], [0, 0.3, 0], '#5b5f60');
  for (const s of [1, -1])
    tool.add(
      new THREE.CylinderGeometry(0.004, 0.018, 0.06, 4)
        .rotateZ((-s * Math.PI) / 2)
        .translate(s * 0.133, 0.3, 0),
      STEEL
    );
  merge(
    g,
    tool,
    new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(Math.PI / 2, 0, 0.5))
      .setPosition(x - 0.33, bedTop + 0.036, z + 0.02)
  );
  g.rolled([0.075, 0.07, 1.02], [x + 0.36, bedTop + 0.036, z + 0.02], '#a8804e', 0.006);
  g.box([0.077, 0.006, 0.96], [x + 0.36, bedTop + 0.004, z + 0.02], '#9c3b2a');

  strap(g, WHEEL_BELT, FLYWHEEL.pulley.z, 0.14, fine ? 0.16 : 0.35);
  strap(g, MOTOR_BELT, OLD_MOTOR.z, 0.115, fine ? 0.16 : 0.35);

  // A spare belt, rolled up and hung on its peg.
  if (fine)
    for (let i = 0; i < 4; i++)
      g.add(
        new THREE.TorusGeometry(0.13 + i * 0.018, 0.0075, 4, 20)
          .scale(1, 1.08, 5.5)
          .rotateY(Math.PI / 2)
          .translate(columnX - 0.2, 1.84 - i * 0.016, LINE_SHAFT.columns[0]),
        i % 2 ? LEATHER : LEATHER_EDGE
      );
}

/** The laced joint that lets the eye follow a belt round: raw-hide stitches over a seam. */
export function buildBeltLace(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  g.box([0.006, 0.003, 0.118], [0, 0.0075, 0], '#2c180e');
  for (let i = 0; i < 5; i++)
    g.box([0.052, 0.004, 0.009], [0, 0.0088, -0.046 + i * 0.023], '#d8c39a', i % 2 ? 0.3 : -0.3);
  return g.finish({ keepIndices: true });
}
