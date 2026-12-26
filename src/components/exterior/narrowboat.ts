/**
 * The working narrowboat (ART E8boat): a slim loaded hull with a cabin over the
 * stern, an open hold and a sheeted fore end, made in code from the lines real
 * boats have. One body in one draw, and the tiller, which turns, in another.
 *
 * The boat's own frame: +z is the bow, x across, metres. Its water lies at
 * `CANAL_BOAT_DRAUGHT`, 0.05. The outline is `canalBoatHalf`, which the ropes, the
 * fenders and the tests of the boat's course read too.
 */
import * as THREE from 'three';
import {
  CANAL_BOAT_DOLLIES,
  CANAL_BOAT_HALF,
  CANAL_BOAT_STEM,
  canalBoatDeck as deckAt,
  canalBoatGunwale as gunwale,
  canalBoatHalf as half,
} from '../../constants/canalBoatShape';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { boatPaintUv, type BoatPaintArea } from './narrowboatPaint';

type Vec = readonly [number, number, number];

const TAR = '#17191a';
const TAR_WORN = '#25282a';
const RED = '#8f2a1e';
const GREEN = '#1c3f30';
const CREAM = '#e9d9ae';
const DECK = '#5e3129';
const ROOF = '#77817c';
const OAK = '#6d5438';
const OLD_OAK = '#5a4a38';
const CLOTH = '#171b1c';
const CLOTH_LIGHT = '#262b2c';
const IRON = '#23282a';
const BRASS = '#c79a3b';
const LINE = '#cfc3a2';

/** Where things stand along the boat. */
export const BOAT_LAYOUT = {
  cabin: [-4.78, -1.38],
  /** Under the sky, for the crane; the rest of the hold is sheeted. */
  open: [-1.38, 1.62],
  sheet: [1.62, 3.96],
  /** Inner face of the hold's sides, and its floor. */
  holdHalf: 0.93,
  floor: -0.12,
  /** Cabin side at the gunwale and under the roof. */
  cabinFoot: 0.955,
  cabinHead: 0.865,
  eaves: 1.6,
  roof: 1.72,
  /** The tiller turns here. */
  rudder: -6.12,
} as const;
const L = BOAT_LAYOUT;

/** The geometry of one body, whose corners read plain white of the painted sheet. */
class BoatParts extends PlotGeometry {
  override add(geometry: THREE.BufferGeometry, colour: string) {
    const count = geometry.getAttribute('position').count;
    const uv = new Float32Array(count * 2);
    const [u, v] = boatPaintUv('plain', 0.5, 0.5);
    for (let i = 0; i < count; i++) uv.set([u, v], i * 2);
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    super.add(geometry, colour);
  }
  /**
   * A curved surface from rows of points. `tone` names each patch's paint; `out`
   * says which way a patch must look, so no winding has to be got right by hand.
   */
  sheet(
    rows: readonly (readonly Vec[])[],
    tone: string | ((row: number, column: number) => string),
    out: (at: THREE.Vector3) => Vec,
    smooth = true
  ) {
    const wide = rows[0].length;
    const p = rows.flat().flat();
    const index: number[] = [];
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const n = new THREE.Vector3();
    const tones: string[] = [];
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 0; j < wide - 1; j++) {
        const q = [i * wide + j, i * wide + j + 1, (i + 1) * wide + j + 1, (i + 1) * wide + j];
        for (const [k, l, m] of [
          [0, 1, 2],
          [0, 2, 3],
        ]) {
          a.fromArray(p, q[k] * 3);
          b.fromArray(p, q[l] * 3);
          c.fromArray(p, q[m] * 3);
          n.crossVectors(b.clone().sub(a), c.clone().sub(a));
          if (n.lengthSq() < 1e-12) continue;
          const turned = n.dot(new THREE.Vector3(...out(a.add(b).add(c).divideScalar(3)))) < 0;
          index.push(q[k], turned ? q[m] : q[l], turned ? q[l] : q[m]);
          tones.push(typeof tone === 'string' ? tone : tone(i, j));
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setIndex(index);
    if (smooth) g.computeVertexNormals();
    const flat = g.toNonIndexed();
    if (!smooth) flat.computeVertexNormals();
    this.add(flat, tones[0]);
    const colour = flat.getAttribute('color');
    const tint = new THREE.Color();
    tones.forEach((name, i) => {
      tint.set(name);
      for (let k = 0; k < 3; k++) colour.setXYZ(i * 3 + k, tint.r, tint.g, tint.b);
    });
  }
  /** A flat panel of the painted sheet, corners from its lower left, seen from its front. */
  picture(area: BoatPaintArea, corners: readonly [Vec, Vec, Vec, Vec], columns = 1) {
    const g = new THREE.BufferGeometry();
    const p: number[] = [];
    const uv: number[] = [];
    const [ll, lr, ur, ul] = corners.map((corner) => new THREE.Vector3(...corner));
    for (let i = 0; i <= columns; i++) {
      const t = i / columns;
      p.push(...ll.clone().lerp(lr, t).toArray(), ...ul.clone().lerp(ur, t).toArray());
      uv.push(...boatPaintUv(area, t, 0), ...boatPaintUv(area, t, 1));
    }
    const index: number[] = [];
    for (let i = 0; i < columns; i++) {
      const k = i * 2;
      index.push(k, k + 2, k + 3, k, k + 3, k + 1);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    super.add(g, '#ffffff');
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  }
  tube(points: readonly Vec[], radius: number, colour: string, sides = 6, steps = 0) {
    const path = new THREE.CatmullRomCurve3(
      points.map((q) => new THREE.Vector3(...q)),
      false,
      'centripetal'
    );
    this.add(new THREE.TubeGeometry(path, steps || (points.length - 1) * 4, radius, sides), colour);
  }
  rod(a: Vec, b: Vec, radius: number, colour: string, sides = 6, top = radius) {
    const from = new THREE.Vector3(...a);
    const along = new THREE.Vector3(...b).sub(from);
    const g = new THREE.CylinderGeometry(top, radius, along.length(), sides);
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        along.clone().normalize()
      )
    );
    this.add(g.translate(...from.addScaledVector(along, 0.5).toArray()), colour);
  }
  lathe(profile: readonly (readonly [number, number])[], at: Vec, colour: string, sides = 12) {
    this.add(
      new THREE.LatheGeometry(
        profile.map(([r, y]) => new THREE.Vector2(r, y)),
        sides
      ).translate(...at),
      colour
    );
  }
}

const range = (from: number, to: number, steps: number) =>
  Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * i) / steps);
const smooth = (from: number, to: number, v: number) => THREE.MathUtils.smoothstep(v, from, to);

/** The bow's painted band starts here, and the stern's ends here. */
const BOW_BAND = 4.02;
const STERN_BAND = -4.86;
const STATIONS = [
  -6.475,
  -6.45,
  -6.38,
  -6.28,
  -6.14,
  -5.96,
  -5.74,
  -5.5,
  -5.2,
  -4.94,
  STERN_BAND,
  -4.6,
  -3.2,
  -1.8,
  0,
  1.6,
  2.9,
  3.5,
  3.94,
  BOW_BAND,
  4.45,
  4.85,
  5.2,
  5.5,
  5.75,
  5.95,
  6.12,
  6.26,
  6.37,
  6.445,
  CANAL_BOAT_STEM,
];

/** One side of the hull at station z: gunwale down to under water. */
function rib(z: number, side: number): Vec[] {
  const shape = half(z) / CANAL_BOAT_HALF;
  const bow = smooth(4.6, CANAL_BOAT_STEM, z);
  const stern = smooth(-5.2, -CANAL_BOAT_STEM, z);
  const forward = z > 0;
  const top = gunwale(z);
  const row = (y: number, power: number, rake: number, tuck: number): Vec => [
    side * CANAL_BOAT_HALF * Math.pow(shape, power) * tuck,
    y,
    z - rake * (forward ? bow : -stern),
  ];
  return [
    row(top, 1, 0, 1),
    row(top - 0.2, 1.06, 0.02, 1),
    row(0.14 + 0.35 * (top - 0.5), forward ? 1.3 : 1.12, forward ? 0.08 : 0.05, 0.995),
    row(-0.02, forward ? 1.55 : 2.6, forward ? 0.16 : 0.5, 0.985),
    row(-0.34, forward ? 2 : 4.5, forward ? 0.34 : 0.9, 0.955),
  ];
}

function hull(t: BoatParts) {
  for (const side of [-1, 1]) {
    t.sheet(
      STATIONS.map((z) => rib(z, side)),
      (i, j) => {
        const z = (STATIONS[i] + STATIONS[i + 1]) / 2;
        // The top strake wears the owner's colours at both ends, edged in cream.
        if (j === 0 && z > BOW_BAND) return z < 4.45 ? CREAM : RED;
        if (j === 0 && z < STERN_BAND) return z > -4.94 ? CREAM : z > -5.5 ? RED : CREAM;
        if (j === 0) return TAR_WORN;
        return TAR;
      },
      () => [side, 0.05, 0]
    );
    // Rubbing strakes: half-round iron along the gunwale, and one low down.
    for (const [down, out, tall, ends] of [
      [0.03, 0.03, 0.05, 1],
      [0.215, 0.026, 0.045, 1],
    ] as const) {
      const rows = STATIONS.slice(1, -1).map((z) => {
        const n = outward(z, side);
        const x = side * half(z) * (down > 0.1 ? Math.pow(half(z) / CANAL_BOAT_HALF, 0.06) : 1);
        const y = gunwale(z) - down;
        const at = (o: number, up: number): Vec => [x + n[0] * o, y + up, z + n[1] * o];
        return [
          at(-0.01, tall / 2),
          at(out * 0.8, tall / 3),
          at(out, 0),
          at(out * 0.8, -tall / 3),
          at(-0.01, -tall / 2),
        ];
      });
      t.sheet(rows, ends ? '#2e3233' : TAR, () => [side, 0, 0]);
    }
  }
  // The stem's iron, over the edge where the two sides meet.
  t.rod([0, 0.0, 6.31], [0, gunwale(6.45) + 0.07, 6.475], 0.032, '#2e3233', 8);
  // Gunwale caps, from the decks' edge right round.
  for (const side of [-1, 1])
    t.sheet(
      STATIONS.map((z) => {
        const w = Math.min(0.11, half(z));
        return [
          [side * half(z), gunwale(z), z],
          [side * (half(z) - w), gunwale(z) + 0.012, z],
        ] as Vec[];
      }),
      TAR_WORN,
      () => [0, 1, 0]
    );
}

/** Across the boat and forward, away from its side at station z. */
function outward(z: number, side: number): [number, number] {
  const slope = (half(z + 0.02) - half(z - 0.02)) / 0.04;
  const long = Math.hypot(1, slope);
  return [side / long, -slope / long];
}

function deck(t: BoatParts, zs: readonly number[], camber: number) {
  const across = range(-1, 1, 6);
  t.sheet(
    zs.map((z) =>
      across.map((u): Vec => {
        const w = Math.max(0, half(z) - 0.1);
        return [u * w, gunwale(z) - 0.012 + camber * (1 - u * u) * Math.min(1, w * 1.4), z];
      })
    ),
    DECK,
    () => [0, 1, 0]
  );
}

function dolly(t: BoatParts, [x, y, z]: Vec) {
  const foot = deckAt(z);
  t.rod([x, foot - 0.02, z], [x, foot + 0.02, z], 0.09, IRON, 10);
  t.rod([x, foot, z], [x, y + 0.03, z], 0.04, IRON, 10);
  t.rod([x, y + 0.03, z], [x, y + 0.055, z], 0.062, '#4b5254', 10, 0.05);
}

function cabin(t: BoatParts) {
  const [back, front] = L.cabin;
  const foot = (z: number) => gunwale(z) + 0.01;
  for (const side of [-1, 1]) {
    const low = (z: number): Vec => [side * L.cabinFoot, foot(z), z];
    const high = (z: number): Vec => [side * L.cabinHead, L.eaves, z];
    // Seen from outside, left to right.
    const [a, b] = side > 0 ? [front, back] : [back, front];
    t.picture('side', [low(a), low(b), high(b), high(a)], 4);
    // Coved cornice between side and roof, and the grab rail on its studs.
    t.rod(
      [side * (L.cabinHead + 0.012), L.eaves - 0.006, back - 0.05],
      [side * (L.cabinHead + 0.012), L.eaves - 0.006, front + 0.05],
      0.024,
      CREAM,
      8
    );
    const rail = side * (L.cabinHead - 0.1);
    t.rod(
      [rail, L.eaves + 0.105, back + 0.16],
      [rail, L.eaves + 0.105, front - 0.12],
      0.017,
      RED,
      6
    );
    for (const z of range(back + 0.3, front - 0.26, 4))
      t.rod([rail, L.eaves + 0.02, z], [rail, L.eaves + 0.105, z], 0.011, IRON, 5);
    // Brass portholes in the two end panels.
    for (const z of [back + 0.41, front - 0.41]) {
      const y = 1.24;
      const x =
        side * (L.cabinFoot + ((L.cabinHead - L.cabinFoot) * (y - 0.51)) / (L.eaves - 0.51));
      const lean = side * Math.atan2(L.cabinFoot - L.cabinHead, L.eaves - 0.51);
      t.add(
        new THREE.TorusGeometry(0.112, 0.02, 6, 22)
          .rotateY(Math.PI / 2)
          .rotateZ(lean)
          .translate(x + side * 0.004, y, z),
        BRASS
      );
      for (let k = 0; k < 6; k++) {
        const angle = (k / 6) * Math.PI * 2 + 0.3;
        t.rod(
          [x, y + 0.112 * Math.sin(angle), z + 0.112 * Math.cos(angle)],
          [x + side * 0.027, y + 0.112 * Math.sin(angle), z + 0.112 * Math.cos(angle)],
          0.008,
          '#8d6a26',
          5
        );
      }
    }
  }
  // Roof: cambered, with a lip over both ends.
  const across = range(-1, 1, 8);
  const crown = (u: number) => L.eaves + (L.roof - L.eaves) * (1 - u * u);
  t.sheet(
    [back - 0.05, front + 0.05].map((z) =>
      across.map((u): Vec => [u * (L.cabinHead + 0.012), crown(u), z])
    ),
    ROOF,
    () => [0, 1, 0]
  );
  // Both ends, up to the camber; the after one stands round the doors.
  for (const [z, face] of [
    [front, 1],
    [back, -1],
  ] as const) {
    t.sheet(
      [
        across.map((u): Vec => [u * L.cabinFoot, 0.42, z]),
        across.map((u): Vec => [u * L.cabinHead, crown(u) - 0.004, z]),
      ],
      GREEN,
      () => [0, 0, face],
      false
    );
    t.sheet(
      [
        across.map((u): Vec => [u * (L.cabinHead + 0.012), crown(u) - 0.05, z + face * 0.05]),
        across.map((u): Vec => [u * (L.cabinHead + 0.012), crown(u), z + face * 0.05]),
      ],
      CREAM,
      () => [0, 0, face],
      false
    );
  }
  // The fore end's red panel in its cream line.
  t.box([1.34, 0.66, 0.012], [0, 1.02, front + 0.004], CREAM);
  t.box([1.3, 0.62, 0.012], [0, 1.02, front + 0.007], RED);
  // The doors: two painted leaves, folded back flat, and the dark way in between.
  const z = back - 0.012;
  t.box([0.62, 1.02, 0.02], [0, 1.03, back - 0.004], '#0f1312');
  for (const side of [-1, 1]) {
    const x = side * 0.545;
    t.box([0.4, 1.0, 0.03], [x, 1.04, z - 0.016], GREEN);
    t.picture('door', [
      [x + 0.185, 0.56, z - 0.033],
      [x - 0.185, 0.56, z - 0.033],
      [x - 0.185, 1.52, z - 0.033],
      [x + 0.185, 1.52, z - 0.033],
    ]);
    t.box([0.02, 0.09, 0.03], [side * 0.36, 1.05, z - 0.04], BRASS);
  }
  // The slide over them, on its runners.
  t.sheet(
    [back - 0.07, back + 0.62].map((at) =>
      range(-1, 1, 4).map((u): Vec => [u * 0.36, crown(u * 0.4) + 0.075, at])
    ),
    RED,
    () => [0, 1, 0]
  );
  t.box([0.72, 0.075, 0.02], [0, crown(0.2) + 0.03, back - 0.062], CREAM);
  t.box([0.72, 0.075, 0.02], [0, crown(0.2) + 0.03, back + 0.62], RED);
  for (const side of [-1, 1])
    t.box([0.02, 0.09, 1.3], [side * 0.365, crown(0.42) + 0.03, back + 0.6], CREAM);
}

function roofGoods(t: BoatParts) {
  const roof = (x: number) => L.eaves + (L.roof - L.eaves) * (1 - (x / (L.cabinHead + 0.012)) ** 2);
  // The range's chimney: black iron with three brass bands and a brass chain.
  const cx = 0.52;
  const cz = -4.02;
  const cy = roof(cx);
  t.rod([cx, cy - 0.03, cz], [cx, cy + 0.05, cz], 0.1, '#6d7473', 14, 0.088);
  t.rod([cx, cy + 0.04, cz], [cx, cy + 0.56, cz], 0.068, '#15181a', 14, 0.072);
  for (const y of [0.16, 0.31, 0.46])
    t.rod([cx, cy + y, cz], [cx, cy + y + 0.035, cz], 0.0755, BRASS, 14);
  t.lathe(
    [
      [0.072, 0.55],
      [0.094, 0.58],
      [0.094, 0.6],
      [0.06, 0.6],
      [0.052, 0.4],
    ],
    [cx, cy, cz],
    '#1b1f21',
    14
  );
  t.tube(
    [
      [cx - 0.07, cy + 0.48, cz],
      [cx - 0.16, cy + 0.2, cz + 0.02],
      [cx - 0.26, cy + 0.04, cz + 0.05],
    ],
    0.007,
    BRASS,
    4
  );
  // The painted water can, its handle and its spout.
  const wx = -0.12;
  const wz = -3.55;
  const wy = roof(wx) - 0.004;
  const can = (from: number, to: number, r0: number, r1: number, colour: string) =>
    t.rod([wx, wy + from, wz], [wx, wy + to, wz], r0, colour, 16, r1);
  can(0, 0.05, 0.135, 0.135, RED);
  can(0.05, 0.2, 0.132, 0.122, GREEN);
  can(0.2, 0.235, 0.124, 0.12, CREAM);
  can(0.235, 0.33, 0.118, 0.07, RED);
  can(0.33, 0.37, 0.078, 0.078, BRASS);
  for (let k = 0; k < 7; k++) {
    const angle = (k / 7) * Math.PI * 2;
    t.round(
      [wx + 0.127 * Math.cos(angle), wy + 0.125, wz + 0.127 * Math.sin(angle)],
      [0.026, 0.026, 0.026],
      k % 2 ? '#e8d8b0' : '#b5392a'
    );
  }
  t.rod([wx + 0.1, wy + 0.1, wz + 0.02], [wx + 0.27, wy + 0.36, wz + 0.05], 0.026, GREEN, 8, 0.018);
  t.tube(
    [
      [wx, wy + 0.36, wz - 0.06],
      [wx, wy + 0.47, wz],
      [wx, wy + 0.36, wz + 0.06],
    ],
    0.011,
    RED,
    5
  );
  // A dipper's handle, a boat shaft and a mop laid along the roof.
  const px = -0.52;
  const py = roof(px) + 0.03;
  t.rod([px, py, -4.45], [px, py, -1.62], 0.018, '#b89d68', 6);
  t.rod([px, py, -1.7], [px, py + 0.01, -1.5], 0.02, IRON, 6, 0.006);
  t.rod([px + 0.09, py + 0.01, -3.9], [px + 0.1, py + 0.012, -2.2], 0.015, RED, 6);
  t.rod([px + 0.1, py + 0.015, -2.24], [px + 0.1, py + 0.015, -1.96], 0.035, '#ddd6c2', 8, 0.055);
  // A brass mushroom vent, no bigger than a hand.
  const vy = roof(0.15);
  t.rod([0.15, vy - 0.02, -2.3], [0.15, vy + 0.035, -2.3], 0.03, BRASS, 8);
  t.lathe(
    [
      [0.066, 0.032],
      [0.056, 0.052],
      [0.02, 0.066],
      [0, 0.068],
    ],
    [0.15, vy, -2.3],
    BRASS
  );
  // The lock windlass, left where the hand falls on it.
  const y = roof(0.2) + 0.018;
  t.rod([0.2, y, -2.95], [0.27, y, -3.22], 0.014, '#59605f', 6);
  t.rod([0.27, y, -3.22], [0.36, y, -3.2], 0.016, '#8d9593', 6);
}

function hold(t: BoatParts) {
  const [from, to] = [L.open[0], L.sheet[1]];
  const zs = range(from, to, 8);
  for (const side of [-1, 1]) {
    const x = side * L.holdHalf;
    // The inside of the hull: boards, with the steel's knees standing on them.
    t.sheet(
      zs.map((z): Vec[] => [
        [side * (half(z) - 0.11), gunwale(z) + 0.012, z],
        [x, gunwale(z) - 0.02, z],
        [x, L.floor, z],
      ]),
      (_, j) => (j ? OLD_OAK : TAR_WORN),
      () => [-side, 0.2, 0],
      false
    );
    for (const z of range(from + 0.35, L.open[1] - 0.25, 4))
      t.box([0.05, 0.56, 0.06], [x - side * 0.024, 0.16, z], '#3a3531');
    // The side cloth along the open hold, laced to the gunwale and rolled at its top.
    const top = (z: number): Vec => [
      side * (half(z) - 0.13 + 0.006 * Math.sin(z * 9)),
      gunwale(z) + 0.17 + 0.008 * Math.sin(z * 5.3 + side),
      z,
    ];
    const run = range(L.open[0] + 0.02, L.open[1] + 0.05, 14);
    for (const face of [1, -1])
      t.sheet(
        run.map((z): Vec[] => {
          const [cx, cy] = top(z);
          return [
            [side * (half(z) - 0.095) + side * face * 0.006, gunwale(z), z],
            [cx + side * face * 0.006, cy, z],
          ];
        }),
        CLOTH_LIGHT,
        () => [side * face, 0.1, 0]
      );
    t.tube(run.filter((_, i) => i % 2 === 0).map(top), 0.03, CLOTH, 6, 14);
    for (const z of range(L.open[0] + 0.25, L.open[1] - 0.15, 6))
      t.rod(
        [side * (half(z) - 0.05), gunwale(z) + 0.012, z],
        [top(z)[0] + side * 0.03, top(z)[1], z + 0.06],
        0.007,
        LINE,
        4
      );
  }
  // Floor boards along the hold.
  for (let i = 0; i < 7; i++)
    t.box(
      [0.255, 0.03, L.open[1] - L.open[0] + 0.2],
      [(i - 3) * 0.265, L.floor - 0.015, (L.open[0] + L.open[1]) / 2 + 0.1],
      ['#6b563b', '#5f4c35', '#74603f'][i % 3]
    );
}

/** The cratch, its sheet and the plank that carries it. */
function sheeted(t: BoatParts) {
  const [from, to] = L.sheet;
  const ridge = 1.44;
  const section = (z: number, sag: number): Vec[] => {
    const w = half(z) - 0.02;
    const y = gunwale(z) + 0.02;
    const points: Vec[] = [];
    for (const side of [-1, 1]) {
      const run = range(0, 1, 5).map((u): Vec => {
        const x = w + (0.17 - w) * u;
        return [side * x, y + (ridge - y) * u - sag * 4 * u * (1 - u), z];
      });
      points.push(...(side < 0 ? run : run.reverse()));
    }
    return points;
  };
  const zs = range(from, to, 12);
  t.sheet(
    zs.map((z, i) => section(z, i % 3 === 0 ? 0.012 : 0.034)),
    CLOTH,
    (at) => [at.x, 0.8, 0]
  );
  // The skirt of the sheet, over the gunwale.
  for (const side of [-1, 1])
    t.sheet(
      zs.map((z): Vec[] => [
        [side * (half(z) - 0.02), gunwale(z) + 0.022, z],
        [side * (half(z) + 0.012), gunwale(z) + 0.015, z],
        [side * (half(z) + 0.036), gunwale(z) - 0.09 - 0.012 * Math.sin(z * 11), z],
      ]),
      CLOTH,
      () => [side, 0.5, 0]
    );
  // Its after end hangs down square, laced in the middle.
  const end = section(from, 0.012);
  t.sheet(
    [end, end.map(([x]): Vec => [x, gunwale(from) - 0.02, from - 0.015])],
    CLOTH_LIGHT,
    () => [0, 0, -1],
    false
  );
  for (const y of range(0.7, 1.3, 4)) {
    t.rod([-0.05, y, from - 0.02], [0.05, y + 0.05, from - 0.02], 0.007, LINE, 4);
    t.rod([0.05, y, from - 0.022], [-0.05, y + 0.05, from - 0.022], 0.007, LINE, 4);
  }
  // White strings, over the ridge and down to the gunwale's rings.
  for (const z of [from + 0.1, from + 0.75, from + 1.4, to - 0.22]) {
    // Over the plank, not through it.
    const over = section(z, -0.012).map(
      ([x, y]): Vec => [x, Math.abs(x) < 0.2 ? ridge + 0.05 : y + 0.01, z]
    );
    t.tube(
      [[-half(z) - 0.045, gunwale(z) - 0.06, z], ...over, [half(z) + 0.045, gunwale(z) - 0.06, z]],
      0.0105,
      LINE,
      5,
      26
    );
  }
  // The running plank along the ridge.
  t.box([0.3, 0.04, to - from + 0.55], [0, ridge + 0.02, (from + to) / 2 - 0.22], OAK);
  t.box([0.3, 0.012, 0.05], [0, ridge + 0.045, from - 0.46], CREAM);
  // The cratch board, painted, its frame, and the block it leans on.
  const w = half(to) - 0.02;
  const y = gunwale(to);
  const board = (inset: number, z: number): Vec[] => [
    [-w + inset, y + inset * 0.5, z],
    [w - inset, y + inset * 0.5, z],
    [0.18 - inset * 0.3, ridge + 0.03 - inset, z],
    [-0.18 + inset * 0.3, ridge + 0.03 - inset, z],
  ];
  const back = board(0, to + 0.03);
  t.sheet(
    [
      [back[0], back[1]],
      [back[3], back[2]],
    ],
    GREEN,
    () => [0, 0, 1],
    false
  );
  const rim = board(0, to + 0.035);
  for (let i = 0; i < 4; i++) t.rod(rim[i], rim[(i + 1) % 4], 0.026, CREAM, 6);
  const face = board(0.07, to + 0.036);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(face.flat(), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  PlotGeometry.prototype.add.call(t, g, '#ffffff');
  const [x0, x1, y0, y1] = [face[0][0], face[1][0], face[0][1], face[2][1]];
  g.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(
      face.flatMap(([px, py]) =>
        boatPaintUv('cratch', (px - x0) / (x1 - x0), (py - y0) / (y1 - y0))
      ),
      2
    )
  );
}

function ends(t: BoatParts) {
  deck(
    t,
    STATIONS.filter((z) => z >= 3.94),
    0.05
  );
  deck(t, [...STATIONS.filter((z) => z < -4.6)], 0.02);
  CANAL_BOAT_DOLLIES.forEach((at) => dolly(t, at));
  // A hatch forward, and the bow fender of plaited rope on its two chains.
  const hz = 4.5;
  t.rolled([0.62, 0.07, 0.44], [-0.02, deckAt(hz) + 0.07, hz], GREEN, 0.02);
  t.box([0.66, 0.02, 0.48], [-0.02, deckAt(hz) + 0.11, hz], CREAM);
  t.box([0.6, 0.012, 0.42], [-0.02, deckAt(hz) + 0.124, hz], RED);
  const stem = gunwale(6.44);
  t.tube(
    [
      [-0.2, stem - 0.13, 6.34],
      [-0.08, stem - 0.17, 6.47],
      [0.08, stem - 0.17, 6.47],
      [0.2, stem - 0.13, 6.34],
    ],
    0.058,
    '#4b443a',
    8,
    12
  );
  // The stern's button fender, and the guard rail round the counter.
  t.rod(
    [0, gunwale(-6.4) - 0.16, -6.45],
    [0, gunwale(-6.4) - 0.16, -6.58],
    0.13,
    '#4b443a',
    12,
    0.1
  );
  // A step under the doors.
  t.box([0.6, 0.05, 0.2], [0, deckAt(-4.9) + 0.03, -4.89], OAK);
}

/** Everything of the boat that does not move on it. */
export function createNarrowboatBody(): THREE.BufferGeometry {
  const t = new BoatParts();
  hull(t);
  ends(t);
  hold(t);
  sheeted(t);
  cabin(t);
  roofGoods(t);
  const geometry = t.finish({ keepIndices: true });
  geometry.name = 'canal-boat-body';
  return geometry;
}

/** The four panes and the way into the lit cabin. */
export function createNarrowboatGlass(): THREE.BufferGeometry {
  const t = new BoatParts();
  const [back, front] = L.cabin;
  for (const side of [-1, 1])
    for (const z of [back + 0.41, front - 0.41]) {
      const y = 1.24;
      const x =
        side * (L.cabinFoot + ((L.cabinHead - L.cabinFoot) * (y - 0.51)) / (L.eaves - 0.51));
      const lean = side * Math.atan2(L.cabinFoot - L.cabinHead, L.eaves - 0.51);
      t.add(
        new THREE.CircleGeometry(0.105, 20)
          .rotateY((side * Math.PI) / 2)
          .rotateZ(lean)
          .translate(x + side * 0.007, y, z),
        '#ffffff'
      );
    }
  const geometry = t.finish({ keepIndices: true });
  geometry.name = 'canal-boat-glass';
  return geometry;
}

/** The rudder's post, its swan neck and the tiller, about the rudder's own axis. */
export function createNarrowboatTiller(): THREE.BufferGeometry {
  const t = new BoatParts();
  const at = (y: number, z: number): Vec => [0, y, z - L.rudder];
  const foot = deckAt(L.rudder);
  t.rod(at(foot - 0.01, L.rudder), at(foot + 0.05, L.rudder), 0.075, '#4b5254', 12, 0.06);
  t.rod(at(-0.3, L.rudder), at(foot + 0.32, L.rudder), 0.036, IRON, 10);
  // Red and cream turns up the neck, as the boatmen paint them.
  const neck = new THREE.CatmullRomCurve3(
    [
      at(foot + 0.3, L.rudder),
      at(foot + 0.52, L.rudder + 0.02),
      at(1.27, L.rudder + 0.22),
      at(1.38, L.rudder + 0.42),
    ].map((q) => new THREE.Vector3(...q))
  );
  const turns = 9;
  for (let i = 0; i < turns; i++) {
    const a = neck.getPoint(i / turns);
    const b = neck.getPoint((i + 1) / turns);
    t.rod(a.toArray(), b.toArray(), 0.034, i % 2 ? RED : CREAM, 10);
  }
  t.rod(at(1.375, L.rudder + 0.4), at(1.425, -5.36), 0.02, BRASS, 10, 0.018);
  t.rod(at(1.422, -5.38), at(1.437, -5.06), 0.021, '#7a5530', 10, 0.026);
  t.round(at(1.438, -5.045), [0.03, 0.03, 0.03], '#7a5530');
  // The blade, just seen through the water.
  t.box([0.03, 0.5, 0.62], at(-0.2, L.rudder - 0.25), TAR);
  const geometry = t.finish({ keepIndices: true });
  geometry.name = 'canal-boat-tiller';
  return geometry;
}
