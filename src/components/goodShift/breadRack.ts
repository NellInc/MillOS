/**
 * THE BAKERS' BREAD AT THE MARKET (art entry C14): two sloping trays hung on the end of the
 * bread stall, lined with a cloth. They are empty until the Riverside Bakers have had their
 * flour; then they are full of bread, and some of it is sold as the day goes on.
 *
 * In the stall's own frame: x across its counter, y up, z along it, out past its end.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BREAD_TRAYS } from '../../constants/breadRackPlace';
import { MARKET_FOOD_TILES } from '../../textures/scenerySurfaceMaps';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

/** The stall's own dark timber. */
const WOOD = ['#5f3d20', '#4d3018', '#6a4526'] as const;
const LINEN = '#dccfb3';
const STRIPE = '#a4473c';

/** The two trays, the lower one first: height and depth of the front edge. */
const TRAYS = [
  { y: 0.33, z: BREAD_TRAYS.to - 0.03 },
  { y: 0.72, z: BREAD_TRAYS.to - 0.2 },
] as const;
const DEEP = 0.42;
const SLOPE = 0.34;
const HALF = BREAD_TRAYS.half - 0.05;

/** A place on tray `k`: `along` it, and `up` its slope from the front edge. */
const onTray = (k: number, along: number, up: number, lift = 0) => {
  const { y, z } = TRAYS[k];
  return new THREE.Vector3(
    along,
    y + up * Math.sin(SLOPE) + lift * Math.cos(SLOPE),
    z - up * Math.cos(SLOPE) + lift * Math.sin(SLOPE)
  );
};

export function breadRackGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const sloped = (size: [number, number, number], at: THREE.Vector3, colour: string) =>
    g.add(new THREE.BoxGeometry(...size).rotateX(SLOPE).translate(at.x, at.y, at.z), colour);
  const { from } = BREAD_TRAYS;
  for (const s of [-1, 1]) {
    const x = s * (HALF + 0.03);
    // A post under each front edge, and rails from the stall's own end to them.
    for (const k of [0, 1]) {
      const front = onTray(k, x, 0.03, -0.03);
      const back = onTray(k, x, DEEP, -0.03);
      g.beam([x, 0, front.z], [x, front.y, front.z], 0.045, WOOD[1]);
      g.beam([x, back.y, back.z], [x, back.y, from], 0.036, WOOD[1]);
      sloped([0.022, 0.1, DEEP + 0.03], onTray(k, x, DEEP / 2, 0.018), WOOD[k]);
    }
    g.beam([x, 0.14, from], [x, 0.14, TRAYS[0].z - 0.03], 0.036, WOOD[0]);
  }
  g.beam([-HALF, 0.14, TRAYS[0].z - 0.03], [HALF, 0.14, TRAYS[0].z - 0.03], 0.036, WOOD[2]);
  for (const k of [0, 1]) {
    for (let j = 0; j < 4; j++)
      sloped([2 * HALF + 0.04, 0.018, 0.098], onTray(k, 0, 0.055 + j * 0.105, -0.009), WOOD[j % 3]);
    sloped([2 * HALF + 0.08, 0.082, 0.02], onTray(k, 0, -0.006, 0.014), WOOD[2]);
    // The cloth lies in the tray and hangs over its front edge, with a stripe near each side.
    const strip = (x: number, wide: number, colour: string, lift: number) => {
      sloped([wide, 0.004, DEEP - 0.02], onTray(k, x, DEEP / 2, 0.004 + lift), colour);
      sloped([wide, 0.004, 0.036], onTray(k, x, -0.004, 0.058 + lift), colour);
      const over = onTray(k, x, -0.019 - lift, 0.02);
      g.add(
        new THREE.BoxGeometry(wide, 0.105, 0.004).translate(over.x, over.y - 0.022, over.z),
        colour
      );
    };
    strip(0, 2 * HALF - 0.1, LINEN, 0);
    for (const s of [-1, 1]) {
      strip(s * (HALF - 0.13), 0.022, STRIPE, 0.0025);
      strip(s * (HALF - 0.17), 0.009, STRIPE, 0.0025);
    }
  }
  return g.finish();
}

const lerp = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;

type Kind = 'bloomer' | 'cob' | 'stick';
/** Half the length, half the width and half the height of each, metres, and how round it is cut. */
const KINDS: Record<
  Kind,
  readonly [long: number, wide: number, tall: number, sides: number, rings: number]
> = {
  bloomer: [0.15, 0.076, 0.062, 16, 34],
  cob: [0.118, 0.118, 0.082, 26, 14],
  stick: [0.29, 0.033, 0.031, 10, 32],
};
const CRUST = {
  under: new THREE.Color('#8a5229'),
  flank: new THREE.Color('#b0713a'),
  crown: new THREE.Color('#c58b48'),
  crumb: new THREE.Color('#e3c48c'),
  flour: new THREE.Color('#ead9b8'),
};

/** One loaf, its length along z, lying on y 0. The cuts are opened in the crust itself, pale inside. */
function loaf(kind: Kind, seed: number): THREE.BufferGeometry {
  const [long, wide, tall, sides, rings] = KINDS[kind];
  const g = new THREE.SphereGeometry(1, sides, rings).rotateX(Math.PI / 2);
  const p = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  const colours = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  const cuts = kind === 'cob' ? 0 : kind === 'stick' ? 5 : 3;
  const [left, right] = MARKET_FOOD_TILES.crust;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    let [x, y] = [p.getX(i), p.getY(i)];
    // Fuller toward the ends than an egg, and flat where it was baked.
    const full =
      kind === 'cob' ? 1 : (1 - Math.abs(z) ** 3.2) ** 0.5 / Math.max(0.05, Math.sqrt(1 - z * z));
    x *= full;
    y *= full;
    const above = smooth(y, -0.2, 0.75);
    let cut = 0;
    let brim = 0;
    if (cuts) {
      // Slanting across the top.
      const t = (z + x * (kind === 'stick' ? 0.16 : 0.34) + 1) * 0.5 * cuts;
      const off = Math.abs((t % 1) - 0.5);
      brim = smooth(off, 0.17, 0.26) * (1 - smooth(off, 0.28, 0.42)) * smooth(y, 0.32, 0.6);
      cut =
        (1 - smooth(off, 0.1, 0.2)) * smooth(y, 0.32, 0.6) * (1 - smooth(Math.abs(z), 0.82, 0.95));
    } else {
      const off = Math.min(Math.abs(x), Math.abs(z));
      cut = (1 - smooth(off, 0.06, 0.17)) * smooth(y, 0.45, 0.7);
    }
    const lump = 1 + 0.022 * Math.sin(x * 5.3 + seed) * Math.cos(z * 4.1 + seed * 2);
    y = Math.max(-0.62, y) * (1 - 0.07 * cut);
    p.setXYZ(i, x * wide * lump, (y + 0.62) * tall * 1.24 * lump, z * long);
    const bake = 0.5 + 0.5 * Math.sin(seed * 3.7);
    c.copy(CRUST.under)
      .lerp(CRUST.flank, smooth(y, -0.62, 0.1))
      .lerp(CRUST.crown, above * lerp(0.55, 0.95, bake));
    const dust = smooth(Math.sin(x * 9 + seed * 5) * Math.cos(z * 11 - seed), -0.05, 0.8);
    c.lerp(CRUST.flour, above * dust * (kind === 'cob' ? 0.45 : 0.08));
    c.lerp(CRUST.under, brim * 0.28);
    c.lerp(CRUST.crumb, cut * 0.9);
    c.toArray(colours, i * 3);
    uv.setXY(
      i,
      (left + 0.5 + uv.getX(i) * (right - left - 1)) / 256,
      (4.5 + THREE.MathUtils.clamp(uv.getY(i), 0, 1) * 23) / 256
    );
  }
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  g.computeVertexNormals();
  return g;
}

export interface Bread {
  readonly geometry: THREE.BufferGeometry;
  /** Where each loaf ends in the index, in the order they are sold, last first. */
  readonly ends: readonly number[];
}

/** All of it in one piece. What is sold goes from the end, so a shorter draw is a part-sold rack. */
export function breadGeometry(): Bread {
  const placed: { g: THREE.BufferGeometry; sells: number }[] = [];
  const chance = (i: number) => {
    const v = Math.sin(i * 91.7 + 3.1) * 43758.5453;
    return v - Math.floor(v);
  };
  const lay = (kind: Kind, at: THREE.Vector3, turn: number, slope: number, under = false) => {
    const i = placed.length;
    const g = loaf(kind, i * 1.7)
      .rotateY(turn + (chance(i) - 0.5) * 0.16)
      .rotateX(slope)
      .translate(at.x, at.y, at.z);
    placed.push({ g, sells: chance(i + 40) + Number(under) });
  };
  // Bloomers on the upper tray, some lying on the others; whatever lies on top is sold first.
  for (let i = 0; i < 7; i++) lay('bloomer', onTray(1, -0.51 + i * 0.17, 0.2), 0, SLOPE, true);
  for (const at of [-0.425, -0.255, 0.255])
    lay('bloomer', onTray(1, at, 0.23, 0.098), 0.5 * Math.sign(at), SLOPE);
  // Round ones and long ones on the lower.
  for (let i = 0; i < 2; i++) lay('cob', onTray(0, -0.46 + i * 0.25, 0.14), i, SLOPE, true);
  lay('cob', onTray(0, -0.34, 0.27, 0.05), 2, SLOPE);
  for (let i = 0; i < 5; i++)
    lay('stick', onTray(0, 0.26, 0.055 + i * 0.076), Math.PI / 2, SLOPE, true);
  for (let i = 0; i < 3; i++)
    lay('stick', onTray(0, 0.24 + 0.03 * i, 0.1 + i * 0.08, 0.052), Math.PI / 2 + 0.1, SLOPE);
  placed.sort((a, b) => b.sells - a.sells);
  const ends: number[] = [];
  let end = 0;
  for (const { g } of placed) ends.push((end += g.index!.count));
  const geometry = mergeGeometries(placed.map(({ g }) => g))!;
  placed.forEach(({ g }) => g.dispose());
  geometry.computeBoundingSphere();
  return { geometry, ends };
}

/** How many of `count` loaves are left at an hour of the day; none outside the market's hours. */
export function loavesLeft(hour: number, count: number, opens: number, closes: number): number {
  if (hour < opens || hour >= closes) return 0;
  const sold = 0.55 * smooth(hour, opens + 2, closes);
  return Math.max(1, Math.round(count * (1 - sold)));
}
