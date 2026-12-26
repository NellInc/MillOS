/**
 * Things that stand about the hall, made to be looked at from arm's length
 * (B19): the hand pallet truck, the sieving benches on the gallery and the
 * sample cabinet on the milling floor. Each is added to a floor craft plot the
 * hall already draws, so none of them is a draw of its own. Their small parts go
 * to a plot apart (`fineParts`), which the hall draws only for somebody near.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import {
  bar,
  bentBar,
  drawScoop,
  drawSieve,
  heap,
  lathe,
  place,
  rolled,
  turned,
  type V3,
} from '../facilities/roomCraft';

const STEEL = '#a9b1b5';
const STEEL_DARK = '#454d52';
const CHROME = '#d5dadc';
const RUBBER = '#1d2022';
const NYLON = '#cfc8b4';
const RED = '#c22f27';
/** Beech scrubbed pale by years of flour, not fresh varnish. */
const OAK = '#b29670';
const OAK_DARK = '#7a6146';
const BRASS = '#b88f3c';
const FLOUR = '#f4ecd9';
const PAPER = '#f3eee0';
const INK = '#5d5a55';
const TEAL = '#2f6c78';
const TEAL_DARK = '#234f59';

type Put = (geometry: THREE.BufferGeometry, colour: string) => void;

/** Which of the hall's floor craft a prop belongs to, and so what it is painted with. */
export type HallCraft = 'gallery' | 'milling' | 'staging';
/** The small parts of each prop, by where it stands. */
const FINE = new Map<string, { craft: HallCraft; plot: PlotGeometry }>();
/** A plot for the small parts of the prop at `at`. */
export function fineParts(craft: HallCraft, at: V3): PlotGeometry {
  const plot = new PlotGeometry();
  FINE.set(at.join(), { craft, plot });
  return plot;
}
/** Every prop's small parts, joined, once the hall has built its props. */
export const finishFineParts = () =>
  [...FINE.entries()].map(([at, { craft, plot }]) => ({
    at,
    craft,
    geometry: plot.finish({ keepIndices: true }),
  }));

/** Put a thing built about its own origin where it stands. */
const standing =
  (plot: PlotGeometry, [x, y, z]: V3, yaw = 0): Put =>
  (geometry, colour) =>
    plot.add(geometry.rotateY(yaw).translate(x, y, z), colour);

/**
 * A hand pallet truck, forks along -z, its handle standing at +z. The origin is
 * on the floor under the middle of it, so it keeps the place of the old one:
 * x +/-0.31, z -0.86 to 0.8, 1.21 m high.
 */
export function addPalletTruck(
  plot: PlotGeometry,
  at: V3,
  yaw: number,
  paint: string,
  fine = plot
) {
  const put = standing(plot, at, yaw);
  const putFine = standing(fine, at, yaw);
  for (const s of [-1, 1] as const) {
    // A fork is a pressed channel that ends, seen from above, in a half circle
    // sloping to the floor.
    put(rolled([0.156, 0.056, 1.07], [s * 0.205, 0.089, -0.245], 0.008), paint);
    const nose = new THREE.CylinderGeometry(
      0.0775,
      0.0775,
      0.054,
      10,
      1,
      false,
      Math.PI / 2,
      Math.PI
    );
    const p = nose.getAttribute('position');
    for (let i = 0; i < p.count; i++)
      p.setY(i, p.getY(i) * (1 + p.getZ(i) * 5) + 0.089 + p.getZ(i) * 0.16);
    nose.computeVertexNormals();
    put(nose.translate(s * 0.205, 0, -0.778), paint);
    // Two nylon rollers between cheeks, in the slot behind the nose.
    for (const z of [-0.6, -0.69])
      putFine(
        new THREE.CylinderGeometry(0.038, 0.038, 0.07, 10)
          .rotateZ(Math.PI / 2)
          .translate(s * 0.205, 0.038, z),
        NYLON
      );
    for (const side of [-1, 1])
      putFine(
        new THREE.BoxGeometry(0.008, 0.04, 0.18).translate(s * 0.205 + side * 0.043, 0.047, -0.645),
        STEEL_DARK
      );
    // The gusset that carries the fork up into the frame.
    const gusset = new THREE.Shape([
      new THREE.Vector2(-0.3, 0.1),
      new THREE.Vector2(-0.05, 0.1),
      new THREE.Vector2(-0.26, 0.3),
      new THREE.Vector2(-0.3, 0.3),
    ]);
    put(
      new THREE.ExtrudeGeometry(gusset, { depth: 0.014, bevelEnabled: false })
        .rotateY(Math.PI / 2)
        .translate(s * 0.205 - 0.007, 0, 0),
      paint
    );
    // Steering wheels: rubber tyres on steel centres, set close under the pump.
    put(
      lathe(
        [0, 0, 0],
        [
          [0.05, -0.024],
          [0.084, -0.026],
          [0.094, -0.018],
          [0.096, 0],
          [0.094, 0.018],
          [0.084, 0.026],
          [0.05, 0.024],
        ],
        16
      )
        .rotateZ(Math.PI / 2)
        .translate(s * 0.066, 0.096, 0.47),
      RUBBER
    );
    putFine(
      new THREE.CylinderGeometry(0.052, 0.052, 0.044, 12)
        .rotateZ(Math.PI / 2)
        .translate(s * 0.066, 0.096, 0.47),
      STEEL
    );
    putFine(
      new THREE.CylinderGeometry(0.018, 0.018, 0.062, 8)
        .rotateZ(Math.PI / 2)
        .translate(s * 0.066, 0.096, 0.47),
      STEEL_DARK
    );
  }
  // The frame across the heels: a pressed plate with round shoulders.
  const plate = new THREE.Shape();
  plate.moveTo(-0.29, 0.095);
  plate.lineTo(0.29, 0.095);
  plate.lineTo(0.29, 0.26);
  plate.quadraticCurveTo(0.29, 0.38, 0.16, 0.44);
  plate.quadraticCurveTo(0, 0.5, -0.16, 0.44);
  plate.quadraticCurveTo(-0.29, 0.38, -0.29, 0.26);
  plate.closePath();
  put(
    new THREE.ExtrudeGeometry(plate, {
      depth: 0.018,
      curveSegments: 7,
      bevelSize: 0.008,
      bevelThickness: 0.008,
      bevelSegments: 1,
    }).translate(0, 0, 0.292),
    paint
  );
  putFine(rolled([0.3, 0.07, 0.022], [0, 0.29, 0.324], 0.008), RUBBER);
  // Axle, casting, the pump's barrel and its domed head.
  putFine(bar([-0.1, 0.096, 0.47], [0.1, 0.096, 0.47], 0.014, 8), STEEL_DARK);
  put(rolled([0.15, 0.1, 0.17], [0, 0.235, 0.455], 0.026), STEEL_DARK);
  put(
    lathe(
      [0, 0, 0.44],
      [
        [0.05, 0.27],
        [0.053, 0.45],
        [0.062, 0.462],
        [0.066, 0.49],
        [0.062, 0.522],
        [0.047, 0.548],
        [0.026, 0.56],
      ],
      14
    ),
    '#8f989c'
  );
  // The pump's own oil tank, a bulb at its side.
  putFine(
    new THREE.SphereGeometry(1, 10, 7).scale(0.046, 0.082, 0.045).translate(-0.056, 0.372, 0.462),
    '#7d868a'
  );
  put(turned([0, 0.55, 0.44], 0.0205, 0.0205, 0.1, 12), CHROME);
  // The lifting bridge from the ram back to the frame.
  put(rolled([0.11, 0.032, 0.17], [0, 0.655, 0.385], 0.014), paint);
  put(
    bentBar(
      [
        [0, 0.65, 0.33],
        [0, 0.56, 0.312],
        [0, 0.43, 0.308],
      ],
      0.02,
      6,
      8
    ),
    paint
  );
  // The handle: a yoke at the pump, one tube, and a closed bow to hold.
  put(
    new THREE.CylinderGeometry(0.03, 0.03, 0.13, 14).rotateZ(Math.PI / 2).translate(0, 0.27, 0.53),
    STEEL_DARK
  );
  const foot: V3 = [0, 0.28, 0.535],
    neck: V3 = [0, 0.9, 0.665];
  put(bar(foot, neck, 0.019, 10), paint);
  put(
    bentBar(
      [
        [0, 0.895, 0.664],
        [0.09, 0.945, 0.675],
        [0.168, 1.05, 0.7],
        [0.165, 1.16, 0.725],
        [0.1, 1.195, 0.733],
        [0, 1.197, 0.734],
        [-0.1, 1.195, 0.733],
        [-0.165, 1.16, 0.725],
        [-0.168, 1.05, 0.7],
        [-0.09, 0.945, 0.675],
      ],
      0.0145,
      22,
      6,
      true
    ),
    paint
  );
  put(bar([-0.105, 1.196, 0.7335], [0.105, 1.196, 0.7335], 0.0195, 10), RUBBER);
  // The release lever, and the chain from it down the front to the valve.
  putFine(rolled([0.022, 0.12, 0.016], [0.028, 1.12, 0.713], 0.006), RED);
  putFine(bar([0.028, 1.07, 0.703], [0.012, 0.92, 0.672], 0.004, 6), CHROME);
  const from: V3 = [0.012, 0.9, 0.692],
    to: V3 = [0.03, 0.5, 0.505];
  const links = 13;
  for (let i = 0; i < links; i++) {
    const t = i / (links - 1);
    const sag = 0.045 * 4 * t * (1 - t);
    putFine(
      new THREE.TorusGeometry(0.0135, 0.0036, 3, 7)
        .scale(0.72, 1.35, 1)
        .rotateY(i % 2 ? Math.PI / 2 : 0)
        .rotateX(0.35)
        .translate(
          from[0] + (to[0] - from[0]) * t,
          from[1] + (to[1] - from[1]) * t - sag * 0.4,
          from[2] + (to[2] - from[2]) * t + sag
        ),
      CHROME
    );
  }
  putFine(rolled([0.026, 0.05, 0.05], [0.03, 0.475, 0.49], 0.008), RED);
}

// ---------------------------------------------------------------------------
// Benches
// ---------------------------------------------------------------------------

/** A steel-framed bench with a lipped oak top, 1.62 by 0.8 m, 0.93 m to work on. */
function addBench(put: Put, putFine: Put, legs: string) {
  put(rolled([1.62, 0.042, 0.8], [0, 0.908, 0], 0.01), OAK);
  // Bread-board ends, and a back lip so nothing rolls off into a sifter.
  for (const s of [-1, 1])
    put(rolled([0.06, 0.046, 0.806], [s * 0.785, 0.9085, 0], 0.01), OAK_DARK);
  for (const x of [-0.71, 0.71])
    for (const z of [-0.32, 0.32]) {
      put(rolled([0.055, 0.87, 0.055], [x, 0.451, z], 0.008), legs);
      putFine(turned([x, 0, z], 0.042, 0.034, 0.018, 12), RUBBER);
    }
  for (const z of [-0.32, 0.32]) put(rolled([1.4, 0.05, 0.03], [0, 0.855, z], 0.006), legs);
  for (const x of [-0.71, 0.71])
    put(new THREE.BoxGeometry(0.03, 0.05, 0.6).translate(x, 0.855, 0), legs);
  // A slatted shelf low down.
  for (let i = 0; i < 6; i++)
    put(
      new THREE.BoxGeometry(1.38, 0.018, 0.085).translate(0, 0.235, -0.25 + i * 0.1),
      i % 2 ? OAK : '#a68a64'
    );
  for (const x of [-0.71, 0.71])
    put(new THREE.BoxGeometry(0.03, 0.036, 0.6).translate(x, 0.207, 0), legs);
}

/** A flour brush lying along x: a shaped handle and a block of pale bristle. */
function addBrush(put: Put, at: V3, yaw: number) {
  const set = (g: THREE.BufferGeometry, colour: string) => put(place(g, at, yaw), colour);
  set(rolled([0.17, 0.018, 0.03], [0.02, 0.043, 0], 0.008), OAK_DARK);
  set(
    bentBar(
      [
        [0.09, 0.045, 0],
        [0.14, 0.05, 0],
        [0.2, 0.042, 0],
      ],
      0.0105,
      6,
      7
    ),
    OAK_DARK
  );
  const bristle = new THREE.BoxGeometry(0.145, 0.036, 0.024, 9, 1, 1).translate(0.012, 0.018, 0);
  const p = bristle.getAttribute('position');
  // The tufts splay a little where they meet the bench.
  for (let i = 0; i < p.count; i++)
    if (p.getY(i) < 0.01) {
      p.setZ(i, p.getZ(i) * 1.45);
      p.setX(i, 0.012 + (p.getX(i) - 0.012) * 1.07);
    }
  bristle.computeVertexNormals();
  set(bristle, '#e2d2ac');
}

/** A clipboard with a written sheet and a pencil across it. */
function addClipboard(put: Put, at: V3, yaw: number) {
  const set = (g: THREE.BufferGeometry, colour: string) => put(place(g, at, yaw), colour);
  set(rolled([0.225, 0.006, 0.315], [0, 0.003, 0], 0.003), OAK_DARK);
  set(new THREE.BoxGeometry(0.2, 0.002, 0.27).translate(0, 0.0072, 0.012), PAPER);
  set(rolled([0.085, 0.012, 0.03], [0, 0.012, -0.138], 0.004), STEEL);
  set(bar([-0.03, 0.02, -0.15], [0.03, 0.02, -0.15], 0.0035, 6), STEEL);
  for (let i = 0; i < 7; i++) {
    const long = i === 0 ? 0.08 : 0.13 + 0.03 * (((i * 7) % 3) - 1);
    set(
      new THREE.BoxGeometry(long, 0.0012, 0.005).translate(
        -0.085 + long / 2,
        0.0086,
        -0.09 + i * 0.027
      ),
      INK
    );
  }
  set(bar([0.03, 0.0125, 0.1], [0.085, 0.0125, -0.03], 0.0036, 6), '#a03a2c');
}

/**
 * A sieving bench on the gallery, its drawers towards -z: a nest of sieves, one
 * more with a sample in it, the tray it is being sifted into, scoop, brush and
 * clipboard, and a bin of the last sample on the shelf below.
 */
export function addSievingBench(plot: PlotGeometry, at: V3, seed: number, fine = plot) {
  const put = standing(plot, at);
  const putFine = standing(fine, at);
  addBench(put, putFine, STEEL_DARK);
  const T = 0.929;
  // Three drawers in an enamelled chest, hung under the top.
  put(rolled([0.52, 0.56, 0.58], [-0.38, 0.57, 0], 0.014), TEAL);
  for (let i = 0; i < 3; i++) {
    const y = 0.76 - i * 0.18;
    put(rolled([0.47, 0.155, 0.02], [-0.38, y, -0.293], 0.007), TEAL_DARK);
    // A cup pull, and a card in its holder.
    putFine(
      new THREE.CylinderGeometry(0.028, 0.034, 0.1, 10, 1, false, Math.PI / 2, Math.PI)
        .rotateZ(Math.PI / 2)
        .rotateX(Math.PI)
        .translate(-0.38, y - 0.005, -0.302),
      BRASS
    );
    putFine(new THREE.BoxGeometry(0.075, 0.03, 0.004).translate(-0.38, y + 0.047, -0.305), PAPER);
  }
  // The nest: coarse at the top, fine below, pan at the foot.
  const nest = (g: THREE.BufferGeometry, colour: string) =>
    putFine(g.translate(-0.52, T, 0.1), colour);
  nest(turned([0, 0, 0], 0.128, 0.128, 0.045, 24), STEEL);
  // Its bulk, a hair inside the hoops, is all that is seen from across the gallery.
  put(turned([-0.52, T, 0.1], 0.122, 0.122, 0.2, 9), '#b58c4e');
  for (let i = 0; i < 3; i++)
    drawSieve((g, colour) => nest(g.translate(0, 0.045 + i * 0.062, 0), colour), 0.13, 0.06, {
      segments: 18,
      flat: true,
      cloth: ['#c8bfa6', '#a59d86', '#7f7a6a'][i],
    });
  // One leans on the nest's top edge, turned so its cloth shows from either side.
  drawSieve(
    (g, colour) => putFine(place(g, [-0.397, T + 0.1275, 0.01], 2.2, 1.36), colour),
    0.13,
    0.06,
    { segments: 18, flat: true, cloth: '#d6cdb4' }
  );
  // An enamelled tray, its flour drawn out with a rule to see the colour of it.
  const tray: V3 = [0.12, T, -0.1];
  put(rolled([0.46, 0.008, 0.32], [tray[0], T + 0.004, tray[2]], 0.004), '#eef0ee');
  for (const s of [-1, 1]) {
    putFine(
      rolled([0.46, 0.026, 0.01], [tray[0], T + 0.013, tray[2] + s * 0.155], 0.004),
      '#dfe3e2'
    );
    putFine(
      rolled([0.01, 0.026, 0.32], [tray[0] + s * 0.225, T + 0.013, tray[2]], 0.004),
      '#dfe3e2'
    );
  }
  putFine(
    place(heap([0, 0, 0], 0.1, 0.045, 18), [tray[0] - 0.07, T + 0.008, tray[2] + 0.02]),
    FLOUR
  );
  for (let i = 0; i < 3; i++)
    putFine(
      rolled([0.05, 0.006, 0.2], [tray[0] + 0.06 + i * 0.056, T + 0.011, tray[2]], 0.0025),
      ['#f6efde', '#eadbb9', '#cfa975'][i]
    );
  drawScoop((g, colour) =>
    putFine(place(g, [tray[0] - 0.16, T + 0.045, tray[2] - 0.2], 0.55, 0.12), colour)
  );
  addBrush(putFine, [0.2, T, 0.19], 0.2 + seed * 0.3);
  addClipboard(putFine, [0.55, T, -0.04], -0.18 - seed * 0.12);
  // Below: a lidded sample bin and a spare frame.
  put(
    lathe(
      [0.32, 0.245, 0.02],
      [
        [0.13, 0],
        [0.142, 0.01],
        [0.15, 0.25],
        [0.158, 0.255],
        [0.158, 0.275],
        [0.05, 0.29],
        [0.02, 0.292],
        [0.022, 0.31],
        [0, 0.316],
      ],
      16
    ),
    '#d9dcd8'
  );
  put(turned([0.32, 0.37, 0.02], 0.1478, 0.1495, 0.05, 16, true), TEAL);
}

/** The millwright's bench: a sieve frame half covered, the silk it is being covered with, and the tools. */
export function addSilkBench(plot: PlotGeometry, at: V3, fine = plot) {
  const put = standing(plot, at);
  const putFine = standing(fine, at);
  addBench(put, putFine, TEAL);
  const T = 0.929;
  // The frame: four jointed ash rails and a cross rail, cloth stretched over most of it.
  const fx = -0.36,
    fz = 0.02;
  const [w, d] = [0.66, 0.5];
  for (const s of [-1, 1]) {
    put(rolled([w, 0.045, 0.05], [fx, T + 0.0225, fz + s * (d / 2 - 0.025)], 0.005), '#c99a5e');
    put(rolled([0.05, 0.046, d], [fx + s * (w / 2 - 0.025), T + 0.023, fz], 0.005), '#b98a50');
  }
  put(rolled([0.032, 0.03, d - 0.08], [fx - 0.02, T + 0.02, fz], 0.004), '#b98a50');
  const cloth = new THREE.PlaneGeometry(w * 0.66, d - 0.012, 10, 6)
    .rotateX(-Math.PI / 2)
    .translate(fx - w * 0.165, T + 0.0475, fz);
  const c = cloth.getAttribute('position');
  for (let i = 0; i < c.count; i++) {
    // Tight on the tacked side; the loose end lifts and ripples.
    const loose = Math.max(0, (c.getX(i) - (fx - 0.06)) / 0.16);
    if (loose > 0)
      c.setY(i, c.getY(i) + 0.035 * loose * loose + 0.006 * loose * Math.sin(c.getZ(i) * 31));
  }
  cloth.computeVertexNormals();
  put(cloth, '#efe5c9');
  // Brass tacks along the finished edges, and the next few still in their tin.
  for (let i = 0; i < 9; i++)
    for (const s of [-1, 1])
      putFine(
        new THREE.CylinderGeometry(0.0045, 0.0055, 0.003, 5).translate(
          fx - w / 2 + 0.03 + i * 0.042,
          T + 0.049,
          fz + s * (d / 2 - 0.022)
        ),
        BRASS
      );
  putFine(
    lathe(
      [0.08, T, 0.27],
      [
        [0, 0.002],
        [0.04, 0],
        [0.043, 0.004],
        [0.043, 0.024],
        [0.0405, 0.024],
        [0.039, 0.012],
        [0, 0.016],
      ],
      16
    ),
    BRASS
  );
  // The bolt of silk on its wooden roller, its end drawn out towards the frame.
  const roll: V3 = [0.32, T + 0.07, -0.05];
  const along = (g: THREE.BufferGeometry) => g.rotateX(Math.PI / 2).translate(...roll);
  put(
    along(
      lathe(
        [0, 0, 0],
        [
          [0.022, -0.225],
          [0.064, -0.224],
          [0.07, -0.216],
          [0.07, 0.216],
          [0.064, 0.224],
          [0.022, 0.225],
        ],
        16
      )
    ),
    '#f1e8cf'
  );
  // The wound edges, seen at the end of the roll.
  for (const r of [0.036, 0.054])
    for (const s of [-1, 1])
      putFine(
        new THREE.TorusGeometry(r, 0.0018, 3, 16).translate(roll[0], roll[1], roll[2] + s * 0.2245),
        '#cdbf9b'
      );
  putFine(along(turned([0, -0.29, 0], 0.021, 0.021, 0.58, 12)), OAK_DARK);
  for (const s of [-1, 1])
    putFine(
      new THREE.SphereGeometry(0.028, 9, 6).translate(roll[0], roll[1], roll[2] + s * 0.295),
      OAK_DARK
    );
  // Two notched blocks keep it from rolling away.
  for (const s of [-1, 1])
    putFine(rolled([0.17, 0.05, 0.03], [roll[0], T + 0.025, roll[2] + s * 0.26], 0.006), OAK);
  // Shears, open a little.
  for (const s of [-1, 1]) {
    const blade = (g: THREE.BufferGeometry, colour: string) =>
      putFine(place(g, [0.6, T + 0.006 + (s > 0 ? 0.004 : 0), 0.16], 0.5 + s * 0.13), colour);
    blade(rolled([0.022, 0.004, 0.17], [0, 0, -0.085], 0.0018), CHROME);
    blade(bar([0, 0, 0], [s * 0.022, 0, 0.055], 0.005, 6), RUBBER);
    blade(
      new THREE.TorusGeometry(0.026, 0.0055, 5, 12)
        .rotateX(Math.PI / 2)
        .translate(s * 0.03, 0, 0.09),
      RUBBER
    );
  }
  putFine(turned([0.6, T + 0.004, 0.16], 0.006, 0.006, 0.01, 8), BRASS);
  // The tension gauge: a brass-cased dial on its foot.
  putFine(
    lathe(
      [0.62, T, -0.24],
      [
        [0.05, 0],
        [0.054, 0.006],
        [0.05, 0.016],
        [0.046, 0.03],
        [0.05, 0.034],
        [0.047, 0.04],
        [0.042, 0.036],
      ],
      22
    ),
    BRASS
  );
  putFine(turned([0.62, T + 0.034, -0.24], 0.043, 0.043, 0.002, 22), PAPER);
  putFine(
    new THREE.BoxGeometry(0.004, 0.002, 0.034).rotateY(0.7).translate(0.63, T + 0.037, -0.248),
    RED
  );
  addBrush(putFine, [0.02, T, -0.3], 0.1);
  // On the shelf: finished frames in a stack, and a second bolt.
  for (let i = 0; i < 3; i++)
    for (const s of [-1, 1]) {
      const y = 0.262 + i * 0.04;
      put(rolled([0.6, 0.034, 0.04], [-0.34, y, s * 0.23], 0.004), i % 2 ? '#c99a5e' : '#b98a50');
      put(
        rolled([0.04, 0.034, 0.5], [-0.34 + s * 0.28, y, 0], 0.004),
        i % 2 ? '#b98a50' : '#c99a5e'
      );
    }
  put(new THREE.BoxGeometry(0.54, 0.002, 0.44).translate(-0.34, 0.358, 0), '#e9dfc4');
  put(
    turned([0, -0.24, 0], 0.075, 0.075, 0.48, 14)
      .rotateX(Math.PI / 2)
      .translate(0.34, 0.322, 0),
    '#ece2c6'
  );
  putFine(
    turned([0, -0.27, 0], 0.022, 0.022, 0.54, 10)
      .rotateX(Math.PI / 2)
      .translate(0.34, 0.322, 0),
    OAK_DARK
  );
}

/**
 * The sample cabinet on wheels, drawers towards +z: enamelled steel, eight
 * drawers with card holders, and on its tray the jars of the morning's flours.
 */
export function addSampleCabinet(plot: PlotGeometry, at: V3, fine = plot) {
  const put = standing(plot, at);
  const putFine = standing(fine, at);
  const body = '#75888b',
    front = '#8a9c9e';
  put(rolled([0.6, 0.54, 0.42], [0, 0.4, 0], 0.022), body);
  put(rolled([0.55, 0.035, 0.37], [0, 0.118, 0], 0.008), STEEL_DARK);
  for (const x of [-0.23, 0.23])
    for (const z of [-0.14, 0.14]) {
      put(
        new THREE.CylinderGeometry(0.044, 0.044, 0.024, 12)
          .rotateZ(Math.PI / 2)
          .translate(x, 0.044, z + 0.012),
        RUBBER
      );
      putFine(
        new THREE.CylinderGeometry(0.02, 0.02, 0.028, 10)
          .rotateZ(Math.PI / 2)
          .translate(x, 0.044, z + 0.012),
        STEEL
      );
      for (const s of [-1, 1])
        putFine(
          new THREE.BoxGeometry(0.005, 0.062, 0.03).translate(x + s * 0.018, 0.07, z + 0.004),
          STEEL
        );
      putFine(turned([x, 0.094, z], 0.022, 0.022, 0.012, 10), STEEL);
    }
  for (let row = 0; row < 4; row++)
    for (const s of [-1, 1]) {
      const x = s * 0.143,
        y = 0.605 - row * 0.128;
      put(rolled([0.272, 0.115, 0.018], [x, y, 0.214], 0.007), front);
      putFine(
        turned([0, 0, 0], 0.008, 0.015, 0.018, 8)
          .rotateX(Math.PI / 2)
          .translate(x, y - 0.02, 0.223),
        BRASS
      );
      putFine(new THREE.BoxGeometry(0.086, 0.034, 0.003).translate(x, y + 0.026, 0.2245), BRASS);
      putFine(new THREE.BoxGeometry(0.077, 0.026, 0.003).translate(x, y + 0.026, 0.2256), PAPER);
      putFine(
        new THREE.BoxGeometry(0.05, 0.004, 0.002).translate(x - 0.004, y + 0.029, 0.2275),
        INK
      );
    }
  // A steel tray on top with a turned-up rim.
  put(rolled([0.63, 0.014, 0.45], [0, 0.677, 0], 0.005), '#c4cbcd');
  for (const s of [-1, 1]) {
    putFine(rolled([0.63, 0.03, 0.01], [0, 0.69, s * 0.22], 0.004), '#c4cbcd');
    putFine(rolled([0.01, 0.03, 0.45], [s * 0.31, 0.69, 0], 0.004), '#c4cbcd');
  }
  // Six stoppered jars, white flour to bran, each with its card.
  ['#f6efde', '#eedfbd', '#e2c896', '#cfa975', '#b5834a', '#8f6236'].forEach((tone, i) => {
    const x = -0.245 + (i % 3) * 0.115,
      z = i < 3 ? 0.11 : -0.03;
    const jar = (g: THREE.BufferGeometry, colour: string) =>
      putFine(g.translate(x, 0.684, z), colour);
    jar(
      lathe(
        [0, 0, 0],
        [
          [0.038, 0],
          [0.042, 0.005],
          [0.042, 0.085],
          [0.034, 0.1],
          [0.031, 0.104],
        ],
        12
      ),
      tone
    );
    jar(turned([0, 0.1, 0], 0.031, 0.034, 0.02, 10), OAK_DARK);
    jar(new THREE.BoxGeometry(0.042, 0.03, 0.002).translate(0, 0.045, 0.0425), PAPER);
  });
  addClipboard((g, colour) => putFine(g, colour), [0.185, 0.684, 0.03], 0.1);
  // The push rail stands off the end on two bent stays.
  for (const z of [-0.17, 0.17])
    put(
      bentBar(
        [
          [-0.29, 0.56, z],
          [-0.35, 0.62, z],
          [-0.4, 0.8, z],
          [-0.44, 0.945, z],
        ],
        0.0115,
        10,
        8
      ),
      CHROME
    );
  put(bar([-0.44, 0.945, -0.19], [-0.44, 0.945, 0.19], 0.0155, 12), RUBBER);
}
