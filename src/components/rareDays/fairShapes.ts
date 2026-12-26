/**
 * THE FAIR'S ROUNDABOUT AND STALL (art E18): a small set of gallopers with ten horses
 * outside and five within, and a round hoopla stall. Metres; the parts that stand still
 * are in the village's frame, those that turn in the roundabout's own.
 */
import * as THREE from 'three';
import { FAIR_HOOPLA, FAIR_POLES, FAIR_RIDE } from '../../constants/rareDayGround';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { ball, bunting, chance, hoop, loft, rod, tilt, turned, type P3, type Ring } from './craft';

/** Brass, copper and gilt: a metal, so that they shine. */
export const RARE_BRASS = new THREE.MeshStandardMaterial({
  name: 'rare-day-brass',
  vertexColors: true,
  roughness: 0.3,
  metalness: 0.78,
});
export const BRASS = '#e2b04a';
const GILT = '#e3b13f';
const RED = '#a3262c';
const CREAM = '#f3e8cc';
const GREEN = '#1f5a4a';
const BLUE = '#28557e';

/** Height of the deck, of the middle of a horse at rest, and of the canopy's edge. */
export const RIDE = { deck: 0.44, horse: 1.3, rim: 3.18, rise: 0.17 } as const;
export interface Mount {
  readonly radius: number;
  readonly angle: number;
  /** Where in its rise and fall it is, 0 to 1. */
  readonly phase: number;
}
export const MOUNTS: readonly Mount[] = [
  ...Array.from({ length: 10 }, (_, i) => ({
    radius: 2.45,
    angle: (i / 10) * Math.PI * 2,
    phase: (i % 5) / 5 + (i % 2) * 0.5,
  })),
  ...Array.from({ length: 5 }, (_, i) => ({
    radius: 1.42,
    angle: ((i + 0.25) / 5) * Math.PI * 2,
    phase: (i * 0.4 + 0.3) % 1,
  })),
];

// ---- A horse -------------------------------------------------------------------------
/** A carved horse at the gallop, looking along +z, the pole through the origin. */
export function gallopingHorse(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  const coat = '#f4ead6';
  const body: Ring[] = [
    [0.05, -0.5, 0, 0.02, 0.02],
    [0.05, -0.47, 0, 0.105, 0.12],
    [0.035, -0.35, 0, 0.165, 0.185],
    [0, -0.14, 0, 0.158, 0.168],
    [0, 0.08, 0, 0.16, 0.178],
    [0.05, 0.25, 0, 0.15, 0.195],
    [0.17, 0.36, 0, 0.105, 0.165],
    [0.32, 0.43, 0, 0.075, 0.125],
    [0.46, 0.475, 0, 0.06, 0.092],
    [0.53, 0.5, 0, 0.045, 0.05],
  ];
  loft(b, body, coat, 12);
  const head: Ring[] = [
    [0.575, 0.44, 0, 0.015, 0.015],
    [0.56, 0.465, 0, 0.058, 0.07],
    [0.5, 0.54, 0, 0.062, 0.082],
    [0.42, 0.63, 0, 0.046, 0.056],
    [0.355, 0.705, 0, 0.042, 0.044],
    [0.33, 0.735, 0, 0.012, 0.016],
  ];
  loft(b, head, coat, 10);
  for (const side of [-1, 1]) {
    // Hooves off the ground: the near legs a little before the far ones.
    const on = side > 0 ? 0.05 : -0.03;
    const fore: Ring[] = [
      [0.02, 0.24, side * 0.085, 0.06, 0.1],
      [-0.09, 0.36 + on, side * 0.1, 0.048, 0.062],
      [-0.12, 0.5 + on, side * 0.1, 0.034, 0.038],
      [-0.23, 0.5 + on * 1.6, side * 0.098, 0.024, 0.026],
      [-0.33, 0.44 + on * 1.8, side * 0.096, 0.026, 0.028],
    ];
    loft(b, fore, coat, 7, 2);
    turnedHoof(b, side * 0.096, -0.345, 0.425 + on * 1.8, 0.5);
    const hind: Ring[] = [
      [0.02, -0.34, side * 0.075, 0.085, 0.14],
      [-0.13, -0.38 - on, side * 0.095, 0.06, 0.09],
      [-0.25, -0.5 - on, side * 0.1, 0.034, 0.042],
      [-0.34, -0.62 - on * 1.6, side * 0.1, 0.025, 0.027],
      [-0.41, -0.71 - on * 1.8, side * 0.1, 0.027, 0.029],
    ];
    loft(b, hind, coat, 7, 2);
    turnedHoof(b, side * 0.1, -0.425, -0.73 - on * 1.8, -0.7);
    ball(b, [side * 0.052, 0.525, 0.545], [0.012, 0.017, 0.017], '#1b1512', 7);
    ball(b, [side * 0.036, 0.345, 0.715], [0.008, 0.01, 0.01], '#7a3b34', 5);
    rod(b, [side * 0.035, 0.6, 0.455], [side * 0.048, 0.69, 0.45], 0.022, coat, 6, 0.003);
    // Reins from the bit up over the neck, and the strap round the chest.
    rod(b, [side * 0.046, 0.385, 0.67], [side * 0.085, 0.31, 0.3], 0.006, RED, 4);
    rod(b, [side * 0.085, 0.31, 0.3], [side * 0.07, 0.24, 0.12], 0.006, RED, 4);
    // Rosettes on the shoulder and the rump.
    ball(b, [side * 0.158, 0.07, 0.24], [0.014, 0.042, 0.042], GILT, 8);
    ball(b, [side * 0.168, 0.07, 0.24], [0.012, 0.018, 0.018], RED, 6);
    ball(b, [side * 0.163, 0.07, -0.34], [0.012, 0.034, 0.034], GILT, 8);
  }
  // Mane and tail, carved in locks and gilt.
  for (let i = 0; i < 7; i++) {
    const u = i / 6;
    const [y, z] = [0.62 - 0.4 * u, 0.42 - 0.23 * u - 0.05 * Math.sin(u * 3)];
    ball(b, [0.018, y - 0.035, z - 0.012], [0.034, 0.075, 0.042], i % 2 ? GILT : '#cf9a30', 6);
  }
  ball(b, [0, 0.62, 0.5], [0.028, 0.026, 0.06], GILT, 6);
  const tail: Ring[] = [
    [0.1, -0.47, 0, 0.022, 0.026],
    [0.15, -0.56, 0, 0.036, 0.042],
    [0.07, -0.67, 0, 0.046, 0.055],
    [-0.09, -0.71, 0, 0.042, 0.045],
    [-0.23, -0.76, 0, 0.008, 0.012],
  ];
  loft(b, tail, GILT, 7, 2);
  // The saddle: a red cloth with a gilt edge, a leather seat with its two ends turned up.
  // It lies on the back it is drawn over, so it rises with the rump.
  const cloth = (from: number, to: number, more: number): Ring[] => [
    [0.036, from, 0, 0.161 + more, 0.18 + more],
    [0.006, -0.15, 0, 0.158 + more, 0.17 + more],
    [0.006, to, 0, 0.161 + more, 0.178 + more],
  ];
  loft(b, cloth(-0.372, 0.075, 0.007), GILT, 14, 3);
  loft(b, cloth(-0.35, 0.05, 0.013), RED, 14, 3);
  const seat: Ring[] = [
    [0.26, -0.375, 0, 0.06, 0.012],
    [0.205, -0.325, 0, 0.115, 0.03],
    [0.18, -0.19, 0, 0.13, 0.03],
    [0.2, -0.06, 0, 0.1, 0.028],
    [0.25, -0.028, 0, 0.035, 0.012],
  ];
  loft(b, seat, '#7a3a1e', 10);
  loft(
    b,
    [
      [0.085, 0.283, 0, 0.143, 0.198],
      [0.113, 0.309, 0, 0.136, 0.194],
    ],
    BLUE,
    12,
    1
  );
  loft(
    b,
    [
      [0.475, 0.575, 0, 0.063, 0.079],
      [0.46, 0.59, 0, 0.062, 0.077],
    ],
    RED,
    10,
    1
  );
  loft(
    b,
    [
      [0.39, 0.665, 0, 0.049, 0.054],
      [0.377, 0.68, 0, 0.049, 0.053],
    ],
    RED,
    10,
    1
  );
  return b.finish({ keepIndices: true });
}
function turnedHoof(b: PlotGeometry, x: number, y: number, z: number, lean: number) {
  const g = new THREE.CylinderGeometry(0.028, 0.038, 0.05, 8);
  b.add(g.rotateX(lean).translate(x, y - 0.015, z), '#3a2a22');
}

// ---- What turns ----------------------------------------------------------------------
/** The deck and the twisted poles, in the roundabout's frame. */
export function rideThatTurns(): { deck: THREE.BufferGeometry; poles: THREE.BufferGeometry } {
  const b = new PlotGeometry();
  const { deck, rim } = RIDE;
  const planks = 40;
  for (let i = 0; i < planks; i++) {
    const g = new THREE.RingGeometry(
      0.72,
      2.98,
      1,
      1,
      (i / planks) * Math.PI * 2,
      (Math.PI * 2) / planks
    );
    b.add(g.rotateX(-Math.PI / 2).translate(0, deck, 0), i % 2 ? '#a8794a' : '#97693d');
  }
  const edge = new THREE.CylinderGeometry(2.98, 2.98, 0.13, 40, 1, true);
  b.add(edge.translate(0, deck - 0.065, 0), RED);
  hoop(b, [0, deck, 0], 2.98, 0.018, GILT, 60, 5);
  const metal = new PlotGeometry();
  for (const { radius, angle } of MOUNTS) {
    const at: P3 = [Math.cos(angle) * radius, 0, Math.sin(angle) * radius];
    // Barley-sugar brass: a bar whose section turns as it goes up.
    metal.add(twist(0.021, rim + 0.06 - deck, 26).translate(at[0], deck, at[2]), BRASS);
    turned(
      metal,
      [
        [0.055, 0],
        [0.05, 0.02],
        [0.03, 0.035],
      ],
      [at[0], deck, at[2]],
      BRASS,
      10
    );
  }
  return { deck: b.finish({ keepIndices: true }), poles: metal.finish({ keepIndices: true }) };
}
export function twist(radius: number, tall: number, turns: number): THREE.BufferGeometry {
  const rows = Math.round(turns * 2.5);
  const g = new THREE.CylinderGeometry(radius, radius, tall, 5, rows, true);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const a = (p.getY(i) / tall) * turns;
    const [x, z] = [p.getX(i), p.getZ(i)];
    const r = 1 + 0.22 * Math.sin(3 * Math.atan2(z, x));
    p.setXYZ(
      i,
      r * (x * Math.cos(a) - z * Math.sin(a)),
      p.getY(i),
      r * (x * Math.sin(a) + z * Math.cos(a))
    );
  }
  g.computeVertexNormals();
  return g.translate(0, tall / 2, 0);
}

// ---- What stands still ---------------------------------------------------------------
/** The top, the painted boards round it, the middle and the steps. */
export function rideThatStands(b: PlotGeometry, brass: PlotGeometry) {
  const { x, z } = FAIR_RIDE;
  const { rim, deck } = RIDE;
  const round = 3.12;
  tilt(b, [x, rim + 0.42, z], round + 0.08, 1.35, 20, [RED, CREAM], '#8d3b36', 0.05);
  // Sixteen painted boards, each in a gilt frame with a mirror in the middle.
  const boards = 20;
  const wide = 2 * round * Math.tan(Math.PI / boards);
  for (let i = 0; i < boards; i++) {
    const a = ((i + 0.5) / boards) * Math.PI * 2;
    const yaw = Math.PI / 2 - a;
    const put = (g: THREE.BufferGeometry, out: number, y: number, dye: string, to = b) =>
      to.add(
        g
          .rotateY(yaw)
          .translate(x + Math.cos(a) * (round + out), y, z + Math.sin(a) * (round + out)),
        dye
      );
    const dye = [RED, GREEN, BLUE][i % 3 === 2 && i === boards - 1 ? 1 : i % 3];
    put(new THREE.BoxGeometry(wide, 0.44, 0.035), 0, rim + 0.2, dye);
    put(new THREE.BoxGeometry(wide, 0.045, 0.06), 0.01, rim + 0.42, GILT);
    put(new THREE.BoxGeometry(wide, 0.03, 0.055), 0.01, rim + 0.0, GILT);
    put(
      new THREE.CylinderGeometry(0.135, 0.135, 0.02, 18).rotateX(Math.PI / 2),
      0.022,
      rim + 0.215,
      GILT
    );
    put(
      new THREE.CylinderGeometry(0.105, 0.105, 0.02, 18).rotateX(Math.PI / 2),
      0.032,
      rim + 0.215,
      '#dfe9ee',
      brass
    );
    for (const s of [-1, 1]) {
      const curl = new THREE.TorusGeometry(0.07, 0.013, 4, 12, 4.4).rotateZ(s > 0 ? 2.2 : -0.3);
      put(curl.translate(s * 0.27, 0, 0), 0.024, rim + 0.215, GILT);
      const leaf = new THREE.SphereGeometry(1, 6, 4).scale(0.05, 0.022, 0.01);
      put(leaf.rotateZ(s * 0.7).translate(s * 0.4, 0, 0), 0.022, rim + 0.215, CREAM);
    }
    // The drops below: a scallop to each board, gilt on red.
    const drop = new THREE.CircleGeometry(wide / 2 - 0.02, 10, Math.PI, Math.PI).scale(1, 0.42, 1);
    put(drop.clone(), 0.012, rim - 0.01, i % 2 ? CREAM : RED);
    put(drop.rotateY(Math.PI), -0.012, rim - 0.01, '#8d3b36');
    // A bracket for the bulb at each corner.
    const c = (i / boards) * Math.PI * 2;
    const [cx, cz] = [Math.cos(c), Math.sin(c)];
    const r = round * 1.013;
    rod(
      b,
      [x + cx * r, rim + 0.4, z + cz * r],
      [x + cx * (r + 0.075), rim + 0.45, z + cz * (r + 0.075)],
      0.014,
      GILT,
      5
    );
  }
  // Under the top: the arms that carry the poles.
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.16;
    b.beam(
      [x + Math.cos(a) * 0.5, rim + 0.5, z + Math.sin(a) * 0.5],
      [x + Math.cos(a) * round, rim + 0.4, z + Math.sin(a) * round],
      0.07,
      '#74352f'
    );
  }
  // The middle: eight tall panels with looking-glasses, a gilt cornice, and the drum above it.
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    const yaw = Math.PI / 2 - a;
    const at = (out: number, y: number): P3 => [x + Math.cos(a) * out, y, z + Math.sin(a) * out];
    b.box(
      [0.5, rim - deck + 0.3, 0.04],
      at(0.58, (rim + deck) / 2 + 0.1),
      i % 2 ? RED : GREEN,
      yaw
    );
    b.box([0.4, 1.75, 0.02], at(0.605, deck + 1.35), GILT, yaw);
    brass.box([0.34, 1.67, 0.02], at(0.612, deck + 1.35), '#cfdde4', yaw);
    b.box([0.54, 0.09, 0.09], at(0.61, rim - 0.12), GILT, yaw);
    b.box([0.52, 0.12, 0.07], at(0.605, deck + 0.24), CREAM, yaw);
  }
  // Two rings of steps, under the turning deck.
  for (const [r, h, dye] of [
    [3.1, 0.17, '#7d5836'],
    [3.02, 0.29, '#8d6540'],
  ] as const) {
    const step = new THREE.CylinderGeometry(r, r, h, 40);
    b.add(step.translate(x, h / 2, z), dye);
  }
  turned(
    brass,
    [
      [0.16, 0],
      [0.19, 0.06],
      [0.1, 0.16],
      [0.13, 0.26],
      [0.05, 0.4],
      [0.02, 0.62],
    ],
    [x, rim + 1.72, z],
    GILT,
    12
  );
  rod(b, [x, rim + 2.2, z], [x, rim + 3.0, z], 0.016, CREAM, 5);
  // The flag on top flies from the west, as the valley's weather does.
  const flag = new THREE.PlaneGeometry(0.62, 0.3, 8, 1);
  const p = flag.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const u = (p.getX(i) + 0.31) / 0.62;
    p.setXYZ(i, p.getX(i), p.getY(i) * (1 - 0.55 * u) - 0.05 * u, 0.06 * u * Math.sin(u * 7));
  }
  flag.computeVertexNormals();
  const back = flag.clone();
  const turn = back.index;
  if (turn)
    for (let i = 0; i < turn.count; i += 3) {
      const keep = turn.getX(i);
      turn.setX(i, turn.getX(i + 1));
      turn.setX(i + 1, keep);
    }
  back.computeVertexNormals();
  for (const g of [flag, back]) b.add(g.translate(x + 0.33, rim + 2.82, z), RED);
}
/** The bulbs round the roundabout's boards, and those on its cornice that light the horses. */
export const RIDE_BULBS: readonly P3[] = [
  ...Array.from({ length: 20 }, (_, i) => ({ a: i / 20, r: 3.12 * 1.013 + 0.09, y: 0.49 })),
  ...Array.from({ length: 8 }, (_, i) => ({ a: (i + 0.5) / 8, r: 0.7, y: -0.12 })),
].map(({ a, r, y }): P3 => {
  const turn = a * Math.PI * 2;
  return [FAIR_RIDE.x + Math.cos(turn) * r, RIDE.rim + y, FAIR_RIDE.z + Math.sin(turn) * r];
});
export const HOOPLA_BULB: P3 = [FAIR_HOOPLA.x + 0.12, 2.42, FAIR_HOOPLA.z + 0.1];

/** Prizes on a stepped stand in the middle of a round counter, under a striped top. */
export function hoopla(b: PlotGeometry, brass: PlotGeometry) {
  const { x, z, radius } = FAIR_HOOPLA;
  const staves = 28;
  for (let i = 0; i < staves; i++) {
    const g = new THREE.CylinderGeometry(
      radius - 0.03,
      radius - 0.06,
      0.8,
      2,
      1,
      true,
      (i / staves) * Math.PI * 2,
      (Math.PI * 2) / staves
    );
    b.add(g.translate(x, 0.4, z), Math.floor(i / 2) % 2 ? CREAM : GREEN);
  }
  const top = new THREE.RingGeometry(radius - 0.3, radius + 0.04, 32).rotateX(-Math.PI / 2);
  b.add(top.translate(x, 0.83, z), '#8d6540');
  hoop(b, [x, 0.82, z], radius + 0.03, 0.022, RED, 32, 5);
  const back = new THREE.CylinderGeometry(radius - 0.3, radius - 0.3, 0.8, 24, 1, true).scale(
    -1,
    1,
    1
  );
  b.add(back.translate(x, 0.42, z), '#6f4c2c');
  tilt(b, [x, 2.38, z], radius + 0.32, 0.75, 14, [GREEN, CREAM], '#2d4f45', 0.24);
  rod(b, [x, 0, z], [x, 3.28, z], 0.045, CREAM, 8);
  ball(b, [x, 3.32, z], [0.07, 0.07, 0.07], GILT, 9);
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * Math.PI * 2;
    const [px, pz] = [x + Math.cos(a) * radius, z + Math.sin(a) * radius];
    rod(b, [px, 0.8, pz], [px, 2.42, pz], 0.022, CREAM, 6);
    // Rings in threes on the counter.
    for (let k = 0; k < 3; k++)
      hoop(
        b,
        [x + Math.cos(a + 0.4) * 1.0, 0.845 + 0.014 * k, z + Math.sin(a + 0.4) * 1.0],
        0.085,
        0.008,
        k % 2 ? RED : '#d9b45f',
        14,
        4
      );
  }
  // The stand, with what may be won: jars, tins, china dogs, a coconut or two.
  const dyes = ['#c8443a', '#2f6a9a', '#e0a63a', '#3f7f6a', '#8c5a86', '#f0e6cf'];
  [
    [0.5, 0.7, 9],
    [0.36, 1.0, 7],
    [0.2, 1.3, 4],
  ].forEach(([r, h, many], tier) => {
    b.add(
      new THREE.CylinderGeometry(r, r, 0.3, 18).translate(x, h - 0.15, z),
      tier % 2 ? CREAM : RED
    );
    hoop(b, [x, h, z], r, 0.012, GILT, 18, 4);
    for (let i = 0; i < many; i++) {
      const a = ((i + tier * 0.4) / many) * Math.PI * 2;
      const at: P3 = [x + Math.cos(a) * (r - 0.075), h, z + Math.sin(a) * (r - 0.075)];
      const dye = dyes[(i * 2 + tier) % dyes.length];
      switch (Math.floor(chance(i, tier + 5) * 4)) {
        case 0:
          turned(
            b,
            [
              [0.045, 0],
              [0.05, 0.11],
              [0.03, 0.13],
              [0.034, 0.16],
              [0.001, 0.17],
            ],
            at,
            dye,
            9
          );
          break;
        case 1:
          ball(b, [at[0], h + 0.055, at[2]], [0.055, 0.055, 0.055], '#6b4a2c', 9);
          break;
        case 2:
          // A bear, sitting.
          ball(b, [at[0], h + 0.06, at[2]], [0.055, 0.065, 0.05], '#b98246', 8);
          ball(b, [at[0], h + 0.15, at[2]], [0.043, 0.04, 0.04], '#c08a4e', 8);
          for (const s of [-1, 1])
            ball(
              b,
              [at[0] - Math.sin(a) * 0.035 * s, h + 0.187, at[2] + Math.cos(a) * 0.035 * s],
              [0.016, 0.016, 0.016],
              '#a87038',
              5
            );
          break;
        default:
          b.box([0.09, 0.13, 0.05], [at[0], h + 0.065, at[2]], dye, Math.PI / 2 - a);
          b.box([0.05, 0.05, 0.054], [at[0], h + 0.075, at[2]], CREAM, Math.PI / 2 - a);
      }
    }
  });
  brass.add(new THREE.SphereGeometry(0.075, 12, 8).translate(x, 1.4, z), BRASS);
}
/** Two poles in front with flags between them and the roundabout's rim. */
export function fairFlags(b: PlotGeometry) {
  const [[ax, az], [bx, bz]] = FAIR_POLES;
  const tall = 3.9;
  for (const [x, z] of FAIR_POLES) {
    for (let k = 0; k < 6; k++)
      rod(b, [x, (tall * k) / 6, z], [x, (tall * (k + 1)) / 6, z], 0.055, k % 2 ? CREAM : RED, 8);
    ball(b, [x, tall + 0.05, z], [0.085, 0.085, 0.085], GILT, 9);
    turned(
      b,
      [
        [0.21, 0],
        [0.19, 0.24],
        [0.06, 0.26],
      ],
      [x, 0, z],
      '#7b5836',
      12
    );
  }
  bunting(b, [ax, tall - 0.1, az], [bx, tall - 0.1, bz], 0.7, 2);
  bunting(b, [bx, tall - 0.1, bz], [FAIR_HOOPLA.x, 3.2, FAIR_HOOPLA.z], 0.2, 4);
  const { x, z } = FAIR_RIDE;
  bunting(b, [ax, tall - 0.1, az], [x + 2.5, RIDE.rim + 0.46, z + 1.95], 0.22, 1);
}
