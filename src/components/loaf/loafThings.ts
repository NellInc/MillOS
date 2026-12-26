/**
 * Bread, trays, paper and a sack truck (art entry C13): vertex-coloured shapes on
 * the market's one material, metres. The flour sacks are the mill's own (`millSack.ts`).
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { TRUCK } from './loafHands';

type Point = [number, number, number];
/** A loaf's length and half its height; it lies along x with its middle at the origin. */
export const LOAF = { long: 0.42, high: 0.038 } as const;
export const TRAY = { x: 0.5, z: 0.5, rim: 0.034 } as const;
/** Of the first tray's long loaves, side by side along z. */
export const LOAVES = 5;
export const loafSlot = (i: number) => (i - (LOAVES - 1) / 2) * 0.09;

const crust = new THREE.Color('#7e4f20');
const pale = new THREE.Color('#b88a57');
const flour = new THREE.Color('#dcc49a');
const cut = new THREE.Color('#d8a660');
const crumb = new THREE.Color('#e9d8b4');
const shade = new THREE.Color();
/** Darkest on the crown, pale where it touched its neighbours, floured in patches. */
function baked(x: number, y: number, z: number, low: number, high: number, salt: number) {
  const up = THREE.MathUtils.smoothstep(y, low + (high - low) * 0.25, high);
  const patch = Math.sin(x * 41 + salt) * Math.sin(z * 57 + x * 13 + salt * 2);
  shade.copy(pale).lerp(crust, up * (0.86 + 0.14 * patch));
  return shade.lerp(flour, Math.max(0, patch - 0.45) * 0.4 * up);
}
function bake(g: THREE.BufferGeometry, low: number, high: number, salt: number) {
  const p = g.getAttribute('position');
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++)
    baked(p.getX(i), p.getY(i), p.getZ(i), low, high, salt).toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** The four slashes across the crown: where, how far they opened, and how much they slant. */
const SLASH = { at: [-0.132, -0.044, 0.044, 0.132], wide: 0.0165, slant: 0.42 } as const;
/** Across one slash, in half widths: the lifted crust, the pale crumb it opened on, the crust again. */
const ACROSS = [
  [-1, 0.0035, 0],
  [-0.72, -0.0012, 1],
  [0.1, -0.0022, 1],
  [0.8, -0.0002, 0.75],
  [1, 0.0008, 0],
] as const;
/**
 * A long loaf, or what is left of one between `from` and `to` along x: blunt ends, a
 * flat foot, and slashes that opened in the oven, cut into the crust. Where it does
 * not end in its own crust it has been torn, and the crumb shows.
 */
function bread(from: number, to: number): THREE.BufferGeometry {
  const half = LOAF.long / 2;
  const sides = 18;
  type Ring = readonly [x: number, slash: number, across: number];
  const rings: Ring[] = [0, 0.004, 0.014, 0.032, 0.056].flatMap((d): Ring[] => [
    [-half + d, -1, 0],
    [half - d, -1, 0],
  ]);
  SLASH.at.forEach((x, i) => {
    ACROSS.forEach(([k], n) => rings.push([x + k * SLASH.wide, i, n]));
    if (i) rings.push([x - 0.044, -1, 0]);
  });
  const kept = rings.filter(([x]) => x > from + 0.004 && x < to - 0.004);
  kept.push([from, -1, 0], [to, -1, 0]);
  kept.sort((a, b) => a[0] - b[0]);
  const at: number[] = [];
  const colours: number[] = [];
  const index: number[] = [];
  const row = sides + 1;
  const point = (x: number, y: number, z: number, colour: THREE.Color) => {
    at.push(x, y, z);
    colour.toArray(colours, colours.length);
  };
  const outline = (x: number, k: number, slash: number, across: number) => {
    const a = (k / sides) * Math.PI * 2;
    const u = Math.min(1, Math.abs(x) / half);
    const r = Math.max(0.0005, 0.046 * Math.sqrt(1 - u ** 3.2));
    const [high, z] = [Math.sin(a) * r, Math.cos(a) * r];
    const top = THREE.MathUtils.smoothstep(high, 0.008, 0.032);
    // A slash is as wide as an eye is: it closes toward its two ends.
    const open = slash < 0 ? 0 : top * Math.max(0, 1 - (z / 0.036) ** 2);
    const [k0, lift, bare] = ACROSS[across];
    const along = x - (slash < 0 ? 0 : k0 * SLASH.wide * (1 - open));
    const torn = (x === from && from > -half) || (x === to && to < half);
    const slant = torn ? 0 : top * SLASH.slant * z * (1 - u ** 4);
    const y = high < 0 ? Math.max(high * 0.82, -LOAF.high) : high + open * lift;
    baked(along, y, z, -LOAF.high, 0.046, 1);
    // The ends caught the most heat.
    shade.lerp(crust, 0.55 * u ** 6);
    shade.lerp(cut, open * bare);
    return [along + slant, y, z] as const;
  };
  kept.forEach(([x, slash, across], i) => {
    for (let k = 0; k <= sides; k++) {
      const [px, py, pz] = outline(x, k, slash, across);
      point(px, py, pz, shade);
      if (!i || k === sides) continue;
      const n = (i - 1) * row + k;
      index.push(n, n + row, n + 1, n + 1, n + row, n + row + 1);
    }
  });
  // The torn faces: ragged, soft in the middle, with the crust's thin edge round them.
  for (const [x, way] of [
    [from, -1],
    [to, 1],
  ] as const) {
    if (Math.abs(Math.abs(x) - half) < 1e-6) continue;
    const start = at.length / 3;
    const shares = [1, 0.92, 0.74, 0.5, 0.26, 0];
    for (const [j, share] of shares.entries())
      for (let k = 0; k <= sides; k++) {
        const [px, py, pz] = outline(x, k, -1, 0);
        // Torn, not cut: lumps and hollows by where they are, never in spokes from the middle.
        const [u, v] = [pz * share, py * share];
        const rag = Math.sin(u * 160 + x * 90) * Math.cos(v * 190 + u * 70);
        const out = j ? way * (0.005 + 0.006 * (1 - share) + 0.007 * rag) : 0;
        const hole = 0.93 + 0.07 * rag + 0.05 * Math.sin(u * 410 + v * 290);
        if (j) shade.copy(crumb).multiplyScalar(hole);
        point(px + out, (py + 0.004) * share - 0.004, pz * share, shade);
        if (!j || k === sides) continue;
        const n = start + (j - 1) * row + k;
        if (way < 0) index.push(n, n + 1, n + row, n + 1, n + row + 1, n + row);
        else index.push(n, n + row, n + 1, n + 1, n + row, n + row + 1);
      }
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.computeVertexNormals();
  return g;
}
const whole = LOAF.long / 2;
export function longLoaf(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  b.parts.push(bread(-whole, whole));
  return named(b, 'loaf-long');
}

/** How much of the loaf on the pub's table one tearing takes, m. */
export const TORN = 0.075;
/** That loaf after `times` tearings, with the crumbs on its board; it is torn at its -x end. */
export function tornLoaf(times: number): THREE.BufferGeometry {
  const b = new PlotGeometry();
  const end = -whole + TORN * times;
  b.parts.push(bread(end, whole));
  for (let i = 0; i < 5 + times * 3; i++) {
    const r = 0.0022 + 0.0018 * Math.abs(Math.sin(i * 7.7));
    const [x, z] = [end - 0.012 - 0.05 * Math.abs(Math.sin(i * 3.1)), 0.045 * Math.sin(i * 5.3)];
    b.add(
      new THREE.OctahedronGeometry(r).translate(Math.max(x, -whole + 0.01), r * 0.6 - LOAF.high, z),
      i % 3 ? '#d9bd88' : '#7e4f20'
    );
  }
  return named(b, 'loaf-pub-torn');
}
/** The piece in the hand: a loaf's end, its middle at the origin, the torn side toward +x. Smaller than the gap it left. */
export function tornPiece(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  b.parts.push(bread(-whole, -whole + TORN).translate(whole - TORN / 2, 0, 0));
  return named(b, 'loaf-piece');
}

/** Paper round two thirds of a long loaf, its mouth a little crushed. */
export function loafPaper(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  const [from, to] = [-LOAF.long / 2 - 0.035, 0.075];
  const along = 9;
  const around = 14;
  const at: number[] = [];
  const colours: number[] = [];
  const index: number[] = [];
  const paper = new THREE.Color('#d9c6a0');
  const print = new THREE.Color('#8e3f33');
  for (let i = 0; i <= along; i++) {
    const u = i / along;
    const x = from + (to - from) * u;
    const shut = THREE.MathUtils.smoothstep(u, 0, 0.16);
    for (let k = 0; k <= around; k++) {
      const a = (k / around) * Math.PI * 2;
      const crease = 0.0035 * Math.sin(a * 5 + i * 1.9) + 0.006 * Math.sin(a * 3) * u * u;
      const [ry, rz] = [0.054 * shut + 0.004, 0.056 * (0.55 + 0.45 * shut)];
      at.push(
        x,
        Math.max(-LOAF.high - 0.004, Math.sin(a) * (ry + crease)),
        Math.cos(a) * (rz + crease)
      );
      shade.copy(u > 0.5 && u < 0.72 ? print : paper);
      shade.multiplyScalar(0.93 + 0.09 * Math.sin(a * 5 + i * 1.9));
      shade.toArray(colours, colours.length);
    }
  }
  const row = around + 1;
  for (let i = 0; i < along; i++)
    for (let k = 0; k < around; k++) {
      const n = i * row + k;
      index.push(n, n + row, n + 1, n + 1, n + row, n + row + 1);
    }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.computeVertexNormals();
  b.parts.push(g);
  return named(b, 'loaf-paper');
}

/** A baker's wooden tray with a low rim. Its foot is at y 0. */
export function breadTray(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  const { x, z, rim } = TRAY;
  for (let i = 0; i < 5; i++)
    b.box(
      [x - 0.01, 0.012, z / 5 - 0.004],
      [0, 0.008, (i - 2) * (z / 5)],
      i % 2 ? '#8d6841' : '#815d38'
    );
  for (const s of [-1, 1]) {
    b.rolled([x, rim, 0.016], [0, rim / 2, s * (z / 2 - 0.008)], '#745130', 0.004);
    b.rolled([0.016, rim, z], [s * (x / 2 - 0.008), rim / 2, 0], '#745130', 0.004);
  }
  return named(b, 'loaf-tray');
}

/** The second tray's round loaves, in the tray's frame. */
export function roundLoaves(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  for (let i = 0; i < 9; i++) {
    const [x, z] = [((i % 3) - 1) * 0.155, (Math.floor(i / 3) - 1) * 0.155];
    const [r, high] = [0.071 + 0.004 * Math.sin(i * 2.3), 0.078 + 0.006 * Math.sin(i * 4.1)];
    const crown = new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.62);
    crown.translate(0, 0.37, 0).scale(r, high / 1.37, r);
    crown.rotateY(i * 1.3).translate(x, 0.014, z);
    b.parts.push(bake(crown, 0.014, 0.014 + high, i * 1.7));
    for (const turn of [0, Math.PI / 2])
      b.add(
        new THREE.SphereGeometry(1, 8, 4)
          .scale(0.043, 0.0055, 0.008)
          .rotateY(turn + i * 0.7)
          .translate(x, 0.0125 + high, z),
        '#f0d29a'
      );
  }
  return named(b, 'loaf-rounds');
}

/**
 * A sack truck stood upright: its axle is `TRUCK.axle` up at z 0, the plate goes
 * out ahead (+z) under the load, and the handles come back over the top.
 */
export function sackTruck(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  const { axle, handle, half } = TRUCK;
  const [paint, steel, rubber] = ['#2f6660', '#8d9391', '#26282a'];
  const pipe = (points: Point[], radius: number, colour: string) =>
    b.add(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(
          points.map((p) => new THREE.Vector3(...p)),
          false,
          'catmullrom',
          0.12
        ),
        points.length * 4,
        radius,
        7
      ),
      colour
    );
  const top = axle + handle;
  for (const s of [-1, 1]) {
    pipe(
      [
        [s * 0.15, 0.03, 0.045],
        [s * 0.15, 0.5, 0.045],
        [s * 0.16, top - 0.16, 0.045],
        [s * half, top - 0.02, 0.02],
        [s * half, top, -0.05],
        [s * half, top, -0.13],
      ],
      0.0145,
      paint
    );
    pipe(
      [
        [s * half, top, -0.045],
        [s * half, top, -0.09],
        [s * half, top, -0.135],
      ],
      0.02,
      rubber
    );
    b.add(
      new THREE.CylinderGeometry(axle, axle, 0.045, 18)
        .rotateZ(Math.PI / 2)
        .translate(s * 0.225, axle, 0),
      rubber
    );
    b.add(
      new THREE.CylinderGeometry(0.075, 0.075, 0.05, 14)
        .rotateZ(Math.PI / 2)
        .translate(s * 0.225, axle, 0),
      '#c9a24b'
    );
    b.beam([s * 0.15, 0.28, 0.045], [s * 0.18, axle, 0], 0.016, paint);
  }
  pipe(
    [
      [-0.25, axle, 0],
      [0, axle, 0],
      [0.25, axle, 0],
    ],
    0.011,
    steel
  );
  for (const y of [0.24, 0.46, 0.68, 0.9]) b.box([0.3, 0.026, 0.008], [0, y, 0.054], paint);
  for (const x of [-0.05, 0.05]) b.box([0.014, 0.72, 0.006], [x, 0.56, 0.052], paint);
  b.box([0.36, 0.008, 0.25], [0, 0.012, 0.17], steel);
  b.box([0.36, 0.1, 0.008], [0, 0.06, 0.05], steel);
  return named(b, 'loaf-truck');
}

function named(b: PlotGeometry, name: string) {
  const geometry = b.finish();
  geometry.name = name;
  return geometry;
}

/** A tin of flour for the laboratory, its foot at the origin, open, with a paper label. */
export function sampleTin(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  const [r, high] = [0.043, 0.085];
  const wall = [
    [0, 0],
    [r, 0],
    [r, high],
    [r + 0.003, high + 0.002],
    [r - 0.002, high + 0.002],
    [r - 0.003, high - 0.006],
    [r - 0.003, 0.003],
    [0, 0.003],
  ].map(([x, y]) => new THREE.Vector2(Math.max(x, 0.0004), y));
  b.add(new THREE.LatheGeometry(wall, 20), '#a9b3b1');
  b.add(
    new THREE.CylinderGeometry(r + 0.0008, r + 0.0008, 0.046, 20, 1, true).translate(0, 0.041, 0),
    '#f1ead6'
  );
  b.add(
    new THREE.CylinderGeometry(r + 0.0014, r + 0.0014, 0.011, 20, 1, true).translate(0, 0.053, 0),
    '#1d6f6a'
  );
  return named(b, 'loaf-sample-tin');
}
/** The flour in that tin, filled to the brim at height 1. */
export function tinFlour(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  b.add(
    new THREE.SphereGeometry(0.0395, 16, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.3, 1),
    '#f6efdf'
  );
  return named(b, 'loaf-tin-flour');
}
/** Flour running out of it, a metre long and a metre wide: thick, uneven, thinner as it falls. */
export function flourStream(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  const g = new THREE.CylinderGeometry(1, 1, 1, 9, 12, true).translate(0, -0.5, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = Math.atan2(z, x);
    const wide = (0.62 + 0.38 * (1 + y) ** 2) * (1 + 0.24 * Math.sin(a * 2 + y * 17));
    p.setXYZ(i, x * wide + 0.16 * Math.sin(y * 9), y, z * wide + 0.16 * Math.cos(y * 7));
  }
  g.computeVertexNormals();
  b.add(g, '#fbf5e8');
  return named(b, 'loaf-flour-stream');
}
