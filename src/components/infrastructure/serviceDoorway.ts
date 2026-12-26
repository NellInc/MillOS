/**
 * THE TWO SERVICE DOORS OF THE HALL (`endFloor`).
 *
 * Each way out through the side walls was framed by three plain boxes, 72 cm
 * wide and 90 cm deep, standing on the walkway. Here it is a steel lining set
 * into the wall, a riveted girder on two posts for a head, and a pair of
 * folding doors hooked back on either side. The opening is the one the portal
 * always had: 4 m wide and 3 m high, with nothing of the door in it.
 *
 * Drawn in the wall's own frame (`hallWalls.ts`): `u` along the wall from the
 * middle of the door, `y` up, `v` out of the hall, zero on the wall line. The
 * parts join the painted wall's mesh, so they are no draw of their own.
 */
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { bar, openBox, place, steady, type V3 } from '../facilities/roomCraft';
import { HALL_TRIM, HALL_WALL } from './hallMasonry';

const { halfWidth, height } = SITE_LAYOUT.portals.eastService;

export const SERVICE_DOOR = {
  /** Inner face of the posts: what is clear, from the middle. */
  clear: halfWidth + 0.001,
  head: height + 0.002,
  /** Width of the lining on the wall. */
  face: 0.15,
  /** Front of the lining, and of the girder's stiffeners, which the exit sign is bolted to. */
  lining: -(HALL_WALL.half + 0.085),
  stiffener: -(HALL_WALL.half + 0.13),
  girder: 0.46,
  leaf: { width: 0.97, foot: 0.035, top: 2.965, thick: 0.05 },
} as const;

const D = SERVICE_DOOR;
const STEEL = HALL_TRIM.steel;
const DARK = HALL_TRIM.coal;
const ZINC = '#8b9497';
const WORN = '#a9b0ae';
const RAIL = '#4d7a6c';
const BOARD = '#6f9486';
const GROOVE = '#3d6457';
const PRIMER = '#93705a';

type Sign = 1 | -1;

/** A small domed rivet or bolt on a face turned to the hall: five sides to a point. */
const rivet = (u: number, y: number, v: number, radius = 0.013) =>
  new THREE.ConeGeometry(radius, 0.009, 5, 1, true)
    .rotateX(-Math.PI / 2)
    .translate(u, y, v - 0.0045);

/**
 * A patch where the paint has been knocked off a face turned to the hall: ragged,
 * no two alike, a hair proud of the paint.
 */
function chip(u: number, y: number, v: number, wide: number, tall: number, seed: number) {
  const outline = Array.from({ length: 7 }, (_, i) => {
    const a = (i / 7) * Math.PI * 2;
    const r = 0.55 + 0.45 * steady(seed, i);
    return new THREE.Vector2((Math.cos(a) * r * wide) / 2, (Math.sin(a) * r * tall) / 2);
  });
  return new THREE.ShapeGeometry(new THREE.Shape(outline))
    .rotateY(Math.PI)
    .translate(u, y, v - 0.0015);
}

/** One post: a channel in the opening, its flange on the wall, bolted to the floor. */
function post(t: PlotGeometry, s: Sign, outer: number) {
  const at = (from: number, to: number) => s * (D.clear + (from + to) / 2);
  const box = (
    [u0, u1]: readonly [number, number],
    [y0, y1]: readonly [number, number],
    [v0, v1]: readonly [number, number],
    colour: string
  ) => t.box([u1 - u0, y1 - y0, v1 - v0], [at(u0, u1), (y0 + y1) / 2, (v0 + v1) / 2], colour);
  const up = [0, D.head] as const;
  // The channel's back lines the end of the wall; its flanges lap the wall's two faces.
  box([0, 0.026], up, [D.lining, outer], STEEL);
  box([0, D.face], up, [D.lining, D.lining + 0.024], STEEL);
  box([0.024, D.face - 0.03], up, [D.lining + 0.02, -HALL_WALL.half + 0.01], DARK);
  box([0, D.face], up, [outer - 0.024, outer], STEEL);
  box([0.024, D.face - 0.03], up, [HALL_WALL.half - 0.01, outer - 0.02], DARK);
  // A plate on the floor, two stiffeners, four bolts and their nuts.
  box([0, 0.26], [0, 0.018], [D.lining - 0.09, D.lining + 0.07], STEEL);
  for (const u of [0.02, 0.12]) {
    const web = new THREE.Shape([
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.075, 0),
      new THREE.Vector2(0, 0.17),
    ]);
    t.add(
      new THREE.ExtrudeGeometry(web, { depth: 0.012, bevelEnabled: false })
        .rotateY(Math.PI / 2)
        .translate(s * (D.clear + u) - 0.006, 0.018, D.lining),
      STEEL
    );
  }
  for (const u of [0.055, 0.215])
    t.add(
      new THREE.ConeGeometry(0.017, 0.016, 6, 1, true).translate(
        s * (D.clear + u),
        0.026,
        D.lining - 0.055
      ),
      ZINC
    );
  // Bolts through the flange into the wall.
  for (let y = 0.42; y < D.head - 0.1; y += 0.56)
    t.add(rivet(s * (D.clear + 0.105), y, D.lining), ZINC);
  // Trolleys and pallets have been at it, between the shin and the hip.
  for (let i = 0; i < 9; i++) {
    const y = 0.2 + 0.75 * steady(s * 3.7, i) ** 1.3;
    const wide = 0.018 + 0.03 * steady(i, s * 1.9);
    const tall = 0.03 + 0.09 * steady(i + 20, s * 5.3);
    const u = D.clear + wide / 2 + (i % 3 ? 0.001 : 0.05 * steady(i, 7));
    t.add(chip(s * u, y, D.lining, wide, tall, i + (s > 0 ? 40 : 0)), i % 4 ? WORN : PRIMER);
  }
}

/** The head: a riveted girder from post to post, and the plate under the wall over the door. */
function head(t: PlotGeometry, outer: number, glazed: boolean) {
  const long = 2 * (D.clear + D.face);
  const top = D.head + D.girder;
  const web = D.lining + 0.028;
  t.box([long, 0.02, outer - D.lining], [0, D.head + 0.01, (outer + D.lining) / 2], DARK);
  t.box(
    [long, D.girder - 0.03, -HALL_WALL.half + 0.02 - web],
    [0, D.head + D.girder / 2, (web - HALL_WALL.half + 0.02) / 2],
    STEEL
  );
  // Flange plates above and below, and the angles that hold them to the web.
  for (const y of [D.head + 0.012, top - 0.012])
    t.box([long + 0.06, 0.024, 0.17], [0, y, D.stiffener + 0.075], STEEL);
  for (const y of [D.head + 0.062, top - 0.062])
    t.box([long, 0.076, 0.014], [0, y, web - 0.005], STEEL);
  const stations = [-2.02, -1.34, -0.67, 0.67, 1.34, 2.02];
  for (const u of stations)
    t.box(
      [0.028, D.girder - 0.05, web - D.stiffener],
      [u, D.head + D.girder / 2, (web + D.stiffener) / 2],
      STEEL
    );
  // The sign stands on two brackets bolted to the web.
  for (const u of [-0.36, 0.36])
    t.box([0.07, 0.3, web - D.stiffener], [u, D.head + 0.25, (web + D.stiffener) / 2], DARK);
  for (const y of [D.head + 0.062, top - 0.062])
    for (let u = -2.04; u <= 2.05; u += 0.204) {
      if (stations.some((x) => Math.abs(x - u) < 0.03)) continue;
      t.add(rivet(u, y, web - 0.012), STEEL);
    }
  // On the glazed side nothing but the girder shuts the gap up to the foot of the glass.
  if (glazed) t.box([long, 0.2, 0.05], [0, D.head + 0.11, 0.24], STEEL);
}

/** A strap hinge from the edge at `from`, tapering to a round end, with four bolts and its pin. */
function strap(t: PlotGeometry, from: number, s: Sign, y: number, v: number, long = 0.52) {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.034);
  shape.lineTo(long - 0.03, -0.017);
  shape.absarc(long - 0.03, 0, 0.021, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(0, 0.034);
  shape.closePath();
  const plate = new THREE.ExtrudeGeometry(shape, {
    depth: 0.008,
    bevelEnabled: false,
    curveSegments: 3,
  });
  // Towards the hall; the turn also takes it to the other side.
  if (s > 0) plate.translate(0, 0, -0.008);
  else plate.rotateY(Math.PI);
  t.add(plate.translate(from, y, v), DARK);
  for (const u of [0.07, 0.2, 0.33, long - 0.03])
    t.add(rivet(from + s * u, y, v - 0.008, 0.0125), ZINC);
  t.add(new THREE.CylinderGeometry(0.017, 0.017, 0.09, 6, 1, true).translate(from, y, v), DARK);
}

/**
 * One leaf, its middle at the origin and its show side towards -v: a framed,
 * boarded and braced door with a zinc plate along the foot. `made` leaves carry
 * all of it; the one folded behind shows only its edge.
 */
function leaf(t: PlotGeometry, s: Sign, made: boolean) {
  const { width, foot, top, thick } = D.leaf;
  const tall = top - foot;
  const middle = (top + foot) / 2;
  const stile = 0.115;
  const inner = width - 2 * stile;
  const front = -thick / 2;
  if (!made) {
    // Its outer side shows through the glass of the east wall: stiles, rails and board joints.
    const back = (w: number, h: number, u: number, y: number, colour: string, out = 0) =>
      t.add(openBox([w, h, 0.012], [u, y, (thick - 0.012) / 2 + out], [0, 1, 2, 3, 4]), colour);
    for (const e of [-1, 1]) back(stile, tall, (e * (width - stile)) / 2, middle, RAIL, 0.004);
    for (const [y0, y1] of [
      [foot, foot + 0.26],
      [1.18, 1.36],
      [top - 0.15, top],
    ])
      back(inner, y1 - y0, 0, (y0 + y1) / 2, RAIL, 0.003);
    for (let i = 0; i < 6; i++)
      back(inner / 6 - 0.009, tall - 0.3, (-0.5 + (i + 0.5) / 6) * inner, middle, BOARD);
    t.box([width, tall, thick - 0.012], [0, middle, 0], GROOVE);
    return;
  }
  for (const e of [-1, 1])
    t.box([stile, tall, thick], [(e * (width - stile)) / 2, middle, 0], RAIL);
  // Kick, lock and top rails, their edges a little back from the stiles.
  const rails = [
    [foot, foot + 0.26],
    [1.18, 1.36],
    [top - 0.15, top],
  ] as const;
  for (const [y0, y1] of rails) t.box([inner, y1 - y0, thick - 0.004], [0, (y0 + y1) / 2, 0], RAIL);
  const fields = [
    [rails[0][1], rails[1][0]],
    [rails[1][1], rails[2][0]],
  ] as const;
  const boards = 6;
  fields.forEach(([y0, y1], field) => {
    t.box([inner, y1 - y0, 0.014], [0, (y0 + y1) / 2, 0.006], GROOVE);
    for (let i = 0; i < boards; i++) {
      const w = inner / boards;
      const shade = new THREE.Color(BOARD).multiplyScalar(0.94 + 0.12 * steady(i, field + 3));
      t.add(
        openBox(
          [w - 0.009, y1 - y0, 0.016],
          [-inner / 2 + (i + 0.5) * w, (y0 + y1) / 2, -0.008],
          [0, 1, 5]
        ),
        `#${shade.getHexString()}`
      );
    }
    // The brace runs from corner to corner, cut to the frame it is let into.
    const w = 0.095;
    const u = inner / 2;
    const [low, high] = [new THREE.Vector2(-s * u, y0), new THREE.Vector2(s * u, y1)];
    const brace = new THREE.Shape(
      s > 0
        ? [low, new THREE.Vector2(low.x + w, y0), high, new THREE.Vector2(high.x - w, y1)]
        : [low, new THREE.Vector2(high.x + w, y1), high, new THREE.Vector2(low.x - w, y0)]
    );
    t.add(
      new THREE.ExtrudeGeometry(brace, { depth: 0.012, bevelEnabled: false }).translate(
        0,
        0,
        front + 0.001
      ),
      RAIL
    );
  });
  // Zinc along the foot, dented bright where boots and barrows meet it.
  t.box([width - 0.03, 0.24, 0.006], [0, foot + 0.13, front - 0.002], ZINC);
  for (let i = 0; i < 4; i++)
    for (const y of [foot + 0.025, foot + 0.235])
      t.add(rivet((i / 3 - 0.5) * (width - 0.08), y, front - 0.004, 0.006), WORN);
  for (let i = 0; i < 5; i++)
    t.add(
      chip(
        (steady(i, s * 2.3) - 0.5) * 0.7,
        foot + 0.05 + 0.13 * steady(i, 4),
        front - 0.0052,
        0.05 + 0.13 * steady(i, 6),
        0.012 + 0.02 * steady(i, 8),
        i + 70
      ),
      WORN
    );
  // The push bar on two feet, and paint gone where hands and trolleys have been.
  const push = front - 0.075;
  t.add(bar([-0.37, 1.27, push], [0.37, 1.27, push], 0.017, 10), WORN);
  for (const u of [-0.345, 0.345]) {
    t.box([0.05, 0.13, 0.014], [u, 1.27, front - 0.006], DARK);
    t.box([0.034, 0.045, 0.075], [u, 1.27, front - 0.044], DARK);
  }
  for (let i = 0; i < 12; i++) {
    const edge = i % 3 === 0;
    t.add(
      chip(
        edge ? s * (width / 2 - 0.02) * (i % 2 ? 1 : -1) : (steady(i, s * 9.1) - 0.5) * 0.74,
        edge ? 0.35 + 1.3 * steady(i, 12) : 0.4 + 0.45 * steady(i, 13),
        edge ? front : front - 0.012,
        edge ? 0.02 : 0.03 + 0.1 * steady(i, 14),
        edge ? 0.05 + 0.1 * steady(i, 15) : 0.007 + 0.012 * steady(i, 16),
        i + 90 + s
      ),
      i % 4 ? '#8fa99d' : PRIMER
    );
  }
}

/** The doors on one side: two leaves folded on each other and hooked back along the wall. */
function foldedDoors(t: PlotGeometry, s: Sign) {
  const { width, thick, foot } = D.leaf;
  const hinge = D.clear + D.face + 0.02;
  const back = D.lining + 0.02;
  const front = back - thick - 0.022;
  const parts: [THREE.BufferGeometry, number, number][] = [];
  for (const [made, v, turn] of [
    [false, back, 0],
    // It never folds quite flat.
    [true, front, 0.028],
  ] as const) {
    const one = new PlotGeometry();
    leaf(one, s, made);
    if (made)
      // The straps that hold the two together, about the fold at the far edge.
      for (const y of [0.52, 1.66, 2.74])
        strap(one, (s * width) / 2, -s as Sign, y, -thick / 2 - 0.001);
    for (const part of one.parts) parts.push([part, v, turn]);
  }
  for (const [part, v, turn] of parts)
    t.parts.push(
      place(part.translate((s * -width) / 2, 0, 0), [s * (hinge + width), 0, v], -s * turn)
    );
  // The pins the doors hang on, in lugs on the post.
  for (const y of [0.52, 1.66, 2.74]) {
    const at: V3 = [s * (hinge - 0.008), y, back - 0.012];
    t.add(new THREE.CylinderGeometry(0.02, 0.02, 0.13, 6, 1, true).translate(...at), DARK);
    t.box([0.05, 0.05, 0.03], [s * (hinge - 0.03), y, back - 0.012], DARK);
  }
  // The hook that keeps them back, and the bolt that goes down into the floor.
  const far = s * (hinge + width);
  t.box(
    [0.05, 0.03, front + HALL_WALL.half + thick],
    [far + s * 0.03, 1.0, (front - thick - HALL_WALL.half) / 2],
    DARK
  );
  t.add(
    bar(
      [far - s * 0.07, foot + 0.02, front - thick / 2 - 0.02],
      [far - s * 0.07, 0.9, front - thick / 2 - 0.02],
      0.009,
      6
    ),
    ZINC
  );
  for (const y of [0.3, 0.82])
    t.box([0.045, 0.035, 0.03], [far - s * 0.07, y, front - thick / 2 - 0.013], DARK);
}

/** The whole doorway about its own middle. `glazed`: glass over a low base, not a brick wall. */
export function buildServiceDoorway(glazed: boolean): PlotGeometry {
  const t = new PlotGeometry();
  // As far out as the glazing's bars on the one side, past the brick on the other.
  const outer = glazed ? 0.395 : HALL_WALL.half + 0.05;
  for (const s of [-1, 1] as const) {
    post(t, s, outer);
    foldedDoors(t, s);
  }
  head(t, outer, glazed);
  return t;
}
