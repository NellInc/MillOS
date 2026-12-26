import * as THREE from 'three';
import { MILL_BANK } from '../../constants/millBank';
import { millOn } from '../../constants/millFinish';
import { PROCESS_GALLERY_POST_X, SITE_LAYOUT } from '../../constants/siteLayout';
import type { SpoutPoint } from '../../simulation/spoutRuns';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { SIFTER_SUSPENSION } from '../machines/sifterSuspension';
import { GRAIN_GLASS_LENGTH, LIFT_GLASS_FOOT } from './grainGlass';
import { FAN_SPREADS, SPOUT_FAN, type SpoutFan } from './spoutFan';

/**
 * WHAT HOLDS THE FAN UP (B9): one beam on the sifters' gantries, one bridge hung
 * from two roof trusses, a bracket on each gallery post, and the receivers the
 * pipes run into. A few strong frames in the machines' own paint, one draw, in
 * place of a pair of rods every four metres.
 */
const PAINT = {
  enamel: '#247773',
  deep: '#1b5553',
  bone: '#efe5c8',
  shade: '#d8caa4',
  // ART finMills: '#e9b356' goes when finMills is on for good
  brass: millOn(2) ? '#a1854c' : '#e9b356',
  iron: '#3b4a4d',
  steel: '#b7c2be',
} as const;

const { beam, crest, through, bridge, packing } = SPOUT_FAN;
/** Underside of a truss's bottom chord, and the two trusses the flour bridge hangs from. */
const TRUSS_UNDERSIDE = SITE_LAYOUT.factory.bounds.maxY - 3.2;
export const FAN_TRUSSES = [10, -10] as const;
const GALLERY_Z = SITE_LAYOUT.factory.zones.sifting;
/** Top of a sifter's gantry, and its front header and cross beams, about its centre. */
const GANTRY = {
  top: SITE_LAYOUT.datum.mezzanine + (7 + 0.7) * 0.5,
  column: 4.6 * 0.5,
  crossX: 3.6 * 0.5,
};
const BRIDGE = { half: 0.72, bottom: 13.93, top: 14.84, from: 10.1, to: -9.38, panels: 8 };
/**
 * The bars that carry the climbing pipes halfway: their height, the plane their posts
 * stand in, clear of the gallery's rail, and the deck's front edge the posts are bolted to.
 */
const BAR = { y: 10.7, z: 25.6, foot: 8.7, deckEdge: GALLERY_Z + 5.5 };
const CRADLE = { y: 13.52, z: 0.64, reach: 4.4, hangers: [-4.3, -1.6, 1.6, 4.3] };

/** A stretch of steel between two places, for whoever checks what it meets. */
export interface FanMember {
  readonly a: SpoutPoint;
  readonly b: SpoutPoint;
  readonly width: number;
}

const UP = new THREE.Vector3(0, 1, 0);

/** A turned part: `profile` in [radius, along], its axis from `at` toward `way`. */
function turned(
  g: PlotGeometry,
  at: THREE.Vector3,
  way: THREE.Vector3,
  profile: readonly (readonly [number, number])[],
  colour: string,
  sides = 12
) {
  g.add(
    new THREE.LatheGeometry(
      profile.map(([r, y]) => new THREE.Vector2(r, y)),
      sides
    )
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, way.clone().normalize()))
      .translate(at.x, at.y, at.z),
    colour
  );
}

/** A clip round a pipe at a share of its length. */
function strap(g: PlotGeometry, curve: THREE.CurvePath<THREE.Vector3>, t: number, radius: number) {
  const r = radius + 0.014;
  turned(
    g,
    curve.getPointAt(t),
    curve.getTangentAt(t),
    [
      [radius - 0.01, -0.03],
      [r, -0.03],
      [r, 0.03],
      [radius - 0.01, 0.03],
    ],
    PAINT.iron,
    8
  );
}

/** Where two lengths of pipe are clamped together: a band in the pipe's own grey. */
function joint(g: PlotGeometry, curve: THREE.CurvePath<THREE.Vector3>, t: number, radius: number) {
  turned(
    g,
    curve.getPointAt(t),
    curve.getTangentAt(t),
    [
      [radius - 0.01, -0.045],
      [radius + 0.026, 0],
      [radius - 0.01, 0.045],
    ],
    '#98a1a4',
    8
  );
}

/** Where along a curve a coordinate is first passed, 0 to 1. */
export function whereAt(
  curve: THREE.CurvePath<THREE.Vector3>,
  axis: 'x' | 'y' | 'z',
  value: number,
  from = 0
) {
  let before = curve.getPointAt(from)[axis] - value;
  const steps = 400;
  for (let i = 1; i <= steps; i++) {
    const t = from + ((1 - from) * i) / steps;
    const now = curve.getPointAt(t)[axis] - value;
    if (before === 0 || Math.sign(now) !== Math.sign(before)) return t;
    before = now;
  }
  return 1;
}

/** A receiver: a round body under a dished lid, a long cone below, two bands, a door. */
function receiver(g: PlotGeometry, at: SpoutPoint, foot: number, neck: number, face: 1 | -1) {
  const radius = 0.56;
  const [x, y, z] = at;
  const low = -0.6;
  const high = 0.58;
  const place = new THREE.Vector3(x, y, z);
  turned(
    g,
    place,
    UP,
    [
      [neck, foot - y],
      [neck + 0.012, foot - y + 0.16],
      [radius, low],
      [radius, high],
    ],
    PAINT.bone,
    18
  );
  turned(
    g,
    place,
    UP,
    [
      [radius + 0.05, high - 0.05],
      [radius + 0.05, high + 0.03],
      [radius * 0.6, high + 0.15],
      [0.17, high + 0.2],
      [0.17, high + 0.46],
      [0.27, high + 0.46],
      [0.27, high + 0.52],
      [0, high + 0.62],
    ],
    PAINT.enamel,
    18
  );
  for (const [dy, colour] of [
    [low + 0.02, PAINT.enamel],
    [high - 0.1, PAINT.brass],
  ] as const)
    turned(
      g,
      place,
      UP,
      [
        [radius - 0.01, dy - 0.035],
        [radius + 0.03, dy - 0.035],
        [radius + 0.03, dy + 0.035],
        [radius - 0.01, dy + 0.035],
      ],
      colour,
      18
    );
  // The door you look in by, and the tap a sample is drawn from.
  g.box([0.3, 0.36, 0.05], [x, y - 0.12, z + face * radius * 0.985], PAINT.enamel);
  g.box([0.05, 0.12, 0.05], [x + 0.1, y - 0.12, z + face * (radius + 0.03)], PAINT.brass);
}

/** The flat mouth that gathers a rank of pipes, drawn in to the receiver behind it. */
function plenum(g: PlotGeometry, x: number, halfWidth: number, sifterX: number, y: number) {
  const front = SPOUT_FAN.mouthZ + 0.06;
  const back = GALLERY_Z + 0.42;
  const corners = (cx: number, w: number, h: number, z: number) =>
    [
      [cx - w, y - h, z],
      [cx + w, y - h, z],
      [cx + w, y + h, z],
      [cx - w, y + h, z],
    ] as const;
  const f = corners(x, halfWidth, 0.17, front);
  const b = corners(sifterX, 0.36, 0.34, back);
  const position: number[] = [];
  const quad = (...p: (readonly [number, number, number])[]) => {
    for (const i of [0, 1, 2, 0, 2, 3]) position.push(...p[i]);
  };
  quad(f[0], f[1], f[2], f[3]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    quad(f[j], f[i], b[i], b[j]);
  }
  const duct = new THREE.BufferGeometry();
  duct.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  duct.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array((position.length / 3) * 2), 2)
  );
  duct.computeVertexNormals();
  g.add(duct, PAINT.bone);
  // The flange the mouths are bolted through.
  g.box([halfWidth * 2 + 0.1, 0.42, 0.045], [x, y, front + 0.01], PAINT.enamel);
  for (const s of [-1, 1])
    g.box([halfWidth * 2 + 0.1, 0.03, 0.06], [x, y + s * 0.2, front + 0.012], PAINT.brass);
}

type Member = (a: SpoutPoint, b: SpoutPoint, width: number, colour?: string) => void;

/**
 * Pipes that climb side by side lie on one bar, a strap round each, and the bar stands on
 * two posts bolted to the gallery's edge. Between bar, beam and trunk every pipe is made of
 * lengths a man can lift: a joint every two metres.
 */
function carryHalfway(
  g: PlotGeometry,
  member: Member,
  climbing: readonly { curve: THREE.CurvePath<THREE.Vector3>; radius: number }[]
) {
  const at = climbing
    .map(({ curve, radius }) => {
      const t = whereAt(curve, 'y', BAR.y);
      return { curve, radius, t, p: curve.getPointAt(t) };
    })
    .sort((a, b) => a.p.x - b.p.x);
  const lots: (typeof at)[] = [];
  for (const pipe of at) {
    const last = lots.at(-1);
    if (last && pipe.p.x - last[last.length - 1].p.x < 2.4) last.push(pipe);
    else lots.push([pipe]);
  }
  for (const lot of lots) {
    const [from, to] = [lot[0].p.x - 0.34, lot[lot.length - 1].p.x + 0.34];
    member([from - 0.08, BAR.y, BAR.z], [to + 0.08, BAR.y, BAR.z], 0.1);
    for (const x of [from, to]) {
      member([x, BAR.foot, BAR.z], [x, BAR.y, BAR.z], 0.09);
      // Bolted through a plate to the deck's edge, and stiffened under the bar.
      g.box([0.22, 0.26, BAR.z - BAR.deckEdge], [x, 8.77, (BAR.z + BAR.deckEdge) / 2], PAINT.iron);
      const s = x === from ? 1 : -1;
      member([x, BAR.y - 0.5, BAR.z], [x + s * 0.3, BAR.y - 0.04, BAR.z], 0.05);
    }
    for (const { curve, radius, t, p } of lot) {
      strap(g, curve, t, radius);
      g.box([0.09, 0.07, p.z - BAR.z], [p.x, BAR.y, (p.z + BAR.z) / 2], PAINT.iron);
    }
  }
  for (const { curve, radius } of climbing) {
    const top = whereAt(curve, 'y', beam.y - 0.4) * curve.getLength();
    const foot = whereAt(curve, 'y', SPOUT_FAN.knee + 0.7) * curve.getLength();
    const lengths = Math.round((top - foot) / 2);
    for (let i = 0; i < lengths; i++) {
      const t = (foot + ((top - foot) * i) / lengths) / curve.getLength();
      if (Math.abs(curve.getPointAt(t).y - BAR.y) > 0.35) joint(g, curve, t, radius);
    }
  }
}

export function createSpoutFanCraft(fan: SpoutFan): {
  geometry: THREE.BufferGeometry;
  members: FanMember[];
} {
  const g = new PlotGeometry();
  const members: FanMember[] = [];
  const member = (a: SpoutPoint, b: SpoutPoint, width: number, colour: string = PAINT.deep) => {
    members.push({ a, b, width });
    g.beam(a, b, width, colour);
  };
  const lifts = fan.routes.filter(({ family }) => family === 'pneumatic');
  const flour = fan.routes.filter(({ family }) => family === 'finished');
  const wheat = fan.routes.filter(({ family }) => family === 'intake');
  const { main, finished } = SPOUT_FAN.radius;

  // --- The beam over the gallery's front, on two raking posts to each sifter ---
  const long = beam.maxX - beam.minX;
  const mid = (beam.maxX + beam.minX) / 2;
  for (const s of [-1, 1])
    g.box(
      [long, 0.035, beam.half[1] * 2 + 0.06],
      [mid, beam.y + s * (beam.half[0] - 0.018), beam.z],
      PAINT.deep
    );
  g.box([long, beam.half[0] * 2, 0.035], [mid, beam.y, beam.z], PAINT.enamel);
  members.push({ a: [beam.minX, beam.y, beam.z], b: [beam.maxX, beam.y, beam.z], width: 0.26 });
  const sifters = SITE_LAYOUT.machines.sifters.map(({ position }) => position[0]);
  for (const x of sifters)
    for (const s of [-1, 1]) {
      const at = x + s * GANTRY.column;
      const foot: SpoutPoint = [at, GANTRY.top, GALLERY_Z + GANTRY.column];
      member(foot, [at, beam.y - 0.1, beam.z], 0.17);
      g.box([0.36, 0.05, 0.34], [at, GANTRY.top + 0.025, foot[2]], PAINT.iron);
      // A knee along the beam, the way a goal post is stiffened.
      member([at, beam.y - 0.85, beam.z - 0.25], [at - s * 0.72, beam.y - 0.1, beam.z], 0.08);
      g.box([0.05, 0.2, 0.17], [at, beam.y, beam.z], PAINT.deep);
    }

  // --- The slim pipes: a collar on the trunk, a strap at the beam, a ring at the mouth ---
  const rank = new Map<string, number[]>();
  const climbing = [
    ...fan.slim.filter(({ family }) => family === 'pneumatic').map((p) => ({ ...p, main: false })),
    ...lifts.map((r) => ({ ...r, radius: main, to: r.toMachineId, main: true })),
  ];
  for (const { curve, radius, to, main: own } of climbing) {
    const over = whereAt(curve, 'y', beam.y + 0.05);
    strap(g, curve, over, radius);
    const p = curve.getPointAt(over);
    g.box([0.1, 0.06, p.z - beam.z + 0.02], [p.x, beam.y + 0.05, (p.z + beam.z) / 2], PAINT.iron);
    const foot = curve.getPointAt(0);
    if (!own) {
      turned(
        g,
        foot,
        UP,
        [
          [0.15, 0.0],
          [0.15, 0.1],
          [0.1, 0.16],
        ],
        PAINT.deep,
        10
      );
      turned(
        g,
        foot,
        UP,
        [
          [radius, 0.18],
          [0.125, 0.18],
          [0.125, 0.225],
          [radius, 0.225],
        ],
        PAINT.brass,
        10
      );
    }
    const mouth = curve.getPointAt(whereAt(curve, 'z', SPOUT_FAN.mouthZ + 0.12));
    if (Math.abs(mouth.y - crest.y) < 0.02) {
      const list = rank.get(to) ?? [];
      list.push(mouth.x);
      rank.set(to, list);
      turned(
        g,
        mouth,
        new THREE.Vector3(0, 0, -1),
        [
          [radius, -0.02],
          [radius + 0.03, -0.02],
          [radius + 0.03, 0.05],
        ],
        PAINT.brass,
        10
      );
    }
  }
  if (FAN_SPREADS) carryHalfway(g, member, climbing);
  // Above each lift's own glass the pipe draws in to the fan's bore.
  for (const { curve } of lifts) {
    const foot = curve.getPointAt(0);
    const top = foot.clone().setY(foot.y + LIFT_GLASS_FOOT + GRAIN_GLASS_LENGTH - 0.01);
    turned(
      g,
      top,
      UP,
      [
        [0.21, 0],
        [0.21, 0.07],
        [0.176, 0.09],
        [main + 0.012, 0.36],
        [main, 0.42],
      ],
      PAINT.enamel,
      14
    );
    turned(
      g,
      top,
      UP,
      [
        [main, 0.36],
        [main + 0.035, 0.36],
        [main + 0.035, 0.4],
        [main, 0.4],
      ],
      PAINT.brass,
      12
    );
  }

  // --- A receiver over each sifter ---
  sifters.forEach((x, i) => {
    const y = SPOUT_FAN.receiverY;
    const inlet = lifts.find(({ curve }) => Math.abs(curve.getPointAt(1).x - x) < 1e-6);
    const foot = inlet?.curve.getPointAt(1).y ?? 12.78;
    receiver(g, [x, y, GALLERY_Z], foot - 0.02, 0.2, -1);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        member(
          [x + sx * GANTRY.crossX, GANTRY.top, GALLERY_Z + sz * 0.95],
          [x + sx * 0.44, y - 0.5, GALLERY_Z + sz * 0.38],
          0.075,
          PAINT.iron
        );
    const mouths = rank.get(SITE_LAYOUT.machines.sifters[i].id) ?? [];
    const lo = Math.min(...mouths, x);
    const hi = Math.max(...mouths, x);
    if (mouths.length) plenum(g, (lo + hi) / 2, (hi - lo) / 2 + 0.16, x, y);
  });

  // --- The two lines that run on along the beam, on stools ---
  const running = lifts
    .map(({ curve }) => {
      const level = through.find(({ y }) => {
        const p = curve.getPointAt(0.6);
        return Math.abs(p.y - y) < 0.01;
      });
      if (!level) return null;
      const a = curve.getPointAt(whereAt(curve, 'y', level.y - 0.004)).x;
      const b = curve.getPointAt(1).x;
      return { ...level, minX: Math.min(a, b) + 0.5, maxX: Math.max(a, b) - 0.5 };
    })
    .filter((line) => line !== null);
  for (let x = beam.minX + 0.9; x < beam.maxX; x += 3.3) {
    const here = running.filter(({ minX, maxX }) => x > minX && x < maxX);
    if (here.length === 0) continue;
    const top = Math.max(...here.map(({ y }) => y)) + 0.02;
    const [near, far] = through;
    const z = (near.z + far.z) / 2;
    g.box([0.05, top - beam.y, 0.05], [x, (top + beam.y) / 2, z], PAINT.iron);
    for (const line of here) {
      g.box([0.07, 0.05, 0.16], [x, line.y - main - 0.02, line.z], PAINT.iron);
      g.box([0.035, main * 2 + 0.05, 0.018], [x, line.y, line.z + main + 0.006], PAINT.iron);
      g.box([0.035, 0.018, main * 2 + 0.02], [x, line.y + main + 0.006, line.z], PAINT.iron);
    }
  }

  // --- Flour: each sock closes on its pipe, through a seal its motor turns ---
  for (const { curve } of flour) {
    const at = curve.getPointAt(0);
    turned(
      g,
      at,
      new THREE.Vector3(0, -1, 0),
      [
        [0.18, -0.09],
        [0.205, -0.09],
        [0.205, -0.02],
        [0.24, -0.02],
        [0.24, 0.05],
        [0.19, 0.05],
        [0.19, 0.12],
        [0.2, 0.2],
        [0.2, 0.42],
        [finished + 0.02, 0.56],
        [finished, 0.6],
      ],
      PAINT.enamel,
      14
    );
    turned(
      g,
      at,
      UP,
      [
        [0.239, -0.028],
        [0.25, -0.028],
        [0.25, 0.0],
        [0.239, 0.0],
      ],
      PAINT.brass,
      14
    );
    turned(
      g,
      new THREE.Vector3(at.x, at.y - 0.31, at.z),
      new THREE.Vector3(1, 0, 0),
      [
        [0.09, 0.15],
        [0.09, 0.26],
        [0.12, 0.27],
        [0.12, 0.52],
        [0.05, 0.56],
        [0, 0.56],
      ],
      PAINT.iron,
      12
    );
    // One bracket off the gallery's north girder.
    const t = whereAt(curve, 'z', GALLERY_Z - 4.8);
    const p = curve.getPointAt(t);
    member([p.x, 8, p.z], [p.x, p.y + finished - 0.01, p.z], 0.07);
    strap(g, curve, t, finished);
  }

  // --- The bridge ---
  const { half, bottom, top, from, to, panels } = BRIDGE;
  const step = (to - from) / panels;
  for (const s of [-1, 1]) {
    for (const y of [bottom, top]) member([s * half, y, from], [s * half, y, to], 0.09);
    for (let i = 0; i <= panels; i++) {
      const z = from + step * i;
      member([s * half, bottom, z], [s * half, top, z], 0.055);
      if (i === panels) continue;
      const up = i % 2 === 0;
      member([s * half, up ? bottom : top, z], [s * half, up ? top : bottom, z + step], 0.045);
    }
    // Hung from the truss, and shouldered on the receivers' cradle at the other end.
    member([s * half, top, FAN_TRUSSES[0]], [s * half, TRUSS_UNDERSIDE, FAN_TRUSSES[0]], 0.12);
    member([s * half, CRADLE.y, to], [s * half, bottom, to], 0.1);
  }
  member([-half, top, FAN_TRUSSES[0]], [half, TRUSS_UNDERSIDE, FAN_TRUSSES[0]], 0.045);
  member([half, top, FAN_TRUSSES[0]], [-half, TRUSS_UNDERSIDE, FAN_TRUSSES[0]], 0.045);
  for (let i = 0; i <= panels; i++) {
    const z = from + step * i;
    member([-half, bridge.y - finished - 0.035, z], [half, bridge.y - finished - 0.035, z], 0.07);
    if (i % 2 === 0) member([-half, top, z], [half, top, z], 0.055);
  }

  // --- The receivers over the packers, in a cradle under the next truss ---
  const cradleZ = packing.z;
  for (const s of [-1, 1])
    member(
      [-CRADLE.reach, CRADLE.y, cradleZ + s * CRADLE.z],
      [CRADLE.reach, CRADLE.y, cradleZ + s * CRADLE.z],
      0.13
    );
  for (const x of CRADLE.hangers) {
    member([x, CRADLE.y, cradleZ - CRADLE.z], [x, CRADLE.y, cradleZ + CRADLE.z], 0.11);
    member([x, CRADLE.y, cradleZ], [x, TRUSS_UNDERSIDE, cradleZ], 0.12);
    g.box([0.34, 0.04, 0.34], [x, TRUSS_UNDERSIDE - 0.02, cradleZ], PAINT.iron);
  }
  for (const s of [-1, 1]) {
    const [near, far] = [s * CRADLE.hangers[2], s * CRADLE.hangers[3]];
    member([near, CRADLE.y + 0.1, cradleZ], [far, TRUSS_UNDERSIDE - 0.1, cradleZ], 0.045);
    member([far, CRADLE.y + 0.1, cradleZ], [near, TRUSS_UNDERSIDE - 0.1, cradleZ], 0.045);
  }
  for (const { curve } of flour) {
    const end = curve.getPointAt(1);
    const x = end.x * packing.inward;
    receiver(g, [x, bridge.y, cradleZ], packing.coneFoot + 0.04, 0.13, 1);
    // The box that parts one stream into two.
    g.rolled([0.36, 0.2, 0.72], [x, packing.coneFoot - 0.02, cradleZ + 0.18], PAINT.enamel, 0.03);
    // Both pipes come together again over the packer's glass.
    const seat = new THREE.Vector3(end.x, end.y + GRAIN_GLASS_LENGTH - 0.01, end.z);
    turned(
      g,
      seat,
      UP,
      [
        [0.205, 0],
        [0.205, 0.08],
        [0.176, 0.1],
        [0.24, 0.4],
        [0.24, 0.56],
        [finished, 0.62],
      ],
      PAINT.enamel,
      14
    );
    turned(
      g,
      seat,
      UP,
      [
        [0.235, 0.41],
        [0.256, 0.41],
        [0.256, 0.45],
        [0.235, 0.45],
      ],
      PAINT.brass,
      14
    );
  }

  // --- Wheat: a bracket on each front gallery post, and a socket on each bank's duct ---
  const { y: rackY, z: rackZ, pitch } = SPOUT_FAN.intake;
  const seatY = rackY - SPOUT_FAN.radius.intake;
  for (const x of PROCESS_GALLERY_POST_X) {
    if (x === 0) continue;
    const lanes = wheat.map((_, lane) => lane).filter((lane) => mouthOf(wheat[lane]).x < x - 0.6);
    if (lanes.length === 0) continue;
    const reach = rackZ + Math.max(...lanes) * pitch + 0.22;
    const post = GALLERY_Z + 4.8;
    member([x, seatY - 0.06, post], [x, seatY - 0.06, reach], 0.12);
    member([x, seatY - 0.95, post + 0.1], [x, seatY - 0.1, reach - 0.1], 0.075);
    for (const lane of lanes) {
      const z = rackZ + lane * pitch;
      const r = SPOUT_FAN.radius.intake + 0.012;
      turned(
        g,
        new THREE.Vector3(x, rackY, z),
        new THREE.Vector3(1, 0, 0),
        [
          [r - 0.02, -0.03],
          [r, -0.03],
          [r, 0.03],
          [r - 0.02, 0.03],
        ],
        PAINT.iron,
        10
      );
    }
  }
  for (const { curve } of wheat) {
    const end = curve.getPointAt(1);
    const centre = new THREE.Vector3(end.x, MILL_BANK.header.y, end.z);
    // Back along the slope the pipe comes down.
    const slope = (curve.curves.at(-3) as THREE.LineCurve3).v1.clone().sub(centre);
    const r = SPOUT_FAN.radius.intake;
    turned(
      g,
      centre,
      slope,
      [
        [r + 0.05, 0.2],
        [r + 0.05, 0.6],
        [r + 0.075, 0.6],
        [r + 0.075, 0.67],
        [r, 0.69],
      ],
      PAINT.bone,
      14
    );
    turned(
      g,
      centre,
      slope,
      [
        [r + 0.07, 0.62],
        [r + 0.086, 0.62],
        [r + 0.086, 0.65],
        [r + 0.07, 0.65],
      ],
      PAINT.brass,
      14
    );
  }

  const geometry = g.finish({ keepIndices: true });
  geometry.name = 'spout-fan-frames';
  return { geometry, members };
}

const mouthOf = ({ curve }: { curve: THREE.CurvePath<THREE.Vector3> }) => curve.getPointAt(1);

/** The gantries' own figures come from here; a changed gantry fails `spoutFan.test.ts`. */
export const FAN_STANDS_ON = { ...GANTRY, gantry: SIFTER_SUSPENSION.gantry } as const;
