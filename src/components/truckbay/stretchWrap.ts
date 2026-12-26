/**
 * STRETCH FILM ROUND THE LOADS IN THE DISPATCH BOX (art step endYard).
 *
 * It is made from the very sacks it holds: at the belly of each course, and at each joint, the
 * film runs round the outline of the sacks that lie there, a finger's breadth off them. So it
 * bridges the hollows, turns the corners the sacks have, comes down over the edge of the deck
 * and follows a load that is only half stacked. All loads are one mesh and one draw.
 *
 * Metres of the unit pallet inside a load (`MILL_PALLET_LAYOUT`); the finished mesh is in the
 * dispatch box's own frame, like `StagedHoods.tsx`.
 */
import * as THREE from 'three';
import {
  getMillSackGeometry,
  MILL_PALLET_LAYOUT,
  MILL_PALLET_SACK_SCALE,
  millCourseY,
} from '../../utils/millSack';
import { stagedPalletPosition, STAGING_LAYOUT } from './palletStagingLayout';
import { stagedPalletSettle } from './stagedSettle';

type Spot = readonly [x: number, z: number];

/** Which way the film faces at each column, degrees: four to a corner, and the flat side between. */
const FACES = [0, 90, 180, 270].flatMap((corner) => [6, 34, 56, 84].map((at) => corner + at));
const WAYS: readonly Spot[] = FACES.map((at) => {
  const a = THREE.MathUtils.degToRad(at);
  return [Math.sin(a), Math.cos(a)];
});
/** More turns of the web lie over a corner than between two. */
const CORNER_COVER = [1.15, 2, 2, 1.15] as const;
/** The film off what it lies on. */
const CLEAR = 0.007;
/** Half the deck, as drawn (`getFlourPalletGeometry`), and the height of its top. */
const DECK = { x: 0.45, z: 0.4, top: 0.062 } as const;
const HEM = 0.004;
/** Times round one load the crease picture runs; whole, so that it has no seam. */
const TILES = 4;
const TILE_HIGH = 0.62;

/** Heights over its middle, metres of a full-size sack: its side is full, it leans in, it is top. */
const BELLY = -0.02;
const HAUNCH = 0.06;
const SHOULDER = 0.075;

/** The corners of every sack in a course that lie over a height of its own. */
function cornersOver(height: number, course: number, sacks: number): readonly Spot[] {
  const spots: Spot[] = [];
  const skin = getMillSackGeometry('strong', true).getAttribute('position');
  for (let s = course * 2; s < Math.min(sacks, course * 2 + 2); s++) {
    const { position, rotationY, press } = MILL_PALLET_LAYOUT[s];
    const [sin, cos] = [Math.sin(rotationY), Math.cos(rotationY)];
    for (let i = 0; i < skin.count; i++) {
      if (skin.getY(i) < height) continue;
      const x = skin.getX(i) * MILL_PALLET_SACK_SCALE * press[0];
      const z = skin.getZ(i) * MILL_PALLET_SACK_SCALE * press[2];
      spots.push([position[0] + x * cos + z * sin, position[2] - x * sin + z * cos]);
    }
  }
  return spots;
}

/** Round the outside of some corners, as a taut band goes: one point for each column. */
const band = (spots: readonly Spot[], off: number): Spot[] =>
  WAYS.map(([nx, nz]) => {
    let most = -Infinity;
    let at: Spot = [0, 0];
    for (const spot of spots) {
      const reach = spot[0] * nx + spot[1] * nz;
      if (reach > most) [most, at] = [reach, spot];
    }
    return [at[0] + nx * off, at[1] + nz * off];
  });
const between = (a: readonly Spot[], b: readonly Spot[], t: number): Spot[] =>
  a.map(([x, z], i) => [x + (b[i][0] - x) * t, z + (b[i][1] - z) * t]);

interface Wrap {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly uv: Float32Array;
  readonly cover: Float32Array;
  readonly index: readonly number[];
}

const wraps = new Map<number, Wrap>();
/** The film round the first `sacks` of a pallet's twelve, in the unit pallet's frame. */
export function loadWrap(sacks: number): Wrap {
  const known = wraps.get(sacks);
  if (known) return known;
  const courses = Math.ceil(sacks / 2);
  const sides = Array.from({ length: courses }, (_, k) => cornersOver(BELLY, k, sacks));
  const bellies = sides.map((side) => band(side, CLEAR));
  const deck = band(
    [-1, 1].flatMap((x) => [-1, 1].map((z) => [x * DECK.x, z * DECK.z] as const)),
    0.005
  );
  const rings: { y: number; line: readonly Spot[]; cover: number }[] = [
    { y: HEM, line: deck, cover: 1.5 },
    { y: DECK.top, line: deck, cover: 1.75 },
  ];
  sides.forEach((side, course) => {
    const y = millCourseY(course);
    // The first turns go on at the foot, two and three deep. On the last course the film
    // stays out to where the sacks begin to lean in.
    rings.push({
      y: course + 1 < courses ? y : y + 0.04,
      line: bellies[course],
      cover: course ? 1 : 1.45,
    });
    if (course + 1 < courses && sacks < course * 2 + 4)
      // One sack alone on two: out to their edge, and from there up to it.
      rings.push({
        y: y + 0.1,
        line: band(cornersOver(HAUNCH, course, sacks), CLEAR),
        cover: 1.25,
      });
    else if (course + 1 < courses)
      rings.push({
        y: y + 0.09,
        // A side is full almost to the joint, so the film stays out by the wider course and
        // is drawn in only a little.
        line: between(
          band([...side, ...sides[course + 1]], CLEAR),
          between(bellies[course], bellies[course + 1], 0.5),
          0.35
        ),
        cover: course ? 1.12 : 1.3,
      });
  });
  const top = millCourseY(courses - 1);
  const shoulder = band(cornersOver(SHOULDER, courses - 1, sacks), CLEAR * 0.7);
  rings.push({ y: top + 0.078, line: shoulder, cover: 1.25 });
  // Folded in over the edge of the top sacks, further at some places than at others.
  rings.push({
    y: top + 0.1,
    line: shoulder.map(([x, z], i) => {
      const inward = 0.8 - 0.07 * Math.sin(i * 2.3) - 0.05 * Math.sin(i * 4.1 + 1);
      const [mx, mz] = middle(shoulder);
      return [mx + (x - mx) * inward, mz + (z - mz) * inward] as const;
    }),
    cover: 1.5,
  });

  const around = WAYS.length;
  const position: number[] = [];
  const uv: number[] = [];
  const cover: number[] = [];
  const index: number[] = [];
  let climbed = 0;
  rings.forEach(({ y, line, cover: thick }, r) => {
    const lengths = line.map(([x, z], i) => {
      const [nx, nz] = line[(i + 1) % around];
      return Math.hypot(nx - x, nz - z);
    });
    const whole = lengths.reduce((sum, l) => sum + l, 0);
    if (r) climbed += Math.max(Math.abs(y - rings[r - 1].y), r === rings.length - 1 ? 0.08 : 0);
    let along = 0;
    for (let i = 0; i <= around; i++) {
      const k = i % around;
      position.push(line[k][0], r === 0 ? y + 0.008 * Math.sin(k * 1.9) : y, line[k][1]);
      uv.push((along / whole) * TILES, climbed / TILE_HIGH);
      cover.push(1, 1, 1, thick * CORNER_COVER[k % 4]);
      along += lengths[k];
    }
    if (!r) return;
    const row = around + 1;
    for (let i = 0; i < around; i++) {
      const [low, high] = [(r - 1) * row + i, r * row + i];
      // Seen from outside the columns run to the right.
      index.push(low, low + 1, high, high, low + 1, high + 1);
    }
  });
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.computeVertexNormals();
  const normal = g.getAttribute('normal').array as Float32Array;
  // The first and the last column are one.
  for (let r = 0; r < rings.length; r++) {
    const a = r * (around + 1) * 3;
    const b = a + around * 3;
    const n = [0, 1, 2].map((k) => normal[a + k] + normal[b + k]);
    const long = Math.hypot(...n) || 1;
    n.forEach((v, k) => (normal[a + k] = normal[b + k] = v / long));
  }
  g.dispose();
  const wrap: Wrap = {
    position: new Float32Array(position),
    normal,
    uv: new Float32Array(uv),
    cover: new Float32Array(cover),
    index,
  };
  wraps.set(sacks, wrap);
  return wrap;
}
const middle = (line: readonly Spot[]): Spot => [
  line.reduce((sum, [x]) => sum + x, 0) / line.length,
  line.reduce((sum, [, z]) => sum + z, 0) / line.length,
];

/** The film of every load of more than one course that `count` sacks make, in the dispatch box's frame. */
export function stagedWraps(count: number): THREE.BufferGeometry {
  const { bagsPerPallet, scale } = STAGING_LAYOUT;
  // Nobody wraps the first two sacks of a load.
  const loads = Array.from({ length: Math.ceil((count - 2) / bagsPerPallet) }, (_, i) =>
    loadWrap(Math.min(bagsPerPallet, count - i * bagsPerPallet))
  );
  const corners = loads.reduce((sum, { position }) => sum + position.length / 3, 0);
  const position = new Float32Array(corners * 3);
  const normal = new Float32Array(corners * 3);
  const uv = new Float32Array(corners * 2);
  const cover = new Float32Array(corners * 4);
  const index: number[] = [];
  let at = 0;
  loads.forEach((load, i) => {
    const [px, py, pz] = stagedPalletPosition(i);
    const { turn, dx, dz } = stagedPalletSettle(i);
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const count = load.position.length / 3;
    for (let k = 0; k < count; k++) {
      const [x, y, z] = [0, 1, 2].map((c) => load.position[k * 3 + c] * scale);
      const [nx, ny, nz] = [0, 1, 2].map((c) => load.normal[k * 3 + c]);
      position.set(
        [px + dx + x * cos + z * sin, py + y, pz + dz - x * sin + z * cos],
        (at + k) * 3
      );
      normal.set([nx * cos + nz * sin, ny, -nx * sin + nz * cos], (at + k) * 3);
      // No two loads show the same creases.
      uv.set([load.uv[k * 2] + i * 0.37, load.uv[k * 2 + 1] + i * 0.61], (at + k) * 2);
    }
    cover.set(load.cover, at * 4);
    for (const corner of load.index) index.push(at + corner);
    at += count;
  });
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(cover, 4));
  g.name = 'staged-wraps';
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

const chance = (a: number, b: number) => {
  const n = Math.sin(a * 91.7 + b * 217.3) * 43758.5453;
  return n - Math.floor(n);
};
const PIXELS = 512;
/** Cover where the film lies flat, what a second turn adds to it, and what a crease does. */
const FLAT = 0.12;
const LAPPED = 0.09;
const CREASE = 0.62;

/**
 * One tile of the film, about a metre wide: fans of fine tension lines that run off the
 * corners, the edges of the turns lying one over the other, and the slack between them.
 */
function wrapMaps() {
  const n = PIXELS;
  const fold = new Float32Array(n * n);
  const stamp = (x: number, y: number, v: number) => {
    const i = (((y % n) + n) % n) * n + (((x % n) + n) % n);
    if (fold[i] < v) fold[i] = v;
  };
  const line = (
    x0: number,
    y0: number,
    angle: number,
    long: number,
    lift: number,
    wide: number
  ) => {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const bend = (chance(x0, y0) - 0.5) * 0.0009;
    for (let t = 0; t < long; t += 0.6) {
      const x = Math.round(x0 + t * cos);
      const y = y0 + t * sin + bend * t * t;
      const end = Math.sin((Math.PI * t) / long) ** 0.7;
      const from = Math.floor(y);
      for (let k = -2; k <= 3; k++)
        stamp(x, from + k, lift * end * Math.exp(-(((from + k - y) / wide) ** 2)));
    }
  };
  for (let fan = 0; fan < 17; fan++) {
    const x = chance(fan, 1) * n;
    const y = ((fan + chance(fan, 2)) / 17) * n;
    const way = fan % 2 ? -1 : 1;
    const lines = 4 + Math.floor(chance(fan, 3) * 5);
    for (let s = 0; s < lines; s++)
      line(
        x + (chance(fan, s + 20) - 0.5) * 50,
        y + s * (5 + 6 * chance(fan, 4)),
        way * (0.03 + s * 0.045 * (0.5 + chance(fan, 5))),
        (0.18 + 0.5 * chance(s, fan + 40)) * n,
        0.35 + 0.65 * chance(fan, s + 60),
        0.9 + 1.3 * chance(fan, s + 80)
      );
  }
  // A few short ones across, where the film was pulled askew.
  for (let s = 0; s < 14; s++)
    line(
      chance(s, 90) * n,
      chance(s, 91) * n,
      (s % 2 ? -1 : 1) * (0.5 + 0.5 * chance(s, 92)),
      (0.05 + 0.1 * chance(s, 93)) * n,
      0.5 + 0.5 * chance(s, 94),
      1.1
    );
  /** The edges of the web, each turn a hand's breadth over the last. */
  const edges = [70, 235, 402];
  const edgeAt = (e: number, x: number) => {
    const a = (x / n) * Math.PI * 2;
    return edges[e] + 5 * Math.sin(a + e * 2) + 2 * Math.sin(3 * a + e);
  };
  for (let e = 0; e < edges.length; e++)
    for (let x = 0; x < n; x++) {
      const y = edgeAt(e, x);
      const from = Math.floor(y);
      for (let k = -1; k <= 2; k++) stamp(x, from + k, 0.62 * Math.exp(-((from + k - y) ** 2)));
    }
  const slack = (x: number, y: number) => {
    const [u, v] = [(x / n) * Math.PI * 2, (y / n) * Math.PI * 2];
    return 1.3 * Math.sin(2 * u + 1.4 * Math.sin(v)) + 2.1 * Math.sin(4 * v + Math.sin(u) + 0.7);
  };
  const high = (x: number, y: number) => {
    const i = ((y + n) % n) * n + ((x + n) % n);
    return fold[i] * 1.5 + slack(x, y);
  };
  const cover = new Uint8Array(n * n * 4);
  const bump = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const nx = high(x - 1, y) - high(x + 1, y);
      const ny = high(x, y - 1) - high(x, y + 1);
      const long = Math.hypot(nx, ny, 1);
      bump.set(
        [127.5 + (127.5 * nx) / long, 127.5 + (127.5 * ny) / long, 127.5 + 127.5 / long, 255],
        i * 4
      );
      // Above its edge the last turn lies over the one before, for a third of the way.
      let lapped = 0;
      for (let e = 0; e < edges.length; e++) {
        const over = (((y - edgeAt(e, x)) % n) + n) % n;
        if (over < 62) lapped = 1;
      }
      const all = FLAT + LAPPED * lapped + CREASE * fold[i] ** 1.25;
      cover.set([255, 255, 255, 255 * Math.min(1, all)], i * 4);
    }
  const texture = (data: Uint8Array, name: string) => {
    const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    t.name = name;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  const map = texture(cover, 'stretch-wrap-cover');
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, normalMap: texture(bump, 'stretch-wrap-creases') };
}

let material: THREE.MeshStandardMaterial | null = null;
/** Thin film: the print is read through it, the light sits on creases, laps and corners. */
export function stretchWrapMaterial(): THREE.MeshStandardMaterial {
  if (material) return material;
  material = new THREE.MeshStandardMaterial({
    name: 'stretch-wrap',
    color: '#eef4f5',
    // How thick it lies, by the corner of the mesh.
    vertexColors: true,
    // Any smoother, and the noon sun breaks into sparks on the creases.
    roughness: 0.24,
    metalness: 0,
    envMapIntensity: 1.6,
    ...wrapMaps(),
    normalScale: new THREE.Vector2(0.9, 0.9),
    transparent: true,
    depthWrite: false,
  });
  // Many turns with a crease in them come to more than one, which no picture may blend by.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n\tdiffuseColor.a = min( diffuseColor.a, 0.85 );'
    );
  };
  material.customProgramCacheKey = () => 'stretch-wrap-v1';
  return material;
}
