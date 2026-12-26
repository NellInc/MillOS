import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MILL_BANK } from '../../constants/millBank';
import { MILL_PROCESS_PORTS, PROCESS_MACHINE_INSTALL_SCALE } from '../../constants/siteLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { MILL_CONTROL_FACE } from './machineFinishGeometry';
import { millOn } from '../../constants/millFinish';
import { addWheelGuard, WHEEL_GUARD } from './wheelGuard';

/**
 * THE ROLLER MILL BANK (B11), in metres about one machine's centre on the floor.
 *
 * A mill floor is rows of these: cast ends, light doors, a brass wheel each side
 * to set the rolls, and a round feed neck on top. One machine is one geometry in
 * one paint, so twelve of them are one draw. What the three share (the plinth,
 * the end cheeks, the product trunk behind, the belts) is a second geometry, one
 * per bank. The bank's number is a third (`millBankLettering.ts`).
 */
// ART finMills: the brighter paint goes when finMills is on for good
const CALM = millOn(2);
const PAINT = {
  enamel: '#247773',
  deep: '#1b5553',
  bone: CALM ? '#d2c8ab' : '#efe5c8',
  shade: CALM ? '#c0b591' : '#d8caa4',
  /** The doors and the rail over them: green, so the windows stand out of a dark front. */
  leaf: CALM ? '#1f625f' : '#efe5c8',
  /** Where floury hands have been on them. */
  hands: CALM ? '#46786f' : '#c9b98f',
  /** What hands turn, and keep bright. */
  brass: '#e9b356',
  /** Beads, bands and pulls: brass nobody polishes. */
  bead: CALM ? '#a1854c' : '#e9b356',
  ochre: CALM ? '#a1854c' : '#da9345',
  ink: '#152f35',
  void: '#0b1517',
  steel: '#b7c2be',
  iron: '#3b4a4d',
  stone: '#b3b09f',
  red: '#b83228',
  yellow: '#d9a520',
  green: '#2f9e6b',
} as const;

const { pitch, plinth, casing, feed } = MILL_BANK;
const TOP = plinth.top;
/** The casing's deck, where the feed hood and the status lamp stand. */
export const MILL_STAND_DECK_Y = 1.98;

/**
 * Where a door and its cover sit on one machine, for whoever opens them (B3):
 * `leafX` either side of the machine's centre, the cover's middle and size on
 * the door, and the door's face.
 */
export const MILL_STAND_DOOR = {
  leafX: 0.6,
  leaf: [1.14, 0.8] as const,
  centreY: 0.94,
  face: 0.812,
  cover: { y: 0.96, width: 0.42, height: 0.56 },
  /** The pane that takes the cover's place (B3): its middle, its clear size, the glass's own plane. */
  pane: { y: 0.935, width: 0.74, height: 0.67, z: 0.8 },
} as const;

/** The room behind the panes: how deep and how high the body stands open (B3). */
export const MILL_WINDOW_ROOM = { back: 0.14, floor: 0.45, ceiling: 1.31 } as const;

type Vec3 = readonly [number, number, number];
type Outline = readonly (readonly [z: number, y: number, radius: number])[];

/** The cast end's outline, front (+z) to back: a sloped shoulder over the doors, a square back. */
const CASTING: Outline = [
  [casing.front, TOP, 0.02],
  [casing.front, 1.44, 0.16],
  [0.37, MILL_STAND_DECK_Y, 0.12],
  [-0.68, MILL_STAND_DECK_Y, 0.1],
  [casing.back, 1.84, 0.08],
  [casing.back, TOP, 0.02],
];

/** The same outline drawn in (or, below zero, out) by a constant margin. */
function inset(outline: Outline, by: number): Outline {
  const n = outline.length;
  return outline.map(([z, y, r], i) => {
    const [pz, py] = outline[(i + n - 1) % n];
    const [nz, ny] = outline[(i + 1) % n];
    const normal = (az: number, ay: number, bz: number, by2: number) => {
      const l = Math.hypot(bz - az, by2 - ay);
      return [-(by2 - ay) / l, (bz - az) / l] as const;
    };
    const a = normal(pz, py, z, y);
    const b = normal(z, y, nz, ny);
    const k = by / (1 + a[0] * b[0] + a[1] * b[1]);
    return [z + (a[0] + b[0]) * k, y + (a[1] + b[1]) * k, r] as const;
  });
}

/** An outline in (z, y) run along x from `x0` to `x1`, its corners rounded. */
function along(outline: Outline, x0: number, x1: number, steps = 4): THREE.BufferGeometry {
  // Extrude draws in (x, y) and runs along z; a quarter turn takes z to x and x to -z.
  const points: THREE.Vector2[] = [];
  const n = outline.length;
  outline.forEach(([z, y, r], i) => {
    const here = new THREE.Vector2(-z, y);
    const back = new THREE.Vector2(-outline[(i + n - 1) % n][0], outline[(i + n - 1) % n][1]);
    const next = new THREE.Vector2(-outline[(i + 1) % n][0], outline[(i + 1) % n][1]);
    const from = here.clone().add(back.sub(here).setLength(r));
    const to = here.clone().add(next.sub(here).setLength(r));
    const count = r > 0.05 ? steps : 1;
    for (let k = 0; k <= count; k++) {
      const t = k / count;
      points.push(
        new THREE.Vector2(
          (1 - t) ** 2 * from.x + 2 * t * (1 - t) * here.x + t * t * to.x,
          (1 - t) ** 2 * from.y + 2 * t * (1 - t) * here.y + t * t * to.y
        )
      );
    }
  });
  const run = new THREE.ExtrudeGeometry(new THREE.Shape(points), {
    depth: x1 - x0,
    bevelEnabled: false,
  });
  const smooth = toCreasedNormals(run, 0.6);
  return smooth.rotateY(Math.PI / 2).translate(x0, 0, 0);
}

function disc(
  g: PlotGeometry,
  axis: 'x' | 'y' | 'z',
  at: Vec3,
  radius: number,
  depth: number,
  colour: string,
  sides = 16,
  /** A band round something wider: its ends are inside it, and are not drawn. */
  band = false
) {
  const c = new THREE.CylinderGeometry(radius, radius, depth, sides, 1, band);
  if (axis === 'x') c.rotateZ(-Math.PI / 2);
  if (axis === 'z') c.rotateX(Math.PI / 2);
  g.add(c.translate(...at), colour);
}

/** A cast hand wheel standing off a face: rim, three arms, boss and knob. */
function handWheel(g: PlotGeometry, x: number, y: number, z: number, radius: number, turn: number) {
  g.add(new THREE.TorusGeometry(radius, 0.017, 4, 16).translate(x, y, z + 0.09), PAINT.brass);
  for (let i = 0; i < 3; i++) {
    const a = turn + (i * 2 * Math.PI) / 3;
    g.beam(
      [x, y, z + 0.075],
      [x + Math.cos(a) * radius, y + Math.sin(a) * radius, z + 0.09],
      0.018,
      PAINT.brass
    );
  }
  disc(g, 'z', [x, y, z + 0.045], 0.03, 0.09, PAINT.steel, 8, true);
  disc(g, 'z', [x, y, z + 0.09], 0.036, 0.05, PAINT.brass, 8);
  const k = turn + Math.PI / 3;
  disc(
    g,
    'z',
    [x + Math.cos(k) * radius, y + Math.sin(k) * radius, z + 0.125],
    0.018,
    0.06,
    PAINT.ink,
    8
  );
}

/**
 * A soft-edged mark on a flat face, `tone` in the middle and `ground` at the rim,
 * so it has no outline: where hands and boots have been, or flour has settled.
 * Drawn facing +z, or up when `flat`.
 */
function mark(
  g: PlotGeometry,
  at: Vec3,
  half: readonly [number, number],
  tone: string,
  /** What the rim must melt into, at its height above the mark's middle. */
  ground: (rise: number) => THREE.Color,
  flat = false
) {
  const spot = new THREE.CircleGeometry(1, 10);
  const p = spot.getAttribute('position');
  // No two marks alike: the rim wanders with the place it is at.
  for (let i = 1; i < p.count; i++) {
    const a = ((i - 1) / 10) * Math.PI * 2;
    const reach = 1 + 0.16 * Math.sin(3 * a + at[0] * 7) + 0.1 * Math.sin(5 * a + at[1] * 11);
    p.setXY(i, p.getX(i) * reach, p.getY(i) * reach);
  }
  spot.scale(half[0], half[1], 1);
  if (flat) spot.rotateX(-Math.PI / 2);
  g.add(spot.translate(...at), tone);
  const c = spot.getAttribute('color');
  for (let i = 1; i < c.count; i++) ground(p.getY(i) - at[1]).toArray(c.array, i * 3);
}

/** The colour a rolled panel has at a height, as `PlotGeometry.rolled` shades it. */
const panelTone = (colour: string, fromMiddle: number) =>
  new THREE.Color(colour).multiplyScalar(0.92 + 0.26 * fromMiddle);

/** One hinged door leaf on the front: its cover shut, or a pane of glass in its place (B3). */
function door(g: PlotGeometry, side: 1 | -1, far: boolean, glazed: boolean, mid: boolean) {
  const { leafX, leaf, centreY, face, cover } = MILL_STAND_DOOR;
  const x = side * leafX;
  if (glazed) glazedLeaf(g, x, mid);
  else {
    // ART B3: Low keeps the shut cover, and from afar it stands in for the pane
    g.box([leaf[0] + 0.05, leaf[1] + 0.05, 0.02], [x, centreY, face - 0.034], PAINT.void);
    g.rolled([leaf[0], leaf[1], 0.05], [x, centreY, face - 0.025], PAINT.leaf, 0.02, 0.05);
    // The cover: a shut steel shutter in a brass frame, where the rolls are.
    const { y, width, height } = cover;
    g.rolled([width + 0.09, height + 0.09, 0.03], [x, y, face + 0.008], PAINT.bead, 0.014, 0.05);
    g.box([width, height, 0.012], [x, y, face + 0.024], far ? PAINT.enamel : PAINT.deep);
    if (far) return;
    for (let i = 0; i < 6; i++)
      g.add(
        new THREE.BoxGeometry(width - 0.05, 0.056, 0.022)
          .rotateX(0.35)
          .translate(x, y - height / 2 + 0.07 + i * ((height - 0.14) / 5), face + 0.032),
        PAINT.enamel
      );
  }
  if (mid) return;
  // Hinges on the cast end, a pull on the meeting edge.
  for (const dy of [-0.27, 0.27]) {
    const hx = x + side * (leaf[0] / 2 - 0.035);
    g.add(
      new THREE.CylinderGeometry(0.02, 0.02, 0.13, 6).translate(
        hx + side * 0.04,
        centreY + dy,
        face
      ),
      PAINT.steel
    );
    g.box([0.15, 0.045, 0.014], [hx - side * 0.045, centreY + dy, face + 0.005], PAINT.steel);
  }
  const px = x - side * (leaf[0] / 2 - 0.09);
  g.beam([px, centreY - 0.16, face + 0.055], [px, centreY + 0.16, face + 0.055], 0.026, PAINT.bead);
  for (const dy of [-0.13, 0.13])
    g.box([0.022, 0.022, 0.06], [px, centreY + dy, face + 0.025], PAINT.bead);
  // Years of floury hands round the pull.
  mark(
    g,
    [x - side * (leaf[0] / 2 - 0.1), centreY - 0.02, face + 0.0025],
    [0.08, 0.24],
    PAINT.hands,
    (rise) => panelTone(PAINT.leaf, rise / leaf[1] - 0.025)
  );
}

/** A leaf cut out round its pane: two stiles, two rails and a brass bead that holds the glass. */
function glazedLeaf(g: PlotGeometry, x: number, mid: boolean) {
  const { leaf, centreY, face, pane } = MILL_STAND_DOOR;
  const [w, h] = leaf;
  const stile = (w - pane.width) / 2;
  const foot = pane.y - pane.height / 2 - (centreY - h / 2);
  const head = centreY + h / 2 - (pane.y + pane.height / 2);
  // The dark gap round the leaf.
  for (const s of [-1, 1]) {
    g.box([0.05, h + 0.05, 0.02], [x + s * (w / 2), centreY, face - 0.034], PAINT.void);
    g.box([w, 0.05, 0.02], [x, centreY + s * (h / 2), face - 0.034], PAINT.void);
    g.rolled(
      [stile, h, 0.05],
      [x + s * (w / 2 - stile / 2), centreY, face - 0.025],
      PAINT.leaf,
      0.02,
      0.05
    );
  }
  const inner = pane.width + 0.02;
  g.rolled(
    [inner, foot, 0.048],
    [x, centreY - h / 2 + foot / 2, face - 0.026],
    PAINT.leaf,
    0.016,
    0.05
  );
  g.rolled(
    [inner, head, 0.048],
    [x, centreY + h / 2 - head / 2, face - 0.026],
    PAINT.leaf,
    0.016,
    0.05
  );
  // The bead: brass, with a turned screw at each corner.
  const bead = 0.034;
  // Let into the leaf: a hand sliding over the door hardly feels it.
  const proud = 0.008;
  for (const s of [-1, 1]) {
    g.rolled(
      [bead, pane.height + 2 * bead, 0.04],
      [x + s * (pane.width / 2 + bead / 2), pane.y, face + proud - 0.02],
      PAINT.bead,
      0.012,
      0.05
    );
    g.rolled(
      [pane.width, bead, 0.04],
      [x, pane.y + s * (pane.height / 2 + bead / 2), face + proud - 0.02],
      PAINT.bead,
      0.012,
      0.05
    );
    for (const t of mid ? [] : [-1, 1])
      disc(
        g,
        'z',
        [
          x + s * (pane.width / 2 + bead / 2),
          pane.y + t * (pane.height / 2 - 0.05),
          face + proud + 0.001,
        ],
        0.009,
        0.006,
        PAINT.ink,
        6
      );
  }
}

/**
 * One four-roller machine of the bank: casing, doors, wheels, feed hood and neck.
 * `far` leaves off whatever is thinner than a pixel from `MILL_BANK_FAR` away.
 * `glazed` hangs a window in each door and opens the body behind it (B3).
 * `mid` leaves off what only glitters from across the hall: screws, hinges, pulls, marks.
 */
export function createMillStandGeometry(
  far = false,
  glazed = false,
  mid = false
): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const half = pitch / 2;
  const cheek = 0.18;
  // Cast ends, their flanges meeting the next machine's in a bolted seam.
  for (const s of [-1, 1] as const) {
    const outer = s * (half - 0.012);
    const inner = s * (half - cheek);
    g.add(along(CASTING, Math.min(outer, inner), Math.max(outer, inner)), PAINT.enamel);
    if (far) continue;
    // A raised bead round the casting's edge, the way iron is stiffened. It stops 2 mm
    // short of the casting's flat end: a cutaway of the next machine bares both, and in
    // one plane the two greens showed through each other in squares and stripes.
    const bead = inset(CASTING, -0.018);
    const b0 = s * (half - 0.045);
    const b1 = s * (half - 0.014);
    g.add(along(bead, Math.min(b1, b0), Math.max(b1, b0)), PAINT.deep);
    if (mid) continue;
    for (const [z, y] of [
      [0.7, 0.62],
      [0.7, 1.24],
      [-0.7, 0.62],
      [-0.7, 1.24],
    ] as const)
      disc(
        g,
        'z',
        [s * (half - 0.11), y, Math.sign(z) * (Math.abs(casing.front) + 0.006)],
        0.022,
        0.024,
        PAINT.steel,
        6
      );
  }
  // The body between them, set back a hand's width behind the doors.
  const body = [...inset(CASTING, 0.03)];
  if (glazed) {
    const front = body[0][0];
    const { back, floor, ceiling } = MILL_WINDOW_ROOM;
    body.splice(
      1,
      0,
      [front, floor + 0.05, 0.004],
      [back, floor, 0.004],
      [back, ceiling, 0.004],
      [front, ceiling, 0.004]
    );
    // The jambs the doors hang on, from the cast ends to behind each leaf's edge.
    for (const s of [-1, 1])
      g.box(
        [0.12, ceiling - floor + 0.08, 0.03],
        [s * 1.22, (ceiling + floor) / 2, front - 0.012],
        PAINT.deep
      );
  }
  g.add(along(body, -(half - cheek), half - cheek), PAINT.deep);

  // Front: doors over a flour drawer, the setting wheels above them.
  door(g, -1, far, glazed, mid);
  door(g, 1, far, glazed, mid);
  g.box([2.44, 0.12, 0.05], [0, 0.45, casing.front - 0.01], PAINT.iron);
  if (!mid) g.box([2.44, 0.018, 0.056], [0, 0.515, casing.front - 0.008], PAINT.bead);
  g.rolled([2.46, 0.115, 0.05], [0, 1.42, casing.front - 0.012], PAINT.leaf, 0.02, 0.05);
  if (!mid) g.box([2.46, 0.02, 0.012], [0, 1.372, casing.front + 0.015], PAINT.ochre);
  if (!far) {
    // Over a window the wheels are smaller: they end above the pane's corner.
    const rim = glazed ? 0.084 : 0.115;
    handWheel(g, -1.0, 1.42, casing.front + 0.01, rim, 0.4);
    handWheel(g, 1.0, 1.42, casing.front + 0.01, rim, 1.5);
  }
  if (!far && !mid) {
    // Hands on the panel under each setting wheel; flour on the bonnet's foot and the deck.
    for (const x of [-1.0, 1.0])
      mark(
        g,
        [x - Math.sign(x) * 0.03, 1.412, casing.front + 0.0155],
        [0.19, 0.045],
        CALM ? PAINT.hands : '#cdbd94',
        (rise) => panelTone(PAINT.leaf, rise / 0.115 - 0.07)
      );
    for (const [x, z, long, wide] of [
      [-0.95, 0.2, 0.2, 0.09],
      [0.92, -0.22, 0.24, 0.12],
      [0.84, 0.24, 0.14, 0.06],
    ] as const)
      mark(
        g,
        [x, MILL_STAND_DECK_Y - 0.0275, z],
        [long, wide],
        '#a9bcae',
        () => new THREE.Color(PAINT.deep),
        true
      );
  }
  for (const x of far || mid ? [] : [-0.34, 0.34]) {
    disc(g, 'z', [x, 1.42, casing.front + 0.022], 0.05, 0.03, PAINT.bead, 10);
    disc(g, 'z', [x, 1.42, casing.front + 0.03], 0.039, 0.024, PAINT.ink, 10);
  }

  // The sloped shoulder: a light bonnet with a long dark sight pane.
  const slope = Math.atan2(casing.front - 0.37, MILL_STAND_DECK_Y - 1.44);
  const bonnet = new PlotGeometry();
  bonnet.rolled([2.4, 0.46, 0.04], [0, 0, 0], PAINT.bone, 0.018, 0.05);
  for (const s of [-1, 1]) {
    bonnet.rolled([0.86, 0.22, 0.03], [s * 0.62, 0.02, 0.016], PAINT.bead, 0.012, 0.05);
    bonnet.box([0.79, 0.155, 0.012], [s * 0.62, 0.02, 0.029], PAINT.void);
    if (!mid) bonnet.box([0.1, 0.022, 0.03], [s * 0.62, -0.155, 0.034], PAINT.steel);
  }
  const lid = bonnet.finish({ keepIndices: true });
  lid.rotateX(-slope).translate(0, 1.725, 0.606);
  g.parts.push(lid);

  // Deck: a bolted feed hood narrowing to the round neck the glass stands on.
  const hoodTop = 2.3;
  const hood = new THREE.CylinderGeometry(0.43, 0.7, hoodTop - 1.97, 4, 1);
  g.add(
    toCreasedNormals(hood.rotateY(Math.PI / 4), 0.5)
      .scale(1.12, 1, 0.94)
      .translate(0, (hoodTop + 1.97) / 2, 0),
    PAINT.enamel
  );
  g.rolled([1.18, 0.05, 1.0], [0, 2.0, 0], PAINT.bone, 0.02, 0.05);
  g.rolled([0.74, 0.05, 0.64], [0, hoodTop, 0], PAINT.bone, 0.02, 0.05);
  disc(g, 'y', [0, (hoodTop + feed.y) / 2, 0], 0.22, feed.y - hoodTop, PAINT.enamel, 14, true);
  disc(g, 'y', [0, hoodTop + 0.05, 0], 0.27, 0.045, PAINT.bead, 14);
  disc(g, 'y', [0, feed.y - 0.03, 0], 0.285, 0.05, PAINT.deep, 14);
  for (const s of far || mid ? [] : [-1, 1]) {
    // Lifting eyes and the bonnet's stays.
    g.add(
      new THREE.TorusGeometry(0.045, 0.014, 4, 8).translate(
        s * 1.05,
        MILL_STAND_DECK_Y + 0.05,
        -0.3
      ),
      PAINT.steel
    );
    g.beam([s * 0.6, 1.99, -0.45], [s * 0.34, 2.24, -0.2], 0.03, PAINT.steel);
  }

  // Back: two plain service doors, hinged and latched, over a row of louvres.
  for (const s of [-1, 1]) {
    const x = s * 0.6;
    const back = casing.back;
    g.box([1.17, 0.86, 0.02], [x, 0.98, back + 0.03], PAINT.void);
    g.rolled([1.12, 0.81, 0.05], [x, 0.98, back + 0.014], PAINT.bone, 0.02, 0.05);
    g.box([1.12, 0.2, 0.04], [x, 1.6, back + 0.012], PAINT.shade);
    if (far || mid) continue;
    for (let i = 0; i < 4; i++)
      g.box([0.62, 0.03, 0.02], [x, 0.74 + i * 0.07, back - 0.016], PAINT.iron);
    for (const dy of [-0.26, 0.26]) {
      g.add(
        new THREE.CylinderGeometry(0.02, 0.02, 0.13, 6).translate(
          x + s * 0.575,
          0.98 + dy,
          back - 0.01
        ),
        PAINT.steel
      );
    }
    g.box([0.035, 0.16, 0.04], [x - s * 0.46, 1.1, back - 0.03], PAINT.bead);
  }
  g.box([2.44, 0.12, 0.05], [0, 0.45, casing.back + 0.01], PAINT.iron);
  return g.finish({ keepIndices: true });
}

/** The belt wheels at the bank's west end, and the plane they turn in (|x| from the anchor). */
export const MILL_BANK_WHEELS = {
  side: -1,
  x: 4.585,
  drive: { y: 1.02, z: -0.3, radius: 0.36 },
  motor: { y: 0.6, z: 0.4, radius: 0.15 },
  belt: 0.075,
} as const;

/** What the three machines share: plinth, end cheeks, product trunk and belt guards. */
export function createMillBankFrameGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const halfLength = plinth.length / 2;
  // One low plinth over a dark toe, with a yellow nosing a foot can see.
  g.box([plinth.length - 0.12, 0.12, plinth.depth - 0.12], [0, 0.1, 0], PAINT.iron);
  g.rolled([plinth.length, TOP - 0.14, plinth.depth], [0, (TOP + 0.14) / 2, 0], PAINT.stone, 0.025);
  for (const z of [-1, 1])
    g.box(
      [plinth.length - 0.1, 0.05, 0.014],
      [0, TOP - 0.045, z * (plinth.depth / 2)],
      PAINT.yellow
    );
  for (const x of [-1, 1])
    g.box([0.014, 0.05, plinth.depth - 0.1], [x * halfLength, TOP - 0.045, 0], PAINT.yellow);
  // Flour drifted along the ledge under the doors, more of it below the pulls.
  const stone = new THREE.Color(PAINT.stone);
  for (const offset of MILL_BANK.offsets)
    for (const [dx, long] of [
      [-0.72, 0.42],
      [0.04, 0.3],
      [0.66, 0.5],
    ] as const)
      mark(
        g,
        [offset + dx, TOP + 0.003, plinth.depth / 2 - 0.066],
        [long, 0.052],
        '#f2ebd8',
        () => stone,
        true
      );

  const cheekFrom = pitch * 1.5 - 0.004;
  for (const s of [-1, 1]) {
    const a = s * cheekFrom;
    const b = s * (cheekFrom + 0.13);
    g.add(along(inset(CASTING, -0.03), Math.min(a, b), Math.max(a, b), 5), PAINT.enamel);
    // The light panel that carries the number at one end and nothing at the other.
    const c = s * Math.abs(MILL_BANK.plates.west.x);
    g.add(
      along(
        [
          [0.7, 0.98, 0.05],
          [0.7, 1.42, 0.1],
          [0.35, 1.88, 0.08],
          [0.1, 1.88, 0.05],
          [0.1, 0.98, 0.05],
        ],
        Math.min(b, c),
        Math.max(b, c)
      ),
      PAINT.bone
    );
    if (s < 0) {
      const { dial } = MILL_BANK.plates;
      disc(g, 'x', [dial.x + 0.013, dial.y, dial.z], dial.diameter / 2 + 0.022, 0.024, PAINT.bead);
    }
    // The breather the casing's warm air leaves by, west end only (`MILL_VENT_OFFSET`).
    if (s < 0)
      for (let i = 0; i < 3; i++)
        g.box([0.02, 0.028, 0.2], [-4.495, 1.74 + i * 0.055, -0.6], PAINT.ink);
    if (s > 0) {
      // The far end has only the rolls' closed bearings: a hall rail may stand close to it.
      for (const [y, z, r] of [
        [1.12, -0.24, 0.13],
        [0.8, 0.2, 0.13],
      ] as const) {
        const at = s * Math.abs(MILL_BANK.plates.west.x);
        disc(g, 'x', [s * (cheekFrom + 0.15), y, z], r + 0.03, 0.05, PAINT.deep, 16);
        disc(g, 'x', [at + 0.02, y, z], r, 0.06, PAINT.iron, 16);
        disc(g, 'x', [at + 0.055, y, z], 0.05, 0.03, PAINT.bead, 10);
      }
      continue;
    }
    // The belt drive: hubs, belt and a hooped guard over the running parts.
    const w = MILL_BANK_WHEELS;
    for (const wheel of [w.drive, w.motor])
      disc(g, 'x', [s * (cheekFrom + 0.17), wheel.y, wheel.z], 0.07, 0.1, PAINT.iron, 12);
    belt(g, s * w.x);
    // ART endHall: the bent tube (`guard`) goes when endHall is on for good
    if (WHEEL_GUARD)
      addWheelGuard(g, s * 4.665, s * 4.48, w.drive, w.motor, {
        sheet: PAINT.enamel,
        edge: PAINT.yellow,
        bolt: PAINT.steel,
        dark: PAINT.void,
      });
    else guard(g, s);
  }

  // Three machines, one lift: their flour gathers in a trunk along the back,
  // under the pipe the plant already draws from.
  const lift = MILL_PROCESS_PORTS.pneumatic;
  const scale = PROCESS_MACHINE_INSTALL_SCALE.rollerMill;
  const liftZ = lift[2] * scale;
  const liftY = lift[1] * scale;
  const trunk = new THREE.CylinderGeometry(0.17, 0.17, pitch * 2 + 0.7, 14)
    .rotateZ(Math.PI / 2)
    .translate(0, liftY + 0.14, liftZ);
  g.add(trunk, PAINT.shade);
  for (const x of [-1, 1])
    disc(g, 'x', [x * (pitch + 0.36), liftY + 0.14, liftZ], 0.2, 0.05, PAINT.deep, 14);
  for (const offset of MILL_BANK.offsets) {
    g.rolled([0.56, 0.18, 0.4], [offset, MILL_STAND_DECK_Y - 0.02, liftZ], PAINT.deep, 0.03);
    disc(g, 'x', [offset - 0.42, liftY + 0.14, liftZ], 0.195, 0.06, PAINT.bead, 14);
  }
  disc(g, 'y', [0, liftY + 0.32, liftZ], 0.215, 0.1, PAINT.deep, 16);
  disc(g, 'y', [0, liftY + 0.385, liftZ], 0.235, 0.035, PAINT.bead, 16);
  return g.finish({ keepIndices: true });
}

/** The belt's two straight runs and the bands round its wheels, in the plane at `x`. */
function belt(g: PlotGeometry, x: number) {
  const { drive, motor } = MILL_BANK_WHEELS;
  const dy = motor.y - drive.y;
  const dz = motor.z - drive.z;
  const gap = Math.hypot(dy, dz);
  const axis = Math.atan2(dy, dz);
  const open = Math.acos((drive.radius - motor.radius) / gap);
  for (const s of [-1, 1]) {
    const a = axis + s * open;
    const from: Vec3 = [
      x,
      drive.y + Math.sin(a) * (drive.radius + 0.012),
      drive.z + Math.cos(a) * (drive.radius + 0.012),
    ];
    const to: Vec3 = [
      x,
      motor.y + Math.sin(a) * (motor.radius + 0.012),
      motor.z + Math.cos(a) * (motor.radius + 0.012),
    ];
    const length = Math.hypot(to[1] - from[1], to[2] - from[2]);
    g.add(
      new THREE.BoxGeometry(0.06, 0.016, length)
        .rotateX(-Math.atan2(to[1] - from[1], to[2] - from[2]))
        .translate(x, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2),
      PAINT.void
    );
  }
}

/** Two flat hoops and their stand-offs: the wheel stays in sight behind them. */
function guard(g: PlotGeometry, s: number) {
  const { drive, motor } = MILL_BANK_WHEELS;
  const x = s * 4.665;
  const wall = s * 4.48;
  const points: THREE.Vector3[] = [];
  const reach = 0.07;
  const axis = Math.atan2(motor.y - drive.y, motor.z - drive.z);
  for (let i = 0; i <= 10; i++) {
    const a = axis + Math.PI / 2 + (i * Math.PI) / 10;
    points.push(
      new THREE.Vector3(
        x,
        drive.y + Math.sin(a) * (drive.radius + reach),
        drive.z + Math.cos(a) * (drive.radius + reach)
      )
    );
  }
  for (let i = 0; i <= 6; i++) {
    const a = axis - Math.PI / 2 + (i * Math.PI) / 6;
    points.push(
      new THREE.Vector3(
        x,
        motor.y + Math.sin(a) * (motor.radius + reach),
        motor.z + Math.cos(a) * (motor.radius + reach)
      )
    );
  }
  const hoop = new THREE.CatmullRomCurve3(points, true, 'centripetal');
  g.add(new THREE.TubeGeometry(hoop, 32, 0.017, 4, true), PAINT.yellow);
  for (const i of [1, 5, 9, 12, 16]) {
    const p = points[i];
    g.beam([wall, p.y, p.z], [x, p.y, p.z], 0.022, PAINT.yellow);
  }
  // Two bars across the big wheel's face.
  for (const dz of [-0.13, 0.13])
    g.beam(
      [x, drive.y - drive.radius - reach + 0.02, drive.z + dz],
      [x, drive.y + drive.radius + reach - 0.02, drive.z + dz],
      0.016,
      PAINT.yellow
    );
}

/** A six-armed belt wheel of unit radius about x, its face toward +x and -x alike. */
export function createMillBankWheelGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const rim = new THREE.LatheGeometry(
    [
      [0.86, -0.1],
      [1, -0.1],
      [1.012, 0],
      [1, 0.1],
      [0.86, 0.1],
      [0.86, -0.1],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    28
  );
  g.add(rim.rotateZ(Math.PI / 2), PAINT.steel);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const arm = new THREE.BoxGeometry(0.09, 0.8, 0.13).translate(0, 0.47, 0).rotateX(a);
    g.add(arm, i ? PAINT.ochre : PAINT.bone);
  }
  disc(g, 'x', [0, 0, 0], 0.2, 0.26, PAINT.deep, 14);
  disc(g, 'x', [0, 0, 0], 0.1, 0.32, PAINT.bead, 10);
  return g.finish({ keepIndices: true });
}

/** The bank's one set of controls: a cabinet leaning out of the middle machine's bonnet. */
export function createMillBankControlsGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const scale = PROCESS_MACHINE_INSTALL_SCALE.rollerMill;
  const [, faceY, faceZ] = MILL_CONTROL_FACE.position;
  // Drawn flat with the screen's own plate at the origin, then laid to its slope.
  const desk = new PlotGeometry();
  const back = -0.03;
  desk.rolled([1.02, 0.46, 0.14], [0, -0.03, back - 0.07], PAINT.ink, 0.03, 0.05);
  desk.rolled([1.08, 0.5, 0.05], [0, -0.03, back - 0.05], PAINT.bone, 0.022, 0.05);
  desk.box([0.98, 0.4, 0.012], [0, -0.03, back - 0.022], PAINT.ink);
  // Bezel round the live screen (0.312 by 0.208).
  for (const s of [-1, 1]) {
    desk.box([0.018, 0.25, 0.03], [s * 0.169, 0, back], PAINT.bead);
    desk.box([0.338, 0.018, 0.03], [0, s * 0.117, back], PAINT.bead);
  }
  // Left: running lamps and three keys. Right: speed dial and the red stop.
  [PAINT.green, PAINT.ochre, PAINT.red].forEach((colour, i) => {
    disc(desk, 'z', [-0.41 + i * 0.09, 0.075, back], 0.026, 0.024, PAINT.steel, 12);
    disc(desk, 'z', [-0.41 + i * 0.09, 0.075, back + 0.012], 0.019, 0.02, colour, 12);
    desk.box([0.06, 0.05, 0.03], [-0.41 + i * 0.09, -0.04, back], PAINT.bone);
    desk.box([0.06, 0.05, 0.03], [-0.41 + i * 0.09, -0.12, back], PAINT.shade);
  });
  desk.rolled([0.15, 0.15, 0.03], [0.32, -0.1, back - 0.004], PAINT.yellow, 0.014, 0.05);
  disc(desk, 'z', [0.32, -0.1, back + 0.02], 0.025, 0.05, PAINT.iron, 10);
  disc(desk, 'z', [0.32, -0.1, back + 0.05], 0.05, 0.03, PAINT.red, 16);
  disc(desk, 'z', [0.32, 0.07, back], 0.055, 0.02, PAINT.bead, 16);
  disc(desk, 'z', [0.32, 0.07, back + 0.02], 0.032, 0.04, PAINT.ink, 12);
  desk.box([0.008, 0.03, 0.044], [0.32, 0.085, back + 0.022], PAINT.bone);
  const laid = desk.finish({ keepIndices: true });
  laid.rotateX(MILL_CONTROL_FACE.rotationX).translate(0, faceY * scale, faceZ * scale);
  g.parts.push(laid);
  return g.finish({ keepIndices: true });
}

/**
 * The feed over one bank: the intake pipe widens into a riser, a level duct
 * shares it, and three stout columns come down to the glass on each machine.
 * `glass` false (Low, or grain flow turned off) runs them down to the machines;
 * `numbered` false leaves off the irons that carry the number's board.
 */
export function createMillFeedColumnsGeometry(
  glass: boolean,
  numbered: boolean,
  riser = true
): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { header, column } = MILL_BANK;
  const pipe = 0.19;
  const lathe = (points: [number, number][], x: number, colour: string, sides = 18) =>
    g.add(
      new THREE.LatheGeometry(
        points.map(([r, y]) => new THREE.Vector2(r, y)),
        sides
      ).translate(x, 0, 0),
      colour
    );
  const collar = (x: number, y: number, r: number) => {
    disc(g, 'y', [x, y, 0], r + 0.045, 0.09, PAINT.enamel, 18);
    disc(g, 'y', [x, y, 0], r + 0.055, 0.026, PAINT.bead, 18, true);
  };
  const bottom = glass ? column.bottom : feed.y;
  for (const x of MILL_BANK.offsets) {
    const under = header.y - header.radius + 0.08;
    lathe(
      [
        [pipe, bottom],
        [pipe + 0.012, bottom + 0.08],
        [column.radius, bottom + 0.3],
        [column.radius, under],
      ],
      x,
      PAINT.bone
    );
    collar(x, bottom + 0.05, pipe + 0.03);
    collar(x, bottom + 0.36, column.radius);
    collar(x, under - 0.12, column.radius + 0.02);
  }
  // Two iron straps hold the number's board off the middle column.
  if (numbered) {
    const { front } = MILL_BANK.plates;
    for (const y of [-0.3, 0.3])
      g.box(
        [0.5, 0.06, front.z - column.radius + 0.04],
        [front.x, front.y + y, (front.z + column.radius) / 2 - 0.03],
        PAINT.iron
      );
    // The straps are behind the board: two rods from bands round the duct show what holds it.
    for (const s of [-0.5, 0.5]) {
      const x = front.x + s;
      const z = front.z - 0.035;
      const low = front.y + front.height / 2 - 0.08;
      disc(g, 'x', [x, header.y, 0], header.radius + 0.014, 0.06, PAINT.iron, 20, true);
      g.box(
        [0.06, 0.07, z + 0.024 - header.radius],
        [x, header.y, (z + 0.024 + header.radius) / 2],
        PAINT.iron
      );
      disc(g, 'y', [x, (low + header.y) / 2, z], 0.017, header.y - low, PAINT.iron, 8);
    }
  }
  // The level duct, shut by a bolted blank at each end and banded over each column.
  g.add(
    new THREE.CylinderGeometry(header.radius, header.radius, header.halfLength * 2, 20, 1, true)
      .rotateZ(-Math.PI / 2)
      .translate(0, header.y, 0),
    PAINT.bone
  );
  for (const s of [-1, 1]) {
    const end = s * header.halfLength;
    disc(g, 'x', [end, header.y, 0], header.radius + 0.05, 0.035, PAINT.enamel, 20);
    disc(g, 'x', [end + s * 0.026, header.y, 0], header.radius + 0.05, 0.02, PAINT.bone, 20);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const r = header.radius + 0.02;
      disc(
        g,
        'x',
        [end + s * 0.042, header.y + Math.sin(a) * r, Math.cos(a) * r],
        0.017,
        0.018,
        PAINT.bead,
        6
      );
    }
  }
  for (const x of [-1.45, 1.45]) {
    disc(g, 'x', [x, header.y, 0], header.radius + 0.035, 0.1, PAINT.enamel, 20);
    disc(g, 'x', [x, header.y, 0], header.radius + 0.045, 0.028, PAINT.bead, 20, true);
  }
  // Riser into the plant's own pipe, narrowing to it below the bend.
  // ART B9: goes when B9 is on for good; there the wheat slopes into the duct's back.
  if (riser) {
    lathe(
      [
        [column.radius, header.y + header.radius - 0.08],
        [column.radius, 6.46],
        [pipe, 6.68],
        [pipe, 6.8],
      ],
      0,
      PAINT.bone
    );
    collar(0, header.y + header.radius + 0.08, column.radius + 0.02);
    collar(0, 6.76, pipe);
  }
  // Two posts carry the duct off the seams between the machines.
  for (const x of [-pitch / 2, pitch / 2]) {
    const foot = MILL_STAND_DECK_Y - 0.02;
    const head = header.y - header.radius;
    g.box([0.34, 0.05, 0.34], [x, foot + 0.025, 0], PAINT.iron);
    for (const s of [-1, 1])
      g.box([0.17, head - foot, 0.026], [x, (head + foot) / 2, s * 0.08], PAINT.deep);
    g.box([0.026, head - foot, 0.16], [x, (head + foot) / 2, 0], PAINT.deep);
    g.box([0.42, 0.06, 0.46], [x, head - 0.01, 0], PAINT.iron);
    for (const s of [-1, 1])
      g.beam([x, head - 0.62, 0], [x + s * 0.62, head + 0.06, 0], 0.07, PAINT.deep);
  }
  return g.finish({ keepIndices: true });
}
