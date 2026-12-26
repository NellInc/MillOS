/**
 * THE WHEAT CLEANER (art entry B24): what stands between the silos and the first
 * rolls in every flour mill. The wheat comes down from the silos' pipes through a
 * glass, on to a sieve that hangs on ash rods and is shaken end to end. Straw rides
 * over the wire and off its end into a crate, stones go down a spout into a tub,
 * the wheat falls through and is lifted again to go on to the mills.
 *
 * Metres from the middle of its place on the floor, +z to the bins, +x to the walk
 * along the windows. Shapes only: build once, keep.
 */
import * as THREE from 'three';
import { WHEAT_CLEANER } from '../../constants/branLayout';
import { MILL_LIVERY } from '../../constants/millLivery';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { STOCK_METRES, STOCK_STRIP } from '../flow/grainPicture';
import { SPOUT_FAN } from '../flow/spoutFan';
import { painted } from '../yardLife/feedLetters';

type P3 = readonly [number, number, number];
const { green, greenDeep, cream, gold, ink, steel } = MILL_LIVERY;
const IRON = '#23292b';
// Wood and straw keep enough grey or green that `liveryStuff` does not take them for brass.
const ASH = '#cbb184';
const TIMBER = '#a38766';
const TIMBER_DARK = '#826a52';
const ZINC = '#8f9897';
const STRAW = ['#d9bd74', '#cdb368', '#e6d093', '#b9a162'] as const;
/** Field stones with the soil still on them. */
const STONE = ['#77736a', '#625d55', '#857c6e', '#55524d', '#7b6b59'] as const;

/** Steel posts, their feet and the ring beam's top. */
const POST = { x: 1.12, back: -2.05, front: 1.78, top: 4.3 } as const;
/** The sieve box: its middle, its fall towards the bins, its half length and half width. */
export const SIEVE = { y: 1.74, z: -0.16, fall: 0.165, half: 1.76, wide: 0.76 } as const;
/** The wheel that shakes it, on the walk's side; its pin is this far off the middle. */
export const SHAKER = { x: 1.02, y: 0.86, z: -1.45, radius: 0.33, throw: 0.02 } as const;
/** The casing the wheat falls through before the sieve. */
const HEAD = { z: -1.62, deep: 0.8, wide: 1.5, low: 2.5, high: 4.02 } as const;
/** The box that breaks into the silos' four pipes. */
const { y: PIPES_Y, z: PIPES_Z, pitch } = SPOUT_FAN.intake;
const BOX = {
  y: PIPES_Y,
  z: PIPES_Z + pitch * 1.5 - WHEAT_CLEANER.z,
  half: 1.32,
  deep: 0.7,
  tall: 0.32,
} as const;
const LIFT = { x: -0.55, z: -2.42, top: 7.95 } as const;
export const CRATE = { x: -0.28, z: 2.6, half: 0.62, deep: 0.56, top: 0.98 } as const;
export const TUB = { x: 0.98, z: 2.62, radius: 0.36, top: 0.55 } as const;
/** The stones' spout, in the sieve's own metres: from its end, aside and down to over the tub's rim. */
const CHUTE = { from: [0.56, -0.06, 1.74], yaw: 0.351, pitch: 0.5065, long: 1.2 } as const;

const rod = (a: P3, b: P3, r: number, n = 8, open = true) => {
  const from = new THREE.Vector3(...a);
  const way = new THREE.Vector3(...b).sub(from);
  return new THREE.CylinderGeometry(r, r, way.length(), n, 1, open)
    .applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize())
    )
    .translate(...from.addScaledVector(way, 0.5).toArray());
};
const lathe = (profile: readonly (readonly [number, number])[], n: number) =>
  new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    n
  );
/** A tube round soft bends through `points`. */
const pipe = (points: readonly P3[], r: number, n: number, steps: number, bend = 0.4) => {
  const path = new THREE.CurvePath<THREE.Vector3>();
  const at = points.map((p) => new THREE.Vector3(...p));
  let from = at[0];
  for (let i = 1; i < at.length - 1; i += 1) {
    const back = at[i - 1].clone().sub(at[i]).setLength(bend).add(at[i]);
    const on = at[i + 1].clone().sub(at[i]).setLength(bend).add(at[i]);
    path.add(new THREE.LineCurve3(from, back));
    path.add(new THREE.QuadraticBezierCurve3(back, at[i], on));
    from = on;
  }
  path.add(new THREE.LineCurve3(from, at[at.length - 1]));
  return new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, steps, r, n);
};
/** Four sides between two rings of four corners, each ring in the same order seen from above. */
function funnel(top: readonly P3[], low: readonly P3[]) {
  const position: number[] = [];
  const quad = (a: P3, b: P3, c: P3, d: P3) => position.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    quad(top[i], low[i], low[j], top[j]);
    quad(top[j], low[j], low[i], top[i]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((position.length / 3) * 2), 2));
  (g.getAttribute('uv').array as Float32Array).fill(0);
  g.computeVertexNormals();
  return g;
}
const ring = (x0: number, x1: number, z0: number, z1: number, y: number): P3[] => [
  [x0, y, z0],
  [x0, y, z1],
  [x1, y, z1],
  [x1, y, z0],
];
/** An enamel plate with a word on it, facing +z before `turn`. */
function plate(
  g: PlotGeometry,
  word: string,
  [w, h]: readonly [number, number],
  size: number,
  at: P3,
  turn = 0,
  dark = false,
  pieces = 1
) {
  const put = (shape: THREE.BufferGeometry, colour: string) =>
    g.add(shape.rotateY(turn).translate(...at), colour);
  put(new THREE.BoxGeometry(w, h, 0.03, pieces), dark ? cream : gold);
  put(new THREE.BoxGeometry(w - 0.05, h - 0.05, 0.034, pieces), dark ? greenDeep : cream);
  // No word wider than its plate, whatever its letters.
  const letters = painted(word, size, 24);
  const wide = letters.reduce((far, letter) => {
    letter.computeBoundingBox();
    return Math.max(far, letter.boundingBox!.max.x);
  }, 0);
  const fit = Math.min(1, (w / 2 - h * 0.22) / wide);
  for (const letter of letters)
    put(letter.scale(fit, fit, 1).translate(0, 0, 0.0195), dark ? cream : ink);
}
/** Chance from a number, the same every time. */
const luck = (n: number) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** One upright of rolled steel. */
function girder(g: PlotGeometry, x: number, z: number, h: number, near: boolean) {
  if (!near) return g.box([0.16, h, 0.16], [x, h / 2, z], green);
  g.box([0.17, h, 0.022], [x, h / 2, z - 0.075], green);
  g.box([0.17, h, 0.022], [x, h / 2, z + 0.075], green);
  g.box([0.022, h, 0.13], [x, h / 2, z], greenDeep);
  g.box([0.34, 0.025, 0.34], [x, 0.0125, z], greenDeep);
  for (const bx of [-0.12, 0.12])
    for (const bz of [-0.12, 0.12])
      g.add(
        new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6).translate(x + bx, 0.036, z + bz),
        steel
      );
}

/** The bins: a slatted crate heaped with straw, and a tub of stones. Rough things, in a rough paint. */
function bins(g: PlotGeometry, near: boolean) {
  const { x, z, half, deep, top } = CRATE;
  const slats = near ? 5 : 1;
  const tall = (top - 0.16) / slats;
  for (let i = 0; i < slats; i += 1) {
    const y = 0.16 + tall * (i + 0.5);
    const tone = i % 2 ? TIMBER : '#b09676';
    const h = near ? tall - 0.022 : tall;
    for (const s of [-1, 1]) {
      g.box([half * 2, h, 0.026], [x, y, z + s * deep], tone);
      g.box([0.026, h, deep * 2], [x + s * half, y, z], tone);
    }
  }
  g.box([half * 2, 0.04, deep * 2], [x, 0.15, z], TIMBER_DARK);
  if (near)
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        g.box(
          [0.07, top - 0.1, 0.07],
          [x + sx * (half + 0.03), top / 2 + 0.07, z + sz * (deep - 0.03)],
          TIMBER_DARK
        );
        g.add(
          new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12)
            .rotateZ(Math.PI / 2)
            .translate(x + sx * (half - 0.1), 0.06, z + sz * (deep - 0.12)),
          IRON
        );
      }
  // The heap: a dark mound of chaff, and straws lying every way over it.
  const height = (dx: number, dz: number) =>
    top - 0.1 + 0.32 * Math.max(0, 1 - (dx / half) ** 2) * Math.max(0, 1 - (dz / deep) ** 2);
  const mound = new THREE.PlaneGeometry(
    half * 1.96,
    deep * 1.96,
    near ? 9 : 2,
    near ? 8 : 2
  ).rotateX(-Math.PI / 2);
  const p = mound.getAttribute('position');
  for (let i = 0; i < p.count; i += 1)
    p.setY(i, height(p.getX(i), p.getZ(i)) + 0.035 * (luck(i) - 0.5) - (near ? 0.035 : 0));
  mound.computeVertexNormals();
  g.add(mound.translate(x, 0, z), near ? '#75623a' : '#a8904e');
  if (near)
    for (let i = 0; i < 420; i += 1) {
      const long = 0.1 + 0.2 * luck(i + 800);
      const dx = (luck(i) * 2 - 1) * (half - 0.05 - long / 2);
      const dz = (luck(i + 400) * 2 - 1) * (deep - 0.05 - long / 2);
      g.add(
        new THREE.BoxGeometry(long, 0.007, 0.007)
          .rotateZ((luck(i + 100) - 0.5) * 0.9)
          .rotateY(luck(i + 200) * Math.PI)
          .translate(x + dx, height(dx, dz) + 0.008 + 0.034 * luck(i + 300), z + dz),
        STRAW[i % 4]
      );
    }
  // And some that hang out over the boards all round.
  for (let i = 0; i < (near ? 64 : 0); i += 1) {
    const long = 0.16 + 0.18 * luck(i + 900);
    const end = i % 2 === 0;
    const s = i % 4 < 2 ? 1 : -1;
    const along = (luck(i + 940) * 2 - 1) * (end ? deep : half) * 0.92;
    g.add(
      new THREE.BoxGeometry(long, 0.007, 0.007)
        .translate(-long * 0.18, 0, 0)
        .rotateZ(0.2 - 0.55 * luck(i + 980))
        .rotateY((end ? 0 : Math.PI / 2) + (s > 0 ? 0 : Math.PI) + (luck(i + 1020) - 0.5) * 1.5)
        .translate(
          x + (end ? s * half : along),
          top + 0.012 + 0.03 * luck(i + 1060),
          z + (end ? along : -s * deep)
        ),
      STRAW[i % 4]
    );
  }
  // The tub, of zinc, with two handles.
  const { radius: r, top: rim } = TUB;
  g.add(
    lathe(
      [
        [0.001, 0.02],
        [r - 0.07, 0.02],
        [r - 0.05, 0.05],
        [r - 0.01, rim * 0.62],
        [r + 0.006, rim * 0.64],
        [r, rim],
        [r + 0.018, rim + 0.008],
        [r - 0.02, rim],
        [r - 0.045, rim * 0.5],
      ],
      near ? 24 : 10
    ).translate(TUB.x, 0, TUB.z),
    ZINC
  );
  if (near)
    for (const s of [-1, 1])
      g.add(
        new THREE.TorusGeometry(0.07, 0.011, 5, 10, Math.PI)
          .rotateY(Math.PI / 2)
          .rotateZ(s * 0.7)
          .translate(TUB.x + s * (r + 0.02), rim - 0.12, TUB.z),
        IRON
      );
  if (near)
    g.add(
      lathe(
        [
          [r - 0.035, rim - 0.1],
          [r * 0.5, rim - 0.035],
          [0.001, rim - 0.005],
        ],
        14
      ).translate(TUB.x, 0, TUB.z),
      '#4f4940'
    );
  const stones = near ? 104 : 5;
  for (let i = 0; i < stones; i += 1) {
    const a = i * 2.4;
    const far = (r - (near ? 0.055 : 0.09)) * Math.sqrt((i + 0.5) / stones);
    const size = near ? 0.018 + 0.034 * luck(i + 50) ** 1.6 : 0.13 + 0.045 * luck(i + 50);
    g.add(
      new THREE.IcosahedronGeometry(size, 0)
        .scale(1 + 0.3 * luck(i), 0.7 + 0.2 * luck(i + 9), 1)
        .rotateX(near ? i * 1.7 : 0)
        .rotateY(i)
        .translate(
          TUB.x + Math.cos(a) * far,
          near
            ? rim - 0.075 + 0.085 * (1 - far / r) + 0.025 * luck(i + 70)
            : rim - 0.03 + 0.11 * (1 - far / r) - 0.02 * luck(i + 70),
          TUB.z + Math.sin(a) * far
        ),
      STONE[i % 5]
    );
  }
}

/** All of it that stands still. */
export function wheatCleanerStand(near: boolean): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const sides = [-1, 1] as const;
  const { x: PX, back, front, top } = POST;
  const mid = (back + front) / 2;
  const long = front - back;
  // ---- The plinth and the frame ----
  g.box([2.72, 0.06, 4.35], [0, 0.03, mid - 0.12], '#8f8c84');
  if (near)
    for (const s of sides) g.box([0.07, 0.062, 4.35], [s * 1.33, 0.032, mid - 0.12], '#d0a02e');
  for (const sx of sides)
    for (const z of [back, front]) {
      girder(g, sx * PX, z, top, near);
      if (near) {
        g.beam([sx * PX, top - 0.62, z], [sx * (PX - 0.5), top - 0.08, z], 0.06, green);
        const inward = z === back ? 1 : -1;
        g.beam([sx * PX, top - 0.62, z], [sx * PX, top - 0.08, z + inward * 0.5], 0.06, green);
      }
    }
  for (const sx of sides) {
    g.box([0.15, 0.2, long + 0.2], [sx * PX, top, mid], green);
    if (near) g.box([0.17, 0.024, long + 0.24], [sx * PX, top + 0.11, mid], gold);
    g.box([0.09, 0.09, long], [sx * PX, 0.5, mid], greenDeep);
  }
  for (const z of [back, front]) {
    g.box([PX * 2 + 0.16, 0.2, 0.15], [0, top, z], green);
    if (near) g.box([PX * 2 + 0.2, 0.024, 0.17], [0, top + 0.11, z], gold);
  }
  // Tie rods crossed at the back, where nothing has to pass.
  if (near)
    for (const s of sides) g.add(rod([s * PX, 0.7, back], [-s * PX, 3.3, back], 0.014, 6), steel);
  // The two beams the rods hang from.
  for (const z of [SIEVE.z - 1.3, SIEVE.z + 1.3])
    g.box([PX * 2, 0.12, 0.12], [0, top - 0.16, z], greenDeep);

  // ---- The casing the wheat falls through ----
  const { z: hz, deep, wide, low, high } = HEAD;
  const face = hz + deep / 2;
  if (near) {
    // Round a window to the front: posts, sill and head, with a dark room behind.
    g.rolled([wide, 0.4, deep], [0, high - 0.2, hz], cream, 0.04);
    g.rolled([wide, 0.3, deep], [0, low + 0.15, hz], green, 0.04);
    for (const s of sides)
      g.rolled(
        [0.24, high - low - 0.66, deep],
        [s * (wide / 2 - 0.12), (high + low - 0.1) / 2, hz],
        cream,
        0.04
      );
    g.box([wide - 0.4, high - low - 0.6, 0.03], [0, (high + low) / 2 - 0.05, hz - 0.2], '#4a4f4d');
    g.box([wide + 0.02, 0.03, deep + 0.02], [0, low + 0.31, hz], gold);
    const [w, h] = [wide - 0.48, high - low - 0.72];
    const y = (high + low) / 2 - 0.05;
    for (const s of sides) {
      g.box([0.035, h + 0.07, 0.04], [(s * w) / 2, y, face + 0.005], gold);
      g.box([w + 0.07, 0.035, 0.04], [0, y + (s * h) / 2, face + 0.005], gold);
    }
    for (const s of sides)
      for (const by of [high - 0.12, low + 0.1])
        for (const bz of [-0.28, 0, 0.28])
          g.add(
            new THREE.CylinderGeometry(0.018, 0.018, 0.02, 6)
              .rotateZ(Math.PI / 2)
              .translate(s * (wide / 2 + 0.008), by, hz + bz),
            steel
          );
    // Its foot of canvas, slack, down into the sieve.
    g.add(
      funnel(
        ring(-0.6, 0.6, hz - 0.3, hz + 0.3, low + 0.01),
        ring(-0.64, 0.64, hz - 0.33, hz + 0.33, SIEVE.y + 0.44)
      ),
      '#d6cbb0'
    );
  } else {
    g.box([wide, high - low - 0.3, deep], [0, (high + low) / 2 + 0.15, hz], cream);
    g.box([wide, 0.3, deep], [0, low + 0.15, hz], green);
  }

  // ---- The box in the pipes, the fall to the casing ----
  const { y: by, z: bz, half, deep: bd, tall } = BOX;
  if (near) {
    g.rolled([half * 2, tall * 2, bd * 2], [0, by, bz], cream, 0.05);
    g.box([half * 2 + 0.03, 0.04, bd * 2 + 0.03], [0, by - tall + 0.12, bz], gold);
    g.box([0.05, tall * 2 + 0.05, bd * 2 + 0.05], [0, by, bz], green);
    for (const s of sides)
      for (let i = 0; i < 4; i += 1)
        g.add(
          new THREE.CylinderGeometry(0.165, 0.165, 0.05, 16)
            .rotateZ(Math.PI / 2)
            .translate(s * (half + 0.02), by, PIPES_Z + i * pitch - WHEAT_CLEANER.z),
          green
        );
  } else g.box([half * 2, tall * 2, bd * 2], [0, by, bz], cream);
  g.add(
    funnel(
      ring(0.25, 1.15, bz - 0.4, bz + 0.4, by - tall + 0.01),
      ring(0.44, 0.76, bz - 0.12, bz + 0.2, by - tall - 0.45)
    ),
    green
  );
  const sides12 = near ? 14 : 6;
  g.add(
    pipe(
      [
        [0.6, by - tall - 0.4, bz + 0.04],
        [0.6, 5.35, bz + 0.04],
        [0, 4.75, hz],
        [0, high - 0.02, hz],
      ],
      0.15,
      sides12,
      near ? 26 : 6
    ),
    steel
  );
  if (near)
    for (const [x, y, z] of [
      [0.6, 5.85, bz + 0.04],
      [0, high + 0.05, hz],
    ] as const)
      g.add(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 16).translate(x, y, z), green);

  // ---- The hopper under the sieve, and the lift that takes the clean wheat up again ----
  const lowEnd = SIEVE.y - 0.36;
  g.add(
    funnel(
      [
        [-0.72, lowEnd + 0.2, -1.8],
        [-0.72, lowEnd - 0.33, 1.42],
        [0.72, lowEnd - 0.33, 1.42],
        [0.72, lowEnd + 0.2, -1.8],
      ],
      ring(-0.7, -0.38, -1.95, -1.55, 0.42)
    ),
    green
  );
  g.box([0.36, 0.3, 0.9], [-0.54, 0.32, -2.05], greenDeep);
  for (const s of sides) {
    const x = LIFT.x + s * 0.19;
    g.box([0.27, LIFT.top - 0.5, 0.25], [x, (LIFT.top + 0.2) / 2, LIFT.z], cream);
    if (near)
      for (let y = 1.4; y < LIFT.top - 0.6; y += 1.45)
        g.box([0.31, 0.05, 0.29], [x, y, LIFT.z], green);
  }
  g.rolled([0.86, 0.5, 0.42], [LIFT.x, 0.32, LIFT.z], green, 0.06);
  g.add(
    new THREE.CylinderGeometry(0.4, 0.4, 0.34, near ? 24 : 10)
      .rotateX(Math.PI / 2)
      .translate(LIFT.x, LIFT.top, LIFT.z),
    green
  );
  g.box([0.8, 0.34, 0.34], [LIFT.x, LIFT.top - 0.18, LIFT.z], green);
  if (near) {
    g.add(
      new THREE.CylinderGeometry(0.1, 0.1, 0.5, 14)
        .rotateX(Math.PI / 2)
        .translate(LIFT.x, LIFT.top, LIFT.z),
      gold
    );
    // Its motor, on a bracket behind the head.
    g.add(
      new THREE.CylinderGeometry(0.13, 0.13, 0.34, 14)
        .rotateX(Math.PI / 2)
        .translate(LIFT.x - 0.34, LIFT.top - 0.26, LIFT.z + 0.32),
      ink
    );
  }
  // Over the head and down into the far half of the box, on to the mills.
  g.add(
    pipe(
      [
        [LIFT.x - 0.28, LIFT.top - 0.1, LIFT.z - 0.1],
        [LIFT.x - 0.32, LIFT.top - 0.3, bz],
        [LIFT.x - 0.32, by + tall - 0.02, bz],
      ],
      0.13,
      sides12,
      near ? 14 : 3,
      0.2
    ),
    steel
  );

  // ---- The fan, and the cyclone that takes the chaff out of its air ----
  const cy = { x: 0.52, z: 0.72, y: top + 0.18 };
  g.add(
    lathe(
      [
        [0.07, cy.y],
        [0.08, cy.y + 0.1],
        [0.36, cy.y + 0.95],
        [0.37, cy.y + 1.0],
        [0.37, cy.y + 1.45],
        [0.31, cy.y + 1.5],
        [0.14, cy.y + 1.52],
        [0.14, cy.y + 1.72],
        [0.24, cy.y + 1.73],
        [0.001, cy.y + 1.84],
      ],
      near ? 24 : 9
    ).translate(cy.x, 0, cy.z),
    cream
  );
  g.add(
    pipe(
      [
        [-0.42, high - 0.05, hz - 0.05],
        [-0.42, cy.y + 1.22, hz - 0.05],
        [-0.42, cy.y + 1.22, cy.z],
        [cy.x - 0.2, cy.y + 1.22, cy.z],
      ],
      0.12,
      sides12,
      near ? 30 : 8
    ),
    steel
  );
  if (near) {
    for (const s of sides)
      g.beam(
        [cy.x + s * 0.34, top + 0.05, front],
        [cy.x + s * 0.3, cy.y + 0.92, cy.z + 0.1],
        0.04,
        greenDeep
      );
    g.box([1.1, 0.05, 0.12], [0.55, top + 0.02, cy.z], greenDeep);
    // Its dust falls down a sock into a sack tied under it.
    g.add(
      lathe(
        [
          [0.001, top - 1.02],
          [0.15, top - 1.0],
          [0.2, top - 0.82],
          [0.19, top - 0.45],
          [0.085, top - 0.16],
          [0.1, top - 0.13],
          [0.085, top - 0.1],
          [0.085, cy.y + 0.03],
        ],
        14
      ).translate(cy.x, 0, cy.z),
      '#b99f74'
    );
  }

  // ---- What shakes it: motor, belt, wheel on its bearing ----
  const { x: wx, y: wy, z: wz, radius } = SHAKER;
  g.box([0.34, 0.08, 0.5], [wx - 0.1, 0.1, wz - 0.02], greenDeep);
  g.box([0.12, wy, 0.12], [wx - 0.16, wy / 2, wz], greenDeep);
  if (near) {
    g.rolled([0.16, 0.18, 0.22], [wx - 0.13, wy, wz], green, 0.03);
    const motor = new THREE.CylinderGeometry(0.11, 0.11, 0.3, 16).rotateZ(Math.PI / 2);
    g.add(motor.translate(wx - 0.18, 0.3, wz + 0.62), ink);
    g.box([0.32, 0.06, 0.3], [wx - 0.18, 0.16, wz + 0.62], greenDeep);
    for (const s of sides)
      g.beam(
        [wx + 0.03, wy + s * radius * 0.86, wz + s * 0.12],
        [wx + 0.03, 0.3 + s * 0.07, wz + 0.62 + s * 0.03],
        0.018,
        '#2b2a28'
      );
  }

  // ---- The spout for stones, the crate, the tub, the words ----
  if (!near) bins(g, false);
  g.box([2.7, 0.42, 0.05], [0, top + 0.34, front + 0.02], greenDeep);
  if (near) {
    plate(g, 'WHEAT CLEANER', [2.7, 0.42], 0.22, [0, top + 0.34, front + 0.05], 0, true);
    plate(g, 'WHEAT CLEANER', [2.7, 0.42], 0.22, [PX + 0.11, top + 0.34, -0.2], Math.PI / 2, true);
  }

  // ---- What the sifters shake off the flour: the bran's own pipe, out through the east wall ----
  g.add(pipe(BRAN_LINE, 0.09, near ? 10 : 5, near ? 40 : 10, 0.5), '#c9b48d');
  return g.finish({ keepIndices: true });
}
/** The two bins and what lies in them, seen near by: wood, straw, zinc and stone, none of it enamelled. */
export function wheatCleanerBins(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  bins(g, true);
  plate(g, 'STRAW', [0.66, 0.2], 0.125, [CRATE.x, 0.62, CRATE.z + CRATE.deep + 0.03]);
  const flat = g.parts.length;
  plate(g, 'STONES', [0.5, 0.15], 0.1, [TUB.x, 0.33, TUB.z + TUB.radius + 0.004], 0, false, 10);
  // Bent to the tub it is riveted to.
  for (const part of g.parts.slice(flat)) {
    const p = part.getAttribute('position');
    const n = part.getAttribute('normal');
    for (let i = 0; i < p.count; i += 1) {
      const a = (p.getX(i) - TUB.x) / TUB.radius;
      const [sin, cos] = [Math.sin(a), Math.cos(a)];
      const out = p.getZ(i) - TUB.z;
      p.setXYZ(i, TUB.x + sin * out, p.getY(i), TUB.z + cos * out);
      const [nx, nz] = [n.getX(i), n.getZ(i)];
      n.setXYZ(i, nx * cos + nz * sin, n.getY(i), nz * cos - nx * sin);
    }
  }
  return g.finish({ keepIndices: true });
}
/** In the cleaner's own metres: from under the sifters' floor, beside the silos' pipes, to the wall. */
const at = (x: number, y: number, z: number): P3 => [x - WHEAT_CLEANER.x, y, z - WHEAT_CLEANER.z];
const BRAN_LINE: readonly P3[] = [
  at(20.6, 8.7, 24.9),
  at(20.6, 7.42, 24.9),
  at(21.9, 7.42, 25.72),
  at(40.1, 7.42, 25.72),
];

/** The sieve box and the rods it hangs on, about its own middle; `SIEVE` puts it in its place. */
export function wheatCleanerSieve(near: boolean): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { half, wide } = SIEVE;
  const sides = [-1, 1] as const;
  for (const s of sides) {
    if (near) {
      // A side with a long slot under the wire, where the wheat is seen to rain through.
      g.box([0.035, 0.3, half * 2], [s * wide, 0.17, 0], cream);
      g.box([0.035, 0.1, half * 2], [s * wide, -0.31, 0], cream);
      g.box([0.045, 0.03, half * 2 + 0.02], [s * wide, 0.325, 0], gold);
      for (let i = 0; i <= 5; i += 1)
        g.box(
          [0.05, 0.3, 0.06],
          [s * wide, -0.12, -half + 0.03 + ((half * 2 - 0.06) * i) / 5],
          green
        );
      for (const y of [0.02, -0.265]) g.box([0.05, 0.03, half * 2], [s * wide, y, 0], green);
      for (const z of [-1.3, 1.3]) g.box([0.05, 0.42, 0.2], [s * (wide + 0.03), 0.06, z], green);
    } else g.box([0.05, 0.7, half * 2], [s * wide, -0.02, 0], cream);
  }
  g.box([wide * 2, 0.66, 0.035], [0, -0.02, -half], cream);
  g.box([wide * 2, 0.3, 0.035], [0, -0.2, half], cream);
  g.box([wide * 2, 0.03, half * 2], [0, -0.35, 0], greenDeep);
  // The deck: brown under the wheat where it runs, bare wire at the end.
  g.box([wide * 2 - 0.03, 0.012, half * 2], [0, -0.012, 0], '#7b7f7c');
  if (near) {
    for (const z of [-0.55, 0.45, 1.4]) g.box([wide * 2, 0.06, 0.05], [0, 0.29, z], green);
    // Its lip into the crate, and the stones' spout round to the tub.
    g.add(
      new THREE.BoxGeometry(1.0, 0.018, 0.46).rotateX(0.35).translate(-0.24, -0.09, half + 0.2),
      ZINC
    );
    for (const x of [-0.75, 0.27])
      g.add(
        new THREE.BoxGeometry(0.018, 0.13, 0.46).rotateX(0.35).translate(x, -0.03, half + 0.2),
        ZINC
      );
    const chute = new PlotGeometry();
    const { from, yaw, pitch, long } = CHUTE;
    chute.box([0.26, 0.018, long], [0, 0, long / 2], ZINC);
    for (const s of sides) chute.box([0.018, 0.12, long], [s * 0.13, 0.06, long / 2], ZINC);
    // A strap under it takes its weight back to the box.
    chute.box([0.31, 0.02, 0.05], [0, -0.018, long * 0.62], IRON);
    g.parts.push(
      chute
        .finish()
        .rotateX(pitch)
        .rotateY(yaw)
        .translate(...from)
    );
  }
  // Four pairs of ash rods, a little bowed, in iron shoes at both ends.
  const reach = POST.top - 0.2;
  for (const s of sides)
    for (const z of [-1.3, 1.3]) {
      // Upright in the hall, so against the box's own fall.
      const foot = new THREE.Vector3(s * (wide + 0.07), 0.05, z);
      const height = reach - (SIEVE.y + foot.y * Math.cos(SIEVE.fall) - z * Math.sin(SIEVE.fall));
      const up = new THREE.Vector3(0, Math.cos(SIEVE.fall), -Math.sin(SIEVE.fall));
      for (const d of near ? [-0.05, 0.05] : [0]) {
        const a = foot.clone().add(new THREE.Vector3(0, 0, d));
        const b = a.clone().addScaledVector(up, height);
        const bow = a
          .clone()
          .lerp(b, 0.45)
          .add(new THREE.Vector3(s * 0.05, 0, 0));
        g.add(
          new THREE.TubeGeometry(
            new THREE.QuadraticBezierCurve3(a, bow, b),
            near ? 6 : 1,
            near ? 0.017 : 0.03,
            near ? 6 : 4
          ),
          ASH
        );
      }
      if (near)
        for (const t of [0, 0.985]) {
          const p = foot.clone().addScaledVector(up, height * t);
          g.add(
            new THREE.BoxGeometry(0.09, 0.16, 0.2).rotateX(-SIEVE.fall).translate(p.x, p.y, p.z),
            IRON
          );
        }
    }
  return g.finish({ keepIndices: true });
}

/** The wheel, about its own middle, axle along x: four spokes and a pin off the middle. */
export function wheatCleanerWheel(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const r = SHAKER.radius;
  g.add(new THREE.TorusGeometry(r - 0.03, 0.034, 8, 30).rotateY(Math.PI / 2), green);
  for (let i = 0; i < 5; i += 1)
    g.add(
      new THREE.BoxGeometry(0.03, r - 0.04, 0.05)
        .translate(0, (r - 0.04) / 2, 0)
        .rotateX((i * Math.PI * 2) / 5),
      i ? green : gold
    );
  g.add(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 14).rotateZ(Math.PI / 2), gold);
  g.add(
    new THREE.CylinderGeometry(0.02, 0.02, 0.1, 8).rotateZ(Math.PI / 2).translate(0.07, 0.11, 0),
    steel
  );
  return g.finish({ keepIndices: true });
}

/** Panes: the casing's window and the slots along the sieve's sides stay in one shape. */
export function wheatCleanerGlass(): THREE.BufferGeometry {
  const { z, deep, wide, low, high } = HEAD;
  return new THREE.PlaneGeometry(wide - 0.48, high - low - 0.72, 1, 1).translate(
    0,
    (high + low) / 2 - 0.05,
    z + deep / 2 - 0.01
  );
}

/** How fast each part of the moving wheat runs, against the fall in the glass. */
const RUN = { fall: 1, deck: 0.34, rain: 0.8 } as const;
export interface WheatSheets {
  readonly geometry: THREE.BufferGeometry;
  /** Moves the wheat on by so many metres of fall. */
  run(metres: number): void;
}
/**
 * The wheat itself, in one draw about the sieve's own middle: a curtain in the
 * casing, a sheet over the deck, and rain under the wire. The curtain shakes a
 * hand's breadth behind its glass with the rest, where nobody can see it.
 */
export function wheatCleanerWheat(): WheatSheets {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const colour: number[] = [];
  const run: number[] = [];
  const speed: number[] = [];
  const n = new THREE.Vector3();
  /** From `a` across to `b`, running along `down`; cut into strips as wide as the picture's. */
  const sheet = (a: P3, b: P3, down: P3, strip: number, rate: number, shade: number) => {
    const from = new THREE.Vector3(...a);
    const over = new THREE.Vector3(...b).sub(from);
    const fall = new THREE.Vector3(...down);
    const pieces = Math.max(1, Math.round(over.length() / STOCK_METRES.across));
    const tall = fall.length() / STOCK_METRES.down;
    n.crossVectors(fall, over).normalize();
    for (let i = 0; i < pieces; i += 1)
      for (const [u, v] of [
        [0, 0],
        [0, 1],
        [1, 1],
        [0, 0],
        [1, 1],
        [1, 0],
      ]) {
        const p = from
          .clone()
          .addScaledVector(over, (i + u) / pieces)
          .addScaledVector(fall, v);
        position.push(p.x, p.y, p.z);
        normal.push(n.x, n.y, n.z);
        // Upstream is up the picture, and neighbours do not start on the same grain.
        uv.push(0.01 + 0.98 * u, (1 - v) * tall + i * 0.37);
        colour.push(shade, shade, shade);
        run.push(strip, 0);
        speed.push(rate);
      }
  };
  const S = STOCK_STRIP;
  {
    const { z, wide, low, high } = HEAD;
    const x = wide / 2 - 0.25;
    sheet(
      [-x, high - 0.3, z + 0.1],
      [x, high - 0.3, z + 0.1],
      [0, low + 0.2 - high, 0.05],
      S.fallingWheat,
      RUN.fall,
      1
    );
    sheet(
      [-x, high - 0.3, z + 0.17],
      [x, high - 0.3, z + 0.17],
      [0, low + 0.2 - high, 0.03],
      S.looseWheat,
      RUN.fall * 1.1,
      1.05
    );
  }
  // From the cleaner's metres into the sieve's.
  const home = new THREE.Matrix4()
    .makeRotationX(SIEVE.fall)
    .setPosition(0, SIEVE.y, SIEVE.z)
    .invert();
  for (const [list, w] of [
    [position, 1],
    [normal, 0],
  ] as const)
    for (let i = 0; i < list.length; i += 3) {
      const p = new THREE.Vector4(list[i], list[i + 1], list[i + 2], w).applyMatrix4(home);
      list.splice(i, 3, p.x, p.y, p.z);
    }
  {
    const { half, wide } = SIEVE;
    const x = wide - 0.02;
    sheet(
      [-x, 0.03, -half + 0.02],
      [x, 0.03, -half + 0.02],
      [0, -0.012, half * 1.35],
      S.wheat,
      RUN.deck,
      1
    );
    sheet(
      [-x, 0.042, -half * 0.1],
      [x, 0.042, -half * 0.1],
      [0, -0.03, half * 0.85],
      S.looseWheat,
      RUN.deck,
      1
    );
    for (const s of [-1, 1]) {
      const [a, b] = [-half + 0.06, half * 0.86];
      const [p, q] = s > 0 ? [b, a] : [a, b];
      sheet(
        [s * (wide - 0.05), 0, p],
        [s * (wide - 0.05), 0, q],
        [0, -0.26, 0],
        S.fallingWheat,
        RUN.rain,
        0.95
      );
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  const moved = new THREE.Float32BufferAttribute(run, 2).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('stockRun', moved);
  geometry.computeBoundingSphere();
  return {
    geometry,
    run(metres) {
      for (let i = 0; i < speed.length; i += 1)
        moved.setY(i, ((metres * speed[i]) / STOCK_METRES.down) % 1);
      moved.needsUpdate = true;
    },
  };
}

/** Straws and stones on their way over the wire: `at` runs from 0, on the deck, to 1, in the bin. */
export const RIDERS = { straws: 34, stones: 7 } as const;
const deckTurn = new THREE.Matrix4();
const own = new THREE.Matrix4();
const rider = new THREE.Vector3();
const riderSize = new THREE.Vector3();
export const RIDER_TONES = [...STRAW, ...STONE] as const;
/** Where one of them is, in the cleaner's own metres. */
export function writeRider(i: number, gone: number, out: THREE.Matrix4): THREE.Matrix4 {
  const stone = i >= RIDERS.straws;
  const { half, wide, fall, y, z } = SIEVE;
  const at = (gone * (0.8 + 0.4 * luck(i + 5)) + luck(i + 60)) % 1;
  const side = luck(i + 20) * 2 - 1;
  if (stone) return writeStone(i, at, side, out);
  const ride = Math.min(1, at / 0.86);
  const drop = Math.max(0, at - 0.86) / 0.14;
  const lane = -0.24 + side * (wide - 0.32);
  // They are thrown along by the shaking, a hop at a time.
  const hop = 0.018 * Math.abs(Math.sin(at * 90 + i));
  rider.set(
    (side * (wide - 0.1) * (1 - ride) + lane * ride) * (1 - drop) + lane * drop,
    0.05 + hop,
    -half * 0.35 + ride * (half * 1.35 + 0.34)
  );
  deckTurn.makeRotationX(fall).setPosition(0, y, z);
  rider.applyMatrix4(deckTurn);
  if (drop > 0) {
    rider.y += (CRATE.top + 0.1 - rider.y) * drop * drop;
    rider.z += (CRATE.z - 0.2 - rider.z) * drop;
  }
  out.makeRotationY(luck(i + 90) * Math.PI + at * 1.2);
  own.makeRotationZ(0.25 * Math.sin(at * 60 + i) + drop);
  return out
    .multiply(own)
    .scale(riderSize.set(0.12 + 0.12 * luck(i + 7), 0.013, 0.013))
    .setPosition(rider);
}
/** A stone's own way: down the wire to the spout, down the spout, and off its end into the tub. */
function writeStone(i: number, at: number, side: number, out: THREE.Matrix4): THREE.Matrix4 {
  const { half, wide, fall, y, z } = SIEVE;
  const { from, yaw, pitch, long } = CHUTE;
  const ride = Math.min(1, at / 0.68);
  const slid = Math.max(0, Math.min(1, (at - 0.68) / 0.24));
  const drop = Math.max(0, at - 0.92) / 0.08;
  const down = long * slid * (0.5 + 0.5 * slid);
  const start = -half * 0.35;
  rider.set(
    side * (wide - 0.1) * (1 - ride) + (from[0] + 0.07 * side) * ride,
    0.05 + 0.018 * Math.abs(Math.sin(at * 90 + i)) * (1 - slid) - 0.07 * Math.min(1, slid * 6),
    start + (from[2] - start) * ride
  );
  rider.x += Math.sin(yaw) * Math.cos(pitch) * down;
  rider.y -= Math.sin(pitch) * down;
  rider.z += Math.cos(yaw) * Math.cos(pitch) * down;
  deckTurn.makeRotationX(fall).setPosition(0, y, z);
  rider.applyMatrix4(deckTurn);
  if (drop > 0) {
    rider.x += (TUB.x - rider.x) * drop;
    rider.y += (TUB.top - rider.y) * drop * drop;
    rider.z += (TUB.z - rider.z) * drop;
  }
  const size = 0.045 + 0.04 * luck(i + 7);
  out.makeRotationY(luck(i + 90) * Math.PI + at * 9);
  own.makeRotationZ(at * 14);
  return out
    .multiply(own)
    .scale(riderSize.set(size, size * 0.75, size * 0.9))
    .setPosition(rider);
}
