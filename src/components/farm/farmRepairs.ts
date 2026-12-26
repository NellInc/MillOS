/**
 * The farmyard's own faults put right (endFarm), in the plots' meshes: a grindstone
 * that could turn, the cottage's chimney in old brick with a clay pot, and a kitchen
 * door made of boards. Farm-local metres.
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import type { GardenPlot } from '../garden/gardenPlot';
import { PLANT, SPECIES } from '../garden/plantMarks';

const chance = (n: number, k: number) => {
  const v = Math.sin(n * 57.31 + k * 113.7) * 43758.5453;
  return v - Math.floor(v);
};
const tinted = (hex: string, tone: number) =>
  `#${new THREE.Color(hex).multiplyScalar(tone).getHexString()}`;

const OAK = '#6b553d',
  OAK_DARK = '#4a3a2a',
  IRON = '#2e3133';

/**
 * A treadle-less grindstone, turned by hand: a sandstone wheel on an iron axle
 * between the rails of an oak stand, its foot in a trough of water. The axle lies
 * along x, so the wheel shows its face to the lane at `turned` radians.
 */
export function grindstone(g: PlotGeometry, x: number, z: number, turned: number) {
  const [c, s] = [Math.cos(turned), Math.sin(turned)];
  const at = (a: number, y: number, b: number): [number, number, number] => [
    x + a * c + b * s,
    y,
    z - a * s + b * c,
  ];
  const put = (part: THREE.BufferGeometry, colour: string) =>
    g.add(part.rotateY(turned).translate(x, 0, z), colour);
  const HUB = 0.76,
    WHEEL = 0.33;
  for (const side of [-1, 1]) {
    // A rail on two splayed legs, the legs pegged under it.
    put(new THREE.BoxGeometry(0.07, 0.09, 1.16).translate(side * 0.155, HUB - 0.075, 0), OAK);
    for (const end of [-1, 1])
      g.beam(
        at(side * 0.15, HUB - 0.09, end * 0.42),
        at(side * 0.25, 0, end * 0.55),
        0.075,
        end === side ? OAK : tinted(OAK, 0.88)
      );
    g.beam(at(side * 0.215, 0.27, -0.49), at(side * 0.215, 0.27, 0.49), 0.045, OAK_DARK);
    // The axle runs in an iron strap over each rail.
    put(new THREE.BoxGeometry(0.075, 0.05, 0.11).translate(side * 0.155, HUB - 0.008, 0), IRON);
  }
  for (const end of [-1, 1])
    put(new THREE.BoxGeometry(0.38, 0.055, 0.06).translate(0, HUB - 0.1, end * 0.53), OAK_DARK);

  // The stone: worn a little hollow, darker where it has been wet.
  const wheel = new THREE.LatheGeometry(
    [
      [0.045, -0.044],
      [WHEEL - 0.018, -0.044],
      [WHEEL, -0.03],
      [WHEEL - 0.006, 0],
      [WHEEL, 0.03],
      [WHEEL - 0.018, 0.044],
      [0.045, 0.044],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    36
  )
    .rotateZ(-Math.PI / 2)
    .translate(0, HUB, 0);
  put(wheel.toNonIndexed(), '#b09a76');
  const paint = g.parts[g.parts.length - 1].getAttribute('color');
  const place = g.parts[g.parts.length - 1].getAttribute('position');
  for (let i = 0; i < paint.count; i++) {
    const [px, py, pz] = [place.getX(i), place.getY(i), place.getZ(i)];
    const wet = 1 - 0.42 * THREE.MathUtils.smoothstep(HUB - 0.08 - py, 0, 0.16);
    const spot = 0.94 + 0.1 * chance(Math.round(px * 90 + pz * 130), Math.round(py * 110));
    const t = wet * spot;
    paint.setXYZ(i, paint.getX(i) * t, paint.getY(i) * t, paint.getZ(i) * t * (0.94 + 0.06 * wet));
  }
  const rod = (r: number, long: number, a: number) =>
    new THREE.CylinderGeometry(r, r, long, 10).rotateZ(Math.PI / 2).translate(a, HUB, 0);
  put(rod(0.016, 0.62, 0.04), IRON);
  // Plates and nuts hold the stone on its axle.
  for (const side of [-1, 1]) put(rod(0.062, 0.014, side * 0.05), IRON);
  // The crank and its wooden handle, left where the last hand let go.
  const k = -0.7,
    arm = 0.24;
  const [ky, kz] = [HUB + Math.sin(k) * arm, Math.cos(k) * arm];
  g.beam(at(0.34, HUB, 0), at(0.34, ky, kz), 0.026, IRON);
  put(
    new THREE.CylinderGeometry(0.02, 0.024, 0.14, 8).rotateZ(Math.PI / 2).translate(0.42, ky, kz),
    '#8f6f47'
  );

  // The trough hangs from the rails, water in it to the stone's foot.
  put(new THREE.BoxGeometry(0.19, 0.03, 0.56).translate(0, HUB - 0.42, 0), OAK_DARK);
  for (const side of [-1, 1]) {
    put(new THREE.BoxGeometry(0.022, 0.15, 0.56).translate(side * 0.095, HUB - 0.345, 0), OAK);
    put(new THREE.BoxGeometry(0.19, 0.15, 0.022).translate(0, HUB - 0.345, side * 0.28), OAK);
    for (const end of [-1, 1])
      put(
        new THREE.BoxGeometry(0.012, 0.3, 0.03).translate(side * 0.114, HUB - 0.24, end * 0.2),
        IRON
      );
  }
  put(new THREE.BoxGeometry(0.17, 0.004, 0.54).translate(0, HUB - 0.305, 0), '#4d5a55');
}

/** The cottage stands here; the model's own metres are from this point. */
const COTTAGE = [-10, 12] as const;
const SHAFT = { x0: -1.363, x1: -0.611, z0: -1.549, z1: -0.845, foot: 3.5, top: 4.98 } as const;
const BRICKS = [
  '#8d4f3c',
  '#96583f',
  '#7f4636',
  '#9c6247',
  '#87503f',
  '#74443a',
  '#a06a4d',
] as const;
const LIME = '#a39a8a';

/**
 * Bricks laid in lime round the chimney the model was delivered with, whose own are
 * toy red in joints two fingers wide. Header and stretcher take turns along a course.
 */
export function cottageChimney(g: PlotGeometry) {
  const p: number[] = [],
    n: number[] = [],
    c: number[] = [];
  const colour = new THREE.Color();
  const soot = new THREE.Color('#2f2926');
  const [ox, oz] = COTTAGE;
  type Wall = {
    u: number;
    long: number;
    to: (a: number) => [number, number];
    out: [number, number];
  };
  const ring = (grow: number): Wall[] => {
    const x0 = ox + SHAFT.x0 - grow,
      x1 = ox + SHAFT.x1 + grow,
      z0 = oz + SHAFT.z0 - grow,
      z1 = oz + SHAFT.z1 + grow;
    return [
      { u: 0, long: x1 - x0, to: (a) => [x1 - a, z0], out: [0, -1] },
      { u: 1, long: x1 - x0, to: (a) => [x0 + a, z1], out: [0, 1] },
      { u: 2, long: z1 - z0, to: (a) => [x0, z0 + a], out: [-1, 0] },
      { u: 3, long: z1 - z0, to: (a) => [x1, z1 - a], out: [1, 0] },
    ];
  };
  const face = (w: Wall, a0: number, a1: number, y0: number, y1: number, tone: THREE.Color) => {
    const [ax, az] = w.to(a0),
      [bx, bz] = w.to(a1);
    const quad = [
      [ax, y0, az],
      [ax, y1, az],
      [bx, y1, bz],
      [ax, y0, az],
      [bx, y1, bz],
      [bx, y0, bz],
    ];
    // Whichever way it was given, it faces out.
    const turn = (bx - ax) * w.out[1] - (bz - az) * w.out[0];
    const order = turn > 0 ? [0, 2, 1, 3, 5, 4] : [0, 1, 2, 3, 4, 5];
    for (const i of order) {
      p.push(...quad[i]);
      n.push(w.out[0], 0, w.out[1]);
      c.push(tone.r, tone.g, tone.b);
    }
  };
  const JOINT = 0.011,
    COURSE = 0.074;
  const course = (walls: Wall[], y: number, row: number) => {
    const smoke = 0.62 * THREE.MathUtils.smoothstep(y, SHAFT.top - 0.5, SHAFT.top + 0.12);
    for (const w of walls) {
      const lime = colour
        .set(LIME)
        .multiplyScalar(0.86 + 0.16 * chance(row, w.u))
        .lerp(soot, smoke * 0.8)
        .clone();
      face(w, 0, w.long, y, y + JOINT, lime);
      // Three stretchers and the headers between them, half a brick on in the next course.
      const unit = w.long / 3;
      let a = row % 2 ? -unit * 0.5 : 0;
      for (let i = 0; a < w.long - 0.005; i++) {
        const wide =
          unit * ((i + row) % 2 ? 0.36 : 0.64) * (0.97 + 0.06 * chance(row * 7 + i, w.u));
        const from = Math.max(0, a),
          to = Math.min(w.long, a + wide);
        a += wide;
        if (to - from < 0.02) {
          if (to > from) face(w, from, to, y + JOINT, y + COURSE, lime);
          continue;
        }
        const inner = from > 0 ? from + JOINT : from;
        if (from > 0) face(w, from, inner, y + JOINT, y + COURSE, lime);
        const pick = chance(row * 31 + i, w.u + 3);
        colour
          .set(BRICKS[Math.floor(pick * BRICKS.length)])
          .multiplyScalar(0.86 + 0.26 * chance(row * 13 + i, w.u + 8));
        // Lichen on the weather side, soot from the pot down.
        if (chance(row * 5 + i, w.u + 17) > 0.86) colour.lerp(new THREE.Color('#a8a184'), 0.42);
        face(w, inner, to, y + JOINT, y + COURSE, colour.lerp(soot, smoke * (0.5 + 0.5 * pick)));
      }
    }
  };
  const shaft = ring(0);
  const rows = Math.round((SHAFT.top - SHAFT.foot) / COURSE);
  for (let row = 0; row < rows; row++) course(shaft, SHAFT.foot + row * COURSE, row);
  // Two courses step out under the cap, each on a ledge of its own.
  [0.024, 0.048].forEach((grow, k) => {
    const y = SHAFT.foot + (rows + k) * COURSE;
    course(ring(grow), y, rows + k);
    g.box(
      [SHAFT.x1 - SHAFT.x0 + grow * 2 - 0.002, 0.006, SHAFT.z1 - SHAFT.z0 + grow * 2 - 0.002],
      [ox + (SHAFT.x0 + SHAFT.x1) / 2, y + 0.003, oz + (SHAFT.z0 + SHAFT.z1) / 2],
      '#5e463c'
    );
  });
  const walls = new THREE.BufferGeometry();
  walls.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  walls.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  walls.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((p.length / 3) * 2), 2));
  walls.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.parts.push(walls);

  // A clay pot bedded in mortar on the cap.
  const [px, pz] = [ox + (SHAFT.x0 + SHAFT.x1) / 2, oz + (SHAFT.z0 + SHAFT.z1) / 2];
  const lathe = (points: [number, number][], sides = 18) =>
    new THREE.LatheGeometry(
      points.map(([r, y]) => new THREE.Vector2(r, y)),
      sides
    ).translate(px, 5.225, pz);
  g.add(
    lathe([
      [0.23, 0],
      [0.19, 0.045],
      [0.12, 0.07],
    ]),
    '#8f887a'
  );
  g.add(
    lathe([
      [0.135, 0.04],
      [0.118, 0.3],
      [0.142, 0.315],
      [0.146, 0.35],
      [0.128, 0.37],
      [0.102, 0.36],
      [0.094, 0.2],
    ]),
    '#a4654a'
  );
  const pot = g.parts[g.parts.length - 1];
  const paint = pot.getAttribute('color'),
    height = pot.getAttribute('position');
  for (let i = 0; i < paint.count; i++) {
    colour.setRGB(paint.getX(i), paint.getY(i), paint.getZ(i));
    colour
      .lerp(soot, 0.7 * THREE.MathUtils.smoothstep(height.getY(i), 5.4, 5.6))
      .toArray(paint.array, i * 3);
  }
}

/** The kitchen door: its middle and foot on the wall that looks along -z. */
const DOOR = { x: -9.775, foot: 0.195, head: 1.835, half: 0.415, face: 9.688 } as const;

/** Six old boards on ledges, on strap hinges in an oak frame, worn green paint; the model's plain slab is behind. */
export function kitchenDoor(g: PlotGeometry) {
  const { x, foot, head, half, face } = DOOR;
  const FRAME = '#7a6a52';
  const tall = head - foot;
  for (const side of [-1, 1])
    g.box(
      [0.085, tall + 0.09, 0.075],
      [x + side * (half + 0.03), foot + (tall + 0.09) / 2, face - 0.012],
      FRAME
    );
  g.box([half * 2 + 0.24, 0.1, 0.085], [x, head + 0.06, face - 0.017], tinted(FRAME, 0.92));
  // The dark behind the boards shows in the gaps between them.
  g.box([half * 2 - 0.02, tall, 0.01], [x, foot + tall / 2, face], '#1f211c');
  const BOARDS = 6,
    wide = (half * 2 - 0.028) / BOARDS;
  for (let i = 0; i < BOARDS; i++) {
    const tone = 0.86 + 0.24 * chance(i, 3);
    const at = x - half + 0.014 + (i + 0.5) * wide;
    const board = new THREE.BoxGeometry(wide - 0.007, tall - 0.02, 0.024, 1, 6, 1).translate(
      at,
      foot + 0.008 + tall / 2,
      face - 0.015
    );
    g.add(board, tinted('#5d7560', tone));
    // Paint is gone at the foot, where the rain comes back up off the step.
    const paint = board.getAttribute('color'),
      place = board.getAttribute('position');
    const bare = new THREE.Color('#7d7059');
    const c = new THREE.Color();
    for (let k = 0; k < paint.count; k++) {
      const up = (place.getY(k) - foot) / tall;
      const worn =
        0.75 * (1 - THREE.MathUtils.smoothstep(up + 0.16 * (chance(i, k + 7) - 0.5), 0.02, 0.26));
      c.setRGB(paint.getX(k), paint.getY(k), paint.getZ(k))
        .lerp(bare, worn)
        .toArray(paint.array, k * 3);
    }
  }
  // Two long strap hinges on the left, each on its pin, and a thumb latch on the right.
  for (const y of [foot + 0.3, head - 0.3]) {
    g.box([0.5, 0.034, 0.008], [x + half - 0.27, y, face - 0.031], IRON);
    g.box([0.05, 0.05, 0.008], [x + half - 0.54, y, face - 0.031], IRON);
    g.add(
      new THREE.CylinderGeometry(0.013, 0.013, 0.075, 8).translate(
        x + half + 0.004,
        y,
        face - 0.052
      ),
      IRON
    );
    for (const dx of [0.06, 0.22, 0.38])
      g.add(
        new THREE.CylinderGeometry(0.009, 0.011, 0.008, 6)
          .rotateX(Math.PI / 2)
          .translate(x + half - dx, y, face - 0.039),
        '#45494a'
      );
  }
  const lx = x - half + 0.075,
    ly = foot + 0.83;
  g.box([0.036, 0.19, 0.006], [lx, ly, face - 0.03], IRON);
  g.beam([lx, ly + 0.065, face - 0.036], [lx, ly + 0.05, face - 0.075], 0.014, IRON);
  g.beam([lx, ly + 0.05, face - 0.075], [lx, ly - 0.055, face - 0.075], 0.014, IRON);
  g.beam([lx, ly - 0.055, face - 0.075], [lx, ly - 0.07, face - 0.036], 0.014, IRON);
  g.box([0.15, 0.016, 0.01], [lx + 0.03, ly + 0.11, face - 0.034], IRON);
}

/** A barrow's wheel: an iron tyre on a wooden rim, six spokes and a hub, its axle along x. */
export function barrowWheel(g: PlotGeometry, [x, y, z]: readonly [number, number, number]) {
  const ring = (r: number, tube: number, sides: number) =>
    new THREE.TorusGeometry(r, tube, sides, 22).rotateY(Math.PI / 2).translate(x, y, z);
  g.add(ring(0.205, 0.022, 6), '#8f3a2b');
  g.add(ring(0.229, 0.011, 5), IRON);
  g.add(
    new THREE.CylinderGeometry(0.038, 0.038, 0.1, 10).rotateZ(Math.PI / 2).translate(x, y, z),
    '#7b3226'
  );
  g.add(
    new THREE.CylinderGeometry(0.012, 0.012, 0.66, 8).rotateZ(Math.PI / 2).translate(x, y, z),
    IRON
  );
  for (let k = 0; k < 6; k++) {
    const a = 0.3 + (k * Math.PI) / 3;
    g.beam([x, y, z], [x, y + Math.sin(a) * 0.2, z + Math.cos(a) * 0.2], 0.02, '#94402f');
  }
}

/**
 * A foxglove: a rosette of soft leaves on the ground, a stem no thicker than a finger
 * that leans a little, and bells hanging on it from half its height to the buds at its tip.
 */
export function foxglove(
  g: GardenPlot,
  [x, y, z]: readonly [number, number, number],
  turned: number,
  high: number,
  colour: string
) {
  const [dx, dz] = [Math.cos(turned) * 0.07, Math.sin(turned) * 0.07];
  const at = (t: number): [number, number, number] => [x + dx * t, y + high * t, z + dz * t];
  g.leaves([x, y + 0.075, z], [0.17, 0.085, 0.17], '#6b8550', SPECIES.rose);
  const from = new THREE.Vector3(...at(0)),
    to = new THREE.Vector3(...at(0.93));
  const stem = new THREE.CylinderGeometry(0.0025, 0.0065, to.distanceTo(from), 5);
  stem.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      to.clone().sub(from).normalize()
    )
  );
  g.add(stem.translate(...from.add(to).multiplyScalar(0.5).toArray()), '#6d8a4a');
  // The spike of bells is drawn round the stem, buds over its end.
  if (!g.planted) return;
  const bell = new THREE.Color(colour);
  g.marks.add(
    PLANT.spike,
    SPECIES.spire,
    at(0.755),
    [0.1, high * 0.44, 0.1],
    [bell.r, bell.g, bell.b],
    [dx, high, dz]
  );
}

/**
 * What hens leave on the ground they scratch: straw thrown about, a few stones turned up, a
 * feather or two, and the low rims of their dust baths. `x`, `z` is the middle of their ground.
 */
export function henScrape(g: PlotGeometry, x: number, z: number, halfX: number, halfZ: number) {
  const flat = (n: number, long: number, wide: number, colour: string) => {
    const a = chance(n, 1) * Math.PI * 2,
      out = Math.sqrt(chance(n, 2));
    const part = new THREE.PlaneGeometry(long, wide)
      .rotateX(-Math.PI / 2)
      .rotateZ((chance(n, 3) - 0.5) * 0.16)
      .rotateY(chance(n, 4) * Math.PI);
    g.add(
      part.translate(
        x + Math.cos(a) * out * halfX,
        0.034 + 0.01 * chance(n, 5),
        z + Math.sin(a) * out * halfZ
      ),
      colour
    );
  };
  for (let n = 0; n < 88; n++)
    flat(n, 0.09 + 0.16 * chance(n, 6), 0.007, tinted('#c2a463', 0.6 + 0.45 * chance(n, 7)));
  for (let n = 100; n < 105; n++) flat(n, 0.075, 0.02, n % 2 ? '#e4ddcf' : '#a5623a');
  for (let n = 200; n < 213; n++) {
    const a = chance(n, 1) * Math.PI * 2,
      out = Math.sqrt(chance(n, 2)),
      r = 0.022 + 0.034 * chance(n, 3) ** 2;
    g.add(
      new THREE.IcosahedronGeometry(r, 1)
        .scale(1.3, 0.62, 1)
        .rotateY(n)
        .translate(x + Math.cos(a) * out * halfX, 0.03 + r * 0.2, z + Math.sin(a) * out * halfZ),
      tinted('#8b8272', 0.75 + 0.4 * chance(n, 4))
    );
  }
}
