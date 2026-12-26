import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

/**
 * THE THINGS TROUBLE LEAVES ON A MACHINE (B5), all made here, in metres.
 *
 * One cover and one opening serve every machine: the cover is a pressed steel
 * sheet on two hinges, held shut by two bolts, drawn from its hinge line so that it
 * swings open upright, and behind it is a dark mouth with a snapped belt hanging out.
 */
const PAINT = {
  cream: '#e9dfc4',
  pressed: '#cfc3a2',
  back: '#8d8a80',
  brace: '#77756d',
  dusted: '#c6b68e',
  steel: '#a9b1af',
  bright: '#d6dad6',
  void: '#0c1213',
  gloom: '#1b2524',
  brass: '#d69c43',
  rubber: '#1d1f20',
  cord: '#b9ae93',
  roll: '#7f8d8c',
} as const;

/** The mouth in the casing, and the cover that shut it with its lip all round. */
export const HATCH = { width: 0.56, height: 0.66, lip: 0.05 } as const;
const COVER_W = HATCH.width + 2 * HATCH.lip;
const COVER_H = HATCH.height + 2 * HATCH.lip;
const BOLT = 0.034;
export const COVER_SIZE = [COVER_W, COVER_H] as const;
/** The line of its hinges, up its left edge, at the height of its top corner; from its middle. */
export const HINGE = [-(COVER_W / 2 - 0.008), COVER_H / 2 - BOLT] as const;
/** How far under that its two hinges sit, m. */
const HINGE_DROP = [0.09, COVER_H - 2 * BOLT - 0.09] as const;

const disc = (
  g: PlotGeometry,
  at: readonly [number, number, number],
  radius: number,
  depth: number,
  colour: string,
  sides = 6
) =>
  g.add(
    new THREE.CylinderGeometry(radius, radius, depth, sides).rotateX(Math.PI / 2).translate(...at),
    colour
  );

/** The loose cover, its hinge line up the y axis at x 0, its painted face towards +z. */
export function createCoverGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const [bx, by] = HINGE;
  const x = -bx;
  const y = -by;
  g.rolled([COVER_W, COVER_H, 0.016], [x, y, 0.012], PAINT.cream, 0.006, 0.05);
  // Its back was never painted: dull sheet, two pressed braces, and the meal that lay against it.
  g.box([COVER_W - 0.03, COVER_H - 0.03, 0.005], [x, y, 0.001], PAINT.back);
  const [rx, ry] = [COVER_W / 2 - 0.05, COVER_H / 2 - 0.05];
  for (const s of [-1, 1])
    g.beam([x - s * rx, y - ry, -0.004], [x + s * rx, y + ry, -0.004], 0.03, PAINT.brace);
  g.box([COVER_W - 0.05, 0.06, 0.006], [x, y - COVER_H / 2 + 0.05, -0.001], PAINT.dusted);
  // A returned edge, so the sheet has a thickness when it swings side on.
  for (const s of [-1, 1]) {
    g.box([0.012, COVER_H - 0.02, 0.034], [x + s * (COVER_W / 2 - 0.007), y, 0], PAINT.pressed);
    g.box([COVER_W - 0.02, 0.012, 0.034], [x, y + s * (COVER_H / 2 - 0.007), 0], PAINT.pressed);
  }
  // Louvres pressed out of it, and the pull a fitter takes hold of.
  for (let i = 0; i < 6; i++)
    g.rolled([0.38, 0.034, 0.03], [x, y + 0.2 - i * 0.066, 0.026], PAINT.pressed, 0.012, 0.3);
  g.beam([x - 0.09, y - 0.25, 0.055], [x + 0.09, y - 0.25, 0.055], 0.02, PAINT.brass);
  for (const s of [-1, 1])
    g.box([0.018, 0.018, 0.05], [x + s * 0.082, y - 0.25, 0.034], PAINT.brass);
  // Two empty bolt holes along its free edge.
  for (const sy of [1, -1])
    disc(
      g,
      [x + COVER_W / 2 - BOLT, y + sy * (COVER_H / 2 - BOLT), 0.021],
      0.014,
      0.003,
      PAINT.void,
      8
    );
  // Its two hinges: a barrel on the line it turns about, and a strap across its face.
  for (const drop of HINGE_DROP) {
    g.add(new THREE.CylinderGeometry(0.015, 0.015, 0.11, 10).translate(0, -drop, 0), PAINT.steel);
    g.rolled([0.15, 0.05, 0.01], [0.083, -drop, 0.023], PAINT.steel, 0.004);
    for (const along of [0.06, 0.125]) disc(g, [along, -drop, 0.03], 0.01, 0.008, PAINT.bright);
  }
  return g.finish({ keepIndices: true });
}

/** A strip of belt laid along a curve, its flat side out. */
function strap(g: PlotGeometry, points: THREE.Vector3[], width: number) {
  const curve = new THREE.CatmullRomCurve3(points);
  const steps = 22;
  const outline = new THREE.Shape();
  outline.moveTo(-width / 2, -0.007);
  outline.lineTo(width / 2, -0.007);
  outline.lineTo(width / 2, 0.007);
  outline.lineTo(-width / 2, 0.007);
  const band = new THREE.ExtrudeGeometry(outline, { steps, extrudePath: curve });
  g.add(band, PAINT.rubber);
  // Torn ends show the cords inside.
  const end = curve.getPoint(1);
  for (let i = -2; i <= 2; i++)
    g.beam(
      [end.x + i * 0.013, end.y + 0.005, end.z],
      [end.x + i * 0.019, end.y - 0.055 - 0.02 * Math.abs(i % 2), end.z + 0.004 * i],
      0.006,
      PAINT.cord
    );
}

/** The mouth behind the cover: its middle at the origin, its face at z 0, looking out along +z. */
export function createHatchGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { width: w, height: h, lip } = HATCH;
  g.box([w, h, 0.008], [0, 0, 0.004], PAINT.void);
  for (const s of [-1, 1]) {
    g.rolled([lip, h + 2 * lip, 0.026], [s * (w / 2 + lip / 2), 0, 0.013], PAINT.steel, 0.006);
    g.rolled([w, lip, 0.026], [0, s * (h / 2 + lip / 2), 0.013], PAINT.steel, 0.006);
    // The inside of the mouth: two gloomy cheeks give the flat black some depth.
    g.box([0.02, h, 0.012], [s * (w / 2 - 0.01), 0, 0.012], PAINT.gloom);
  }
  // Two studs with nothing on them, and the hinges' other leaves, screwed to the frame.
  for (const sy of [1, -1])
    disc(g, [COVER_W / 2 - BOLT, sy * (COVER_H / 2 - BOLT), 0.036], 0.011, 0.022, PAINT.bright);
  for (const drop of HINGE_DROP)
    g.box([0.05, 0.09, 0.012], [HINGE[0] + 0.02, HINGE[1] - drop, 0.03], PAINT.roll);
  // A pulley end and two rolls, half seen, and the belt that ran on them.
  disc(g, [0.1, 0.13, 0.016], 0.13, 0.016, PAINT.roll, 20);
  disc(g, [0.1, 0.13, 0.026], 0.1, 0.008, PAINT.gloom, 20);
  disc(g, [0.1, 0.13, 0.034], 0.032, 0.022, PAINT.bright, 10);
  strap(
    g,
    [
      new THREE.Vector3(0.18, 0.2, 0.03),
      new THREE.Vector3(0.15, 0.06, 0.085),
      new THREE.Vector3(0.06, -0.12, 0.13),
      new THREE.Vector3(0.09, -0.32, 0.15),
      new THREE.Vector3(0.2, -0.47, 0.11),
      new THREE.Vector3(0.24, -0.66, 0.1),
    ],
    0.075
  );
  return g.finish({ keepIndices: true });
}

const lattice = (x: number, z: number) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function noise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const top = lattice(ix, iz) * (1 - u) + lattice(ix + 1, iz) * u;
  const low = lattice(ix, iz + 1) * (1 - u) + lattice(ix + 1, iz + 1) * u;
  return top * (1 - v) + low * v;
}

/** A slump down one side, about direction `at`: scooped out above, and what came down lies below. */
const slump = (a: number, at: number, wide: number, s: number) => {
  const off = Math.atan2(Math.sin(a - at), Math.cos(a - at)) / wide;
  return Math.exp(-off * off) * (0.02 * bell(s, 0.84, 0.14) - 0.036 * bell(s, 0.42, 0.22));
};
const bell = (x: number, middle: number, wide: number) => Math.exp(-(((x - middle) / wide) ** 2));

/**
 * How far over the floor a spill is set, m, in its own unit: the soft dark round every machine
 * (`MachineContactShadows`) is drawn 3 cm up and cut a hard dark rim across a heap set lower.
 */
export const SPILL_SEAT = 0.02;
/** Height of the unit spill over the floor at (x, z), 1 being its reach; below 0 there is none. */
export function spillHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const a = Math.atan2(z, x);
  const reach =
    0.72 +
    0.08 * Math.sin(a * 3 + 0.8) +
    0.06 * Math.sin(a * 5 - 1.1) +
    0.04 * Math.sin(a * 11) +
    0.025 * Math.sin(a * 17 + 2);
  const s = r / reach;
  // One slope from its point to its foot, as poured grain lies: no dome, and no step to a skirt.
  const cone = 0.31 * Math.max(0, 1 - Math.hypot(r, 0.045) / reach) ** 1.18;
  const slips =
    r < 0.03 ? 0 : slump(a, 0.7, 0.5, s) + slump(a, 2.9, 0.34, s) + slump(a, -1.5, 0.42, s);
  const clods = 0.021 * (noise(x * 11 + 5, z * 11 + 31) - 0.5);
  const grit = 0.012 * (noise(x * 31 + 50, z * 31 + 17) - 0.5);
  // Past its foot it goes under the floor: what lies farther out is single grains.
  const foot = Math.max(0, s - 0.9);
  return cone + slips + (clods + grit) * Math.min(1, 0.35 + r * 4) - 0.25 * foot - 0.004;
}

/**
 * A spill of loose stuff, reach 1: a heap that has slipped here and there, and what is
 * strewn round its foot. Where there is none it goes well under the floor and is cut by it.
 */
export function createSpillGeometry(): THREE.BufferGeometry {
  const rings = 32;
  const sectors = 76;
  const positions: number[] = [];
  const colours: number[] = [];
  const index: number[] = [];
  const push = (x: number, z: number, n: number) => {
    const y = spillHeight(x, z);
    positions.push(x, Math.max(y, -0.049), z);
    // Every corner a handful of its own: light and dark grains, not one skin.
    const grain = 0.24 * Math.min(1, 0.25 + 1.6 * Math.hypot(x, z)) * (lattice(n, 5) - 0.5);
    const shade = 0.9 + grain + 0.12 * (noise(x * 7 + 3, z * 7 + 11) - 0.5);
    colours.push(shade, shade * 0.99, shade * 0.97);
  };
  push(0, 0, 0);
  for (let i = 1; i <= rings; i++)
    for (let j = 0; j < sectors; j++) {
      const r = (i / rings) ** 0.85;
      const a = ((j + (i % 2) / 2) / sectors) * Math.PI * 2;
      push(r * Math.cos(a), r * Math.sin(a), i * sectors + j);
    }
  const at = (i: number, j: number) => (i === 0 ? 0 : 1 + (i - 1) * sectors + (j % sectors));
  for (let j = 0; j < sectors; j++) index.push(0, at(1, j + 1), at(1, j));
  for (let i = 1; i < rings; i++)
    for (let j = 0; j < sectors; j++) {
      const a = at(i, j);
      const b = at(i, j + 1);
      const c = at(i + 1, j);
      const d = at(i + 1, j + 1);
      const quad = i % 2 ? [a, d, c, a, b, d] : [a, b, c, b, d, c];
      // What lies wholly under the floor is left out.
      if (![a, b, c, d].some((k) => positions[k * 3 + 1] > -0.045)) continue;
      index.push(...quad);
    }
  const heap = positions.length / 3;
  // Grains that rolled clear of it, thick at its foot and thin farther off.
  for (let i = 0; i < 260; i++) {
    const a = i * 2.4 + 0.5 * lattice(i, 1);
    const r = 0.6 + 0.6 * lattice(i, 2) ** 2;
    const size = 0.003 + 0.008 * lattice(i, 3) ** 3;
    const from = positions.length / 3;
    const tone = 0.74 + 0.3 * lattice(i, 4);
    const [cx, cz] = [r * Math.cos(a), r * Math.sin(a)];
    const base = Math.max(-SPILL_SEAT, spillHeight(cx, cz));
    positions.push(cx, base + size, cz);
    colours.push(tone, tone, tone);
    for (let k = 0; k < 3; k++) {
      const turn = a * 5 + (k / 3) * Math.PI * 2;
      positions.push(
        cx + size * 1.7 * Math.cos(turn),
        base - 0.004,
        cz + size * 1.7 * Math.sin(turn)
      );
      colours.push(tone, tone, tone);
      index.push(from, from + 1 + ((k + 1) % 3), from + 1 + k);
    }
  }
  const g = loose(positions, colours, index);
  roughen(g, heap, 0.28);
  return g;
}

/** Tips every corner a little its own way, so the light breaks on it as it does on grain. */
function roughen(g: THREE.BufferGeometry, count: number, by: number): void {
  const normal = g.getAttribute('normal') as THREE.BufferAttribute;
  const n = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    n.fromBufferAttribute(normal, i);
    n.x += by * (lattice(i, 21) - 0.5) * 2;
    n.y += by * (lattice(i, 22) - 0.5);
    n.z += by * (lattice(i, 23) - 0.5) * 2;
    n.normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
}

function loose(positions: number[], colours: number[], index: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2)
  );
  g.computeVertexNormals();
  return g;
}

/**
 * The heart of what still runs out of the mouth: threads that slide over the lip, draw
 * together and part again on the way down, with daylight between them. Unit height: 0 at
 * the lip, -1 at the heap. The grains that fall round it are the plume's (`samplePour`).
 */
export function createTongueGeometry(): THREE.BufferGeometry {
  const rows = 26;
  const cols = 18;
  const positions: number[] = [];
  const colours: number[] = [];
  const index: number[] = [];
  const thread = (u: number, v: number) => noise(u * 8 + 30, v * 1.7 + 4);
  for (let i = 0; i <= rows; i++) {
    const v = i / rows;
    const half = 0.075 + 0.13 * (1 - v) ** 4 + 0.05 * v ** 5;
    for (let j = 0; j <= cols; j++) {
      const u = (j / cols) * 2 - 1;
      const x = half * (u + 0.35 * (thread(u, v) - 0.5)) + 0.012 * Math.sin(v * 7);
      const round = Math.sqrt(Math.max(0, 1 - u * u));
      const out = 0.015 + 0.1 * Math.sqrt(v) + 0.05 * v ** 5;
      const deep = noise(u * 9 + 7, v * 3 + 2) - 0.5;
      positions.push(x, -v, out * (0.5 + 0.5 * round) + 0.016 * deep);
      const shade = 0.74 + 0.12 * round + 0.34 * deep + 0.24 * (lattice(i, j) - 0.5);
      colours.push(shade, shade * 0.985, shade * 0.96);
    }
  }
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      const u = ((j + 0.5) / cols) * 2 - 1;
      const v = (i + 0.5) / rows;
      // It holds together over the lip and tears as it falls.
      const torn = 0.12 + 0.3 * u * u + 0.36 * THREE.MathUtils.smoothstep(v, 0, 0.45);
      if (thread(u, v) < torn) continue;
      const a = i * (cols + 1) + j;
      index.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2);
    }
  const g = loose(positions, colours, index);
  roughen(g, positions.length / 3, 0.3);
  return g;
}
