/**
 * The engine the flywheel belonged to (art entry B25): one horizontal cylinder on
 * a tall iron bed, its rod and crosshead, and a governor with two brass balls. No
 * steam has gone into it for a lifetime, and its pipe ends in a blank plate; the
 * small motor turns the shaft, and the shaft carries the old rod with it.
 *
 * Still work goes in the old mill's own meshes. Three parts move, each drawn about
 * its own pin: the connecting rod from the crank's, the crosshead with its piston
 * rod from the crosshead's, the governor about its spindle.
 */
import * as THREE from 'three';
import { FLAGS_TOP, FLYWHEEL } from '../../../constants/oldMillLayout';
import { ENGINE, GOVERNOR, GOVERNOR_BELT } from './engineMotion';
import { Ironwork, lathe, rod, TAU, turned, type Profile } from './ironwork';
import { strap } from './oldMachineryGeometry';

const GREEN = '#2b5a45',
  GREEN_LIGHT = '#3a7058',
  DEEP = '#1b3a2c',
  LAKE = '#6c291f',
  LINING = '#d9b777',
  STEEL = '#a3a9a8',
  WORN = '#69706f',
  BRASS = '#c08a45',
  STAVES = ['#7d4526', '#8a4e2c', '#733e22', '#834928'] as const;

const X = (u: number) => FLYWHEEL.x + u;
const { z: Z, bed, cylinder, guides, gland } = ENGINE;
const AXIS = FLYWHEEL.y;

/** Turned about the cylinder's line, `points` as radius and u, u rising. */
const along = (points: Profile, sides: number) => lathe(points, sides).rotateZ(-Math.PI / 2);

/** One side of the bed: a cast plate with three arches, thick at its foot and lip. */
function bedSide(g: Ironwork, z: number) {
  const { from, to, top } = bed;
  const plan = new THREE.Shape();
  plan.moveTo(from, FLAGS_TOP + 0.03);
  plan.lineTo(to, FLAGS_TOP + 0.03);
  plan.lineTo(to, top - 0.04);
  plan.lineTo(from, top - 0.04);
  plan.closePath();
  const bays = 3,
    pillar = 0.13;
  const wide = (to - from - pillar * (bays + 1)) / bays;
  for (let i = 0; i < bays; i++) {
    const a = from + pillar + i * (wide + pillar);
    const spring = 1.0;
    const arch = new THREE.Path();
    arch.moveTo(a, 0.24);
    arch.lineTo(a, spring);
    arch.absarc(a + wide / 2, spring, wide / 2, Math.PI, 0, true);
    arch.lineTo(a + wide, 0.24);
    arch.closePath();
    plan.holes.push(arch);
  }
  g.add(
    new THREE.ExtrudeGeometry(plan, {
      depth: 0.045,
      bevelEnabled: g.fine,
      bevelSize: 0.012,
      bevelThickness: 0.012,
      bevelSegments: 1,
      curveSegments: g.fine ? 5 : 2,
    }).translate(FLYWHEEL.x, 0, z - 0.0225),
    GREEN
  );
}

/** The engine's still iron and brass. */
export function addOldEngine(g: Ironwork) {
  const { fine } = g;
  const { from, to, half, top } = bed;
  const mid = (from + to) / 2,
    long = to - from;
  const slab = (
    size: [number, number, number],
    at: [number, number, number],
    colour: string,
    edge = 0.012
  ) => (fine ? g.rolled(size, at, colour, edge) : g.box(size, at, colour));
  // Bed: foot, two arcaded sides, closed ends, and the planed plate on top.
  slab([long + 0.1, 0.07, half * 2 + 0.12], [X(mid), FLAGS_TOP + 0.035, Z], DEEP);
  for (const s of [-1, 1]) {
    bedSide(g, Z + s * (half - 0.035));
    slab(
      [0.05, top - 0.12, half * 2 - 0.09],
      [X(mid + s * (long / 2 - 0.03)), top / 2 + 0.02, Z],
      GREEN
    );
  }
  slab([long + 0.06, 0.07, half * 2 + 0.05], [X(mid), top - 0.02, Z], GREEN_LIGHT);
  if (fine) {
    for (const s of [-1, 1])
      g.box([long - 0.02, 0.012, 0.004], [X(mid), top - 0.018, Z + s * (half + 0.0265)], LINING);
    for (const du of [-1, 1])
      for (const s of [-1, 1])
        g.nut([X(mid + du * (long / 2 + 0.02)), FLAGS_TOP + 0.08, Z + s * 0.27], 0.022, 'y', WORN);
  }

  // Four slide bars between two forked brackets, two and two so that the rod swings between.
  const gap = ENGINE.crosshead.height / 2 + 0.022;
  for (const s of [-1, 1])
    for (const w of [-1, 1])
      g.box(
        [guides.to - guides.from + 0.06, 0.036, 0.038],
        [X((guides.from + guides.to) / 2), AXIS + s * gap, Z + w * 0.066],
        STEEL
      );
  for (const u of [guides.from - 0.015, guides.to + 0.015]) {
    for (const s of [-1, 1])
      slab(
        [0.05, AXIS + gap + 0.08 - top, 0.03],
        [X(u), (AXIS + gap + 0.08 + top) / 2, Z + s * 0.101],
        GREEN
      );
    g.box([0.05, 0.03, 0.232], [X(u), AXIS + gap + 0.075, Z], GREEN);
    g.box([0.11, 0.035, 0.28], [X(u), top + 0.03, Z], DEEP);
  }

  // Cylinder: covers, saddle, gland, and everything bolted to it.
  const { from: a, to: b, radius } = cylinder;
  const sides = fine ? 20 : 9;
  const cover = radius + 0.035;
  g.add(
    along(
      [
        [0, gland - 0.05],
        [0.036, gland - 0.05],
        [0.036, gland - 0.05],
        [0.036, gland - 0.012],
        [0.062, gland - 0.012],
        [0.062, gland - 0.012],
        [0.062, gland + 0.01],
        [0.045, gland + 0.02],
      ],
      fine ? 14 : 6
    ).translate(FLYWHEEL.x, AXIS, Z),
    BRASS
  );
  g.add(
    along(
      [
        [0.045, gland + 0.01],
        [0.055, a - 0.07],
        [0.09, a - 0.045],
        [cover - 0.02, a - 0.035],
        [cover, a - 0.028],
        [cover, a - 0.028],
        [cover, a + 0.014],
        [cover, a + 0.014],
        [radius, a + 0.014],
      ],
      sides
    ).translate(FLYWHEEL.x, AXIS, Z),
    GREEN
  );
  g.add(
    along(
      [
        [radius, b - 0.014],
        [cover, b - 0.014],
        [cover, b - 0.014],
        [cover, b + 0.026],
        [cover - 0.012, b + 0.034],
        [radius * 0.72, b + 0.04],
        [radius * 0.6, b + 0.062],
        [0, b + 0.075],
      ],
      sides
    ).translate(FLYWHEEL.x, AXIS, Z),
    GREEN
  );
  // Three brass bands over the lagging.
  for (const u of fine ? [a + 0.07, (a + b) / 2, b - 0.07] : [])
    g.add(
      along(
        [
          [radius + 0.001, u - 0.014],
          [radius + 0.007, u - 0.012],
          [radius + 0.007, u + 0.012],
          [radius + 0.001, u + 0.014],
        ],
        sides
      ).translate(FLYWHEEL.x, AXIS, Z),
      BRASS
    );
  for (let i = 0; fine && i < 8; i++) {
    const t = ((i + 0.5) / 8) * TAU;
    for (const [u, way] of [
      [b + 0.036, 1],
      [a - 0.036, -1],
    ]) {
      const n = new THREE.CylinderGeometry(0.014, 0.014, 0.018, 6).rotateZ(Math.PI / 2);
      g.add(
        n.translate(
          X(u + way * 0.004),
          AXIS + Math.sin(t) * (cover - 0.026),
          Z + Math.cos(t) * (cover - 0.026)
        ),
        STEEL
      );
    }
  }
  const saddle = AXIS - radius * 0.86;
  slab([b - a - 0.08, saddle - top + 0.02, 0.26], [X((a + b) / 2), (saddle + top) / 2, Z], DEEP);

  // Steam chest on the side a visitor sees, its cover bolted all round.
  const chest = { u: (a + b) / 2, z: Z + radius + 0.06 };
  slab([0.36, 0.23, 0.15], [X(chest.u), AXIS, chest.z], GREEN, 0.014);
  slab([0.4, 0.27, 0.026], [X(chest.u), AXIS, chest.z + 0.085], GREEN_LIGHT, 0.008);
  for (let i = 0; fine && i < 10; i++) {
    const row = i < 8;
    g.nut(
      [
        X(chest.u + (row ? ((i % 4) - 1.5) * 0.112 : (i === 8 ? -1 : 1) * 0.178)),
        AXIS + (row ? (i < 4 ? -1 : 1) * 0.112 : 0),
        chest.z + 0.104,
      ],
      0.013,
      'z',
      STEEL
    );
  }
  // Its steam pipe: up, through a stop valve with a red wheel, to a blank plate.
  const pipe = (r: number, y0: number, y1: number, colour: string, n = 10) =>
    g.lathe(
      [
        [0, y0],
        [r, y0],
        [r, y0],
        [r, y1],
        [r, y1],
        [0, y1],
      ],
      n,
      [X(chest.u), 0, chest.z],
      colour
    );
  pipe(0.04, AXIS + 0.1, 2.86, GREEN, 10);
  pipe(0.074, AXIS + 0.112, AXIS + 0.135, DEEP, 12);
  pipe(0.074, 2.34, 2.365, DEEP, 12);
  g.lathe(
    [
      [0.045, 2.36],
      [0.082, 2.41],
      [0.088, 2.45],
      [0.082, 2.49],
      [0.045, 2.54],
    ],
    12,
    [X(chest.u), 0, chest.z],
    GREEN_LIGHT
  );
  pipe(0.074, 2.535, 2.56, DEEP, 12);
  pipe(0.08, 2.84, 2.862, DEEP, 12);
  pipe(0.08, 2.866, 2.89, WORN, 12);
  // The valve's stem comes out to the south, where a hand would take it.
  g.add(rod(0.036, chest.z + 0.07, chest.z + 0.135, 8).translate(X(chest.u), 2.45, 0), BRASS);
  g.add(rod(0.011, chest.z + 0.13, chest.z + 0.215, 6).translate(X(chest.u), 2.45, 0), STEEL);
  g.add(
    new THREE.TorusGeometry(0.098, 0.012, fine ? 5 : 3, fine ? 16 : 8).translate(
      X(chest.u),
      2.45,
      chest.z + 0.2
    ),
    LAKE
  );
  for (let i = 0; i < 3; i++)
    g.add(
      new THREE.BoxGeometry(0.19, 0.012, 0.009)
        .rotateZ((i / 3) * Math.PI)
        .translate(X(chest.u), 2.45, chest.z + 0.2),
      LAKE
    );
  // Lubricator on the cylinder's crown, and a drain cock under each end.
  if (fine) {
    g.lathe(
      [
        [0.014, 0],
        [0.014, 0.05],
        [0.034, 0.065],
        [0.038, 0.12],
        [0.03, 0.135],
        [0.012, 0.15],
        [0, 0.152],
      ],
      10,
      [X((a + b) / 2 - 0.1), AXIS + radius - 0.005, Z - 0.02],
      BRASS
    );
    for (const u of [a + 0.03, b - 0.03])
      g.bar(
        [X(u), AXIS - radius - 0.02, Z + 0.05],
        [X(u), AXIS - radius - 0.075, Z + 0.075],
        0.009,
        BRASS,
        6
      );
  }

  // Governor: a bracket off the bed, a turned pillar, and the band that drives it.
  const { x: gx, z: gz, pulley, drive } = GOVERNOR;
  const ledge = pulley.y - 0.13;
  const back = Z - half;
  g.box([0.16, 0.05, back - gz + 0.12], [gx, ledge - 0.025, (back + gz) / 2 - 0.04], GREEN);
  g.beam([gx, ledge - 0.04, gz + 0.02], [gx, ledge - 0.33, back + 0.01], 0.05, GREEN);
  g.lathe(
    [
      [0.075, 0],
      [0.075, 0.03],
      [0.05, 0.05],
      [0.06, 0.13],
      [0.05, 0.21],
      [0.032, 0.25],
      [0.026, 0.4],
      [0.028, 0.6],
      [0.042, 0.63],
      [0.042, 0.66],
      [0.012, 0.68],
    ],
    12,
    [gx, ledge, gz],
    GREEN_LIGHT
  );
  g.add(
    rod(pulley.radius, gz - 0.075 - 0.028, gz - 0.075 + 0.028, fine ? 16 : 8).translate(
      gx,
      pulley.y,
      0
    ),
    WORN
  );
  g.add(rod(0.016, gz - 0.07, gz, 6).translate(gx, pulley.y, 0), STEEL);
  // The little pulley it comes from sits on the shaft beside the wheel's boss.
  g.add(
    rod(drive.radius, gz - 0.075 - 0.032, gz - 0.075 + 0.032, fine ? 20 : 10).translate(
      FLYWHEEL.x,
      FLYWHEEL.y,
      0
    ),
    WORN
  );
  strap(g, GOVERNOR_BELT, gz - 0.075, 0.04, fine ? 0.55 : 1.2);
}

/** The cylinder's mahogany lagging, stave by stave. */
export function addEngineLagging(g: Ironwork) {
  const { from, to, radius } = cylinder;
  const staves = g.fine ? 22 : 10;
  for (let i = 0; i < staves; i++) {
    const t0 = (i / staves) * TAU,
      t1 = ((i + (g.fine ? 0.94 : 1)) / staves) * TAU;
    const at = (t: number, u: number) => [
      X(u),
      AXIS + Math.sin(t) * radius,
      Z + Math.cos(t) * radius,
    ];
    const p = [at(t0, from), at(t0, to), at(t1, to), at(t1, from)];
    const face = new THREE.BufferGeometry();
    face.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3));
    const normal = [t0, t0, t1, t1].flatMap((t) => [0, Math.sin(t), Math.cos(t)]);
    face.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    face.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(8), 2));
    face.setIndex([0, 1, 2, 0, 2, 3]);
    g.add(face, STAVES[(i * 3) % 4]);
  }
  // Dark between the staves, and no daylight through them.
  g.add(
    along(
      [
        [radius - 0.006, from],
        [radius - 0.006, to],
      ],
      g.fine ? 22 : 10
    ).translate(FLYWHEEL.x, AXIS, Z),
    '#20130c'
  );
}

/** The connecting rod, from the crank pin at the origin to the crosshead's pin along +x. */
export function buildConnectingRod(fine = true): THREE.BufferGeometry {
  const g = new Ironwork(fine);
  const long = ENGINE.rod;
  // Bellied in the middle, as they were turned; the ends are straps round brasses.
  g.add(
    along(
      [
        [0.026, 0.07],
        [0.032, 0.25],
        [0.038, long / 2],
        [0.032, long - 0.24],
        [0.024, long - 0.06],
      ],
      fine ? 12 : 5
    ),
    STEEL
  );
  const { from, to } = ENGINE.pin;
  const deep = to - from - 0.03;
  g.rolled([0.2, 0.15, deep], [0.005, 0, 0], STEEL, 0.02);
  if (!fine) return g.finish({ keepIndices: true });
  for (const s of [1, -1])
    g.add(
      new THREE.RingGeometry(0.046, 0.066, 20, 1)
        .rotateY(s > 0 ? 0 : Math.PI)
        .translate(0, 0, s * (deep / 2 + 0.0015)),
      BRASS
    );
  // Key and cotter through the big end, and its oil cup.
  g.box([0.026, 0.21, 0.022], [0.082, 0, 0], WORN);
  g.add(
    lathe(
      [
        [0.008, 0],
        [0.008, 0.02],
        [0.022, 0.03],
        [0.024, 0.065],
        [0, 0.075],
      ],
      8
    ).translate(0, 0.075, 0),
    BRASS
  );
  g.rolled([0.12, 0.09, 0.05], [long, 0, 0], STEEL, 0.015);
  return g.finish({ keepIndices: true });
}

/** The crosshead about its own pin, with the piston rod that runs into the cylinder. */
export function buildCrosshead(): THREE.BufferGeometry {
  const g = new Ironwork(true);
  const { half, height } = ENGINE.crosshead;
  for (const s of [-1, 1]) {
    // Two cheeks for the rod to swing between, and a shoe on each bar.
    g.rolled([half * 1.5, height - 0.05, 0.022], [0, 0, s * 0.043], STEEL, 0.006);
    g.box([half * 2, 0.024, 0.168], [0, s * (height / 2 - 0.012), 0], BRASS);
  }
  g.add(rod(0.026, -0.068, 0.068, 12), WORN);
  g.rolled([0.04, 0.08, 0.1], [half * 0.86, 0, 0], STEEL, 0.008);
  g.add(
    along(
      [
        [0.021, half],
        [0.021, 0.94],
      ],
      10
    ),
    '#c3c8c6'
  );
  return g.finish({ keepIndices: true });
}

/** The governor's head about its spindle: two balls on hinged arms, links and a sleeve. */
export function buildGovernor(): THREE.BufferGeometry {
  const g = new Ironwork(true);
  const drop = 0.24,
    reach = 0.165;
  g.lathe(
    [
      [0.011, -0.36],
      [0.011, 0],
      [0.026, 0.01],
      [0.026, 0.04],
      [0.012, 0.055],
      [0.02, 0.075],
      [0, 0.1],
    ],
    10,
    [0, 0, 0],
    BRASS
  );
  g.add(
    turned(
      [
        [0.03, -0.022],
        [0.034, -0.018],
        [0.034, 0.018],
        [0.03, 0.022],
      ],
      12
    )
      .rotateX(Math.PI / 2)
      .translate(0, -0.27, 0),
    BRASS
  );
  for (const s of [-1, 1]) {
    g.bar([s * 0.02, 0.02, 0], [s * reach, -drop, 0], 0.008, STEEL, 6);
    g.bar([s * reach * 0.55, -drop * 0.54, 0], [s * 0.03, -0.265, 0], 0.006, STEEL, 5);
    g.add(new THREE.IcosahedronGeometry(0.056, 1).translate(s * reach, -drop, 0), BRASS);
  }
  return g.finish({ keepIndices: true });
}
