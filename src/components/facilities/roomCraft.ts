/**
 * Small shapes shared by the flour laboratory and the hall's rooms (B18, B19).
 * Each returns geometry with position, normal and uv, ready for
 * `PlotGeometry.add`, so a whole bench of things joins into one draw.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

export type V3 = readonly [number, number, number];

const UP = new THREE.Vector3(0, 1, 0);

/** A box with softened edges, from its centre. One segment is a chamfer, two a round. */
export function softBox(size: V3, at: V3, radius = 0.006, segments = 1): THREE.BufferGeometry {
  const r = Math.min(radius, Math.min(...size) * 0.46);
  return new RoundedBoxGeometry(size[0], size[1], size[2], segments, r).translate(...at);
}

/** A box with its edges rolled over, 44 triangles (`PlotGeometry.rolled`). It has no uv to speak of. */
export function rolled(size: V3, at: V3, radius = 0.006): THREE.BufferGeometry {
  const one = new PlotGeometry();
  one.rolled(size, at, '#ffffff', radius);
  return one.parts[0];
}

/** A box with only the sides that can be seen, in three's order: x+, x-, y+, y-, z+, z-. */
export function openBox(size: V3, at: V3, seen: readonly number[], tall = 1): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(...size, 1, tall, 1).translate(...at);
  const all = box.index!;
  const kept = seen.flatMap((side) => {
    const { start, count } = box.groups[side];
    return Array.from({ length: count }, (_, i) => all.getX(start + i));
  });
  box.setIndex(kept);
  box.clearGroups();
  return box;
}

/** An upright turned solid standing on `at`. */
export function turned(
  at: V3,
  bottom: number,
  top: number,
  height: number,
  segments = 16,
  open = false
): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(top, bottom, height, segments, 1, open).translate(
    at[0],
    at[1] + height / 2,
    at[2]
  );
}

/** A turned profile of [radius, height] pairs about a vertical axis at `at`. */
export function lathe(
  at: V3,
  profile: readonly (readonly [number, number])[],
  segments = 20
): THREE.BufferGeometry {
  return new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)),
    segments
  ).translate(...at);
}

/** A round bar between two points. */
export function bar(
  a: V3,
  b: V3,
  radius: number,
  segments = 8,
  open = false
): THREE.BufferGeometry {
  const from = new THREE.Vector3(...a);
  const along = new THREE.Vector3(...b).sub(from);
  const length = along.length();
  return new THREE.CylinderGeometry(radius, radius, length, segments, 1, open)
    .translate(0, length / 2, 0)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, along.normalize()))
    .translate(...a);
}

/** A round bar bent smoothly through the points. */
export function bentBar(
  points: readonly V3[],
  radius: number,
  steps = 16,
  segments = 8,
  closed = false
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(...p)),
    closed,
    'centripetal'
  );
  return new THREE.TubeGeometry(curve, steps, radius, segments, closed);
}

/** A ring lying flat. */
export function ring(at: V3, radius: number, tube: number, segments = 20): THREE.BufferGeometry {
  return new THREE.TorusGeometry(radius, tube, 6, segments).rotateX(Math.PI / 2).translate(...at);
}

/** A low heap of flour, flat underneath. */
export function heap(at: V3, radius: number, height: number, segments = 14): THREE.BufferGeometry {
  return lathe(
    at,
    [
      [radius, 0],
      [radius * 0.82, height * 0.22],
      [radius * 0.5, height * 0.68],
      [radius * 0.22, height * 0.94],
      [0, height],
    ],
    segments
  );
}

/** Place finished geometry: turn about Y at its own origin, then move. */
export function place(
  geometry: THREE.BufferGeometry,
  at: V3,
  yaw = 0,
  pitch = 0,
  roll = 0
): THREE.BufferGeometry {
  return geometry
    .applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')))
    .translate(...at);
}

/** Two hashes in, one steady value from 0 to 1 out: nothing here is ever random. */
export function steady(a: number, b = 0): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * An open enamel lampshade: a cone with thickness, a rolled lip, a gallery at
 * the neck that lets the heat out, and a clear drop bulb below the holder. The
 * shade is white inside. `at` is the lip's centre; the flex goes up from the neck.
 */
export const LAMP_SHADE = { lip: 0.215, neck: 0.052, height: 0.155 } as const;
export function lampShade(at: V3, scale = 1) {
  const { lip, neck, height } = LAMP_SHADE;
  const s = scale;
  const p = (list: readonly (readonly [number, number])[]) =>
    list.map(([r, y]) => [r * s, y * s] as const);
  return {
    /** Seen from above and beside. */
    outside: lathe(
      at,
      p([
        [lip, 0],
        [lip + 0.004, 0.004],
        [lip - 0.004, 0.014],
        [lip * 0.86, 0.05],
        [lip * 0.55, 0.108],
        [neck + 0.01, height - 0.012],
        [neck, height],
        [neck * 0.98, height + 0.032],
        [neck * 0.6, height + 0.05],
        [0.014, height + 0.062],
      ]),
      28
    ),
    /** The white inside, wound to face down into the room. */
    inside: lathe(
      at,
      p([
        [neck * 0.7, height - 0.016],
        [lip * 0.52, 0.098],
        [lip * 0.83, 0.044],
        [lip - 0.009, 0.009],
        [lip, 0],
      ]),
      28
    ),
    holder: turned([at[0], at[1] + 0.09 * s, at[2]], 0.021 * s, 0.024 * s, 0.05 * s, 12),
    bulb: lathe(
      at,
      p([
        [0, -0.022],
        [0.018, -0.0195],
        [0.032, -0.008],
        [0.0375, 0.012],
        [0.034, 0.034],
        [0.024, 0.056],
        [0.0175, 0.078],
        [0.0165, 0.094],
      ]),
      14
    ),
  };
}

/** Paint a finished geometry from each vertex's own place, after `PlotGeometry.add`. */
export function shadeBy(
  plot: PlotGeometry,
  geometry: THREE.BufferGeometry,
  colour: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => THREE.Color
) {
  plot.add(geometry, '#ffffff');
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const paint = geometry.getAttribute('color');
  for (let i = 0; i < position.count; i++) {
    const c = colour(
      position.getX(i),
      position.getY(i),
      position.getZ(i),
      normal.getX(i),
      normal.getY(i),
      normal.getZ(i)
    );
    paint.setXYZ(i, c.r, c.g, c.b);
  }
}

// ---------------------------------------------------------------------------
// Bread
// ---------------------------------------------------------------------------

const CRUST_DARK = new THREE.Color('#8f4a1c');
const CRUST = new THREE.Color('#bd7631');
const CRUST_SIDE = new THREE.Color('#d9a45c');
const CRUST_FLOUR = new THREE.Color('#ead3a6');
const CRUMB = new THREE.Color('#f3e6c8');
const CRUMB_HOLE = new THREE.Color('#d3b888');
const _crust = new THREE.Color();

/** Half of a tin loaf's section: straight tin sides, then the crown the tin could not hold. */
const LOAF_SECTION: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.036, 0],
  [0.046, 0.004],
  [0.049, 0.02],
  [0.051, 0.045],
  [0.0525, 0.066],
  [0.0605, 0.074],
  [0.0635, 0.086],
  [0.059, 0.1],
  [0.047, 0.1125],
  [0.028, 0.121],
  [0.01, 0.1235],
  [0, 0.1235],
];

function loafRing(t: number): V3[] {
  // Ends draw in, and the crown rounds right over toward them.
  const e = Math.abs(t);
  const draw = 1 - 0.05 * e ** 4 - 0.1 * e ** 14;
  const over = Math.max(0, (e - 0.62) / 0.4);
  const crown = Math.sqrt(Math.max(0, 1 - over * over)) * (1 - 0.06 * e * e);
  const ring: V3[] = [];
  const half = LOAF_SECTION.length;
  for (let i = 0; i < half * 2 - 2; i++) {
    const k = i < half ? i : 2 * half - 2 - i;
    const side = i < half ? 1 : -1;
    const [x, y] = LOAF_SECTION[k];
    const lump = 1 + 0.018 * Math.sin(t * 5.1 + k * 1.7 + side) * (y > 0.06 ? 1 : 0.2);
    const rise = Math.max(0, y - 0.066);
    const wide = rise ? Math.max(0.6, 0.45 + 0.55 * crown) : 1;
    ring.push([side * x * draw * lump * wide, (y - rise + rise * crown) * lump, 0]);
  }
  return ring;
}

/**
 * A tin loaf along z, its base centre at the origin, `from` to `to` in halves
 * of its 0.21 m length (-1 to 1). An end inside the loaf is a cut face that
 * shows the crumb.
 */
export function addLoaf(
  plot: PlotGeometry,
  at: V3,
  { yaw = 0, scale = 1, from = -1, to = 1, pitch = 0, roll = 0, bake = 1 } = {}
) {
  const half = 0.105;
  const count = Math.max(2, Math.round((to - from) * 12));
  const rings = Array.from({ length: count + 1 }, (_, i) => {
    const t = from + ((to - from) * i) / count;
    return loafRing(t).map(([x, y]) => [x, y, t * half] as V3);
  });
  const around = rings[0].length;
  const positions: number[] = [];
  const index: number[] = [];
  for (const r of rings) for (const p of r) positions.push(...p);
  for (let i = 0; i < count; i++)
    for (let j = 0; j < around; j++) {
      const a = i * around + j,
        b = i * around + ((j + 1) % around);
      index.push(a, b, a + around, b, b + around, a + around);
    }
  const body = new THREE.BufferGeometry().setIndex(index);
  body.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  body.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array((positions.length / 3) * 2), 2)
  );
  body.computeVertexNormals();
  shadeBy(plot, body, (x, y, z, _nx, ny) => {
    const top = THREE.MathUtils.smoothstep(y, 0.062, 0.112);
    _crust
      .copy(CRUST_SIDE)
      .lerp(CRUST, top)
      .lerp(CRUST_DARK, top * bake * (0.25 + 0.6 * Math.max(0, ny)));
    // The pale line where the crown broke away from the tin.
    _crust.lerp(CRUST_FLOUR, 0.65 * Math.exp(-(((y - 0.07) / 0.006) ** 2)));
    const mottle = 0.9 + 0.2 * steady(Math.round(x * 90), Math.round(z * 90));
    return _crust.multiplyScalar(mottle);
  });
  place(body, at, yaw, pitch, roll);
  if (scale !== 1) scaleAbout(body, at, scale);
  for (const [t, facing] of [
    [from, -1],
    [to, 1],
  ] as const) {
    const cut = Math.abs(t) < 0.999;
    const face = capGeometry(loafRing(t), t * half, facing, cut ? 9 : 1);
    shadeBy(plot, face, (x, y) => {
      if (!cut) return _crust.copy(CRUST_SIDE).lerp(CRUST, 0.45);
      const hole = steady(Math.round(x * 210), Math.round(y * 230));
      _crust.copy(CRUMB).lerp(CRUMB_HOLE, hole > 0.72 ? 0.5 : hole * 0.2);
      // The crust shows as a dark line round the slice.
      const inside = Math.min(1, edgeRoom(x, y) / 0.007);
      return _crust.lerp(CRUST, (1 - inside) * 0.95);
    });
    place(face, at, yaw, pitch, roll);
    if (scale !== 1) scaleAbout(face, at, scale);
  }
}

/** Roughly how far a point on the cut face is inside the crust. */
function edgeRoom(x: number, y: number): number {
  let room = 1;
  for (let k = 1; k < LOAF_SECTION.length; k++) {
    const [ax, ay] = LOAF_SECTION[k - 1],
      [bx, by] = LOAF_SECTION[k];
    const dx = bx - ax,
      dy = by - ay;
    const px = Math.abs(x) - ax,
      py = y - ay;
    const s = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
    room = Math.min(room, Math.hypot(px - dx * s, py - dy * s));
  }
  return room;
}

function scaleAbout(g: THREE.BufferGeometry, at: V3, s: number) {
  g.translate(-at[0], -at[1], -at[2])
    .scale(s, s, s)
    .translate(...at);
}

/** Close a section ring with `rows` rings of its own shape, drawn in to its middle. */
function capGeometry(outline: readonly V3[], z: number, facing: 1 | -1, rows: number) {
  const n = outline.length;
  const cy = 0.055;
  const positions: number[] = [];
  const index: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const s = 1 - r / rows;
    for (const [x, y] of outline) positions.push(x * s, cy + (y - cy) * s, z);
  }
  for (let r = 0; r < rows; r++)
    for (let j = 0; j < n; j++) {
      const a = r * n + j,
        b = r * n + ((j + 1) % n);
      if (facing > 0) index.push(a, b, a + n, b, b + n, a + n);
      else index.push(a, a + n, b, b, a + n, b + n);
    }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
  const normals = new Float32Array(positions.length);
  for (let i = 2; i < normals.length; i += 3) normals[i] = facing;
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return g;
}

// ---------------------------------------------------------------------------
// A miller's hand tools
// ---------------------------------------------------------------------------

type Put = (geometry: THREE.BufferGeometry, colour: string) => void;

/** A round hand sieve standing on the origin: a bent-ash hoop, two brass bands, a cloth. */
export function drawSieve(
  put: Put,
  radius: number,
  height: number,
  { segments = 28, hoop = '#c49458', cloth = '#8f8b7c', flat = false } = {}
) {
  const brass = '#c09a4e';
  put(
    lathe(
      [0, 0, 0],
      [
        [radius - 0.005, 0.004],
        [radius, 0],
        [radius, height],
        [radius - 0.005, height],
        [radius - 0.005, 0.004],
      ],
      segments
    ),
    hoop
  );
  // Round wire for one held close; a flat band for one that stands on a bench.
  const band = (y: number, tube: number) =>
    flat
      ? turned([0, y - tube, 0], radius + 0.003, radius + 0.003, tube * 2, segments, true)
      : ring([0, y, 0], radius + 0.0005, tube, segments);
  put(band(0.006, 0.004), brass);
  put(band(height - 0.004, 0.003), brass);
  put(turned([0, 0.009, 0], radius - 0.004, radius - 0.004, 0.0015, segments), cloth);
  // The lap, where the hoop's two ends are sewn.
  put(softBox([0.05, height * 0.7, 0.006], [0, height / 2, radius + 0.001], 0.002), '#7d5730');
}

/** A flour scoop, its bowl towards +z: a turned handle and half a tin tube cut on the slant. */
export function drawScoop(put: Put) {
  const steel = '#c3c9cc';
  put(
    lathe(
      [0, 0, 0],
      [
        [0, -0.052],
        [0.0105, -0.05],
        [0.0125, -0.03],
        [0.0095, 0],
        [0.0115, 0.026],
        [0.008, 0.044],
        [0, 0.046],
      ],
      12
    ).rotateX(Math.PI / 2),
    '#7d5730'
  );
  put(bar([0, 0, 0.04], [0, 0, 0.062], 0.0065, 8), steel);
  const bowl = new THREE.CylinderGeometry(0.03, 0.03, 0.1, 14, 4, true, Math.PI * 0.5, Math.PI);
  const p = bowl.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    // Longer along the bottom than at the lips.
    const low = Math.max(0, -p.getZ(i) / 0.03);
    if (p.getY(i) > 0) p.setY(i, p.getY(i) * (0.55 + 0.45 * low));
  }
  bowl.rotateX(Math.PI / 2).translate(0, 0.006, 0.11);
  bowl.computeVertexNormals();
  put(bowl, steel);
  put(new THREE.CircleGeometry(0.03, 12, Math.PI, Math.PI).translate(0, 0.006, 0.06), steel);
}
