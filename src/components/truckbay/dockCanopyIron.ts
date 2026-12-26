/**
 * THE ROOF OVER EACH TRUCK DOOR (art step finBrick): the mill's own ironwork.
 *
 * Four of the columns that carry the dock doors' girder stand on stone here
 * too, with curved brackets under two riveted girders, a boarded ceiling, a
 * zinc roof with rolls and a moulded gutter whose pipe comes back to a column.
 *
 * Shapes only, in the frame of `LOADING_DOCK_CANOPIES`: x along the wall, y up,
 * z towards the yard. The columns keep the places of the old ones, so what
 * stops a walker or a forklift does not move. The roof keeps the size that
 * `rainShelters.ts` keeps dry, the pigeons' ledge is the gutter's lip
 * (`pigeonPlan.ts`), and the dock's sign is read over it.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { hash } from '../../utils/textureGenerator';
import { buildDockColumn } from '../infrastructure/dockEndWall';
import { HALL_TRIM } from '../infrastructure/hallMasonry';

type Point = readonly [number, number, number];
const { stone, ashlar, coal, steel, copper, brass } = HALL_TRIM;
const ZINC = ['#6a7678', '#727e7f', '#636f72', '#6e7a7a'] as const;
const CEILING = '#cbc1a6';
/** The edge boards: near black, too grey to take the painted finish's gloss at a slant. */
const BOARD = '#303538';
/** The painted band at bumper height. */
const WARNING = '#c79a35';

export const DOCK_CANOPY_IRON = {
  columns: { x: 9, z: 1.5 },
  /** Outer edges of the roof. */
  half: 10.2,
  back: -2.42,
  front: 2.64,
  /** Underside of the girders, and the top of the roof along its back edge. */
  soffit: 5.57,
  top: 6.19,
  /** Where a pigeon sits: the gutter's lip. */
  lip: { y: 6.03, z: 2.56 },
} as const;
const C = DOCK_CANOPY_IRON;
/** Shallow, or the dock's name on the wall behind loses its head from the yard. */
const GIRDER = { from: C.soffit, to: 5.82 } as const;
const BASE = 0.36;
/** The dock doors' column starts this far up, on a stone of its own, and is a little stouter. */
const CAST = { from: 0.26, slim: 0.8 } as const;

const quad = (a: Point, b: Point, c: Point, d: Point) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(8), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
};

/** A round bar or pipe from one point to another. */
function rod(t: PlotGeometry, a: Point, b: Point, radius: number, colour: string, sides = 6) {
  const [start, end] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const along = end.clone().sub(start);
  t.add(
    new THREE.CylinderGeometry(radius, radius, along.length(), sides, 1, true)
      .applyQuaternion(
        new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          along.clone().normalize()
        )
      )
      .translate(...start.add(end).multiplyScalar(0.5).toArray()),
    colour
  );
}

/** A quarter-circle bracket out from a column along `turn`; one inside a bay has an eye and beads. */
function bracket(
  t: PlotGeometry,
  x: number,
  z: number,
  turn: number,
  reach: number,
  rich: boolean
) {
  const inner = reach - 0.085;
  const web = new THREE.Shape();
  web.moveTo(0, 0);
  web.lineTo(reach, 0);
  web.lineTo(reach, -0.085);
  web.absarc(reach, -reach, inner, Math.PI / 2, Math.PI, false);
  web.lineTo(0, -reach);
  web.closePath();
  const eye = new THREE.Path();
  eye.absarc(reach * 0.235, -reach * 0.235, reach * 0.105, 0, Math.PI * 2, true);
  if (rich) web.holes.push(eye);
  const put = (g: THREE.BufferGeometry, colour: string) =>
    t.add(g.translate(0.12, 0, 0).rotateY(turn).translate(x, GIRDER.from, z), colour);
  put(
    new THREE.ExtrudeGeometry(web, {
      depth: 0.06,
      bevelEnabled: false,
      curveSegments: 5,
    }).translate(0, 0, -0.03),
    steel
  );
  if (!rich) return;
  put(
    new THREE.TorusGeometry(inner, 0.034, 3, 5, Math.PI / 2)
      .rotateZ(Math.PI / 2)
      .translate(reach, -reach, 0),
    copper
  );
  put(
    new THREE.TorusGeometry(reach * 0.115, 0.022, 3, 7).translate(reach * 0.235, -reach * 0.235, 0),
    brass
  );
}

/** Rivet heads in a row along x, proud of a face that looks to the yard. */
function rivets(t: PlotGeometry, from: number, to: number, y: number, z: number) {
  const count = Math.round((to - from) / 0.4);
  const head = new THREE.ConeGeometry(0.024, 0.02, 4, 1, true)
    .rotateX(Math.PI / 2)
    .translate(0, 0, 0.01);
  for (let i = 0; i <= count; i++)
    t.add(head.clone().translate(from + ((to - from) * i) / count, y, z), steel);
  head.dispose();
}

/** A plate girder along x at `z`: web, flanges, stiffeners and rivets. */
function girder(t: PlotGeometry, z: number, yard: boolean) {
  const long = 2 * C.half - 0.1;
  const { from, to } = GIRDER;
  const mid = (from + to) / 2;
  t.box([long, to - from - 0.08, 0.036], [0, mid, z], steel);
  for (const y of [from + 0.02, to - 0.02]) t.box([long, 0.04, 0.25], [0, y, z], steel);
  // The angles that join web and flange, where the rivets go.
  for (const y of [from + 0.065, to - 0.065]) t.box([long, 0.05, 0.066], [0, y, z], steel);
  const bays = 14;
  for (let i = 0; i <= bays; i++) {
    const x = -long / 2 + 0.04 + (i * (long - 0.08)) / bays;
    t.box([0.032, to - from - 0.08, 0.21], [x, mid, z], steel);
  }
  for (const y of [from + 0.065, to - 0.065])
    if (yard) rivets(t, -long / 2 + 0.16, long / 2 - 0.16, y, z + 0.033);
  t.box([long, 0.022, 0.262], [0, from + 0.006, z], copper);
}

/** One section, points in (z, y), drawn out along x. */
function moulding(points: readonly (readonly [number, number])[], half: number) {
  const g = new THREE.ExtrudeGeometry(
    new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(-z, y))),
    { depth: 2 * half, bevelEnabled: false }
  );
  return g.rotateY(Math.PI / 2).translate(-half, 0, 0);
}

/** All of it in one mesh, colours in the vertices. */
export function buildDockCanopyIron(lamps: readonly number[]): THREE.BufferGeometry {
  const t = new PlotGeometry();
  const { x: X, z: Z } = C.columns;
  const column = buildDockColumn(GIRDER.from - BASE + CAST.from, 10).scale(CAST.slim, 1, CAST.slim);
  for (const sx of [-1, 1] as const)
    for (const sz of [-1, 1] as const) {
      const [x, z] = [sx * X, sz * Z];
      t.rolled([0.86, 0.12, 0.86], [x, 0.05, z], ashlar, 0.03);
      t.rolled([0.68, BASE - 0.06, 0.68], [x, (BASE + 0.08) / 2, z], stone, 0.05);
      t.add(column.clone().translate(x, BASE - CAST.from, z), steel);
      t.add(
        new THREE.CylinderGeometry(0.154, 0.155, 0.34, 10, 1, true).translate(x, 1.36, z),
        WARNING
      );
      for (const y of [1.17, 1.55])
        t.add(new THREE.CylinderGeometry(0.161, 0.161, 0.05, 10).translate(x, y, z), coal);
      // A gilt line on the column's upper collar.
      t.add(
        new THREE.CylinderGeometry(0.1745, 0.1745, 0.024, 10, 1, true).translate(
          x,
          BASE - CAST.from + 2.09,
          z
        ),
        brass
      );
      t.box([0.5, 0.05, 0.5], [x, GIRDER.from - 0.012, z], copper);
      bracket(t, x, z, sx > 0 ? Math.PI : 0, 1.25, true);
      bracket(t, x, z, sx > 0 ? 0 : Math.PI, 0.86, false);
      bracket(t, x, z, sz > 0 ? Math.PI / 2 : -Math.PI / 2, 1.02, true);
      bracket(t, x, z, sz > 0 ? -Math.PI / 2 : Math.PI / 2, 0.72, false);
    }
  column.dispose();

  girder(t, Z, true);
  girder(t, -Z, false);
  const [z0, z1] = [C.back + 0.06, C.front - 0.24];
  const { from, to } = GIRDER;
  // The end girders between the columns, run out to both edges.
  for (const s of [-1, 1]) {
    t.box([0.036, to - from - 0.06, z1 - z0], [s * X, (from + to) / 2, (z0 + z1) / 2], steel);
    for (const y of [from + 0.021, to - 0.021])
      t.box([0.22, 0.038, z1 - z0], [s * X, y, (z0 + z1) / 2], steel);
  }
  // Tee bars over them, and the boards of the ceiling, each a shade of its own.
  const tees = 10;
  for (let i = 0; i <= tees; i++) {
    const x = -C.half + 0.12 + (i * (2 * C.half - 0.24)) / tees;
    t.box([0.028, 0.12, z1 - z0], [x, to + 0.06, (z0 + z1) / 2], steel);
    t.box([0.1, 0.018, z1 - z0], [x, to + 0.009, (z0 + z1) / 2], steel);
  }
  const under = to + 0.12;
  const boards = 18;
  const tone = new THREE.Color();
  t.add(
    quad(
      [-C.half, under + 0.012, z0],
      [C.half, under + 0.012, z0],
      [C.half, under + 0.012, z1],
      [-C.half, under + 0.012, z1]
    ),
    '#5f584a'
  );
  for (let i = 0; i < boards; i++) {
    const wide = (z1 - z0) / boards;
    const z = z0 + i * wide;
    tone.set(CEILING).multiplyScalar(0.9 + 0.16 * hash(i * 3.7 + 1, 5));
    t.add(
      quad(
        [-C.half, under, z + 0.007],
        [C.half, under, z + 0.007],
        [C.half, under, z + wide - 0.007],
        [-C.half, under, z + wide - 0.007]
      ),
      `#${tone.getHexString()}`
    );
  }

  // The zinc falls to the gutter, in sheets between wooden rolls.
  const [high, low] = [C.top - 0.045, 6.02];
  const [b, f] = [C.back, C.front - 0.14];
  const sheets = 18;
  for (let i = 0; i < sheets; i++) {
    const wide = (2 * C.half) / sheets;
    const x = -C.half + i * wide;
    t.add(
      quad([x, low, f], [x + wide, low, f], [x + wide, high, b], [x, high, b]),
      ZINC[Math.floor(hash(i * 5.3 + 2, 9) * ZINC.length)]
    );
    rod(
      t,
      [x + (i ? 0 : 0.03), low + 0.005, f],
      [x + (i ? 0 : 0.03), high + 0.005, b],
      0.034,
      ZINC[0],
      5
    );
  }
  rod(t, [C.half - 0.03, low + 0.005, f], [C.half - 0.03, high + 0.005, b], 0.034, ZINC[0], 6);
  // Painted boards round three edges, a copper line on each.
  for (const s of [-1, 1]) {
    t.box(
      [0.05, C.top - 5.66, f - b],
      [s * (C.half - 0.02), (C.top + 5.66) / 2, (f + b) / 2],
      BOARD
    );
    t.box([0.07, 0.035, f - b], [s * (C.half - 0.015), 5.68, (f + b) / 2], copper);
  }
  t.box([2 * C.half + 0.02, C.top - 5.78, 0.05], [0, (C.top + 5.78) / 2, b + 0.01], BOARD);
  t.box([2 * C.half + 0.04, 0.035, 0.07], [0, 5.8, b + 0.005], copper);
  // The yard's edge: a board, and the gutter's hollow moulding in front of it.
  t.box([2 * C.half + 0.02, 0.38, 0.05], [0, 5.82, f - 0.03], BOARD);
  t.box([2 * C.half + 0.04, 0.035, 0.07], [0, 5.645, f - 0.02], copper);
  t.add(
    moulding(
      [
        [f - 0.01, 5.84],
        [f + 0.045, 5.84],
        [f + 0.07, 5.87],
        [f + 0.075, 5.92],
        [f + 0.105, 5.96],
        [f + 0.135, 5.975],
        [f + 0.14, C.lip.y],
        [f + 0.115, C.lip.y],
        [f + 0.095, 5.985],
        [f - 0.01, 5.985],
      ],
      C.half + 0.04
    ),
    steel
  );
  // Rain comes down beside each yard column: out of the gutter, back in a swan's neck, down.
  for (const s of [-1, 1]) {
    const x = s * (X + 0.31);
    const [out, home] = [f + 0.05, Z + 0.08];
    const path: Point[] = [
      [x, 5.86, out],
      [x, 5.52, out],
      [x, 4.9, home],
      [x, 0.34, home],
      [x, 0.16, home + 0.16],
    ];
    for (let i = 1; i < path.length; i++) rod(t, path[i - 1], path[i], 0.048, coal);
    for (const [y, z] of [
      [5.8, out],
      [4.86, home],
      [3, home],
      [1.1, home],
    ])
      t.add(new THREE.CylinderGeometry(0.066, 0.066, 0.07, 6).translate(x, y, z), coal);
    // Two straps hold it to the column.
    for (const y of [1.14, 3.03]) t.box([0.22, 0.03, 0.03], [s * (X + 0.2), y, home], coal);
    t.box([0.36, 0.024, 0.36], [x, 0.004, home + 0.22], coal);
  }
  // Trays over the three lamps, on stems, and the pipe that feeds them.
  for (const x of lamps) {
    t.box([0.8, 0.075, 0.44], [x, 5.683, 0], coal);
    for (const dx of [-0.28, 0.28])
      t.box([0.024, under - 5.72, 0.024], [x + dx, (under + 5.72) / 2, 0], coal);
  }
  const reach = Math.max(...lamps) + 0.3;
  t.box([2 * reach, 0.03, 0.03], [0, to - 0.02, 0.05], coal);
  return t.finish();
}
