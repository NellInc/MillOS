/**
 * THE QUIET ROOM FROM OUTSIDE (`finRooms`).
 *
 * The furnished room (B19) was a green box with fence boards round its foot, and
 * read as a crate. It is now built as a mill builds an office on its floor: a
 * plinth, narrow dark boards to a dado, framed panels above them, a strip of
 * ribbed glass under the eaves that the room's lamp shows through, a moulded
 * cornice and a low hipped roof with a lantern on top. On the lane side stand a
 * bench and a row of pegs. The inside, the door, the window and the signs stay.
 *
 * Everything joins the room's own buffers, so nothing here is a draw of its own.
 * The frame is the room's: x to the east, the door on the -z face.
 */
import * as THREE from 'three';
import { QUIET_BENCH, QUIET_WINDOW } from '../../constants/quietRoomLayout';
import { QUIET_ROOM } from '../../constants/accessibilityLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import {
  bar,
  bentBar,
  lathe,
  rolled,
  shadeBy,
  softBox,
  steady,
  type V3,
} from '../facilities/roomCraft';

const { width: W, depth: D } = QUIET_ROOM;
const HW = W / 2,
  HD = D / 2;

/** Rails on the three closed sides: their under and upper edges. */
const PLINTH = 0.13,
  DADO = [0.98, 1.05] as const,
  HEAD = [2.0, 2.055] as const,
  EAVES = 2.37;
/** The cornice stands this far out, and the roof starts at its edge. */
const OUT = 0.1,
  ROOF = 2.565;
const LANTERN = 0.4,
  LANTERN_BASE = 2.79,
  LANTERN_HEAD = 3.03;

const GREEN = '#35584f';
const GREEN_DEEP = '#294840';
const PANEL = '#547a70';
const CREAM = '#d9cba8';
const BOARD = '#7a5231';
const LEAD = '#4b5054';
const GLASS = '#f1dcae';
const BRASS = '#b8904f';

type Quad = readonly [V3, V3, V3, V3];

/** Flat four-cornered faces, seen from the side their corners run anticlockwise on. */
function faces(quads: readonly Quad[]): THREE.BufferGeometry {
  const at: number[] = [],
    facing: number[] = [],
    index: number[] = [];
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  quads.forEach((quad, q) => {
    a.set(...quad[0]);
    b.set(...quad[2]).sub(a);
    c.set(...quad[3]).sub(new THREE.Vector3(...quad[1]));
    const n = b.cross(c).normalize();
    for (const corner of quad) {
      at.push(...corner);
      facing.push(n.x, n.y, n.z);
    }
    const k = q * 4;
    index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  });
  const geometry = new THREE.BufferGeometry().setIndex(index);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(facing, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(quads.length * 8), 2));
  return geometry;
}

/** A moulding round the room, mitred at its corners: `[out from the wall, height]`, upwards. */
function round(profile: readonly (readonly [number, number])[], hw = HW, hd = HD): Quad[] {
  const quads: Quad[] = [];
  const corner = (i: number, [out, y]: readonly [number, number]): V3 => [
    (i === 0 || i === 3 ? -1 : 1) * (hw + out),
    y,
    (i < 2 ? 1 : -1) * (hd + out),
  ];
  for (let p = 0; p + 1 < profile.length; p++)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quads.push([
        corner(i, profile[p]),
        corner(j, profile[p]),
        corner(j, profile[p + 1]),
        corner(i, profile[p + 1]),
      ]);
    }
  return quads;
}
const moulding = (profile: readonly (readonly [number, number])[], hw = HW, hd = HD) =>
  faces(round(profile, hw, hd));

/** The three closed sides: a point `u` along, `y` up and `out` from the wall's face. */
const SIDES = [
  { id: 'west', put: (u: number, y: number, out: number): V3 => [-HW - out, y, u] },
  { id: 'back', put: (u: number, y: number, out: number): V3 => [u, y, HD + out] },
  { id: 'east', put: (u: number, y: number, out: number): V3 => [HW + out, y, -u] },
] as const;
type Side = (typeof SIDES)[number];

/** A face between two corners on a side, turned outwards. */
const flat = (side: Side, u0: number, u1: number, y0: number, y1: number, out: number): Quad => [
  side.put(u0, y0, out),
  side.put(u1, y0, out),
  side.put(u1, y1, out),
  side.put(u0, y1, out),
];

/** A bar on a side: a box in the side's own measure. */
function strip(
  side: Side,
  u0: number,
  u1: number,
  y0: number,
  y1: number,
  back: number,
  out: number
) {
  const a = side.put(u0, y0, back),
    b = side.put(u1, y1, out);
  return rolled(
    [Math.abs(a[0] - b[0]), y1 - y0, Math.abs(a[2] - b[2])],
    [(a[0] + b[0]) / 2, (y0 + y1) / 2, (a[2] + b[2]) / 2],
    0.005
  );
}

/** A panel raised in its frame: a flat field with four chamfers down to the ground. */
function raised(side: Side, u0: number, u1: number, y0: number, y1: number): Quad[] {
  const low = 0.001,
    high = 0.013,
    edge = 0.055;
  const o = [
    side.put(u0, y0, low),
    side.put(u1, y0, low),
    side.put(u1, y1, low),
    side.put(u0, y1, low),
  ];
  const i = flat(side, u0 + edge, u1 - edge, y0 + edge, y1 - edge, high);
  return [i, ...[0, 1, 2, 3].map((k): Quad => [o[k], o[(k + 1) % 4], i[(k + 1) % 4], i[k]])];
}

/**
 * Faces of obscured glass with their own light in them (`withRoomGlow`): `glow` is
 * how much of the room's lamp shows through at each corner.
 */
function lit(quads: readonly Quad[], glow: (corner: V3) => number): THREE.BufferGeometry {
  const plot = new PlotGeometry();
  plot.add(faces(quads), GLASS);
  const geometry = plot.parts[0];
  geometry.setAttribute(
    'glow',
    new THREE.Float32BufferAttribute(
      quads.flatMap((quad) => quad.map(glow)),
      1
    )
  );
  return geometry;
}

const _tone = new THREE.Color();
const _wood = new THREE.Color(BOARD);
const _dark = new THREE.Color('#4d321d');

/**
 * What stands outside the quiet room, into its fittings and its small things.
 * Returns the lit glass, which carries its own `glow`.
 */
export function addCabin(g: PlotGeometry, small: PlotGeometry): THREE.BufferGeometry[] {
  const glass: THREE.BufferGeometry[] = [];
  const window = QUIET_WINDOW;
  const posts = [-HW + 0.055, -0.41, 0.41, HW - 0.055];
  const quads: Quad[] = [],
    grounds: Quad[] = [];
  for (const side of SIDES) {
    // Narrow boards from the plinth to the dado, no two quite the same brown.
    const pitch = 0.0465;
    for (let bay = 0; bay < 3; bay++) {
      const from = posts[bay] + (bay ? 0.026 : 0.05),
        to = posts[bay + 1] - (bay < 2 ? 0.026 : 0.05);
      const count = Math.floor((to - from) / pitch);
      const step = (to - from) / count;
      for (let i = 0; i < count; i++) {
        const u = from + step * (i + 0.5);
        const mix = steady(i + bay * 20, side.put(1, 0, 0)[0]);
        const w = step * 0.4;
        shadeBy(
          g,
          faces([
            flat(side, u - w, u + w, PLINTH, DADO[0], 0.006),
            [
              side.put(u - step / 2, PLINTH, -0.006),
              side.put(u - w, PLINTH, 0.006),
              side.put(u - w, DADO[0], 0.006),
              side.put(u - step / 2, DADO[0], -0.006),
            ],
            [
              side.put(u + w, PLINTH, 0.006),
              side.put(u + step / 2, PLINTH, -0.006),
              side.put(u + step / 2, DADO[0], -0.006),
              side.put(u + w, DADO[0], 0.006),
            ],
          ]),
          (x, y, z) => {
            const out = Math.max(Math.abs(x) - HW, Math.abs(z) - HD);
            _tone.copy(_wood).lerp(_dark, 0.45 * mix);
            // The joints are dark, and the foot is scuffed darker than the rest.
            return _tone.multiplyScalar(
              (out < 0 ? 0.3 : 1) * (0.72 + 0.28 * Math.min(1, y / 0.55))
            );
          }
        );
      }
      // One framed panel a bay between the dado and the strip of glass.
      const showsWindow = side.id === 'east' && bay === 1;
      if (!showsWindow) {
        quads.push(...raised(side, from + 0.03, to - 0.03, DADO[1] + 0.05, HEAD[0] - 0.05));
        grounds.push(flat(side, from - 0.01, to + 0.01, DADO[1] - 0.01, HEAD[0] + 0.03, -0.009));
      }
    }
    // Stiles, and the rails they stand between.
    const deep = 0.026;
    for (const [i, u] of posts.entries()) {
      const half = i % 3 ? 0.032 : 0.055;
      const broken = side.id === 'east' && i % 3 !== 0;
      if (broken) {
        // The window's own oak stands here between sill and head.
        g.add(strip(side, u - half, u + half, 0.1, window.sill - 0.02, -0.012, deep), GREEN);
        g.add(strip(side, u - half, u + half, window.head, EAVES + 0.02, -0.012, deep), GREEN);
        continue;
      }
      // The corner ones close the corner: past the back wall's, and past the glass front's post.
      const past = side.id === 'back' ? deep : 0.004;
      const [from, to] = [i === 0 ? -HW - past : u - half, i === 3 ? HW + past : u + half];
      g.add(strip(side, from, to, 0.1, EAVES + 0.02, -0.012, deep), GREEN);
    }
    const rail = (u0: number, u1: number, y0: number, y1: number, out: number, colour: string) =>
      g.add(strip(side, u0, u1, y0, y1, -0.012, out), colour);
    // They run round the corners, and stop at the glass front.
    const round = side.id === 'back' ? 0.034 : 0.006;
    rail(-HW - round, HW + round, DADO[0], DADO[1], 0.034, GREEN);
    rail(-HW - round, HW + round, HEAD[0] + 0.02, HEAD[1], 0.034, GREEN);
    // Ribbed glass: rounded flutes a finger wide, bright on one flank and dim on the other.
    for (let bay = 0; bay < 3; bay++) {
      const from = posts[bay] + (bay ? 0.032 : 0.055),
        to = posts[bay + 1] - (bay < 2 ? 0.032 : 0.055);
      const count = Math.round((to - from) / 0.05);
      const step = (to - from) / count;
      const ribs: Quad[] = [];
      for (let i = 0; i < count; i++) {
        const u = from + step * i;
        for (const [a, b, x, y] of [
          [0, 0.5, 0.004, 0.013],
          [0.5, 1, 0.013, 0.004],
        ])
          ribs.push([
            side.put(u + a * step, HEAD[1], x),
            side.put(u + b * step, HEAD[1], y),
            side.put(u + b * step, EAVES, y),
            side.put(u + a * step, EAVES, x),
          ]);
      }
      // A flute's crown gathers the light; the lamp stands high, so the top is brighter.
      const crown = Math.abs(side.put(0, 0, 0.009)[side.id === 'back' ? 2 : 0]);
      glass.push(
        lit(
          ribs,
          (p) =>
            (Math.abs(p[side.id === 'back' ? 2 : 0]) > crown ? 4.3 : 2.1) *
            (p[1] > 2.2 ? 1.1 : 0.85)
        )
      );
      // One bar halves each light, and a cream bead holds its foot.
      const mid = (from + to) / 2;
      g.add(strip(side, mid - 0.009, mid + 0.009, HEAD[1], EAVES, 0, 0.022), GREEN);
    }
  }
  g.add(faces(quads), PANEL);
  g.add(faces(grounds), GREEN_DEEP);

  // The plinth, the cream bead over the glass and the cornice, mitred round all four sides.
  // The plinth opens at the door; the front keeps the metal frame its glass stands in.
  for (const side of SIDES)
    if (side.id === 'back')
      g.add(strip(side, -HW - 0.034, HW + 0.034, 0, PLINTH, -0.012, 0.034), GREEN_DEEP);
    else g.add(strip(side, -HW - 0.008, HW + 0.008, 0, PLINTH, -0.012, 0.034), GREEN_DEEP);
  g.add(
    moulding([
      [0.02, EAVES],
      [0.036, EAVES],
      [0.036, EAVES + 0.022],
      [0.024, EAVES + 0.022],
      [0.024, EAVES + 0.05],
    ]),
    GREEN
  );
  g.add(
    moulding([
      [0.024, EAVES + 0.05],
      [0.044, EAVES + 0.056],
      [0.044, EAVES + 0.076],
    ]),
    CREAM
  );
  g.add(
    moulding([
      [0.044, EAVES + 0.076],
      [0.052, EAVES + 0.095],
      [0.068, EAVES + 0.115],
      [OUT - 0.006, EAVES + 0.128],
      [OUT, EAVES + 0.132],
      [OUT, ROOF - 0.012],
    ]),
    GREEN
  );
  // A dentil course under the crown catches the hall's light in small teeth.
  for (const side of SIDES)
    for (let i = 0; i < 18; i++) {
      const u = -HW + 0.05 + i * ((W - 0.1) / 17);
      g.add(
        faces([
          flat(side, u - 0.024, u + 0.024, EAVES + 0.08, EAVES + 0.108, 0.071),
          [
            side.put(u - 0.024, EAVES + 0.08, 0.044),
            side.put(u + 0.024, EAVES + 0.08, 0.044),
            side.put(u + 0.024, EAVES + 0.08, 0.071),
            side.put(u - 0.024, EAVES + 0.08, 0.071),
          ],
        ]),
        CREAM
      );
    }

  // A hipped lead roof with standing seams, and its rolled edge.
  g.add(
    moulding([
      [OUT, ROOF - 0.012],
      [OUT + 0.014, ROOF - 0.006],
      [OUT + 0.014, ROOF + 0.008],
      [OUT - 0.004, ROOF + 0.014],
      [LANTERN - HW, LANTERN_BASE],
    ]),
    LEAD
  );
  const rise = (out: number) =>
    ROOF + 0.014 + ((OUT - out) / (OUT + HW - LANTERN)) * (LANTERN_BASE - ROOF - 0.014);
  const all = [
    ...SIDES,
    { id: 'front', put: (u: number, y: number, out: number): V3 => [-u, y, -HD - out] },
  ];
  for (const { put } of all)
    for (const u of [-0.96, -0.64, -0.32, 0, 0.32, 0.64, 0.96]) {
      const top = Math.max(Math.abs(u), LANTERN) - HW;
      g.add(
        bar(put(u, rise(OUT) + 0.004, OUT), put(u, rise(top) + 0.004, top), 0.011, 5, true),
        LEAD
      );
    }

  // The lantern: a curb, four lights with a bar in each, and a cap with a ball on it.
  const post = LANTERN - 0.05;
  g.add(
    moulding(
      [
        [0.02, LANTERN_BASE - 0.05],
        [0.02, LANTERN_BASE + 0.03],
        [-0.03, LANTERN_BASE + 0.036],
      ],
      LANTERN - 0.02,
      LANTERN - 0.02
    ),
    GREEN
  );
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      g.add(
        rolled(
          [0.05, LANTERN_HEAD - LANTERN_BASE, 0.05],
          [x * post, (LANTERN_HEAD + LANTERN_BASE) / 2, z * post],
          0.006
        ),
        GREEN
      );
  glass.push(
    lit(
      round(
        [
          [0, LANTERN_BASE + 0.03],
          [0, LANTERN_HEAD - 0.02],
        ],
        post,
        post
      ),
      (p) => (p[1] > 2.9 ? 2.4 : 4.2)
    )
  );
  for (const s of [-1, 1])
    for (const t of [-1, 0, 1]) {
      const y = (LANTERN_HEAD + LANTERN_BASE) / 2;
      const tall = LANTERN_HEAD - LANTERN_BASE - 0.02;
      g.add(new THREE.BoxGeometry(0.016, tall, 0.016).translate(t * 0.17, y, s * post), GREEN);
      g.add(new THREE.BoxGeometry(0.016, tall, 0.016).translate(s * post, y, t * 0.17), GREEN);
    }
  g.add(
    moulding(
      [
        [-0.05, LANTERN_HEAD - 0.025],
        [0.05, LANTERN_HEAD - 0.012],
        [0.05, LANTERN_HEAD + 0.014],
        [0.03, LANTERN_HEAD + 0.02],
        [0.03 - LANTERN, LANTERN_HEAD + 0.15],
      ],
      LANTERN,
      LANTERN
    ),
    LEAD
  );
  g.add(
    lathe(
      [0, LANTERN_HEAD + 0.13, 0],
      [
        [0.04, 0],
        [0.036, 0.024],
        [0.012, 0.034],
        [0.012, 0.05],
        [0.03, 0.068],
        [0.034, 0.088],
        [0.022, 0.11],
        [0, 0.12],
      ],
      12
    ),
    BRASS
  );

  addBench(g, small);
  return glass;
}

/** A slatted oak bench on stout legs, its back slat on the wall's boards, and pegs above it. */
function addBench(g: PlotGeometry, small: PlotGeometry) {
  const { from, to, seat } = QUIET_BENCH;
  const wall = -HW - 0.008,
    front = -HW - QUIET_BENCH.depth;
  const middle = (from + to) / 2,
    length = to - from;
  const slat = (wall - front) / 5;
  for (let i = 0; i < 5; i++)
    g.add(
      rolled([slat - 0.008, 0.026, length], [wall - slat * (i + 0.5), seat - 0.013, middle], 0.006),
      ['#a8723f', '#b57d49', '#a06b3a', '#b07845', '#a97440'][i]
    );
  const leg = 0.056;
  // The plinth stands out 36 mm at the floor, and the back legs stand before it.
  const back = -HW - 0.04 - leg / 2,
    fore = front + 0.02 + leg / 2;
  const under = seat - 0.026;
  for (const z of [from + 0.12, to - 0.12]) {
    for (const x of [back, fore])
      g.add(rolled([leg, under, leg], [x, under / 2, z], 0.007), '#7d5230');
    g.add(
      rolled([back - fore, 0.062, 0.03], [(back + fore) / 2, under - 0.034, z], 0.004),
      '#8a5a31'
    );
    g.add(rolled([back - fore, 0.044, 0.03], [(back + fore) / 2, 0.13, z], 0.004), '#734a2a');
  }
  // One rail under the front slats, one low between the two ends.
  g.add(rolled([0.026, 0.066, length - 0.2], [fore, under - 0.036, middle], 0.004), '#8a5a31');
  g.add(rolled([0.03, 0.046, length - 0.26], [(back + fore) / 2, 0.13, middle], 0.004), '#734a2a');
  // The peg rail, a flat cap on one peg and a canvas bag on another.
  const y = 1.66;
  g.add(rolled([0.022, 0.085, 1.1], [-HW - 0.026, y, middle], 0.005), '#8a5a31');
  for (let i = 0; i < 5; i++) {
    const z = middle - 0.44 + i * 0.22;
    small.add(
      bentBar(
        [
          [-HW - 0.036, y - 0.005, z],
          [-HW - 0.075, y - 0.012, z],
          [-HW - 0.098, y + 0.004, z],
          [-HW - 0.104, y + 0.03, z],
        ],
        0.0065,
        5,
        5
      ),
      BRASS
    );
  }
  // The cap hangs by its lining, crown outwards.
  const capZ = middle - 0.22;
  shadeBy(
    g,
    new THREE.SphereGeometry(0.128, 16, 6, 0, Math.PI * 2, 0, Math.PI * 0.62)
      .scale(1, 0.36, 1.06)
      .rotateZ(Math.PI / 2 - 0.12)
      .translate(-HW - 0.072, y - 0.07, capZ),
    // Tweed in eight pieces, meeting at a button.
    (_x, yy, z) => {
      const turn = Math.atan2(yy - (y - 0.07), z - capZ);
      const seam = Math.abs(Math.sin(turn * 4));
      return _tone
        .set('#8a7f68')
        .multiplyScalar(seam < 0.3 ? 0.7 : 0.92 + 0.08 * Math.sin(turn * 8));
    }
  );
  g.add(rolled([0.012, 0.02, 0.02], [-HW - 0.12, y - 0.062, capZ], 0.005), '#5b5342');
  g.add(
    new THREE.CylinderGeometry(0.098, 0.112, 0.009, 16, 1, false, -Math.PI / 2, Math.PI)
      .scale(0.62, 1, 1)
      .rotateY(-Math.PI / 2)
      .rotateZ(Math.PI / 2 - 0.3)
      .translate(-HW - 0.066, y - 0.168, capZ),
    '#5b5342'
  );
  // A canvas satchel, broad at its foot, its flap buckled down over the front.
  const bagZ = middle + 0.22;
  const mouth = y - 0.28,
    foot = y - 0.52;
  const swell = (geometry: THREE.BufferGeometry, wide: number) => {
    const p = geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const down = Math.min(1, Math.max(0, (mouth - p.getY(i)) / (mouth - foot)));
      p.setX(i, -HW - 0.036 + (p.getX(i) + HW + 0.036) * (0.62 + 0.38 * down * (1.7 - 0.7 * down)));
      p.setZ(i, bagZ + (p.getZ(i) - bagZ) * (1 + wide * down));
    }
    geometry.computeVertexNormals();
    return geometry;
  };
  const cloth = (colour: string) => (_x: number, yy: number) =>
    _tone.set(colour).multiplyScalar(0.78 + (0.3 * (yy - foot)) / (mouth - foot));
  shadeBy(
    g,
    swell(
      softBox([0.08, mouth - foot, 0.29], [-HW - 0.077, (mouth + foot) / 2, bagZ], 0.028, 2),
      0.1
    ),
    cloth('#a8925f')
  );
  shadeBy(
    g,
    swell(softBox([0.094, 0.15, 0.292], [-HW - 0.081, mouth - 0.066, bagZ], 0.02, 1), 0.1),
    cloth('#8f7a4a')
  );
  for (const z of [-0.075, 0.075]) {
    g.add(rolled([0.012, 0.115, 0.02], [-HW - 0.118, mouth - 0.12, bagZ + z], 0.003), '#5f3d22');
    small.add(rolled([0.008, 0.026, 0.03], [-HW - 0.126, mouth - 0.13, bagZ + z], 0.002), BRASS);
  }
  g.add(
    bentBar(
      [
        [-HW - 0.07, mouth - 0.02, bagZ - 0.13],
        [-HW - 0.075, y - 0.12, bagZ - 0.068],
        [-HW - 0.092, y + 0.012, bagZ - 0.012],
        [-HW - 0.092, y + 0.012, bagZ + 0.012],
        [-HW - 0.075, y - 0.12, bagZ + 0.068],
        [-HW - 0.07, mouth - 0.02, bagZ + 0.13],
      ],
      0.0085,
      16,
      4
    ),
    '#5f3d22'
  );
}
