import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FORKLIFT_CAB_FLOOR } from '../../constants/forkliftCab';
import { blend, capsule, mirrored, softSolid, type Field } from './softSolid';

/**
 * What the player sees of themselves in a forklift's seat (art entry D2):
 * leather work gloves closed on whatever they hold, sleeves, a hi-vis vest,
 * trousers and boots. Nobody in particular: no skin shows. Built the first
 * time somebody sits down, and kept.
 */
const COLOURS = {
  leather: '#a9713a',
  patch: '#7d4c25',
  cuff: '#c9b48c',
  hem: '#8f7a52',
  sleeve: '#24344b',
  band: '#c4c9cb',
  vest: '#c5cf2e',
  trousers: '#1f2c40',
  boot: '#1d1a18',
  zip: '#2b2f31',
} as const;
const paint = (hex: string) => new THREE.Color(hex);

/**
 * A left hand closed on a bar along x, thumb at +x, its back up (+y) and its
 * wrist behind (+z). The wrist stands to the thumb's side of square, as it
 * does on a wheel held at eight o'clock. `GLOVE_CUFF` is the cuff's open end.
 */
export const GLOVE_CUFF = [0.058, 0.05, 0.146] as const;
const FINGERS = [
  { x: 0.0335, r: 0.0106, spread: 0.02 },
  { x: 0.0115, r: 0.0112, spread: 0.006 },
  { x: -0.0105, r: 0.0108, spread: -0.006 },
  { x: -0.0315, r: 0.0095, spread: -0.018 },
] as const;

function gloveField(): Field {
  /** Round the bar: 0 is over the top, a quarter turn is its far side. */
  const round = (x: number, angle: number, radius: number) =>
    [x, radius * Math.cos(angle), -radius * Math.sin(angle)] as const;
  const fingers = FINGERS.map(({ x, r, spread }) => {
    const joints = [
      round(x + spread * 0.55, -0.34, 0.043),
      round(x, 1.12, 0.0365 + r * 0.1),
      round(x - spread * 0.2, 2.3, 0.0275),
      round(x - spread * 0.35, 3.35, 0.0262),
    ];
    const swell = r * 1.06;
    return blend(
      0.005,
      capsule(joints[0], joints[1], swell, r * 0.98),
      capsule(joints[1], joints[2], r, r * 0.93),
      capsule(joints[2], joints[3], r * 0.95, r * 0.88)
    );
  });
  const wrist = [0.043, 0.041, 0.1] as const;
  // The back of the hand: four bones running from the knuckles in to the wrist.
  const back = FINGERS.map(({ x, spread }) =>
    capsule(
      round(x + spread * 0.55, -0.34, 0.0415),
      [wrist[0] + x * 0.62, wrist[1] - 0.001, wrist[2] - 0.012],
      0.0122,
      0.0142
    )
  );
  const palm = [
    capsule([0.004, 0.027, 0.036], [0.034, 0.03, 0.082], 0.016, 0.019),
    capsule([-0.022, 0.028, 0.034], [0.018, 0.031, 0.086], 0.013, 0.016),
  ];
  const thumb = blend(
    0.008,
    capsule([0.049, 0.031, 0.077], [0.064, 0.019, 0.042], 0.0165, 0.0145),
    capsule([0.064, 0.019, 0.042], [0.061, -0.005, 0.0262], 0.0138, 0.0124),
    capsule([0.061, -0.005, 0.0262], [0.05, -0.0245, 0.0135], 0.0122, 0.0106)
  );
  const fist = blend(0.0045, ...fingers);
  // It goes on into the cuff, so there is no gap to see down.
  const root = capsule([0.04, 0.039, 0.088], [0.05, 0.0455, 0.116], 0.0235, 0.026);
  return blend(0.011, blend(0.012, ...back, ...palm, root), fist, thumb);
}

/** The gauntlet's cuff: a turned tube with a bound edge at either end, its mouth open for the sleeve. */
function buildCuff(): THREE.BufferGeometry {
  // Radius, then how far along from the wrist, in millimetres.
  const outline = [
    [27, -2],
    [30.5, -1.2],
    [32, 1],
    [31.6, 3.4],
    [31.2, 4.2],
    [33.2, 14],
    [35.6, 27],
    [37.3, 37.5],
    [38.6, 38.6],
    [39, 40.6],
    [38.3, 42.6],
    [36.6, 43],
    [35.4, 41],
    [33, 22],
  ].map(([r, y]) => new THREE.Vector2(r / 1000, y / 1000));
  const cuff = new THREE.LatheGeometry(outline, 30);
  const from = new THREE.Vector3(0.0465, 0.0432, 0.104);
  const along = new THREE.Vector3(...GLOVE_CUFF).sub(from).normalize();
  cuff.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along)
  );
  cuff.translate(from.x, from.y, from.z);
  const [cloth, hem] = [COLOURS.cuff, COLOURS.hem].map(paint);
  const count = cuff.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const ring = i % outline.length;
    (ring < 4 || ring > 7 ? hem : cloth).toArray(colours, i * 3);
  }
  cuff.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  cuff.deleteAttribute('uv');
  return cuff;
}

function buildGlove(): THREE.BufferGeometry {
  const hand = gloveField();
  const [leather, patch] = [COLOURS.leather, COLOURS.patch].map(paint);
  const fist = softSolid(
    hand,
    [-0.052, -0.046, -0.056],
    [0.092, 0.084, 0.148],
    0.0041,
    (x, y, z, out) => {
      if (y > 0.046 && z > 0.016 && z < 0.058) out.copy(patch);
      else out.copy(leather);
      // Rubbed pale on what stands out, dark in the creases.
      const hollow = Math.max(
        -1,
        Math.min(1, (hand(x, y, z - 0.004) + hand(x, y + 0.004, z)) / 0.008)
      );
      out.multiplyScalar(0.92 + 0.16 * hollow);
    }
  );
  const parts = [fist, buildCuff()];
  const glove = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!glove) throw new Error('Could not build the glove');
  glove.computeBoundingSphere();
  return glove;
}

/** A tube of cloth along +z from 0 to 1, its radius `at` each place, with soft folds. */
function clothTube(
  at: (t: number) => number,
  colour: (t: number) => string,
  folds: number,
  seed: number
): THREE.BufferGeometry {
  const rings = 30;
  const sides = 22;
  const positions: number[] = [];
  const colours: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= rings; i += 1) {
    const t = i / rings;
    const shade = paint(colour(t));
    for (let j = 0; j <= sides; j += 1) {
      const a = (j / sides) * Math.PI * 2;
      const deep =
        folds *
        (Math.sin(t * 31 + Math.sin(a + seed) * 1.7) * 0.5 +
          Math.sin(t * 17 - Math.cos(a * 2 + seed) * 1.3) * 0.5);
      const r = at(t) * (1 + deep);
      positions.push(Math.cos(a) * r, Math.sin(a) * r, t);
      const lit = 1 + deep * 2.2;
      colours.push(shade.r * lit, shade.g * lit, shade.b * lit);
    }
  }
  for (let i = 0; i < rings; i += 1)
    for (let j = 0; j < sides; j += 1) {
      const a = i * (sides + 1) + j;
      index.push(a, a + 1, a + sides + 1, a + 1, a + sides + 2, a + sides + 1);
    }
  const tube = new THREE.BufferGeometry();
  tube.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  tube.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  tube.setIndex(index);
  tube.computeVertexNormals();
  // The seam's two edges are one line of cloth.
  const normal = tube.getAttribute('normal');
  for (let i = 0; i <= rings; i += 1) {
    const [a, b] = [i * (sides + 1), i * (sides + 1) + sides];
    const mean = new THREE.Vector3(
      normal.getX(a) + normal.getX(b),
      normal.getY(a) + normal.getY(b),
      normal.getZ(a) + normal.getZ(b)
    ).normalize();
    normal.setXYZ(a, mean.x, mean.y, mean.z);
    normal.setXYZ(b, mean.x, mean.y, mean.z);
  }
  return tube;
}

/** Where the driver's body is, in vehicle metres: +x is their left. */
export const DRIVER_BODY = {
  shoulder: [0.185, 1.345, -0.555],
  hip: [0.088, 0.985, -0.5],
  knee: [0.128, 1.0, -0.035],
  ankle: [0.108, 0.8, 0.1],
  upperArm: 0.285,
  forearm: 0.235,
} as const;

/** Vest, trousers and boots, sitting still; a pause after each, for whoever builds ahead. */
function* buildBody(): Generator<void, THREE.BufferGeometry> {
  const { shoulder, hip, knee, ankle } = DRIVER_BODY;
  const sole = FORKLIFT_CAB_FLOOR.top + 0.002;
  const parts: THREE.BufferGeometry[] = [];
  const trousers = paint(COLOURS.trousers);
  const leg = softSolid(
    blend(
      0.05,
      capsule(hip, knee, 0.083, 0.064),
      capsule(knee, [ankle[0], ankle[1] - 0.01, ankle[2]], 0.063, 0.05)
    ),
    [-0.02, 0.7, -0.62],
    [0.23, 1.12, 0.2],
    0.0165,
    (x, _y, z, out) => {
      const crease = Math.sin(z * 58 + x * 22) * Math.exp(-(((z + 0.06) / 0.09) ** 2));
      out.copy(trousers).multiplyScalar(1 + 0.16 * crease);
    }
  );
  yield;
  const boot = paint(COLOURS.boot);
  const shoe = blend(
    0.03,
    capsule([ankle[0], ankle[1] - 0.005, ankle[2]], [ankle[0], sole + 0.05, 0.095], 0.047, 0.043),
    capsule([ankle[0], sole + 0.03, 0.085], [ankle[0] + 0.006, sole + 0.03, 0.245], 0.041, 0.043)
  );
  const foot = softSolid(
    (x, y, z) => Math.max(shoe(x, y, z), sole - y),
    [0.03, sole - 0.02, 0.0],
    [0.19, 0.87, 0.31],
    0.0105,
    (_x, y, z, out) => {
      out.copy(boot).multiplyScalar(y < sole + 0.016 ? 0.6 : z > 0.2 ? 1.5 : 1.15);
    }
  );
  parts.push(leg, mirrored(leg), foot, mirrored(foot));
  yield;
  // The vest: a trunk that narrows to the waist, two silver bands and a zip.
  const [vest, band, zip] = [COLOURS.vest, COLOURS.band, COLOURS.zip].map(paint);
  const trunk = blend(
    0.09,
    capsule([0, 0.99, -0.55], [0, 1.24, -0.565], 0.125, 0.128),
    capsule([0.08, 1.0, -0.55], [0.095, 1.25, -0.57], 0.09, 0.09),
    capsule([-0.08, 1.0, -0.55], [-0.095, 1.25, -0.57], 0.09, 0.09)
  );
  parts.push(
    softSolid(trunk, [-0.25, 0.83, -0.74], [0.25, 1.41, -0.39], 0.0165, (x, y, z, out) => {
      const front = z > -0.5;
      if (front && Math.abs(x) < 0.008) out.copy(zip);
      else if (Math.abs(y - 1.05) < 0.026 || (Math.abs(Math.abs(x) - 0.105) < 0.022 && y > 1.05))
        out.copy(band);
      else out.copy(vest);
    })
  );
  yield;
  const sleeve = paint(COLOURS.sleeve);
  const cap = softSolid(
    capsule([shoulder[0] - 0.05, shoulder[1] - 0.012, shoulder[2]], shoulder, 0.068, 0.064),
    [0.05, 1.24, -0.65],
    [0.27, 1.43, -0.46],
    0.0155,
    (_x, _y, _z, out) => out.copy(sleeve)
  );
  parts.push(cap, mirrored(cap));
  const body = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!body) throw new Error('Could not build the driver');
  body.computeBoundingSphere();
  return body;
}

const roundEnd = (t: number) => (t >= 1 ? 1 : Math.sqrt(Math.max(0.0004, 1 - (1 - t) ** 2)));
/** The sleeve draws in before it goes into the glove, so no fold comes out through the cuff. */
const intoCuff = (t: number) => 1 - 0.24 * THREE.MathUtils.smoothstep(t, 0.8, 0.93);
/** How far each sleeve runs on past the elbow, metres. */
export const ELBOW_PAST = 0.042;

export interface DriverKit {
  /** Left, right. */
  gloves: readonly [THREE.BufferGeometry, THREE.BufferGeometry];
  upperArm: THREE.BufferGeometry;
  forearm: THREE.BufferGeometry;
  body: THREE.BufferGeometry;
  cloth: THREE.Material;
}
let kit: DriverKit | null = null;
let building: Generator<void, DriverKit> | null = null;
function advance(): boolean {
  if (kit) return true;
  building ??= buildKit();
  const { done, value } = building.next();
  if (done) kit = value;
  return kit !== null;
}
/** Ready now, whatever is left to build. */
export function getDriverKit(): DriverKit {
  while (!advance());
  return kit!;
}
/**
 * Built a piece at a time while the player walks up to a forklift, so that
 * sitting down is not a stop. Returns what calls it off.
 */
export function warmDriverKit(): () => void {
  let timer = 0;
  const next = () => {
    if (!advance()) timer = window.setTimeout(next, 30);
  };
  if (!kit) timer = window.setTimeout(next, 0);
  return () => window.clearTimeout(timer);
}

function* buildKit(): Generator<void, DriverKit> {
  const glove = buildGlove();
  yield;
  const body = yield* buildBody();
  const sleeve = () => COLOURS.sleeve;
  return {
    gloves: [glove, mirrored(glove)],
    // Radii are across, in metres; the length is set by the arm. Shoulder and elbow are closed and round.
    upperArm: clothTube(
      (t) => (0.066 - 0.012 * t) * roundEnd(t / 0.16) * roundEnd((1 - t) / 0.12),
      sleeve,
      0.045,
      0.6
    ),
    forearm: clothTube(
      (t) => (0.055 - 0.0225 * t ** 1.4) * roundEnd(t / 0.17) * intoCuff(t),
      (t) => (t > 0.5 && t < 0.66 ? COLOURS.band : COLOURS.sleeve),
      0.05,
      2.1
    ),
    body,
    cloth: new THREE.MeshStandardMaterial({
      name: 'forklift-driver-cloth',
      vertexColors: true,
      roughness: 0.86,
      metalness: 0,
    }),
  };
}
