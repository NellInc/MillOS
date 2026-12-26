/**
 * The parish church of St Mary (ART F4): a nave with steep gables, a lower
 * chancel, a porch on the street side and the tower over the west door, under a
 * blue slate broach spire. It keeps the old church's limestone, slate, twelve
 * petal rose, gilt cross and height.
 *
 * All of its stone, slate, oak and iron is one mesh; the coloured glass is
 * another, because only the glass glows. The porch is drawn with the lychgate
 * (`parishLychgate.ts`), so each stays small enough to be packed. Sizes come
 * from `PARISH_CHURCH`.
 */
import * as THREE from 'three';
import { PARISH_CHURCH } from '../../../constants/parishChurchLayout';
import { GLASS_TILES, ROSE_PETALS, type GlassTile } from '../../../textures/parishChurchTextures';
import {
  ChurchMasonry,
  archRise,
  circle,
  clipPolygon,
  onFrame,
  pointedArch,
  wallFrame,
  type Frame,
  type P2,
  type P3,
} from './churchMasonry';

type Tint = readonly [number, number, number];
const tint = (hex: string): Tint => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
/** Multipliers on the sheet's own colours; on the plain band they are the colour. */
export const TONE = {
  wall: [1, 1, 1] as Tint,
  wallShade: tint('#eeebe2'),
  dressed: [1, 1, 1] as Tint,
  weathered: tint('#e4e1d6'),
  worn: tint('#cfcabb'),
  slate: [1, 1, 1] as Tint,
  spire: tint('#f0f4fa'),
  oak: [1, 1, 1] as Tint,
  // Oak left out in the weather for a century, silvering; and its shaded side.
  oldOak: [1.15, 1.5, 1.95] as Tint,
  oldOakShade: [0.62, 0.78, 0.98] as Tint,
  door: tint('#c9b49c'),
  dark: tint('#5a5650'),
  void: tint('#2b2a28'),
  lead: tint('#7d858b'),
  iron: tint('#2f3335'),
  gold: tint('#c79a3e'),
  paper: tint('#e6dfca'),
  heading: tint('#7c2f2a'),
};

const { tower, nave, chancel, porch } = PARISH_CHURCH;
const { buttressHalf } = PARISH_CHURCH;
/** How far window glass and tracery stand back from the wall's face. */
const GLASS_BACK = 0.27;
export const ROSE = { y: 6.42, radius: 1.24 } as const;
const ROSE_SIDES = 28;
export const WEST_DOOR = { width: 1.72, spring: 1.95 } as const;
const PORCH_ARCH = { width: porch.arch, spring: 1.45 } as const;
const PORCH_DOOR = { width: 1.16, spring: 1.5 } as const;
/** It hangs clear of any head, where the arch shows it from the lychgate. */
const PORCH_LANTERN = { x: 5.0, half: 0.085, low: 2.36, top: 2.6 } as const;
/** Low enough for the point of the hood mould to clear the eaves. */
const NAVE_WINDOW = { width: 1.34, sill: 1.45, spring: 2.69 } as const;
const BELFRY = { width: 0.72, offset: 0.52, sill: 9.35, spring: 10.72 } as const;
const STAGES = [4.62, 8.62] as const;
const SPIRE = { base: tower.wallTop, half: tower.half + 0.24, top: 20.4 } as const;

/** Windows along the nave: [z, which side]. The porch takes the third street bay. */
export const NAVE_WINDOWS: readonly (readonly [number, 1 | -1])[] = [
  [1.36, -1],
  [-1.7, -1],
  [-4.55, -1],
  [-1.68, 1],
  [-4.55, 1],
];

const FRONT = wallFrame([0, 0, tower.z1], 0, 1);
const side = (x: number, sign: 1 | -1): Frame => wallFrame([sign * x, 0, 0], sign, 0);
/** A side frame's `s` for a place along z. */
const along = (sign: 1 | -1, z: number) => -sign * z;
const rect = (s0: number, t0: number, s1: number, t1: number): P2[] => [
  [s0, t0],
  [s1, t0],
  [s1, t1],
  [s0, t1],
];

class GlassSheet {
  position: number[] = [];
  normal: number[] = [];
  uv: number[] = [];
  index: number[] = [];
  /** A pane of the picture sheet; `box` is what one whole picture covers. */
  pane(f: Frame, outline: readonly P2[], d: number, tile: GlassTile, box: readonly number[]) {
    const [u0, v0, u1, v1] = GLASS_TILES[tile];
    const first = this.position.length / 3;
    for (const [s, t] of outline) {
      this.position.push(...onFrame(f, s, t, d));
      this.normal.push(...f.n);
      this.uv.push(
        u0 + ((s - box[0]) / (box[2] - box[0])) * (u1 - u0),
        v0 + ((t - box[1]) / (box[3] - box[1])) * (v1 - v0)
      );
    }
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(
      outline.map((p) => new THREE.Vector2(...p)),
      []
    )) {
      const [p, q, r] = [outline[a], outline[b], outline[c]];
      const turn = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      this.index.push(first + a, first + (turn > 0 ? b : c), first + (turn > 0 ? c : b));
    }
  }
  finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.name = 'parish-church-glass';
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.setIndex(this.index);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

interface WindowSpec {
  centre: number;
  width: number;
  sill: number;
  spring: number;
  lights: number;
  steps?: number;
}
const windowOutline = (w: WindowSpec, grow = 0) =>
  pointedArch(w.centre, w.width + grow * 2, w.sill - grow, w.spring, w.steps ?? 4);

/** Everything in a pointed window but the hole in its wall. */
function pointedWindow(b: ChurchMasonry, g: GlassSheet, f: Frame, w: WindowSpec) {
  const front = windowOutline(w, 0.07);
  const back = windowOutline(w);
  b.reveal(f, front, back, 0, -GLASS_BACK, 'dressed', TONE.weathered);
  // The hood mould rests on a stop each side, at the springing.
  const hood = pointedArch(w.centre, w.width + 0.36, w.spring - 0.12, w.spring, w.steps ?? 4);
  b.bar(f, hood, 0.13, 0, 0.075, 'dressed', TONE.dressed);
  for (const end of [-1, 1]) {
    const s = w.centre + end * (w.width / 2 + 0.18);
    b.prism(
      f,
      rect(s - 0.1, w.spring - 0.28, s + 0.1, w.spring - 0.1),
      0,
      0.12,
      'dressed',
      TONE.weathered
    );
  }
  // A sill that throws the rain clear of the wall below it.
  const sill = w.sill - 0.07;
  const half = w.width / 2 + 0.17;
  const across: Frame = { o: onFrame(f, w.centre, 0), s: f.n, t: f.t, n: [-f.s[0], 0, -f.s[2]] };
  b.prism(
    across,
    [
      [0, sill - 0.15],
      [0.1, sill - 0.15],
      [0.1, sill - 0.05],
      [0, sill + 0.01],
    ],
    -half,
    half,
    'dressed',
    TONE.dressed,
    { back: true, skip: (edge) => edge === 3 }
  );
  const pane = w.width / w.lights;
  const left = w.centre - w.width / 2;
  const top = w.spring + archRise(w.width);
  for (let i = 0; i < w.lights; i++) {
    let light = clipPolygon(back, 0, left + pane * i, true);
    light = clipPolygon(light, 0, left + pane * (i + 1), false);
    // The outer lights of three stop lower, so their pictures do too.
    const crown = Math.max(...light.map((p) => p[1]), w.spring + pane);
    g.pane(f, light, -GLASS_BACK, i % 2 ? 'lightB' : 'lightA', [
      left + pane * i,
      w.sill,
      left + pane * (i + 1),
      Math.min(top, crown),
    ]);
  }
  // A stone frame follows the arch, and every bar of the tracery grows out of it.
  b.bar(
    f,
    windowOutline(w, -0.01),
    0.1,
    -GLASS_BACK,
    -GLASS_BACK + 0.13,
    'dressed',
    TONE.dressed,
    false,
    true
  );
  // Mullions run up and cross in the head, each bar an arc of the window's own.
  for (let i = 1; i < w.lights; i++) {
    const m = left + pane * i - w.centre;
    const upright: P2[] = [
      [w.centre + m, w.sill],
      [w.centre + m, w.spring],
    ];
    b.bar(f, upright, 0.1, -GLASS_BACK, -GLASS_BACK + 0.12, 'dressed', TONE.dressed);
    for (const lean of [-1, 1]) {
      // It runs on a little past the arch, so its end is lost in the frame.
      const end =
        Math.acos(Math.min(1, (w.width + (lean * m - w.width / 2) / 2) / w.width)) + 0.05 / w.width;
      const arc: P2[] = Array.from({ length: 5 }, (_, k) => {
        const a = (k / 4) * end;
        return [
          w.centre + m + lean * w.width * (1 - Math.cos(a)),
          w.spring + Math.sin(a) * w.width,
        ];
      });
      b.bar(f, arc, 0.085, -GLASS_BACK, -GLASS_BACK + 0.11, 'dressed', TONE.dressed);
    }
  }
}

/** Oak door leaves with strap hinges, filling an arch whose back is at `d`. */
function oakDoor(
  b: ChurchMasonry,
  f: Frame,
  width: number,
  spring: number,
  d: number,
  leaves: 1 | 2,
  steps: number
) {
  const outline = pointedArch(0, width, 0.02, spring, steps);
  b.face(f, outline, d, 'oak', TONE.door, { turn: true, concave: true });
  if (leaves === 2)
    b.prism(
      f,
      rect(-0.045, 0.03, 0.045, spring + archRise(width) - 0.06),
      d,
      d + 0.045,
      'oak',
      TONE.dark,
      {
        turn: true,
      }
    );
  const reach = leaves === 2 ? width * 0.36 : width * 0.74;
  for (const y of leaves === 2 ? [0.42, spring * 0.96] : [0.4, spring * 0.92])
    for (const hand of leaves === 2 ? ([-1, 1] as const) : ([-1] as const)) {
      const s = hand * (width / 2 - 0.03);
      // A strap tapers to a spear point; the bolt heads are lost at this size.
      b.prism(
        f,
        [
          [s, y - 0.045],
          [s - hand * reach * 0.9, y - 0.022],
          [s - hand * reach, y],
          [s - hand * reach * 0.9, y + 0.022],
          [s, y + 0.045],
        ],
        d,
        d + 0.022,
        'plain',
        TONE.iron
      );
    }
  const handle = leaves === 2 ? 0.17 : width / 2 - 0.17;
  b.bar(f, circle(handle, 1.06, 0.065, 8), 0.022, d + 0.01, d + 0.045, 'plain', TONE.iron, true);
}

/** How far a corner buttress keeps behind the wall it ends, so the two never share a plane. */
const CORNER_SHY = 0.005;
/** A buttress of two or three stages: steps back at each weathered slope. */
function buttress(
  b: ChurchMasonry,
  foot: P3,
  nx: number,
  nz: number,
  stages: readonly P2[],
  halfWidth = buttressHalf
) {
  // s runs out from the wall, so the profile is drawn as it is seen from the side.
  const f: Frame = { o: foot, s: [nx, 0, nz], t: [0, 1, 0], n: [-nz, 0, nx] };
  const profile: P2[] = [[-0.02, -0.1]];
  stages.forEach(([out, top], i) => {
    const next = stages[i + 1]?.[0] ?? 0;
    profile.push([out, i ? stages[i - 1][1] + (stages[i - 1][0] - out) * 1.5 : -0.1], [out, top]);
    if (i === stages.length - 1) profile.push([next, top + out * 1.5]);
  });
  profile.push([-0.02, profile[profile.length - 1][1]]);
  b.prism(f, profile, -halfWidth, halfWidth, 'ashlar', TONE.wallShade, {
    back: true,
    concave: true,
    skip: (edge) => edge === 0 || edge >= profile.length - 2,
  });
  // Dressed weatherings lie over each slope, with a drip at the edge.
  stages.forEach(([out, top], i) => {
    const next = stages[i + 1]?.[0] ?? -0.02;
    const rise = (out - next) * 1.5;
    b.prism(
      f,
      [
        [out + 0.045, top - 0.07],
        [out + 0.045, top + 0.015],
        [next, top + rise + 0.055],
        [next, top + rise - 0.02],
      ],
      -halfWidth - 0.035,
      halfWidth + 0.035,
      'dressed',
      TONE.weathered,
      { back: true, skip: (edge) => edge === 2 }
    );
  });
  // Its own plinth, level with the walls'.
  const reach = stages[0][0];
  b.prism(
    f,
    [
      [-0.02, -0.1],
      [reach + 0.09, -0.1],
      [reach + 0.09, 0.46],
      [reach, 0.56],
      [-0.02, 0.56],
    ],
    -halfWidth - 0.09,
    halfWidth + 0.09,
    'dressed',
    TONE.worn,
    { back: true, skip: (edge) => edge === 0 || edge === 4 }
  );
}

/** A stone cross on its block, for a gable's point. */
function gableCross(b: ChurchMasonry, x: number, y: number, z: number, nx: number, size: number) {
  const f = wallFrame([x, y, z], nx, nx ? 0 : 1);
  const w = size * 0.1;
  b.prism(
    f,
    rect(-w * 2.1, -0.12, w * 2.1, size * 0.16),
    -w * 1.8,
    w * 1.8,
    'dressed',
    TONE.weathered,
    { back: true }
  );
  b.prism(f, rect(-w, size * 0.16, w, size), -w * 0.8, w * 0.8, 'dressed', TONE.weathered, {
    back: true,
  });
  for (const hand of [-1, 1])
    b.prism(
      f,
      [
        [hand * w, size * 0.6],
        [hand * size * 0.3, size * 0.57],
        [hand * size * 0.3, size * 0.77],
        [hand * w, size * 0.74],
      ],
      -w * 0.8,
      w * 0.8,
      'dressed',
      TONE.weathered,
      { back: true }
    );
}

interface GableSpec {
  half: number;
  eaves: number;
  ridge: number;
  base: number;
}
/**
 * A gable wall carried up past its roof, with a coping on the slope and a
 * kneeler at each foot. `f` faces out of the gable; its s = 0 is the ridge.
 */
function gable(
  b: ChurchMasonry,
  f: Frame,
  { half, eaves, ridge, base }: GableSpec,
  holes: readonly (readonly P2[])[],
  tone: Tint = TONE.wall
) {
  const pitch = (ridge - eaves) / half;
  const lift = 0.3;
  const thick = 0.34;
  b.face(
    f,
    [
      [-half, base],
      [half, base],
      [half, eaves + lift],
      [0, ridge + lift],
      [-half, eaves + lift],
    ],
    0,
    'ashlar',
    tone,
    { holes, concave: true }
  );
  // Inside the roof line only the parapet's strip can be seen.
  for (const hand of [-1, 1])
    b.face(
      f,
      [
        [hand * half, eaves - 0.05],
        [0, ridge - 0.05],
        [0, ridge + lift],
        [hand * half, eaves + lift],
      ],
      -thick,
      'ashlar',
      tone,
      { back: true }
    );
  const cap = 0.13;
  const foot = half + 0.3;
  const over = (s: number, up: number) => ridge + lift - pitch * s + up;
  for (const hand of [-1, 1] as const)
    b.prism(
      f,
      [
        [0, over(0, 0)],
        [hand * foot, over(foot, 0)],
        [hand * (foot + 0.03), over(foot, cap)],
        [0, over(0, cap)],
      ],
      -thick - 0.05,
      0.06,
      'dressed',
      TONE.weathered,
      { back: true, skip: (edge) => edge === 3 }
    );
  for (const hand of [-1, 1] as const)
    b.prism(
      f,
      [
        [hand * (half - 0.01), eaves - 0.55],
        [hand * (half + 0.12), eaves - 0.42],
        [hand * foot, eaves - 0.22],
        [hand * foot, over(foot, 0.01)],
        [hand * (half - 0.01), over(half, 0.01)],
      ],
      -thick - 0.02,
      0.02,
      'dressed',
      TONE.dressed,
      { back: true, concave: true, skip: (edge) => edge === 4 || edge === (hand > 0 ? 3 : 0) }
    );
}

/** Both slopes of a roof running along `axis` from `a` to `b2`, eaves and ridge. */
export function slateRoof(
  b: ChurchMasonry,
  f: Frame,
  { half, eaves, ridge }: { half: number; eaves: number; ridge: number },
  d0: number,
  d1: number,
  over = 0.26,
  /** Boards from the eaves back to a wall; an open roof has none. */
  soffit = true
) {
  const pitch = (ridge - eaves) / half;
  const low = eaves - pitch * over;
  const thick = 0.09;
  for (const hand of [-1, 1]) {
    const edge = hand * (half + over);
    const P = (s: number, t: number, d: number) => onFrame(f, s, t, d);
    const out: P3 = [f.s[0] * hand * pitch, 1, f.s[2] * hand * pitch];
    b.panel(
      [
        P(edge, low + thick, d0),
        P(edge, low + thick, d1),
        P(0, ridge + thick, d1),
        P(0, ridge + thick, d0),
      ],
      'slate',
      TONE.slate,
      { out }
    );
    // The eaves: a slate's edge, then a boarded soffit back to the wall.
    b.panel(
      [
        P(edge, low - 0.03, d0),
        P(edge, low - 0.03, d1),
        P(edge, low + thick, d1),
        P(edge, low + thick, d0),
      ],
      'plain',
      TONE.lead,
      { out: [f.s[0] * hand, 0, f.s[2] * hand] }
    );
    if (!soffit) continue;
    b.panel(
      [
        P(edge, low - 0.03, d0),
        P(edge, low - 0.03, d1),
        P(hand * (half - 0.02), low - 0.01, d1),
        P(hand * (half - 0.02), low - 0.01, d0),
      ],
      'oak',
      TONE.dark,
      { out: [0, -1, 0] }
    );
  }
  // Ridge tiles.
  b.prism(
    f,
    [
      [-0.13, ridge + thick - 0.13 * pitch + 0.02],
      [0.13, ridge + thick - 0.13 * pitch + 0.02],
      [0.05, ridge + thick + 0.07],
      [-0.05, ridge + thick + 0.07],
    ],
    d0,
    d1,
    'plain',
    TONE.lead,
    { noFront: true, skip: (edge) => edge === 0 }
  );
}

/** A cast-iron gutter along the eaves with a pipe down the wall at one end. */
function gutter(
  b: ChurchMasonry,
  sign: 1 | -1,
  wall: number,
  y: number,
  z0: number,
  z1: number,
  pipes: readonly number[]
) {
  const f = wallFrame([0, y, 0], 0, 1);
  const x = sign * (wall + 0.33);
  b.prism(
    f,
    [
      [x - 0.075, 0.05],
      [x - 0.045, -0.05],
      [x + 0.045, -0.05],
      [x + 0.075, 0.05],
    ],
    z0,
    z1,
    'plain',
    TONE.iron,
    { back: true }
  );
  for (const z of pipes) {
    const px = sign * (wall + 0.09);
    b.post(px, z, 0.02, y - 0.42, 0.05, 0.05, 5, 'plain', TONE.iron);
    // The swan-neck from the gutter back to the wall.
    b.panel(
      [
        [x - 0.05, y - 0.04, z - 0.05],
        [x + 0.05, y - 0.04, z - 0.05],
        [px + 0.05, y - 0.44, z - 0.05],
        [px - 0.05, y - 0.44, z - 0.05],
      ],
      'plain',
      TONE.iron,
      { out: [0, 0, -1] }
    );
    b.panel(
      [
        [x - 0.05, y - 0.04, z + 0.05],
        [x + 0.05, y - 0.04, z + 0.05],
        [px + 0.05, y - 0.44, z + 0.05],
        [px - 0.05, y - 0.44, z + 0.05],
      ],
      'plain',
      TONE.iron,
      { out: [0, 0, 1] }
    );
    b.panel(
      [
        [x + sign * 0.05, y - 0.04, z - 0.05],
        [x + sign * 0.05, y - 0.04, z + 0.05],
        [px + sign * 0.05, y - 0.44, z + 0.05],
        [px + sign * 0.05, y - 0.44, z - 0.05],
      ],
      'plain',
      TONE.iron,
      { out: [sign, 0, 0] }
    );
    b.box([px - 0.07, y - 0.5, z - 0.07], [px + 0.07, y - 0.4, z + 0.07], 'plain', TONE.iron, {
      under: true,
    });
  }
}

/**
 * Long and short corner stones. They stand 15 mm off the two walls they tie:
 * enough for a shadow at the joints, too little for their edges to be seen.
 */
function cornerStones(
  b: ChurchMasonry,
  x: number,
  z: number,
  sx: 1 | -1,
  sz: 1 | -1,
  y0: number,
  y1: number
) {
  const courses = Math.max(2, Math.round((y1 - y0) / 0.3));
  const height = (y1 - y0) / courses;
  const proud = 0.015;
  const x1 = x + sx * proud;
  const z1 = z + sz * proud;
  for (let i = 0; i < courses; i++) {
    const [ax, az] = i % 2 ? [0.52, 0.32] : [0.32, 0.52];
    const low = y0 + i * height + 0.006;
    const high = y0 + (i + 1) * height - 0.006;
    const face = (from: P2, to: P2, out: P3) =>
      b.panel(
        [
          [from[0], low, from[1]],
          [to[0], low, to[1]],
          [to[0], high, to[1]],
          [from[0], high, from[1]],
        ],
        'dressed',
        TONE.dressed,
        { out }
      );
    face([x - sx * ax, z1], [x1, z1], [0, 0, sz]);
    face([x1, z - sz * az], [x1, z1], [sx, 0, 0]);
  }
}

function buildTower(b: ChurchMasonry, g: GlassSheet) {
  const h = tower.half;
  const belfry = (s: number) => pointedArch(s, BELFRY.width, BELFRY.sill, BELFRY.spring, 3);
  const doorHole = pointedArch(0, WEST_DOOR.width + 0.5, -0.1, WEST_DOOR.spring, 6);
  // The ring moulding hides this hole's edge, so it needs few sides.
  const rose = circle(0, ROSE.y, ROSE.radius + 0.19, 12);
  const louvres = [belfry(-BELFRY.offset), belfry(BELFRY.offset)];
  b.face(FRONT, rect(-h, -0.1, h, tower.wallTop), 0, 'ashlar', TONE.wall, {
    holes: [doorHole, rose, ...louvres],
  });
  const stair = { centre: 0, width: 0.3, sill: 6.05, spring: 6.75, lights: 1, steps: 3 };
  for (const sign of [-1, 1] as const) {
    const f = side(h, sign);
    const middle = along(sign, (tower.z0 + tower.z1) / 2);
    const slit = { ...stair, centre: along(sign, 5.1) };
    b.face(
      f,
      rect(
        along(sign, sign > 0 ? tower.z1 : tower.z0),
        -0.1,
        along(sign, sign > 0 ? tower.z0 : tower.z1),
        tower.wallTop
      ),
      0,
      'ashlar',
      TONE.wallShade,
      {
        holes: [
          belfry(middle - BELFRY.offset),
          belfry(middle + BELFRY.offset),
          pointedArch(slit.centre, slit.width, slit.sill, slit.spring, 2),
        ],
      }
    );
    const outline = pointedArch(slit.centre, slit.width, slit.sill, slit.spring, 2);
    b.reveal(f, outline, outline, 0, -0.2, 'dressed', TONE.weathered);
    b.bar(
      f,
      pointedArch(slit.centre, slit.width + 0.16, slit.sill, slit.spring, 2),
      0.14,
      0,
      0.03,
      'dressed',
      TONE.dressed
    );
    g.pane(f, outline, -0.2, 'quarry', [
      slit.centre - 0.5,
      slit.sill,
      slit.centre + 0.5,
      slit.sill + 1,
    ]);
    belfryOpenings(b, f, middle);
  }
  belfryOpenings(b, FRONT, 0);
  const rear = wallFrame([0, 0, tower.z0], 0, -1);
  b.face(rear, rect(-h, 6.3, h, tower.wallTop), 0, 'ashlar', TONE.wallShade, { holes: louvres });
  belfryOpenings(b, rear, 0, false);

  // The west door: two receding orders, a shaft in each jamb, a hood over all.
  const outer = pointedArch(0, WEST_DOOR.width + 0.5, 0, WEST_DOOR.spring, 6);
  const inner = pointedArch(0, WEST_DOOR.width + 0.22, 0, WEST_DOOR.spring, 6);
  const last = pointedArch(0, WEST_DOOR.width, 0, WEST_DOOR.spring, 6);
  revealOpen(b, FRONT, outer, outer, 0, -0.17, TONE.weathered);
  ringOpen(b, FRONT, outer, inner, -0.17, TONE.dressed);
  revealOpen(b, FRONT, inner, inner, -0.17, -0.34, TONE.weathered);
  ringOpen(b, FRONT, inner, last, -0.34, TONE.dressed);
  revealOpen(b, FRONT, last, last, -0.34, -0.46, TONE.weathered);
  oakDoor(b, FRONT, WEST_DOOR.width, WEST_DOOR.spring, -0.46, 2, 6);
  b.bar(
    FRONT,
    pointedArch(0, WEST_DOOR.width + 0.72, WEST_DOOR.spring - 0.14, WEST_DOOR.spring, 6),
    0.15,
    0,
    0.09,
    'dressed',
    TONE.dressed
  );
  for (const hand of [-1, 1]) {
    const x = hand * (WEST_DOOR.width / 2 + 0.185);
    const z = tower.z1 - 0.1;
    b.post(x, z, 0.24, WEST_DOOR.spring - 0.2, 0.055, 0.055, 6, 'dressed', TONE.dressed);
    b.post(x, z, 0, 0.24, 0.1, 0.075, 6, 'dressed', TONE.worn);
    b.post(x, z, WEST_DOOR.spring - 0.2, WEST_DOOR.spring, 0.055, 0.1, 6, 'dressed', TONE.dressed);
    const s = hand * (WEST_DOOR.width / 2 + 0.36);
    b.prism(
      FRONT,
      rect(s - 0.11, WEST_DOOR.spring - 0.32, s + 0.11, WEST_DOOR.spring - 0.12),
      0,
      0.14,
      'dressed',
      TONE.weathered
    );
  }
  // A worn threshold, level with the path.
  b.box([-1.2, -0.05, tower.z1 - 0.46], [1.2, 0.02, tower.z1 + 0.16], 'dressed', TONE.worn);

  buildRose(b, g);

  // String courses and the corbelled cornice under the spire.
  const ring: P2[] = [
    [h, tower.z1],
    [-h, tower.z1],
    [-h, tower.z0],
    [h, tower.z0],
  ];
  for (const y of STAGES)
    b.skirt(
      ring,
      [
        [0, y - 0.1],
        [0.07, y - 0.05],
        [0.09, y + 0.02],
        [0, y + 0.13],
      ],
      'dressed',
      TONE.weathered,
      true
    );
  const top = tower.wallTop;
  b.skirt(
    ring,
    [
      [0, top - 0.24],
      [0.14, top - 0.2],
      [0.2, top - 0.02],
      [0.2, top + 0.06],
      [0, top + 0.1],
    ],
    'dressed',
    TONE.weathered,
    true
  );
  for (const f of [
    FRONT,
    rear,
    wallFrame([h, 0, (tower.z0 + tower.z1) / 2], 1, 0),
    wallFrame([-h, 0, (tower.z0 + tower.z1) / 2], -1, 0),
  ])
    for (let i = 0; i < 6; i++) {
      const s = -h + 0.25 + i * ((2 * h - 0.5) / 5);
      b.prism(
        f,
        [
          [s - 0.08, top - 0.4],
          [s + 0.08, top - 0.4],
          [s + 0.08, top - 0.2],
          [s - 0.08, top - 0.2],
        ],
        0,
        0.12,
        'dressed',
        TONE.weathered,
        { skip: (edge) => edge === 2 }
      );
    }

  // Angle buttresses on the two free corners, stepping back as they climb.
  const stages: P2[] = [
    [0.62, 2.95],
    [0.46, 6.35],
    [0.28, 9.0],
  ];
  for (const hand of [-1, 1]) {
    buttress(b, [hand * (h - buttressHalf - CORNER_SHY), 0, tower.z1], 0, 1, stages);
    buttress(b, [hand * h, 0, tower.z1 - buttressHalf - CORNER_SHY], hand, 0, stages);
  }
  for (const hand of [-1, 1] as const) {
    cornerStones(b, hand * h, tower.z1, hand, 1, 9.62, top - 0.42);
    cornerStones(b, hand * h, tower.z0, hand, -1, 7.1, top - 0.42);
  }
}

/** Sides and head of an opening that stands on the ground (no sill). */
function revealOpen(
  b: ChurchMasonry,
  f: Frame,
  front: P2[],
  back: P2[],
  d0: number,
  d1: number,
  tone: Tint
) {
  const middle: P2 = [0, 1.5];
  for (let i = 0; i < front.length - 1; i++) {
    const [p, q] = [front[i], front[i + 1]];
    const s = middle[0] - (p[0] + q[0]) / 2;
    const t = middle[1] - (p[1] + q[1]) / 2;
    b.panel(
      [
        onFrame(f, ...p, d0),
        onFrame(f, ...q, d0),
        onFrame(f, ...back[i + 1], d1),
        onFrame(f, ...back[i], d1),
      ],
      'dressed',
      tone,
      {
        out:
          i === 0 || i === front.length - 2
            ? [f.s[0] * s, 0, f.s[2] * s]
            : [f.s[0] * s, t, f.s[2] * s],
      }
    );
  }
}
function ringOpen(b: ChurchMasonry, f: Frame, outer: P2[], inner: P2[], d: number, tone: Tint) {
  b.face(f, [...outer, ...[...inner].reverse()], d, 'dressed', tone, { concave: true });
}

/** A pair of pointed openings, boarded with sloping louvres. */
function belfryOpenings(b: ChurchMasonry, f: Frame, middle: number, hoods = true) {
  for (const hand of [-1, 1]) {
    const s = middle + hand * BELFRY.offset;
    const outline = pointedArch(s, BELFRY.width, BELFRY.sill, BELFRY.spring, 3);
    b.reveal(f, outline, outline, 0, -0.3, 'dressed', TONE.weathered);
    b.face(f, outline, -0.3, 'plain', TONE.void, { concave: true });
    const crown = BELFRY.spring + archRise(BELFRY.width);
    for (let y = BELFRY.sill + 0.06; y < crown - 0.2; y += 0.3) {
      const above = Math.max(0, y + 0.16 - BELFRY.spring);
      // The boards shorten with the arch: half its width at that height.
      const half = Math.sqrt(Math.max(0, BELFRY.width ** 2 - above ** 2)) - BELFRY.width / 2;
      b.panel(
        [
          onFrame(f, s - half, y, -0.05),
          onFrame(f, s + half, y, -0.05),
          onFrame(f, s + half, y + 0.17, -0.24),
          onFrame(f, s - half, y + 0.17, -0.24),
        ],
        'oak',
        TONE.dark,
        { out: [f.n[0], 1, f.n[2]] }
      );
      b.panel(
        [
          onFrame(f, s - half, y - 0.03, -0.05),
          onFrame(f, s + half, y - 0.03, -0.05),
          onFrame(f, s + half, y, -0.05),
          onFrame(f, s - half, y, -0.05),
        ],
        'oak',
        TONE.oldOakShade,
        { out: f.n }
      );
    }
    if (!hoods) continue;
    const hood = pointedArch(s, BELFRY.width + 0.26, BELFRY.spring - 0.06, BELFRY.spring, 3);
    b.bar(f, hood, 0.1, 0, 0.07, 'dressed', TONE.dressed);
  }
}

function buildRose(b: ChurchMasonry, g: GlassSheet) {
  const { y, radius } = ROSE;
  const outer = circle(0, y, radius + 0.1, ROSE_SIDES);
  const rim = circle(0, y, radius, ROSE_SIDES);
  // The splay starts at the moulding's face, so it is also the ring's inner side.
  b.reveal(FRONT, outer, rim, 0.09, -GLASS_BACK, 'dressed', TONE.weathered);
  b.bar(
    FRONT,
    circle(0, y, radius + 0.19, ROSE_SIDES),
    0.18,
    0,
    0.09,
    'dressed',
    TONE.dressed,
    true,
    true
  );
  g.pane(FRONT, rim, -GLASS_BACK, 'rose', [-radius, y - radius, radius, y + radius]);
  const d0 = -GLASS_BACK;
  // Hub, spokes and a round head to every petal, in the old window's twelve.
  b.bar(FRONT, circle(0, y, radius * 0.225, 8), 0.07, d0, d0 + 0.15, 'dressed', TONE.dressed, true);
  const headAt = radius * 0.77;
  const headRadius = headAt * Math.sin(Math.PI / ROSE_PETALS);
  for (let i = 0; i < ROSE_PETALS; i++) {
    const a = (i / ROSE_PETALS) * Math.PI * 2;
    const at = (r: number, angle: number): P2 => [Math.cos(angle) * r, y + Math.sin(angle) * r];
    b.bar(
      FRONT,
      [at(radius * 0.24, a), at(headAt * Math.cos(Math.PI / ROSE_PETALS), a)],
      0.055,
      d0,
      d0 + 0.12,
      'dressed',
      TONE.dressed
    );
    const m = a + Math.PI / ROSE_PETALS;
    const c = at(headAt, m);
    const head: P2[] = Array.from({ length: 5 }, (_, k) => {
      const turn = m - Math.PI / 2 + (k / 4) * Math.PI;
      return [c[0] + Math.cos(turn) * headRadius, c[1] + Math.sin(turn) * headRadius];
    });
    b.bar(FRONT, head, 0.055, d0, d0 + 0.12, 'dressed', TONE.dressed);
  }
}

/** The broach spire: an eight-sided spire whose four corner faces ride down on broaches. */
function buildSpire(b: ChurchMasonry) {
  const { half: a, top } = SPIRE;
  const base = SPIRE.base + 0.06;
  const cz = (tower.z0 + tower.z1) / 2;
  const k = a * Math.tan(Math.PI / 8);
  const apex: P3 = [0, top, cz];
  const broach = 1.75;
  for (let q = 0; q < 4; q++) {
    const turn = (x: number, z: number, y: number): P3 => {
      const [c, s] = [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ][q];
      return [x * c - z * s, y, cz + x * s + z * c];
    };
    const v0 = turn(a, -k, base);
    const v1 = turn(a, k, base);
    const v2 = turn(k, a, base);
    const corner = turn(a, a, base);
    // The middle of the corner face, `broach` metres up it.
    const t = broach / (top - base);
    const m = ((a + k) / 2) * (1 - t);
    const point = turn(m, m, base + broach);
    const outward = turn(1, 0, 0);
    const o: P3 = [outward[0], 0.3, outward[2] - cz];
    const d = turn(1, 1, 0);
    const od: P3 = [d[0], 0.5, d[2] - cz];
    const e = turn(0, 1, 0);
    const oe: P3 = [e[0], 0.5, e[2] - cz];
    b.panel([v0, v1, apex], 'slate', TONE.spire, { out: o });
    b.panel([v1, point, v2, apex], 'slate', TONE.spire, { out: od, concave: true });
    b.panel([v1, corner, point], 'slate', TONE.spire, { out: [o[0], 0.5, o[2]] });
    b.panel([corner, v2, point], 'slate', TONE.spire, { out: oe });
    // Lead over every hip.
    for (const [from, to, w] of [
      [v1, apex, 0.055],
      [v2, apex, 0.055],
      [corner, point, 0.05],
    ] as const)
      leadRoll(b, from, to, w, [0, 0, cz]);
    // The eaves' edge, a drip over the cornice.
    b.panel(
      [turn(a, -a, base - 0.06), turn(a, a, base - 0.06), turn(a, a, base), turn(a, -a, base)],
      'plain',
      TONE.lead,
      { out: o }
    );
  }
  // Four small gabled louvres, one to a side.
  const slope = a / (top - base);
  for (const [nx, nz] of [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ]) {
    const y0 = base + 1.5;
    const f = wallFrame([nx * (a - 1.35 * slope), y0, cz + nz * (a - 1.35 * slope)], nx, nz);
    const deep = -0.5;
    const outline: P2[] = [
      [-0.27, 0],
      [0.27, 0],
      [0.27, 0.62],
      [0, 1.12],
      [-0.27, 0.62],
    ];
    b.prism(f, outline, deep, 0, 'oak', TONE.oldOak);
    b.face(
      f,
      [
        [-0.17, 0.08],
        [0.17, 0.08],
        [0.17, 0.62],
        [0, 0.88],
        [-0.17, 0.62],
      ],
      0.012,
      'plain',
      TONE.void
    );
    for (const y of [0.16, 0.32, 0.48, 0.62])
      b.panel(
        [
          onFrame(f, -0.18, y, 0.05),
          onFrame(f, 0.18, y, 0.05),
          onFrame(f, 0.18, y + 0.1, 0.012),
          onFrame(f, -0.18, y + 0.1, 0.012),
        ],
        'oak',
        TONE.oldOak,
        { out: [f.n[0], 1, f.n[2]] }
      );
    for (const hand of [-1, 1])
      b.panel(
        [
          onFrame(f, 0, 1.21, 0.1),
          onFrame(f, hand * 0.36, 0.55, 0.1),
          onFrame(f, hand * 0.36, 0.55, deep),
          onFrame(f, 0, 1.21, deep),
        ],
        'slate',
        TONE.spire,
        { out: [f.s[0] * hand, 0.6, f.s[2] * hand] }
      );
    for (const hand of [-1, 1])
      b.face(
        f,
        [
          [0, 1.21],
          [hand * 0.36, 0.55],
          [hand * 0.3, 0.55],
          [0, 1.1],
        ],
        0.1,
        'oak',
        TONE.oldOak,
        { concave: true }
      );
  }
  // Lead cap, ball and gilt cross.
  b.post(0, cz, top - 0.42, top + 0.05, 0.1, 0.06, 8, 'plain', TONE.lead);
  const ball = top + 0.17;
  const rings = [
    [-0.13, 0.03],
    [-0.075, 0.115],
    [0.02, 0.135],
    [0.095, 0.095],
    [0.135, 0.02],
  ];
  for (let i = 0; i < rings.length - 1; i++)
    b.post(
      0,
      cz,
      ball + rings[i][0],
      ball + rings[i + 1][0],
      rings[i][1],
      rings[i + 1][1],
      6,
      'plain',
      TONE.gold
    );
  const y = ball + 0.1;
  b.box([-0.035, y, cz - 0.025], [0.035, y + 1.02, cz + 0.025], 'plain', TONE.gold);
  b.box([-0.3, y + 0.58, cz - 0.025], [0.3, y + 0.66, cz + 0.025], 'plain', TONE.gold, {
    under: true,
  });
  const cross = wallFrame([0, y + 0.62, cz], 0, 1);
  for (const [s, t] of [
    [-0.33, 0],
    [0.33, 0],
    [0, 0.42],
  ])
    b.prism(cross, circle(s, t, 0.065, 4), -0.03, 0.03, 'plain', TONE.gold, { back: true });
}

/** A lead roll over a hip: two faces meeting along a line lifted off the slates. */
function leadRoll(b: ChurchMasonry, from: P3, to: P3, w: number, middle: P3) {
  const x = from[0] - middle[0];
  const z = from[2] - middle[2];
  const l = Math.hypot(x, z);
  const out = [x / l, z / l];
  const at = (p: P3, s: number, o: number, taper: number): P3 => [
    p[0] + (out[0] * o - out[1] * s) * taper,
    p[1] + o * 0.4 * taper,
    p[2] + (out[1] * o + out[0] * s) * taper,
  ];
  for (const s of [-1, 1])
    b.panel(
      [
        at(from, 0, w, 1),
        at(from, s * w, -w * 0.5, 1),
        at(to, s * w, -w * 0.5, 0.5),
        at(to, 0, w, 0.5),
      ],
      'plain',
      TONE.lead,
      {
        out: [out[0] - out[1] * s, 0.3, out[1] + out[0] * s],
      }
    );
}

function buildNave(b: ChurchMasonry, g: GlassSheet) {
  const roof = { half: nave.half, eaves: nave.eaves, ridge: nave.ridge };
  const porchDoor = pointedArch(along(1, porch.z), PORCH_DOOR.width, -0.1, PORCH_DOOR.spring, 5);
  for (const sign of [-1, 1] as const) {
    const f = side(nave.half, sign);
    const windows = NAVE_WINDOWS.filter(([, s]) => s === sign).map(([z]) => ({
      centre: along(sign, z),
      ...NAVE_WINDOW,
      lights: 2,
    }));
    const [s0, s1] = [along(sign, nave.z0), along(sign, nave.z1)].sort((p, q) => p - q);
    b.face(f, rect(s0, -0.1, s1, nave.eaves), 0, 'ashlar', sign > 0 ? TONE.wall : TONE.wallShade, {
      holes: [...windows.map((w) => windowOutline(w, 0.07)), ...(sign > 0 ? [porchDoor] : [])],
    });
    windows.forEach((w) => pointedWindow(b, g, f, w));
    const lines = sign < 0 ? PARISH_CHURCH.buttresses.yard : PARISH_CHURCH.buttresses.street;
    for (const z of [...lines, nave.z0 + buttressHalf + CORNER_SHY])
      buttress(b, [sign * nave.half, 0, z], sign, 0, [
        [PARISH_CHURCH.buttressReach, 1.95],
        [0.4, 3.45],
      ]);
  }
  const west = wallFrame([0, 0, nave.z1], 0, 1);
  const east = wallFrame([0, 0, nave.z0], 0, -1);
  gable(b, west, { ...roof, base: -0.1 }, []);
  gable(b, east, { ...roof, base: -0.1 }, [], TONE.wallShade);
  gableCross(b, 0, nave.ridge + 0.42, nave.z0 + 0.17, 0, 0.95);
  slateRoof(b, wallFrame([0, 0, 0], 0, 1), roof, nave.z0 + 0.3, nave.z1 - 0.3);
  for (const hand of [-1, 1] as const)
    cornerStones(b, hand * nave.half, nave.z1, hand, 1, 0.62, nave.eaves - 0.56);
  gutter(b, 1, nave.half, nave.eaves - 0.3, nave.z0 + 0.32, nave.z1 - 0.32, [nave.z0 + 0.62]);
  gutter(b, -1, nave.half, nave.eaves - 0.3, nave.z0 + 0.32, nave.z1 - 0.32, [
    nave.z0 + 0.62,
    nave.z1 - 0.72,
  ]);
}

function buildChancel(b: ChurchMasonry, g: GlassSheet) {
  const roof = { half: chancel.half, eaves: chancel.eaves, ridge: chancel.ridge };
  const east = wallFrame([0, 0, chancel.z0], 0, -1);
  const big = { centre: 0, width: 2.05, sill: NAVE_WINDOW.sill, spring: 3.05, lights: 3, steps: 5 };
  gable(b, east, { ...roof, base: -0.1 }, [windowOutline(big, 0.07)], TONE.wallShade);
  pointedWindow(b, g, east, big);
  gableCross(b, 0, chancel.ridge + 0.42, chancel.z0 + 0.17, 0, 0.8);
  slateRoof(b, wallFrame([0, 0, 0], 0, 1), roof, chancel.z0 + 0.3, chancel.z1);
  for (const sign of [-1, 1] as const) {
    const f = side(chancel.half, sign);
    const lancet = {
      centre: along(sign, -7.9),
      width: 0.62,
      sill: NAVE_WINDOW.sill,
      spring: 2.6,
      lights: 1,
      steps: 4,
    };
    const [s0, s1] = [along(sign, chancel.z0), along(sign, chancel.z1)].sort((p, q) => p - q);
    b.face(f, rect(s0, -0.1, s1, chancel.eaves), 0, 'ashlar', TONE.wall, {
      holes: [windowOutline(lancet, 0.07)],
    });
    pointedWindow(b, g, f, lancet);
    cornerStones(b, sign * chancel.half, chancel.z0, sign, -1, 0.62, chancel.eaves - 0.56);
    gutter(b, sign, chancel.half, chancel.eaves - 0.32, chancel.z0 + 0.32, chancel.z1, [
      chancel.z1 - 0.18,
    ]);
  }
}

export function buildPorch(b: ChurchMasonry) {
  const f = wallFrame([porch.x1, 0, porch.z], 1, 0);
  const arch = pointedArch(0, PORCH_ARCH.width, -0.1, PORCH_ARCH.spring, 6);
  const roof = { half: porch.half, eaves: porch.eaves, ridge: porch.ridge };
  gable(b, f, { ...roof, base: -0.1 }, [arch]);
  // Inside: the back of the arch wall, both side walls and the boarded roof.
  const { wall, half } = porch;
  b.face(
    f,
    [
      [-half + wall, -0.1],
      [half - wall, -0.1],
      [half - wall, porch.eaves + 0.3],
      [0, porch.ridge - 0.12],
      [-half + wall, porch.eaves + 0.3],
    ],
    -wall,
    'ashlar',
    TONE.wallShade,
    { holes: [arch], back: true, concave: true }
  );
  revealOpen(b, f, arch, arch, 0, -wall, TONE.weathered);
  b.bar(
    f,
    pointedArch(0, PORCH_ARCH.width + 0.3, PORCH_ARCH.spring - 0.1, PORCH_ARCH.spring, 6),
    0.14,
    0,
    0.08,
    'dressed',
    TONE.dressed
  );
  for (const hand of [-1, 1] as const) {
    const sideFrame = wallFrame([0, 0, porch.z + hand * half], 0, hand);
    b.face(
      sideFrame,
      hand > 0
        ? rect(porch.x0, -0.1, porch.x1, porch.eaves)
        : rect(-porch.x1, -0.1, -porch.x0, porch.eaves),
      0,
      'ashlar',
      TONE.wall
    );
    const inner = porch.z + hand * (half - wall);
    b.panel(
      [
        [porch.x0, 0, inner],
        [porch.x1 - wall, 0, inner],
        [porch.x1 - wall, porch.eaves + 0.3, inner],
        [porch.x0, porch.eaves + 0.3, inner],
      ],
      'ashlar',
      TONE.wallShade,
      { out: [0, 0, -hand] }
    );
    // A stone bench with an oak seat along each wall, clear of the arch.
    const z0 = inner - hand * 0.27;
    b.box(
      [porch.x0, 0, Math.min(inner, z0)],
      [porch.x1 - wall, 0.4, Math.max(inner, z0)],
      'dressed',
      TONE.worn
    );
    b.box(
      [porch.x0, 0.4, Math.min(inner, z0 - hand * 0.03)],
      [porch.x1 - wall, 0.45, Math.max(inner, z0 - hand * 0.03)],
      'oak',
      TONE.oak,
      { under: true }
    );
    const pitch = (porch.ridge - porch.eaves) / half;
    b.panel(
      [
        [porch.x0, porch.ridge - 0.1, porch.z],
        [porch.x1 - wall, porch.ridge - 0.1, porch.z],
        [porch.x1 - wall, porch.eaves - 0.1 + 0.3 * pitch, inner],
        [porch.x0, porch.eaves - 0.1 + 0.3 * pitch, inner],
      ],
      'oak',
      TONE.oldOakShade,
      { out: [0, -1, -hand] }
    );
    for (const x of [porch.x0 + 0.42, porch.x0 + 1.0, porch.x0 + 1.58])
      b.prism(
        wallFrame([x, 0, porch.z], 1, 0),
        [
          [-hand * (half - wall), porch.eaves - 0.12 + 0.3 * pitch],
          [0, porch.ridge - 0.12],
          [0, porch.ridge - 0.26],
          [-hand * (half - wall), porch.eaves - 0.26 + 0.3 * pitch],
        ],
        -0.04,
        0.04,
        'oak',
        TONE.oldOak,
        { back: true, grain: [0, -pitch, hand] }
      );
    // The hood mould's stop, like the windows'.
    const stop = hand * (PORCH_ARCH.width / 2 + 0.15);
    b.prism(
      f,
      rect(stop - 0.1, PORCH_ARCH.spring - 0.24, stop + 0.1, PORCH_ARCH.spring - 0.06),
      0,
      0.12,
      'dressed',
      TONE.weathered
    );
    cornerStones(b, porch.x1, porch.z + hand * half, 1, hand, 0.56, PORCH_ARCH.spring - 0.24);
    // Parish notices, pinned to a board above the bench.
    const board = inner - hand * 0.02;
    b.box(
      [porch.x0 + 0.5, 1.05, Math.min(inner, board)],
      [porch.x0 + 1.35, 1.65, Math.max(inner, board)],
      'oak',
      TONE.door,
      { under: true }
    );
    for (const [x, y, w, h] of hand > 0
      ? [
          [0.58, 1.14, 0.21, 0.3],
          [0.86, 1.22, 0.2, 0.28],
        ]
      : [[0.62, 1.2, 0.3, 0.22]]) {
      const z = board - hand * 0.004;
      b.panel(
        [
          [porch.x0 + x, y, z],
          [porch.x0 + x + w, y, z],
          [porch.x0 + x + w, y + h, z],
          [porch.x0 + x, y + h, z],
        ],
        'plain',
        TONE.paper,
        { out: [0, 0, -hand] }
      );
      // A heading and four lines of writing.
      const ink = z - hand * 0.004;
      for (let line = 0; line < 5; line++) {
        const low = y + h - 0.05 - line * h * 0.17;
        // Writing starts at the reader's left, which is east on one wall and west on the other.
        const [open, close] = [line ? 0.1 : 0.22, [0.22, 0.1, 0.16, 0.12, 0.42][line]];
        const from = porch.x0 + x + w * (hand > 0 ? close : open);
        const to = porch.x0 + x + w * (1 - (hand > 0 ? open : close));
        const tall = line ? 0.009 : 0.022;
        b.panel(
          [
            [from, low, ink],
            [to, low, ink],
            [to, low + tall, ink],
            [from, low + tall, ink],
          ],
          'plain',
          line ? TONE.iron : TONE.heading,
          { out: [0, 0, -hand] }
        );
      }
    }
  }
  slateRoof(b, wallFrame([0, 0, porch.z], 1, 0), roof, nave.half - 0.6, porch.x1 - 0.3, 0.2);
  // The floor runs on under the south door.
  b.box(
    [nave.half - 0.21, -0.06, porch.z - half + wall],
    [porch.x1 + 0.12, 0.025, porch.z + half - wall],
    'dressed',
    TONE.worn
  );
  // A lantern on a rod under the ridge; its panes are in the glass (`porchLantern`).
  const [lx, half2] = [PORCH_LANTERN.x, PORCH_LANTERN.half + 0.03];
  const at = (r: number, low: number, high: number) =>
    b.box([lx - r, low, porch.z - r], [lx + r, high, porch.z + r], 'plain', TONE.iron, {
      under: true,
    });
  at(0.012, PORCH_LANTERN.top + 0.1, porch.ridge - 0.12);
  at(0.07, PORCH_LANTERN.top + 0.05, PORCH_LANTERN.top + 0.11);
  at(half2, PORCH_LANTERN.top, PORCH_LANTERN.top + 0.05);
  at(half2 - 0.01, PORCH_LANTERN.low - 0.03, PORCH_LANTERN.low);
  // The south door, in the nave wall behind.
  const inner = side(nave.half, 1);
  const doorway: Frame = { ...inner, o: [nave.half, 0, porch.z] };
  const outline = pointedArch(0, PORCH_DOOR.width, 0, PORCH_DOOR.spring, 5);
  revealOpen(b, doorway, outline, outline, 0, -0.2, TONE.weathered);
  b.bar(
    doorway,
    pointedArch(0, PORCH_DOOR.width + 0.24, 0.02, PORCH_DOOR.spring, 5),
    0.16,
    0,
    0.04,
    'dressed',
    TONE.dressed
  );
  oakDoor(b, doorway, PORCH_DOOR.width, PORCH_DOOR.spring, -0.2, 1, 5);
}

/** Plinth and sill course, walked round the walls in runs that stop at each door. */
function buildPlinths(b: ChurchMasonry) {
  const plinth: P2[] = [
    [0.09, -0.1],
    [0.09, 0.46],
    [0, 0.56],
  ];
  const door = WEST_DOOR.width / 2 + 0.25;
  const porchNear = porch.z - porch.half;
  const porchFar = porch.z + porch.half;
  const arch = PORCH_ARCH.width / 2;
  const runs: P2[][] = [
    // Yard side of the west front, round the tower, nave, chancel and back to the porch.
    [
      [-door, tower.z1],
      [-tower.half, tower.z1],
      [-tower.half, nave.z1],
      [-nave.half, nave.z1],
      [-nave.half, nave.z0],
      [-chancel.half, nave.z0],
      [-chancel.half, chancel.z0],
      [chancel.half, chancel.z0],
      [chancel.half, nave.z0],
      [nave.half, nave.z0],
      [nave.half, porchNear],
      [porch.x1, porchNear],
      [porch.x1, porch.z - arch],
    ],
    [
      [porch.x1, porch.z + arch],
      [porch.x1, porchFar],
      [nave.half, porchFar],
      [nave.half, nave.z1],
      [tower.half, nave.z1],
      [tower.half, tower.z1],
      [door, tower.z1],
    ],
  ];
  runs.forEach((run) => b.skirt(run, plinth, 'dressed', TONE.worn));
  const course = (y: number): P2[] => [
    [0, y - 0.09],
    [0.055, y - 0.05],
    [0.055, y],
    [0, y + 0.06],
  ];
  const sill = NAVE_WINDOW.sill - 0.27;
  b.skirt(
    [
      [-tower.half, nave.z1],
      [-nave.half, nave.z1],
      [-nave.half, nave.z0],
      [-chancel.half, nave.z0],
    ],
    course(sill),
    'dressed',
    TONE.weathered
  );
  b.skirt(
    [
      [chancel.half, nave.z0],
      [nave.half, nave.z0],
      [nave.half, porchNear],
    ],
    course(sill),
    'dressed',
    TONE.weathered
  );
  b.skirt(
    [
      [-chancel.half, nave.z0],
      [-chancel.half, chancel.z0],
      [chancel.half, chancel.z0],
      [chancel.half, nave.z0],
    ],
    course(sill),
    'dressed',
    TONE.weathered
  );
}

/** The four panes of the lantern in the porch. */
function porchLantern(g: GlassSheet) {
  const { x, half, low, top } = PORCH_LANTERN;
  for (const [nx, nz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ])
    g.pane(
      wallFrame([x + nx * half, 0, porch.z + nz * half], nx, nz),
      rect(-half, low, half, top),
      0,
      'quarry',
      [-0.4, low, 0.4, low + 0.8]
    );
}

let built: { body: THREE.BufferGeometry; glass: THREE.BufferGeometry } | null = null;
export function parishChurchGeometry() {
  if (built) return built;
  const b = new ChurchMasonry();
  const g = new GlassSheet();
  buildTower(b, g);
  buildSpire(b);
  buildNave(b, g);
  buildChancel(b, g);
  buildPlinths(b);
  porchLantern(g);
  built = { body: b.finish('parish-church-body'), glass: g.finish() };
  return built;
}
