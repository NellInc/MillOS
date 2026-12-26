/**
 * The two flights up to the canal's timber bridge (endWater): the quay's own stone in place
 * of a brick-coloured box under each cream slab. Every riser and cheek is laid in blocks with
 * dark joints, each tread is worn hollow where people walk and rounded at its front edge,
 * and the rail is an iron tube on slim posts with bolted feet.
 *
 * It goes into the walks' own mesh with a colour at each corner, so it costs no draw. The
 * steps keep the heights and edges of `CANAL_BRIDGE_STEPS`, which people walk on.
 */
import * as THREE from 'three';
import { CANAL_BRIDGE_STEPS, CANAL_FOOTBRIDGE_ACCESS } from '../../constants/publicRealmLayout';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

const JOINT = '#5f5849';
const STONES = ['#a99a7d', '#9b8d72', '#b3a488', '#a08f70', '#918570', '#ad9f86'] as const;
const TREADS = ['#b9ae97', '#afa48c', '#c0b59e'] as const;
const IRON = '#2c3b39';
const BARE = '#5d6660';
const MOSS = new THREE.Color('#56603a');

const FOOT = -0.02;
const GAP = 0.011;
const PROUD = 0.02;
const TREAD = 0.066;
const chance = (n: number) => {
  const v = Math.sin(n * 91.7 + 4.1) * 43758.5453;
  return v - Math.floor(v);
};

/** Damp stands in a low corner: darker and greener toward `at` metres above the ground. */
function damp(geometry: THREE.BufferGeometry, strength: number, from: number, over: number) {
  const p = geometry.getAttribute('position');
  const c = geometry.getAttribute('color');
  const shade = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const wet = strength * Math.max(0, 1 - Math.max(0, p.getY(i) - from) / over);
    shade
      .setRGB(c.getX(i), c.getY(i), c.getZ(i))
      .lerp(MOSS, wet)
      .multiplyScalar(1 - 0.3 * wet);
    c.setXYZ(i, shade.r, shade.g, shade.b);
  }
}

/** No block is one colour: rain and hands leave each corner its own tone. */
function weathered(geometry: THREE.BufferGeometry, seed: number) {
  const c = geometry.getAttribute('color');
  for (let i = 0; i < c.count; i++) {
    const tone = 0.68 + 0.4 * chance(seed + i * 2.7);
    const cold = 0.95 + 0.09 * chance(seed + i * 5.1);
    c.setXYZ(i, c.getX(i) * tone, c.getY(i) * tone, c.getZ(i) * tone * cold);
  }
}

/** Blocks along a face of `length`, none under a hand's length, broken differently each course. */
function courses(length: number, seed: number, usual = 0.52): number[] {
  const cuts = [0];
  let at = usual * (0.45 + 0.55 * chance(seed));
  for (let n = 1; at < length - 0.17; n++) {
    cuts.push(at);
    at += usual * (0.75 + 0.5 * chance(seed + n * 3.7));
  }
  cuts.push(length);
  return cuts;
}

/** A tread `deep` metres from its nose (x = 0) to its back, along local z, its top at 0. */
function wornTread(deep: number, long: number, seed: number): THREE.BufferGeometry {
  const nose = 0.026;
  // From the underside round the nose to the back of the top: along, up, and the way it faces.
  const line = [
    [0, -TREAD, -1, 0],
    [0, -nose, -1, 0],
    [nose * 0.29, -nose * 0.29, -0.71, 0.71],
    [nose, 0, 0, 1],
    [deep * 0.4, 0, 0, 1],
    [deep, 0, 0, 1],
  ] as const;
  const wide = 6;
  const p: number[] = [];
  const n: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= wide; j++) {
    const z = (j / wide - 0.5) * long;
    // Two people abreast wear one hollow each side of the middle, deepest at the nose.
    const worn =
      0.015 * Math.exp(-(((Math.abs(z) - 0.3) / 0.42) ** 2)) * (0.8 + 0.4 * chance(seed));
    line.forEach(([x, y, nx, ny], i) => {
      const hollow = i === 0 ? 0 : worn * (i < 5 ? 1 - 0.45 * (x / deep) : 0.25);
      p.push(x + (i > 0 && i < 4 ? hollow * 0.7 : 0), y - hollow, z);
      n.push(nx, ny, 0);
      if (j < wide && i < line.length - 1) {
        const a = j * line.length + i;
        const b = a + line.length;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    });
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((p.length / 3) * 2), 2));
  return g;
}

/**
 * The face of one laid block, `wide` by `high`, standing at the origin and looking along +z,
 * with a worn upper and lower edge if it is `worked`. Its back is in the wall and is not drawn.
 */
function blockFace(wide: number, high: number, worked: boolean): THREE.BufferGeometry {
  const worn = worked ? 0.012 : 0;
  const ring = (inset: number, z: number) =>
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([u, v]) => [(u * wide) / 2, v * (high / 2 - inset), z]);
  const [front, rim] = [ring(worn, 0), ring(0, -worn * 1.4)];
  const p: number[] = front.flat();
  const n: number[] = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];
  const index = [0, 1, 2, 0, 2, 3];
  for (const [k, u, v] of worked
    ? [
        [0, 0, -1],
        [2, 0, 1],
      ]
    : []) {
    const next = (k + 1) % 4;
    const at = p.length / 3;
    p.push(...rim[k], ...rim[next], ...front[next], ...front[k]);
    for (let i = 0; i < 4; i++) n.push(u * 0.71, v * 0.71, 0.71);
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((p.length / 3) * 2), 2));
  return g;
}

function rod(a: THREE.Vector3, b: THREE.Vector3, radius: number, sides = 8) {
  const way = b.clone().sub(a);
  return new THREE.CylinderGeometry(radius, radius, way.length(), sides, 1, true)
    .applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize())
    )
    .translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

export function buildCanalBridgeSteps(solid: PlotGeometry): void {
  const bridge = CANAL_FOOTBRIDGE_ACCESS;
  const rise = (bridge.deckY - FOOT) / bridge.steps;
  const half = bridge.halfWidth;
  for (const side of [-1, 1] as const) {
    const edge = side < 0 ? bridge.minX : bridge.maxX;
    /** World x at `out` metres from the bridge's end. */
    const x = (out: number) => edge + side * out;
    const run = (step: number) => (bridge.steps - step) * bridge.going;
    for (let i = 0; i < bridge.steps; i++) {
      const top = FOOT + (i + 1) * rise;
      const low = top - rise;
      const face = run(i);
      const seed = i * 7 + (side > 0 ? 50 : 0);
      // The dark bed that shows in the joints, a finger's breadth behind the faces.
      solid.box(
        [face - PROUD, rise - 0.012, half * 2 - 2 * PROUD],
        [x((face - PROUD) / 2), low + (rise - 0.012) / 2 - 0.006, bridge.z],
        JOINT
      );
      // The riser, under its tread.
      const high = rise - TREAD + 0.004;
      const cuts = courses(half * 2, seed, 0.6);
      for (let k = 0; k < cuts.length - 1; k++) {
        const wide = cuts[k + 1] - cuts[k] - GAP;
        solid.add(
          blockFace(wide, high - 0.008, true)
            .rotateY((side * Math.PI) / 2)
            .translate(
              x(face - 0.006 * chance(seed + k)),
              low + high / 2,
              bridge.z - half + (cuts[k] + cuts[k + 1]) / 2
            ),
          STONES[Math.floor(chance(seed + k * 1.9) * 5.99)]
        );
        weathered(solid.parts[solid.parts.length - 1], seed + k * 3.3);
        // Water lies at the back of the tread below.
        damp(solid.parts[solid.parts.length - 1], 0.5, low, i ? 0.09 : 0.16);
      }
      // The cheeks: this course runs from the riser's end back to the bridge.
      for (const wall of [-1, 1] as const) {
        const ends = courses(face - 0.004, seed + 13 * wall, 0.6);
        for (let k = 0; k < ends.length - 1; k++) {
          const long = ends[k + 1] - ends[k] - GAP;
          solid.add(
            blockFace(long, rise - 0.011, false)
              .rotateY(wall > 0 ? 0 : Math.PI)
              .translate(
                x(face - 0.004 - (ends[k] + ends[k + 1]) / 2),
                low + rise / 2 - 0.004,
                bridge.z + wall * (half - 0.005 * chance(seed + k * 5.3))
              ),
            STONES[Math.floor(chance(seed + wall * 31 + k * 2.3) * 5.99)]
          );
          weathered(solid.parts[solid.parts.length - 1], seed + wall * 17 + k * 4.1);
          if (i < 2) damp(solid.parts[solid.parts.length - 1], 0.62, FOOT, 0.3);
        }
      }
      // The tread, with a nose a finger proud of its riser. The top one meets the deck.
      const back = i === bridge.steps - 1 ? face : bridge.going + 0.03;
      const tread = wornTread(back + 0.018, half * 2 + 0.016, seed);
      if (side < 0) tread.translate(x(face + 0.018), top, bridge.z);
      else tread.rotateY(Math.PI).translate(x(face + 0.018), top, bridge.z);
      solid.add(tread, TREADS[(i + (side > 0 ? 1 : 0)) % 3]);
      const paint = tread.getAttribute('color');
      const at = tread.getAttribute('position');
      const c = new THREE.Color();
      for (let v = 0; v < paint.count; v++) {
        // Boots keep the middle pale; the ends and the back corner stay damp.
        const out = Math.abs(at.getZ(v) - bridge.z) / half;
        const rear = v % 6 === 5 ? 0.42 : 0;
        const wet = Math.min(0.55, 0.45 * Math.max(0, (out - 0.72) / 0.28) + rear);
        const stain =
          0.86 + 0.26 * chance(seed + Math.floor(v / 6) * 1.7 + (v % 6 > 3 ? v % 6 : 3));
        c.setRGB(paint.getX(v), paint.getY(v), paint.getZ(v))
          .lerp(MOSS, wet)
          .multiplyScalar((v % 6 < 2 ? 0.86 : 1.06 - 0.22 * out) * stain);
        paint.setXYZ(v, c.r, c.g, c.b);
      }
      // Its two ends, seen from beside the flight.
      for (const wall of [-1, 1] as const)
        solid.box(
          [back + 0.014, TREAD - 0.004, 0.02],
          [
            x(face + 0.012 - (back + 0.01) / 2),
            top - TREAD / 2 - 0.004,
            bridge.z + wall * (half + 0.004),
          ],
          TREADS[2]
        );
    }
    // Rails: an iron tube each side, a thinner one at knee height, on three posts.
    const outer = run(0);
    for (const wall of [-1, 1] as const) {
      const z = bridge.z + wall * 1.39;
      const rail = (out: number, up: number) =>
        new THREE.Vector3(
          x(out),
          0.97 + ((bridge.deckY + 0.9 - 0.97) * (outer - out)) / outer + up,
          z
        );
      const bar = rod(rail(outer + 0.02, 0), rail(0, 0), 0.027);
      solid.add(bar, IRON);
      // Hands have rubbed its top to bare metal.
      const c = bar.getAttribute('color');
      const n = bar.getAttribute('normal');
      const [paint, bare] = [new THREE.Color(IRON), new THREE.Color(BARE)];
      const mixed = new THREE.Color();
      for (let v = 0; v < c.count; v++) {
        mixed.copy(paint).lerp(bare, 0.7 * Math.max(0, n.getY(v)));
        c.setXYZ(v, mixed.r, mixed.g, mixed.b);
      }
      solid.add(rod(rail(outer, -0.46), rail(0, -0.46), 0.014, 5), IRON);
      // The low end turns down into its post in a quarter round.
      const turn = new THREE.TorusGeometry(0.07, 0.027, 6, 3, Math.PI / 2);
      if (side < 0) turn.rotateY(Math.PI);
      const low = rail(outer + 0.02, -0.07);
      solid.add(turn.translate(low.x, low.y, low.z), IRON);
      for (const t of [0, 0.5, 1]) {
        const out = outer * (1 - t);
        const head = rail(out, 0);
        const base =
          CANAL_BRIDGE_STEPS.find((s) => head.x >= s.minX - 1e-6 && head.x <= s.maxX + 1e-6)?.top ??
          bridge.deckY;
        solid.box([0.042, head.y - base, 0.042], [head.x, (head.y + base) / 2, z], IRON);
        solid.box([0.12, 0.014, 0.12], [head.x, base + 0.017, z], IRON);
      }
    }
  }
}
