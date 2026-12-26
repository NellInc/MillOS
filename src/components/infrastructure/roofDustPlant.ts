import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { deckPoint, ROOF_HALF_CENTRE } from './roofDaylight';

/**
 * THE DUST PLANT ON THE ROOF (B21).
 *
 * A roller mill breathes: air is drawn off every sifter, carries the fine dust
 * with it, and has to be cleaned before it leaves. So one fat duct comes up
 * through the deck beside the sifting floor and blows into two cone-bottomed
 * collectors on legs. The dust slides down their cones into a screw and goes
 * back inside; the clean air passes from their heads to a brick fan house, and
 * out of its stack. All of it stands at the west side, as far as the deck
 * allows from the clock tower, and nothing reaches the tower's lantern.
 *
 * The steel and the masonry go into the frontage's own two batches, the indoor
 * duct into the gallery's castings, so the plant costs no draw of its own.
 * World metres throughout. Working if every foot stands in the deck and the
 * whole group keeps off the roof lights (`roofDustPlant.test.ts`).
 */
export const DUST_PLANT = {
  collectors: { x: [-25.3, -29.8], z: 11.9, radius: 1.6, legs: 1.3 },
  /** Heights up a collector: valve, cone, drum, head, lid. */
  rise: { screw: 23.25, valve: 23.6, neck: 24.05, drum: 26.2, head: 29.5, lid: 30.4, top: 31.05 },
  /** The duct from the sifting floor, between two purlins and two seams. */
  duct: { x: -21, z: 13.85, radius: 0.48, level: 28.3 },
  house: { x: [-37.2, -32.4], z: [1.5, 6.9], eave: 25.75, ridge: 27.35 },
  stack: { x: -34.8, z: 4.2, radius: 0.46, top: 35.4 },
  /** Where the sifters' air is gathered, under the roof trusses. */
  header: { y: 17.45, z: 18.7, sifters: { y: 16.36, z: 20 } },
} as const;

const PAINT = {
  cream: '#cdbf9c',
  zinc: '#9da7a4',
  iron: '#1d333a',
  steel: '#33525b',
  copper: '#39776f',
  verdigris: '#497f78',
  stone: '#decba9',
  slate: '#354957',
  brass: '#d29648',
  bone: '#efe5c8',
  brick: '#f1dccb',
} as const;

type Point = readonly [number, number, number];

/** Top of the deck at world x, on the west half. */
export const deckAt = (x: number): number => deckPoint(-1, x + ROOF_HALF_CENTRE).y;

const chance = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

/** Weather a part: `tone` gives each corner's share of its paint. */
function weather(g: PlotGeometry, tone: (x: number, y: number, z: number) => number) {
  const part = g.parts[g.parts.length - 1];
  const p = part.getAttribute('position');
  const c = part.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const k = tone(p.getX(i), p.getY(i), p.getZ(i));
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
}

/** One turned surface between two radii. Each stretch is its own, so every edge stays sharp. */
function turned(
  g: PlotGeometry,
  [x, y, z]: Point,
  [r0, h0]: readonly [number, number],
  [r1, h1]: readonly [number, number],
  colour: string,
  sides = 24,
  rows = 1
) {
  if (Math.abs(h1 - h0) < 1e-6) {
    // A flat ring: facing up where it narrows, down where it widens.
    const ring = new THREE.RingGeometry(Math.min(r0, r1), Math.max(r0, r1), sides);
    g.add(ring.rotateX(r1 < r0 ? -Math.PI / 2 : Math.PI / 2).translate(x, y + h0, z), colour);
    return;
  }
  g.add(
    new THREE.CylinderGeometry(r1, r0, h1 - h0, sides, rows, true).translate(
      x,
      y + (h0 + h1) / 2,
      z
    ),
    colour
  );
}

/** A rolled band standing proud of a drum: its face and its two edges. */
function band(g: PlotGeometry, at: Point, r: number, tall: number, colour: string, proud = 0.06) {
  const out = r + proud;
  turned(g, at, [r - 0.02, -tall / 2], [out, -tall / 2], colour);
  turned(g, at, [out, -tall / 2], [out, tall / 2], colour);
  turned(g, at, [out, tall / 2], [r - 0.02, tall / 2], colour);
}

/** Round duct along straights and swept bends, with rings only where it turns. */
function duct(
  g: PlotGeometry,
  points: readonly Point[],
  radius: number,
  colour: string,
  { bend = 1.1, sides = 16, gores = 5 } = {}
) {
  const at = points.map((p) => new THREE.Vector3(...p));
  const spine = [at[0]];
  for (let i = 1; i < at.length - 1; i++) {
    const [a, corner, b] = [at[i - 1], at[i], at[i + 1]];
    const back = a.clone().sub(corner);
    const on = b.clone().sub(corner);
    const reach = Math.min(bend, back.length() * 0.48, on.length() * 0.48);
    const curve = new THREE.QuadraticBezierCurve3(
      corner.clone().add(back.setLength(reach)),
      corner,
      corner.clone().add(on.setLength(reach))
    );
    spine.push(...curve.getPoints(gores));
  }
  spine.push(at[at.length - 1]);
  const way = spine.map((p, i) =>
    (spine[i + 1] ?? p)
      .clone()
      .sub(spine[i - 1] ?? p)
      .normalize()
  );
  way[0] = spine[1].clone().sub(spine[0]).normalize();
  const across = new THREE.Vector3(0, 1, 0);
  if (Math.abs(way[0].y) > 0.9) across.set(0, 0, 1);
  across.addScaledVector(way[0], -across.dot(way[0])).normalize();
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  const side = new THREE.Vector3();
  const n = new THREE.Vector3();
  spine.forEach((p, i) => {
    // Carry the seam along without a twist.
    if (i) across.addScaledVector(way[i], -across.dot(way[i])).normalize();
    side.crossVectors(way[i], across);
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      n.copy(across).multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
      position.push(p.x + n.x * radius, p.y + n.y * radius, p.z + n.z * radius);
      normal.push(n.x, n.y, n.z);
      if (i && k) {
        const here = i * (sides + 1) + k;
        const last = here - sides - 1;
        index.push(last - 1, last, here, last - 1, here, here - 1);
      }
    }
  });
  const tube = new THREE.BufferGeometry().setIndex(index);
  tube.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  tube.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  tube.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array((position.length / 3) * 2), 2)
  );
  g.add(tube, colour);
}

const UP = new THREE.Vector3(0, 1, 0);
/** A slender bar whose two ends are buried in something else, so it has none. */
function rod(g: PlotGeometry, from: Point, to: Point, thick: number, colour: string) {
  const a = new THREE.Vector3(...from);
  const way = new THREE.Vector3(...to).sub(a);
  const long = way.length();
  g.add(
    new THREE.CylinderGeometry(thick * 0.6, thick * 0.6, long, 4, 1, true)
      .translate(0, long / 2, 0)
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, way.normalize()))
      .translate(a.x, a.y, a.z),
    colour
  );
}

/** The bolted joint of two lengths of duct. */
function flange(g: PlotGeometry, at: Point, way: Point, radius: number, colour: string) {
  g.add(
    new THREE.CylinderGeometry(radius + 0.075, radius + 0.075, 0.09, 16)
      .applyQuaternion(
        new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(...way).normalize())
      )
      .translate(...at),
    colour
  );
}

const { collectors, rise, duct: trunk, house, stack, header } = DUST_PLANT;

function collector(g: PlotGeometry, x: number, seed: number) {
  const { z, radius: r, legs } = collectors;
  const at = [x, 0, z] as const;
  // Rain washes down from each band and leaves the paint a little darker in runs.
  const runs = (top: number, fall: number) => (px: number, y: number, pz: number) => {
    const column = Math.round((Math.atan2(pz - z, px - x) / Math.PI) * 12);
    const down = Math.max(0, Math.min(1, (top - y) / fall));
    return 1.03 - 0.1 * down - 0.17 * chance(column + seed * 31) ** 3 * (1 - 0.6 * down);
  };
  turned(g, at, [0.3, rise.neck], [r, rise.drum], PAINT.cream);
  weather(g, (_x, y) => 0.7 + (0.26 * (y - rise.neck)) / (rise.drum - rise.neck));
  turned(g, at, [r, rise.drum], [r, rise.head], PAINT.cream, 24, 3);
  weather(g, runs(rise.head, rise.head - rise.drum));
  // The head stands wider than the drum: the clean side, over the sleeves.
  turned(g, at, [r, rise.head], [r + 0.16, rise.head], PAINT.steel);
  turned(g, at, [r + 0.16, rise.head], [r + 0.16, rise.lid], PAINT.copper);
  turned(g, at, [r + 0.27, rise.lid - 0.05], [r + 0.27, rise.lid + 0.07], PAINT.iron);
  turned(g, at, [r + 0.27, rise.lid + 0.07], [0.42, rise.top], PAINT.verdigris);
  turned(g, at, [0.42, rise.top - 0.05], [0.42, rise.top + 0.16], PAINT.iron, 12);
  turned(g, at, [0.42, rise.top + 0.16], [0, rise.top + 0.3], PAINT.brass, 12);
  band(g, [x, rise.drum + 0.04, z], r, 0.2, PAINT.steel, 0.09);
  band(g, [x, (rise.drum + rise.head) / 2 - 0.35, z], r, 0.09, PAINT.steel);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) * Math.PI) / 4;
    // The seams of the cone and of the lid.
    rod(
      g,
      [x + 0.31 * Math.cos(a), rise.neck, z + 0.31 * Math.sin(a)],
      [x + (r + 0.01) * Math.cos(a), rise.drum, z + (r + 0.01) * Math.sin(a)],
      0.045,
      PAINT.cream
    );
    rod(
      g,
      [x + (r + 0.24) * Math.cos(a), rise.lid + 0.1, z + (r + 0.24) * Math.sin(a)],
      [x + 0.42 * Math.cos(a), rise.top + 0.01, z + 0.42 * Math.sin(a)],
      0.06,
      PAINT.copper
    );
  }
  // The rotary valve that lets the dust out and no air in, with its motor.
  turned(g, at, [0.42, rise.neck - 0.05], [0.42, rise.neck + 0.05], PAINT.iron, 14);
  g.add(
    new THREE.CylinderGeometry(0.3, 0.3, 0.56, 14)
      .rotateZ(Math.PI / 2)
      .translate(x, rise.valve + 0.08, z),
    PAINT.copper
  );
  g.box([0.34, 0.3, 0.3], [x + 0.46, rise.valve + 0.1, z], PAINT.iron);
  g.box([0.36, 0.3, 0.36], [x, rise.screw + 0.13, z], PAINT.steel);
  // Four legs from the deck to the drum's lower band, braced on the three outer sides.
  const foot = legs;
  const seat = 1.18;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const px = x + sx * foot;
      const pz = z + sz * foot;
      const deck = deckAt(px);
      const top = [x + sx * seat, rise.drum - 0.02, z + sz * seat] as const;
      g.beam([px, deck - 0.05, pz], top, 0.17, PAINT.steel);
      g.box([0.46, 0.09, 0.46], [px, deck + 0.035, pz], PAINT.iron);
    }
  const tie = 24.35;
  const reach = foot - ((foot - seat) * (tie - 22.3)) / (rise.drum - 22.3);
  for (const s of [-1, 1]) {
    g.box([2 * reach, 0.12, 0.09], [x, tie, z + s * reach], PAINT.steel);
    g.box([0.09, 0.12, 2 * reach], [x + s * reach, tie, z], PAINT.steel);
    for (const t of [-1, 1])
      rod(
        g,
        [x + t * reach, tie, z + s * reach],
        [x - t * seat, rise.drum - 0.12, z + s * seat],
        0.055,
        PAINT.steel
      );
  }
  // The door to the sleeves, on the side the ladder comes up.
  const face = -r - 0.02;
  g.box([0.07, 1.25, 0.74], [x + face, rise.drum + 0.95, z - 0.1], PAINT.copper);
  g.box([0.05, 0.12, 0.12], [x + face - 0.05, rise.drum + 0.95, z + 0.2], PAINT.brass);
}

/** The handrail round the two lids and the gangway between, reached by a caged ladder. */
function walkway(g: PlotGeometry, lamps: PlotGeometry) {
  const { x: xs, z, radius } = collectors;
  const r = radius + 0.2;
  const y = rise.lid + 0.02;
  const gap = Math.asin(0.42 / r);
  xs.forEach((x, k) => {
    const n = 14;
    // Open where the gangway joins it.
    const from = (k === 0 ? Math.PI : 0) + gap;
    const to = from + 2 * Math.PI - 2 * gap;
    const place = (i: number, up: number): Point => {
      const a = from + ((to - from) * i) / n;
      return [x + r * Math.cos(a), y + up, z + r * Math.sin(a)];
    };
    for (let i = 0; i <= n; i++) {
      if (i % 2 === 0) rod(g, place(i, 0), place(i, 1.08), 0.05, PAINT.stone);
      if (i === n) continue;
      for (const up of [0.56, 1.06]) rod(g, place(i, up), place(i + 1, up), 0.045, PAINT.stone);
    }
  });
  const [right, left] = [xs[0] - radius, xs[1] + radius];
  const mid = (right + left) / 2;
  const long = right - left + 0.3;
  g.box([long, 0.07, 0.84], [mid, y + 0.06, z], PAINT.steel);
  for (const s of [-1, 1]) {
    g.box([long, 0.045, 0.045], [mid, y + 1.06, z + s * 0.42], PAINT.stone);
    g.box([long, 0.045, 0.045], [mid, y + 0.56, z + s * 0.42], PAINT.stone);
  }
  // A bulkhead lamp by the gangway, on when the rest of the front's lamps are.
  g.box([0.05, 1.05, 0.05], [mid, y + 0.6, z + 0.42], PAINT.stone);
  g.box([0.3, 0.07, 0.26], [mid, y + 1.38, z + 0.42], PAINT.iron);
  lamps.box([0.2, 0.22, 0.17], [mid, y + 1.23, z + 0.42], PAINT.stone);
  // The ladder stands on the deck at the west side of the far collector.
  const lx = xs[1] - radius - 0.42;
  const foot = deckAt(lx);
  for (const s of [-1, 1])
    g.box([0.05, y + 1.05 - foot, 0.05], [lx, (y + 1.05 + foot) / 2, z + s * 0.23], PAINT.stone);
  for (let up = foot + 0.35; up < y; up += 0.42)
    rod(g, [lx, up, z - 0.23], [lx, up, z + 0.23], 0.035, PAINT.stone);
  for (let up = foot + 2.5; up < y + 1; up += 1.25)
    g.add(
      new THREE.TorusGeometry(0.38, 0.022, 3, 10, Math.PI)
        .rotateX(Math.PI / 2)
        .rotateY(-Math.PI / 2)
        .translate(lx, up, z),
      PAINT.stone
    );
  for (const a of [-0.7, 0, 0.7])
    g.box(
      [0.03, y - 1.5 - foot, 0.03],
      [lx - 0.38 * Math.cos(a), (y + foot + 3.5) / 2, z + 0.38 * Math.sin(a)],
      PAINT.stone
    );
  for (const up of [24.6, 28]) g.box([0.44, 0.05, 0.4], [lx + 0.2, up, z], PAINT.steel);
}

/**
 * Where the duct ends: a square inlet as wide as the duct, whose outer wall winds in
 * until it meets the drum, with a lip along its top and foot and a plate at its mouth.
 */
function inletScroll(g: PlotGeometry, x: number, slim: number) {
  const { z, radius: r } = collectors;
  const { level, z: line } = trunk;
  const half = slim + 0.06;
  const mouth = x + 0.95;
  const plan = (proud: number, from: number, to: number, colour: string) => {
    const wide = line - z + half + proud;
    const shape = new THREE.Shape();
    shape.moveTo(mouth, z + r - 0.45);
    shape.lineTo(mouth, z + wide);
    for (let i = 0; i <= 9; i++) {
      const a = Math.PI * (0.5 + (0.42 * i) / 9);
      const out = wide - (wide - r + 0.08) * (i / 9) ** 1.4;
      shape.lineTo(x + out * Math.cos(a), z + out * Math.sin(a));
    }
    shape.closePath();
    g.add(
      new THREE.ExtrudeGeometry(shape, { depth: to - from, bevelEnabled: false })
        .rotateX(Math.PI / 2)
        .translate(0, to, 0),
      colour
    );
  };
  plan(0, level - half, level + half, PAINT.zinc);
  for (const s of [-1, 1])
    plan(0.05, level + s * half - 0.03, level + s * half + 0.03, PAINT.steel);
  g.box([0.07, 2 * half + 0.16, 2 * half + 0.16], [mouth, level, line], PAINT.steel);
}

function ducts(g: PlotGeometry) {
  const { x, z, radius, level } = trunk;
  const [near, far] = collectors.x;
  const deck = deckAt(x);
  // Up through a lead-dressed kerb in the deck, over, and along the front of both drums.
  g.box([1.34, 0.5, 1.2], [x, deck + 0.2, z - 0.04], PAINT.slate);
  g.box([1.42, 0.07, 1.28], [x, deck + 0.46, z - 0.04], PAINT.copper);
  turned(g, [x, deck, z], [radius + 0.17, 0.48], [radius + 0.01, 0.86], PAINT.zinc, 16);
  const joint = near + 0.2;
  duct(
    g,
    [
      [x, deck - 0.2, z],
      [x, level, z],
      [joint, level, z],
    ],
    radius,
    PAINT.zinc
  );
  weather(g, (_x, y) => 0.86 + 0.14 * Math.min(1, (y - deck) / 5));
  for (const up of [deck + 2.1, deck + 4.4]) flange(g, [x, up, z], [0, 1, 0], radius, PAINT.steel);
  for (const along of [x - 1.55, joint])
    flange(g, [along, level, z], [1, 0, 0], radius, PAINT.steel);
  // Half the air is spent in the first drum, so the duct draws in for the second.
  const slim = 0.36;
  g.add(
    new THREE.CylinderGeometry(slim, radius, 0.9, 16, 1, true)
      .rotateZ(Math.PI / 2)
      .translate(joint - 0.45, level, z),
    PAINT.zinc
  );
  duct(
    g,
    [
      [joint - 0.88, level, z],
      // Its open end lies inside the far drum's inlet.
      [far + 0.9, level, z],
    ],
    slim,
    PAINT.zinc
  );
  flange(g, [(near + far) / 2, level, z], [1, 0, 0], slim, PAINT.steel);
  // The box that leads it in along the wall of the near drum.
  g.box([1.15, 1.06, 0.5], [near + 0.1, level, z - 0.42], PAINT.zinc);
  for (const s of [-1, 1])
    g.box([1.23, 0.07, 0.6], [near + 0.1, level + s * 0.53, z - 0.42], PAINT.steel);
  inletScroll(g, far, slim);
  // A post under the overhang, from the deck to a cradle.
  const px = x - 1.95;
  g.box(
    [0.15, level - radius - deckAt(px), 0.15],
    [px, (level - radius + deckAt(px)) / 2, z],
    PAINT.steel
  );
  g.box([0.44, 0.08, 0.44], [px, deckAt(px) + 0.03, z], PAINT.iron);
  g.box([0.18, 0.1, 0.86], [px, level - radius - 0.02, z], PAINT.steel);

  // Clean air: from head to head, then down into the fan house.
  const up = (rise.head + rise.lid) / 2;
  duct(
    g,
    [
      [near - 1.5, up, collectors.z - 0.95],
      [far + 1.5, up, collectors.z - 0.95],
    ],
    0.34,
    PAINT.zinc,
    { sides: 14 }
  );
  const wall = [house.x[1] - 1.2, 24.9, 6.2] as const;
  duct(
    g,
    [
      [far - 0.9, up, collectors.z - 1.2],
      [wall[0], up, collectors.z - 2.3],
      [wall[0], wall[1], 8.5],
      [wall[0], wall[1], wall[2]],
    ],
    0.42,
    PAINT.zinc,
    { bend: 1.3 }
  );
  flange(g, [wall[0], wall[1], house.z[1] + 0.12], [0, 0, 1], 0.45, PAINT.steel);

  // The screw that carries the dust away under both cones, and its way back into the mill.
  const [from, to] = [near + 0.9, far - 0.75];
  g.box([from - to, 0.34, 0.36], [(from + to) / 2, rise.screw - 0.08, collectors.z], PAINT.copper);
  g.box(
    [from - to + 0.1, 0.05, 0.46],
    [(from + to) / 2, rise.screw + 0.1, collectors.z],
    PAINT.iron
  );
  g.box([0.5, 0.36, 0.32], [from + 0.3, rise.screw - 0.04, collectors.z], PAINT.iron);
  // Short stools carry it between the legs.
  for (const px of [near - 1.9, (near + far) / 2 + 0.35]) {
    const seat = deckAt(px);
    g.box(
      [0.1, rise.screw - 0.2 - seat, 0.3],
      [px, (rise.screw - 0.24 + seat) / 2, collectors.z],
      PAINT.steel
    );
  }
  const drop = deckAt(to);
  g.add(
    new THREE.CylinderGeometry(0.15, 0.15, rise.screw - drop, 10).translate(
      to + 0.25,
      (rise.screw + drop) / 2 - 0.1,
      collectors.z
    ),
    PAINT.zinc
  );
  turned(g, [to + 0.25, drop, collectors.z], [0.34, -0.03], [0.16, 0.2], PAINT.slate, 10);
}

/** Brick piers with tall louvres between them, under a slate roof and a copper ridge. */
function fanHouse(g: PlotGeometry, brick: PlotGeometry, lamps: PlotGeometry) {
  const [x0, x1] = house.x;
  const [z0, z1] = house.z;
  const [w, d] = [x1 - x0, z1 - z0];
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  // Into the deck at its lower side, and still inside its thickness at the higher.
  const floor = deckAt(x0) - 0.06;
  const { eave, ridge } = house;
  const pitch = Math.atan2(ridge - eave, w / 2);
  // The house itself, its two gables with it.
  const front = new THREE.Shape([
    new THREE.Vector2(x0, floor),
    new THREE.Vector2(x1, floor),
    new THREE.Vector2(x1, eave),
    new THREE.Vector2(cx, ridge),
    new THREE.Vector2(x0, eave),
  ]);
  brick.add(
    new THREE.ExtrudeGeometry(front, { depth: d, bevelEnabled: false }).translate(0, 0, z0),
    PAINT.brick
  );
  const sill = 23.35;
  const head = 25.3;
  const louvre = (at: Point, wide: number, out: readonly [number, number]) => {
    const [ox, oz] = out;
    const yaw = Math.atan2(ox, oz);
    const local = (u: number, y: number, v: number): Point => [
      at[0] + u * Math.cos(yaw) + v * ox,
      y,
      at[2] - u * Math.sin(yaw) + v * oz,
    ];
    g.box([wide, head - sill, 0.05], local(0, (head + sill) / 2, 0.02), PAINT.iron, yaw);
    for (const s of [-1, 1])
      g.box(
        [0.11, head - sill + 0.1, 0.16],
        local((s * wide) / 2, (head + sill) / 2, 0.06),
        PAINT.stone,
        yaw
      );
    g.box([wide + 0.36, 0.14, 0.26], local(0, sill - 0.06, 0.1), PAINT.stone, yaw);
    g.box([wide + 0.3, 0.2, 0.2], local(0, head + 0.09, 0.07), PAINT.stone, yaw);
    for (let y = sill + 0.13; y < head - 0.05; y += 0.24)
      g.add(
        // Only the outer face of a blade is ever seen.
        new THREE.PlaneGeometry(wide - 0.08, 0.2)
          .rotateX(0.62 - Math.PI / 2)
          .rotateY(yaw)
          .translate(...local(0, y, 0.08)),
        PAINT.verdigris
      );
  };
  for (const [x, out] of [
    [x0, -1],
    [x1, 1],
  ] as const)
    for (const z of [cz - 1.72, cz, cz + 1.72]) louvre([x, 0, z], 1.18, [out, 0]);
  louvre([cx + 0.75, 0, z0], 2, [0, -1]);
  // Stone bands, and the slates on their eaves.
  g.box([w + 0.2, 0.17, d + 0.2], [cx, 22.98, cz], PAINT.stone);
  g.box([w + 0.26, 0.16, d + 0.26], [cx, eave - 0.1, cz], PAINT.stone);
  const slope = Math.hypot(w / 2, ridge - eave) + 0.42;
  for (const s of [-1, 1]) {
    const mid = [
      cx + s * Math.cos(pitch) * (slope / 2) + s * Math.sin(pitch) * 0.08,
      ridge - Math.sin(pitch) * (slope / 2) + Math.cos(pitch) * 0.08,
    ] as const;
    g.add(
      new THREE.BoxGeometry(slope, 0.15, d + 0.5).rotateZ(-s * pitch).translate(...mid, cz),
      PAINT.slate
    );
    for (let i = -3; i <= 3; i++)
      g.add(
        new THREE.BoxGeometry(slope, 0.05, 0.06)
          .rotateZ(-s * pitch)
          .translate(
            mid[0] + s * Math.sin(pitch) * 0.09,
            mid[1] + Math.cos(pitch) * 0.09,
            cz + (i * (d + 0.3)) / 6
          ),
        PAINT.steel
      );
  }
  g.box([0.3, 0.17, d + 0.62], [cx, ridge + 0.15, cz], PAINT.copper);
  // The door, in the front gable beside the duct, and its lamp. Its step lies
  // between two sheets of roof light.
  const doorX = cx - 0.6;
  const step = deckAt(doorX);
  g.box([0.98, 2.1, 0.09], [doorX, step + 1.15, z1 + 0.03], PAINT.copper);
  for (const s of [-1, 1])
    g.box([0.1, 2.2, 0.17], [doorX + s * 0.54, step + 1.16, z1 + 0.05], PAINT.stone);
  g.box([1.3, 0.17, 0.2], [doorX, step + 2.32, z1 + 0.06], PAINT.stone);
  g.box([1.3, 0.16, 0.7], [doorX, step + 0.05, z1 + 0.35], PAINT.stone);
  g.box([0.07, 0.07, 0.07], [doorX + 0.36, step + 1.1, z1 + 0.11], PAINT.brass);
  g.box([0.34, 0.09, 0.3], [doorX, step + 2.76, z1 + 0.14], PAINT.iron);
  lamps.box([0.24, 0.12, 0.2], [doorX, step + 2.66, z1 + 0.14], PAINT.stone);
}

/** The tall one: only cleaned air comes out of it, white while it is warm and damp. */
function chimney(g: PlotGeometry) {
  const { x, z, radius: r, top } = stack;
  const foot = house.ridge - 0.35;
  const at = [x, 0, z] as const;
  g.box([1.36, 0.62, 1.36], [x, house.ridge + 0.06, z], PAINT.slate);
  g.box([1.46, 0.09, 1.46], [x, house.ridge + 0.4, z], PAINT.copper);
  turned(g, at, [r + 0.2, house.ridge + 0.44], [r, house.ridge + 0.95], PAINT.steel, 18);
  turned(g, at, [r, foot], [r, top - 1.25], PAINT.cream, 18, 4);
  weather(g, (px, y, pz) => {
    const down = (top - 1.25 - y) / (top - 1.25 - foot);
    const column = Math.round((Math.atan2(pz - z, px - x) / Math.PI) * 9);
    return 1.02 - 0.16 * chance(column + 7) ** 2 * (1 - down) - 0.05 * down;
  });
  turned(g, at, [r, top - 1.25], [r, top - 0.2], PAINT.iron, 18);
  turned(g, at, [r, top - 0.2], [r + 0.13, top], PAINT.iron, 18);
  turned(g, at, [r + 0.13, top], [r + 0.03, top], PAINT.steel, 18);
  // The bore, seen from above.
  g.add(
    new THREE.CircleGeometry(r + 0.04, 18).rotateX(-Math.PI / 2).translate(x, top - 0.12, z),
    '#0d1416'
  );
  for (const y of [top - 1.25, (foot + top) / 2 + 0.4])
    band(g, [x, y, z], r, 0.13, PAINT.copper, 0.05);
  // Three stays from the upper band to the deck and the ridge.
  for (const [ax, ay, az] of [
    [house.x[1] - 0.25, house.eave + 0.42, house.z[0] + 0.3],
    [house.x[0] + 0.25, house.eave + 0.42, house.z[0] + 0.3],
    [x, house.ridge + 0.24, house.z[1] - 0.1],
  ] as const) {
    rod(g, [x, top - 1.3, z], [ax, ay, az], 0.035, PAINT.iron);
    g.box([0.2, 0.12, 0.2], [ax, ay - 0.02, az], PAINT.steel);
  }
}

/** What stands on the roof: steel and slate, masonry, and one lamp. */
export function addRoofDustPlant(steel: PlotGeometry, brick: PlotGeometry, lamps: PlotGeometry) {
  collectors.x.forEach((x, i) => collector(steel, x, i + 1));
  walkway(steel, lamps);
  ducts(steel);
  fanHouse(steel, brick, lamps);
  chimney(steel);
}

/** Where the indoor duct hangs, at world x: under a purlin each time. */
export const DUCT_HANGERS = [9.75, 2.25, -5.25, -11.25, -18.75] as const;

/**
 * The same air indoors: one short branch off the lid of the receiver over each
 * sifter, a level duct that grows with every one it takes in, and the riser to
 * the roof. It hangs between two trusses, over the lights and clear of the fan
 * of spouts.
 */
export function addSifterDuct(g: PlotGeometry, sifterX: readonly number[]) {
  const { y, z, sifters } = header;
  const xs = [...sifterX].sort((a, b) => b - a);
  const sizes = [0.27, 0.36, 0.44];
  xs.forEach((x, i) => {
    duct(
      g,
      [
        [x, sifters.y - 0.1, sifters.z],
        [x, y, sifters.z],
        [x, y, z],
      ],
      0.18,
      PAINT.bone,
      { bend: 0.6, sides: 12, gores: 4 }
    );
    flange(g, [x, sifters.y + 0.12, sifters.z], [0, 1, 0], 0.18, PAINT.steel);
    const r = sizes[i];
    const next = xs[i + 1];
    if (next === undefined) return;
    const end = next + 1.6;
    duct(
      g,
      [
        [x + (i === 0 ? 0.32 : 0.8), y, z],
        [end, y, z],
      ],
      r,
      PAINT.bone,
      { sides: 14 }
    );
    g.add(
      new THREE.CylinderGeometry(sizes[i + 1], r, 0.84, 14, 1, true)
        .rotateZ(Math.PI / 2)
        .translate(end - 0.4, y, z),
      PAINT.bone
    );
    flange(g, [(x + next) / 2 + 0.6, y, z], [1, 0, 0], r, PAINT.steel);
    if (i === 0) flange(g, [x + 0.32, y, z], [1, 0, 0], r - 0.03, PAINT.steel);
  });
  const last = xs[xs.length - 1];
  duct(
    g,
    [
      [last + 0.8, y, z],
      [trunk.x, y, z],
      [trunk.x, y, trunk.z],
      [trunk.x, deckAt(trunk.x) - 0.2, trunk.z],
    ],
    sizes[2],
    PAINT.bone,
    { sides: 16, bend: 1 }
  );
  flange(g, [last - 3, y, z], [1, 0, 0], sizes[2], PAINT.steel);
  flange(g, [trunk.x, 19.4, trunk.z], [0, 1, 0], sizes[2], PAINT.steel);
  // It is hung on rods from the purlins, a pair at each strap: a purlin runs every 1.5 m.
  for (const x of DUCT_HANGERS) {
    const roof = deckAt(-Math.abs(x)) - 0.42;
    const r = x > 1 ? sizes[0] : x > -13 ? sizes[1] : sizes[2];
    for (const s of [-1, 1])
      rod(
        g,
        [x, roof, z + s * (r + 0.04)],
        [x, y - r - 0.06, z + s * (r + 0.04)],
        0.042,
        PAINT.iron
      );
    // The duct lies in a bent strap, and the strap on a bar between the rods.
    g.add(
      new THREE.CylinderGeometry(r + 0.03, r + 0.03, 0.1, 12, 1, true, Math.PI, Math.PI)
        .rotateZ(Math.PI / 2)
        .translate(x, y, z),
      PAINT.iron
    );
    g.box([0.07, 0.05, 2 * r + 0.16], [x, y - r - 0.05, z], PAINT.iron);
  }
  // The plate that trims the hole in the roof lining.
  g.box([1.3, 0.05, 1.3], [trunk.x, deckAt(trunk.x) - 0.44, trunk.z], PAINT.steel);
}

/** Whether a small unit of the old roof plant keeps clear of the fan house. */
export const clearOfDustPlant = ({ position }: { readonly position: readonly number[] }): boolean =>
  position[0] < house.x[0] - 1 ||
  position[0] > house.x[1] + 1.4 ||
  position[2] < house.z[0] - 1 ||
  position[2] > house.z[1] + 1;
