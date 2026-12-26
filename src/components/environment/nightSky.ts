/**
 * THE NIGHT SKY (E11): stars, the Milky Way and a moon with phases, drawn by the sky dome itself.
 *
 * WHY IN THE DOME. The stars were two `points` draws and the moon a sprite and a sphere, all four
 * laid over a dome that already held the clouds, so stars shone through cloud and the moon sat in
 * front of it. Points are also square. Here one block of the dome's own shader adds them after
 * the clouds are known: a star or the moon shows only through the gaps, cloud near the moon takes
 * a bright edge, and four draws become none.
 *
 * THE STARS ARE REAL. The brightest are the northern sky's own (right ascension, declination,
 * magnitude, colour index), so the Plough, Cassiopeia, the Summer Triangle and Orion are where an
 * English valley sees them. They turn about the pole once a day on the same orbit as the sun: the
 * sun's path here is the equinox's, so the sun stands at right ascension 12 h (late September) and
 * at midnight the Square of Pegasus is due south. Fainter stars fill in between, most of them near
 * the limit of sight.
 *
 * FOUR TEXELS A PIXEL. Stars live in a small cube-face grid with at most one star to a cell, so a
 * pixel reads its own cell and the three nearest: a star by a cell's edge is still round. Each star
 * is a round spot a fixed number of pixels wide whatever the picture's size.
 */
import * as THREE from 'three';
import { SITE_LATITUDE_DEG, type AtmosphereState } from '../../simulation/atmosphere';

/** Cells along one side of one cube face. 66 gives every catalogue star a cell of its own. */
export const STAR_GRID = 66;
/** The share of a cell kept clear at the edge of a face, where a pixel cannot read across. */
export const STAR_CELL_MARGIN = 0.3;
/** Faint stars added between the catalogue's, over the whole sphere (a dark country sky). */
const FAINT_STARS = 5200;

/** Right ascension (h), declination (degrees), visual magnitude, B-V colour index. */
type Star = readonly [ra: number, dec: number, magnitude: number, colour: number];

// prettier-ignore
export const BRIGHT_STARS: readonly Star[] = [
  // The Plough, and the Little Bear with the Pole Star
  [11.062, 61.75, 1.79, 1.07], [11.031, 56.38, 2.37, 0.03], [11.897, 53.69, 2.44, 0.04],
  [12.257, 57.03, 3.31, 0.08], [12.9, 55.96, 1.77, -0.02], [13.399, 54.93, 2.23, 0.06],
  [13.792, 49.31, 1.86, -0.1], [2.53, 89.26, 1.98, 0.64], [14.845, 74.16, 2.08, 1.47],
  [15.345, 71.83, 3.0, 0.06], [17.537, 86.59, 4.35, 0.02], [16.766, 82.04, 4.2, 0.9],
  [15.734, 77.79, 4.3, 0.04],
  // Cassiopeia, Cepheus, the Dragon's head
  [0.675, 56.54, 2.24, 1.17], [0.153, 59.15, 2.28, 0.38], [0.945, 60.72, 2.15, -0.05],
  [1.43, 60.24, 2.68, 0.16], [1.907, 63.67, 3.35, -0.15], [21.31, 62.59, 2.45, 0.26],
  [23.656, 77.63, 3.21, 1.03], [21.478, 70.56, 3.23, -0.2], [22.828, 66.2, 3.5, 1.05],
  [22.181, 58.2, 3.35, 1.57], [17.943, 51.49, 2.24, 1.52], [17.507, 52.3, 2.79, 0.95],
  [14.073, 64.38, 3.65, -0.05], [16.4, 61.51, 2.73, 0.91], [17.146, 65.71, 3.17, -0.12],
  // The Swan, the Lyre, the Eagle (the Summer Triangle)
  [20.69, 45.28, 1.25, 0.09], [20.37, 40.26, 2.23, 0.67], [20.77, 33.97, 2.48, 1.02],
  [19.75, 45.13, 2.87, -0.02], [19.512, 27.96, 3.05, 1.09], [18.616, 38.78, 0.03, 0.0],
  [18.835, 33.36, 3.52, 0.0], [18.982, 32.69, 3.25, -0.05], [19.846, 8.87, 0.76, 0.22],
  [19.771, 10.61, 2.72, 1.51], [19.922, 6.41, 3.71, 0.86], [19.09, 13.86, 2.99, 0.01],
  [19.425, 3.11, 3.36, 0.32], [20.188, -0.82, 3.24, -0.07],
  // The Square of Pegasus, Andromeda, the Ram, the Whale
  [23.079, 15.21, 2.49, -0.04], [23.063, 28.08, 2.42, 1.66], [0.221, 15.18, 2.83, -0.19],
  [0.14, 29.09, 2.06, -0.04], [21.736, 9.88, 2.39, 1.52], [22.691, 10.83, 3.41, -0.09],
  [22.717, 30.22, 2.94, 0.85], [1.162, 35.62, 2.05, 1.57], [2.065, 42.33, 2.1, 1.37],
  [0.655, 30.86, 3.27, 1.27], [2.12, 23.46, 2.01, 1.15], [1.911, 20.81, 2.64, 0.16],
  [0.727, -17.99, 2.04, 1.02], [3.038, 4.09, 2.54, 1.63], [22.961, -29.62, 1.16, 0.15],
  [21.784, -16.13, 2.85, 0.18], [21.526, -5.57, 2.9, 0.83], [22.096, -0.32, 2.95, 0.97],
  // Perseus, the Charioteer, the Bull with its cluster
  [3.405, 49.86, 1.79, 0.48], [3.136, 40.96, 2.12, -0.05], [3.902, 31.88, 2.85, 0.12],
  [3.964, 40.01, 2.89, -0.2], [3.08, 53.51, 2.93, 0.7], [3.715, 47.79, 3.01, -0.12],
  [5.278, 46.0, 0.08, 0.8], [5.992, 44.95, 1.9, 0.08], [5.995, 37.21, 2.62, -0.08],
  [4.95, 33.17, 2.69, 1.53], [5.438, 28.61, 1.65, -0.13], [4.599, 16.51, 0.86, 1.54],
  [5.627, 21.14, 3.0, -0.19], [3.791, 24.11, 2.6, -0.09], [4.33, 15.63, 3.65, 0.99],
  [4.477, 19.18, 3.53, 1.01],
  // Orion, the Dogs, the Twins
  [5.919, 7.41, 0.5, 1.85], [5.242, -8.2, 0.13, -0.03], [5.419, 6.35, 1.64, -0.22],
  [5.533, -0.3, 2.23, -0.22], [5.604, -1.2, 1.7, -0.19], [5.679, -1.94, 1.77, -0.21],
  [5.796, -9.67, 2.06, -0.17], [5.585, 9.93, 3.33, -0.18], [6.752, -16.72, -1.46, 0.0],
  [7.655, 5.22, 0.34, 0.42], [6.977, -28.97, 1.5, -0.21], [7.14, -26.39, 1.83, 0.68],
  [6.378, -17.96, 1.98, -0.24], [7.577, 31.89, 1.58, 0.03], [7.755, 28.03, 1.14, 1.0],
  [6.629, 16.4, 1.92, 0.0], [6.383, 22.51, 2.88, 1.64], [6.732, 25.13, 3.06, 1.4],
  // The Lion, the Herdsman, the Crown, the Virgin
  [10.139, 11.97, 1.35, -0.11], [11.818, 14.57, 2.14, 0.09], [10.333, 19.84, 2.08, 1.15],
  [11.235, 20.52, 2.56, 0.12], [11.237, 15.43, 3.33, -0.01], [9.764, 23.77, 2.98, 0.8],
  [14.261, 19.18, -0.05, 1.23], [14.75, 27.07, 2.37, 0.97], [13.911, 18.4, 2.68, 0.58],
  [14.535, 38.31, 3.03, 0.19], [15.032, 40.39, 3.5, 0.97], [15.258, 33.31, 3.46, 0.95],
  [15.578, 26.71, 2.23, -0.02], [15.464, 29.11, 3.68, 0.28], [13.42, -11.16, 0.98, -0.23],
  [13.036, 10.96, 2.83, 0.94], [12.694, -1.45, 2.74, 0.36],
  // Hercules, the Serpent Bearer, the Scorpion and the Archer
  [16.504, 21.49, 2.77, 0.94], [16.688, 31.6, 2.81, 0.65], [16.715, 38.92, 3.5, 0.92],
  [17.251, 36.81, 3.16, 1.44], [17.005, 30.93, 3.92, -0.01], [17.582, 12.56, 2.08, 0.15],
  [17.173, -15.72, 2.43, 0.06], [16.619, -10.57, 2.56, 0.02], [16.49, -26.43, 1.06, 1.83],
  [16.006, -22.62, 2.32, -0.12], [16.091, -19.81, 2.62, -0.07], [18.921, -26.3, 2.05, -0.13],
  [18.403, -34.38, 1.85, -0.03],
];

type Vec3 = [number, number, number];
/** Unit vector of a place in the sky, in the frame fixed to the stars (z is the pole). */
export function starVector(ra: number, dec: number): Vec3 {
  const a = (ra * Math.PI) / 12;
  const d = (dec * Math.PI) / 180;
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
}

/** Cube face (0 to 5) and place on it (0 to 1 each way). The shader's `nightCell` restates it. */
export function starCell(v: readonly number[]): { face: number; u: number; v: number } {
  const [x, y, z] = v;
  const [ax, ay, az] = [Math.abs(x), Math.abs(y), Math.abs(z)];
  if (ax >= ay && ax >= az)
    return { face: x > 0 ? 0 : 1, u: y / ax / 2 + 0.5, v: z / ax / 2 + 0.5 };
  if (ay >= az) return { face: y > 0 ? 2 : 3, u: x / ay / 2 + 0.5, v: z / ay / 2 + 0.5 };
  return { face: z > 0 ? 4 : 5, u: x / az / 2 + 0.5, v: y / az / 2 + 0.5 };
}

/** Light of a star of this magnitude against one of magnitude 0, softened so faint ones still show. */
export const starLight = (magnitude: number): number =>
  Math.min(1, Math.pow(10, -0.32 * Math.max(0, magnitude + 0.3)));

/**
 * The star grid: red and green are the star's place in its cell, blue its light (square root), and
 * alpha its colour, cool to warm. A cell with no star has blue 0.
 */
export function buildStarGrid(): Uint8Array {
  const data = new Uint8Array(STAR_GRID * 6 * STAR_GRID * 4);
  const put = (v: readonly number[], light: number, warmth: number): boolean => {
    const at = starCell(v);
    const cu = Math.min(STAR_GRID - 1, Math.floor(at.u * STAR_GRID));
    const cv = Math.min(STAR_GRID - 1, Math.floor(at.v * STAR_GRID));
    const offset = (cv * STAR_GRID * 6 + at.face * STAR_GRID + cu) * 4;
    const blue = Math.max(1, Math.round(Math.sqrt(light) * 255));
    if (data[offset + 2] >= blue) return false;
    const inside = (t: number, cell: number) =>
      Math.round(
        Math.min(
          cell === STAR_GRID - 1 ? 1 - STAR_CELL_MARGIN : 1,
          Math.max(cell === 0 ? STAR_CELL_MARGIN : 0, t - cell)
        ) * 255
      );
    data[offset] = inside(at.u * STAR_GRID, cu);
    data[offset + 1] = inside(at.v * STAR_GRID, cv);
    data[offset + 2] = blue;
    data[offset + 3] = Math.round(Math.min(1, Math.max(0, (warmth + 0.25) / 1.9)) * 255);
    return true;
  };
  for (const [ra, dec, magnitude, colour] of BRIGHT_STARS)
    put(starVector(ra, dec), starLight(magnitude), colour);
  // The rest: seeded, evenly over the sphere, four times as many for each magnitude fainter.
  let seed = 90210;
  const next = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = 0; i < FAINT_STARS; i += 1) {
    const z = next() * 2 - 1;
    const a = next() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    const magnitude = 6.4 - Math.min(2.3, -Math.log(1 - next()) / 1.3);
    const warmth = -0.15 + next() * next() * 1.7;
    const v: Vec3 = [Math.cos(a) * r, Math.sin(a) * r, z];
    const at = starCell(v);
    const cu = Math.floor(Math.min(0.9999, at.u) * STAR_GRID);
    const cv = Math.floor(Math.min(0.9999, at.v) * STAR_GRID);
    // Never in a catalogue star's cell.
    if (data[(cv * STAR_GRID * 6 + at.face * STAR_GRID + cu) * 4 + 2] === 0)
      put(v, starLight(magnitude), warmth);
  }
  return data;
}

let starTexture: THREE.DataTexture | null = null;
export function getStarGridTexture(): THREE.DataTexture {
  if (starTexture) return starTexture;
  starTexture = new THREE.DataTexture(buildStarGrid(), STAR_GRID * 6, STAR_GRID, THREE.RGBAFormat);
  starTexture.name = 'MillOS Star Grid';
  starTexture.colorSpace = THREE.NoColorSpace;
  starTexture.minFilter = starTexture.magFilter = THREE.NearestFilter;
  starTexture.generateMipmaps = false;
  starTexture.needsUpdate = true;
  return starTexture;
}

// The sky's fixed directions in site axes: the same tilt and azimuth as `sampleCelestial`'s orbit.
const LATITUDE = (SITE_LATITUDE_DEG * Math.PI) / 180;
const AZIMUTH = (20 * Math.PI) / 180;
const EAST = new THREE.Vector3(Math.cos(AZIMUTH), 0, -Math.sin(AZIMUTH));
const SOUTH = new THREE.Vector3(Math.sin(AZIMUTH), 0, Math.cos(AZIMUTH));
const UP = new THREE.Vector3(0, 1, 0);
/** Where the celestial equator crosses the meridian: the noon sun. */
const MERIDIAN = UP.clone()
  .multiplyScalar(Math.cos(LATITUDE))
  .addScaledVector(SOUTH, Math.sin(LATITUDE));
export const CELESTIAL_POLE = UP.clone()
  .multiplyScalar(Math.sin(LATITUDE))
  .addScaledVector(SOUTH, -Math.cos(LATITUDE));

/** World direction to the frame fixed to the stars, for the sun's hour angle (0 at 06:00). */
export function starFrame(solarAngle: number, target: THREE.Matrix3): THREE.Matrix3 {
  // Sidereal time: the equinox sun is at 12 h, and crosses the meridian at noon.
  const sidereal = solarAngle + Math.PI / 2;
  const c = Math.cos(sidereal);
  const s = Math.sin(sidereal);
  return target.set(
    c * MERIDIAN.x - s * EAST.x,
    c * MERIDIAN.y - s * EAST.y,
    c * MERIDIAN.z - s * EAST.z,
    s * MERIDIAN.x + c * EAST.x,
    s * MERIDIAN.y + c * EAST.y,
    s * MERIDIAN.z + c * EAST.z,
    CELESTIAL_POLE.x,
    CELESTIAL_POLE.y,
    CELESTIAL_POLE.z
  );
}

/** Days from one new moon to the next, and the moon's age when the first day begins. */
export const LUNAR_MONTH = 29.53;
const FIRST_MOON_AGE = 11.4;
/** Even the thinnest moon keeps a crescent: it stands opposite the sun and lights the valley. */
const THINNEST = 0.52;
/**
 * The moon's phase angle, 0 new, pi full, for the plant's clock. It starts three days short of full
 * and never closes past a crescent.
 */
export function moonPhaseAngle(simulationMinutes: number): number {
  const age = FIRST_MOON_AGE + simulationMinutes / 1440;
  const turn = (((age / LUNAR_MONTH) % 1) + 1) % 1;
  return THINNEST + turn * (Math.PI * 2 - THINNEST * 2);
}
/** Share of the disc that is lit. */
export const moonLitShare = (phase: number): number => (1 - Math.cos(phase)) / 2;

export interface NightSkyUniforms {
  uNightStarGrid: { value: THREE.Texture };
  uNightStarFrame: { value: THREE.Matrix3 };
  /** x the bright stars, y the faint ones and the Milky Way, z the moon, w render-clock seconds. */
  uNightShown: { value: THREE.Vector4 };
  uNightMoonDirection: { value: THREE.Vector3 };
  /** x sine and y negative cosine of the phase angle, z the lit share. */
  uNightMoonPhase: { value: THREE.Vector3 };
}
export function createNightSkyUniforms(): NightSkyUniforms {
  return {
    uNightStarGrid: { value: getStarGridTexture() },
    uNightStarFrame: { value: new THREE.Matrix3() },
    uNightShown: { value: new THREE.Vector4() },
    uNightMoonDirection: { value: new THREE.Vector3(0, 1, 0) },
    uNightMoonPhase: { value: new THREE.Vector3(0, 1, 1) },
  };
}

/** Once a frame. The strengths are the ones the old star and moon draws were given. */
export function updateNightSky(
  uniforms: NightSkyUniforms,
  atmosphere: Pick<AtmosphereState, 'solarAngle' | 'simulationMinutes'>,
  moonDirection: THREE.Vector3,
  brightStars: number,
  faintStars: number,
  moon: number,
  seconds: number
): void {
  starFrame(atmosphere.solarAngle, uniforms.uNightStarFrame.value);
  uniforms.uNightShown.value.set(brightStars, faintStars, moon, seconds % 3600);
  uniforms.uNightMoonDirection.value.copy(moonDirection);
  const phase = moonPhaseAngle(atmosphere.simulationMinutes);
  uniforms.uNightMoonPhase.value.set(Math.sin(phase), -Math.cos(phase), moonLitShare(phase));
}

/** The moon's angular radius (the old sphere's 7.4 m at 345 m). */
export const MOON_RADIUS = Math.asin(7.4 / 345);

/**
 * The near side's seas, by name and place: longitude and latitude in degrees, half-widths in
 * radii, and depth. The old face was noise; a stranger knows this one.
 */
const MOON_SEAS: readonly (readonly [number, number, number, number, number])[] = [
  [-16, 33, 0.3, 0.3, 0.95], // Imbrium
  [17, 28, 0.19, 0.18, 0.95], // Serenitatis
  [31, 8, 0.23, 0.2, 1], // Tranquillitatis
  [59, 17, 0.1, 0.13, 1], // Crisium
  [51, -8, 0.12, 0.21, 0.85], // Fecunditatis
  [35, -15, 0.1, 0.1, 0.8], // Nectaris
  [-17, -21, 0.23, 0.19, 0.75], // Nubium
  [-39, -24, 0.12, 0.12, 0.9], // Humorum
  [-52, 16, 0.24, 0.42, 0.85], // Procellarum
  [-30, -4, 0.22, 0.17, 0.75], // Insularum
  [2, 56, 0.5, 0.055, 0.5], // Frigoris
];
const disc = (longitude: number, latitude: number): [number, number] => {
  const [a, b] = [(longitude * Math.PI) / 180, (latitude * Math.PI) / 180];
  return [Math.sin(a) * Math.cos(b), Math.sin(b)];
};
const f = (value: number, digits = 4) => {
  const text = value.toFixed(digits);
  return text.includes('.') ? text : `${text}.0`;
};
const seas = MOON_SEAS.map(([longitude, latitude, w, h, depth]) => {
  const [x, y] = disc(longitude, latitude);
  // Foreshortened toward the limb.
  const squash = Math.max(0.35, Math.cos((longitude * Math.PI) / 180));
  return `  p = (shore - vec2(${f(x)}, ${f(y)})) / vec2(${f(w * squash)}, ${f(h)}); sea += ${f(depth, 2)} * exp(-dot(p, p) * 0.9);`;
}).join('\n');
const tycho = disc(-11, -43);
const copernicus = disc(-20, 10);

export const NIGHT_SKY_DECLARATIONS = /* glsl */ `
uniform sampler2D uNightStarGrid;
uniform mat3 uNightStarFrame;
uniform vec4 uNightShown;
uniform vec3 uNightMoonDirection;
uniform vec3 uNightMoonPhase;

vec3 nightCell(vec3 v) {
  vec3 a = abs(v);
  if (a.x >= a.y && a.x >= a.z) return vec3(v.yz / a.x * 0.5 + 0.5, v.x > 0.0 ? 0.0 : 1.0);
  if (a.y >= a.z) return vec3(v.xz / a.y * 0.5 + 0.5, v.y > 0.0 ? 2.0 : 3.0);
  return vec3(v.xy / a.z * 0.5 + 0.5, v.z > 0.0 ? 4.0 : 5.0);
}

// The round star of one cell, if it has one. \`pixel\` is the angle one pixel covers.
vec3 nightStar(vec3 v, vec3 at, vec2 cell, float pixel) {
  vec4 star = texelFetch(uNightStarGrid, ivec2(cell + vec2(at.z * ${f(STAR_GRID, 1)}, 0.0)), 0);
  if (star.b < 0.002) return vec3(0.0);
  float light = star.b * star.b;
  // Back to a direction, so the spot is round on the dome and not on the cube's face.
  vec2 p = ((cell + star.rg) / ${f(STAR_GRID, 1)} - 0.5) * 2.0;
  vec3 centre = at.z < 1.5 ? vec3(at.z < 0.5 ? 1.0 : -1.0, p) : at.z < 3.5
    ? vec3(p.x, at.z < 2.5 ? 1.0 : -1.0, p.y) : vec3(p, at.z < 4.5 ? 1.0 : -1.0);
  float away = length(v - normalize(centre)) / max(pixel, 0.00001);
  // Bright stars spread a little wider, as they do to the eye, but none is a lamp.
  float width = 0.66 + 0.75 * light;
  float spot = exp(-away * away / (2.0 * width * width));
  // Air shivers a star by a tenth or so, slowly, and never all of them together.
  float beat = dot(cell, vec2(12.9898, 78.233)) + at.z * 3.7;
  float shiver = 1.0 + 0.13 * sin(uNightShown.w * (1.1 + fract(beat * 0.317) * 1.7) + beat);
  float shown = mix(uNightShown.y, uNightShown.x, smoothstep(0.03, 0.09, light));
  vec3 tint = mix(vec3(0.72, 0.86, 1.2), vec3(1.25, 0.9, 0.58), star.a);
  return tint * light * mix(19.0, 5.0, sqrt(light)) * spot * shiver * shown;
}
vec3 nightStars(vec3 v, float pixel) {
  vec3 at = nightCell(v);
  vec2 low = floor(at.xy * ${f(STAR_GRID, 1)} - 0.5);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 cell = low + vec2(float(i & 1), float(i >> 1));
    if (any(lessThan(cell, vec2(0.0))) || any(greaterThan(cell, vec2(${f(STAR_GRID - 1, 1)})))) continue;
    sum += nightStar(v, at, cell, pixel);
  }
  return sum;
}

// The Milky Way: a soft band on the galaxy's plane, broken by dust. The same noise as the clouds.
float nightMilkyWay(vec3 v) {
  const vec3 pole = vec3(${starVector(12.857, 27.13)
    .map((n) => f(n))
    .join(', ')});
  const vec3 centre = vec3(${starVector(17.761, -28.94)
    .map((n) => f(n))
    .join(', ')});
  float off = dot(v, pole);
  float band = exp(-off * off * 26.0);
  if (band < 0.02) return 0.0;
  vec2 along = vec2(atan(dot(v, cross(pole, centre)), dot(v, centre)) * 0.95493, off);
  float cloud = textureLod(uCloudNoise, along * vec2(1.0, 1.7), 1.0).r;
  float dust = textureLod(uCloudNoise, along * vec2(2.0, 4.6) + 0.37, 1.5).r;
  float lane = 1.0 - 0.75 * exp(-off * off * 420.0) * smoothstep(0.3, 0.7, dust);
  return band * (0.35 + cloud) * lane * (0.75 + 0.45 * max(dot(v, centre), 0.0));
}

// The moon's near side, lit from \`uNightMoonPhase\`. \`q\` is the place on the disc, -1 to 1.
vec3 nightMoonFace(vec2 q) {
  float z = sqrt(max(0.0, 1.0 - dot(q, q)));
  // Neighbouring seas run together, and their shores are ragged: the place is pushed about by the
  // cloud noise before it is measured, so no sea is a round spot.
  vec2 ragged = vec2(textureLod(uCloudNoise, q * 0.42 + 0.21, 1.0).r,
    textureLod(uCloudNoise, q * 0.42 + 0.68, 1.0).r) - 0.5;
  vec2 shore = q + ragged * 0.2;
  float sea = 0.0;
  vec2 p;
${seas}
  sea = smoothstep(0.28, 0.8, sea);
  float fine = textureLod(uCloudNoise, q * 0.9 + 0.63, 0.0).r;
  vec2 ty = q - vec2(${f(tycho[0])}, ${f(tycho[1])});
  float ray = exp(-dot(ty, ty) * 260.0) + 0.24 * exp(-length(ty) * 3.4)
    * smoothstep(0.55, 1.0, sin(atan(ty.y, ty.x) * 9.0 + 1.3) * 0.5 + 0.5);
  vec2 co = q - vec2(${f(copernicus[0])}, ${f(copernicus[1])});
  ray += 0.5 * exp(-dot(co, co) * 420.0);
  float albedo = mix(0.97 + (fine - 0.5) * 0.2, 0.6 + (fine - 0.5) * 0.12, sea) + ray * 0.12;
  float facing = dot(vec3(q, z), vec3(uNightMoonPhase.x, 0.0, uNightMoonPhase.y));
  // The moon has no soft edge at full, and a rough one where day ends.
  // (Lommel-Seeliger: dust that scatters straight back.)
  float sunny = max(0.0, facing + (fine - 0.5) * 0.07 * (1.0 - z * 0.5));
  float day = min(1.0, 1.7 * sunny / (sunny + 0.7 * z + 0.015));
  vec3 lit = vec3(1.02, 0.985, 0.89) * albedo * (0.8 + 0.2 * z);
  return mix(vec3(0.012, 0.017, 0.027) * albedo, lit, day);
}
`;

/**
 * After the clouds, before the rain deck. It reads the dome's own `direction`, `height`, `sky`,
 * `clouds`, `banks`, `strand`, `openSky` and `fieldStrength`.
 */
export const NIGHT_SKY_BLOCK = /* glsl */ `
  // STARS AND MOON BEHIND THE CLOUD (E11, nightSky.ts).
  if (uNightShown.x + uNightShown.z > 0.003 && height > -0.02) {
    // How much of the open sky this pixel sees past the veil, the field and the banks.
    float gap = (1.0 - 0.75 * openSky * strand) * (1.0 - clouds.a) * (1.0 - banks.a);
    float airy = smoothstep(0.0, 0.2, height);
    float pixel = length(fwidth(direction)) * 0.7071;
    vec3 moonDir = uNightMoonDirection;
    float muMoon = max(dot(direction, moonDir), 0.0);
    float moonShown = uNightShown.z * smoothstep(-0.02, 0.05, height);
    float moonAir = moonShown * (0.35 + 0.65 * uNightMoonPhase.z);
    float away = length(direction - moonDir);
    float discR = ${f(MOON_RADIUS, 5)};
    // Moonlight drowns the faint stars near the moon, and a little everywhere.
    float drowned = 1.0 - moonAir * (0.22 + 0.7 * exp(-away * 7.0));
    vec3 starDir = uNightStarFrame * direction;
    vec3 heavens = nightStars(starDir, pixel) * drowned;
    heavens += vec3(0.0125, 0.0145, 0.021) * nightMilkyWay(starDir) * uNightShown.y * drowned;
    sky += heavens * gap * gap * airy * (1.0 - smoothstep(discR * 0.9, discR, discR * 2.0 - away));
    // Three rings of glow: a bright collar, a soft one, and a wide lift of the air.
    // They lie round the lit part, so a crescent does not ring its own dark side.
    const vec3 pole = vec3(${CELESTIAL_POLE.toArray()
      .map((n) => f(n))
      .join(', ')});
    vec3 moonUp = normalize(pole - moonDir * dot(pole, moonDir));
    vec3 moonRight = cross(moonDir, moonUp);
    float lit = uNightMoonPhase.z;
    vec3 litDir = moonDir + moonRight * (sign(uNightMoonPhase.x) * discR * (1.0 - lit));
    float rim = max(length(direction - litDir) - discR * lit, 0.0);
    float glow = 0.21 * lit * exp(-rim * 46.0) + 0.075 * exp(-rim * 13.0) + 0.02 * exp(-rim * 3.6);
    vec3 behind = sky;
    sky += mix(vec3(0.42, 0.7, 1.25), vec3(0.86, 0.96, 1.16), smoothstep(0.02, 0.12, glow))
      * glow * moonAir * (0.35 + 0.65 * gap);
    // Cloud beside the moon is lit from behind: thin edges take the light, thick cores hold it.
    float cloudBody = max(clouds.a * fieldStrength, banks.a * 0.7);
    float cloudEdge = 4.0 * cloudBody * (1.0 - cloudBody);
    sky += vec3(0.8, 0.93, 1.16) * cloudEdge * moonAir * (0.22 * exp(-rim * 9.0) + 0.028 * exp(-rim * 2.6));
    if (away < discR * 1.2 && moonShown > 0.002) {
      vec2 q = vec2(dot(direction, moonRight), dot(direction, moonUp)) / discR;
      // Behind thin cloud it is a bright soft patch in the glow; in a gap, a sharp face.
      float soft = max(pixel / discR, 0.3 * (1.0 - gap));
      float disc = 1.0 - smoothstep(1.0 - soft, 1.0 + min(soft, 0.15), length(q));
      // A low moon is seen through more air: warmer and dimmer.
      vec3 low = mix(vec3(1.0, 0.72, 0.46), vec3(1.0), smoothstep(0.02, 0.34, moonDir.y));
      vec3 face = nightMoonFace(q / max(1.0, length(q))) * low;
      // The unlit part shows the sky behind it, not the moon's own glow.
      vec3 through = mix(sky, mix(behind, sky, 0.3), gap * gap)
        + face * mix(0.03, 1.0, gap * (1.5 - 0.5 * gap)) * moonShown;
      sky = mix(sky, through, disc);
    }
  }

`;

export const NIGHT_SKY_KEY = 'millos-optimized-sky-v16|night-e11-v4';
const VOID_MAIN = 'void main() {';
const RAIN_DECK = '  // RAIN IS A CLOSED DECK.';

/** The dome's shader with the night in it. Throws if the dome has lost a line this one needs. */
export function withNightSky(domeFragmentShader: string): string {
  for (const anchor of [VOID_MAIN, RAIN_DECK])
    if (domeFragmentShader.split(anchor).length !== 2)
      throw new Error(`Night sky: the dome shader no longer has one "${anchor.trim()}"`);
  return domeFragmentShader
    .replace(VOID_MAIN, () => `${NIGHT_SKY_DECLARATIONS}\n${VOID_MAIN}`)
    .replace(RAIN_DECK, () => NIGHT_SKY_BLOCK + RAIN_DECK);
}
