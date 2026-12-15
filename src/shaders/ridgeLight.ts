import * as THREE from 'three';

// One 12 m lattice across the valley and both stationary ranges. Horizon
// angles are stored as tangents: subtracting a receiver's height / distance
// then lifts a silo roof out of shade before the ground at its foot.
const STEP = 12;
const SIZE = 97;
const HALF = (SIZE - 1) / 2;
const SECTORS = 32;
// Two bearings per column of the drawn 736-column range. A nonintegral
// ratio loses narrow peaks between samples and lets sunlight through.
const SKYLINE = 2 * 736;
const TAU = Math.PI * 2;
const byte = (v: number) => Math.round(255 * THREE.MathUtils.clamp(v, 0, 1));

/** Project every triangle edge, including the extra summit knots. The alpine
 * ring follows the camera in XZ, so it supplies only an angular lower bound
 * on the horizon, never a land height or a travelling shadow origin. */
function* skylineSlopes(range: THREE.BufferGeometry) {
  const positions = range.getAttribute('position');
  const index = range.getIndex()!;
  const skyline = new Float32Array(SKYLINE);
  const inverseRange = new Float32Array(SKYLINE);
  for (let i = 0; i < index.count; i++) {
    if (i % 512 === 0) yield;
    const a = index.getX(i);
    const b = index.getX(i % 3 === 2 ? i - 2 : i + 1);
    if (positions.getY(a) <= 0 && positions.getY(b) <= 0) continue;
    const x = positions.getX(a),
      z = positions.getZ(a);
    const dx = positions.getX(b) - x,
      dz = positions.getZ(b) - z;
    const start = (Math.atan2(z, x) * SKYLINE) / TAU;
    const arc = (Math.atan2(x * dz - z * dx, x * (x + dx) + z * (z + dz)) * SKYLINE) / TAU;
    if (Math.abs(arc) < 0.0001) continue;
    // Allow for Float32 position rounding at a shared column boundary.
    for (
      let j = Math.ceil(Math.min(start, start + arc) - 1e-4);
      j <= Math.max(start, start + arc) + 1e-4;
      j++
    ) {
      const angle = (j * TAU) / SKYLINE;
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const t = (z * c - x * s) / (dx * s - dz * c);
      if (!(t >= -1e-4 && t <= 1.0001)) continue;
      const edgeT = THREE.MathUtils.clamp(t, 0, 1);
      const h = THREE.MathUtils.lerp(positions.getY(a), positions.getY(b), edgeT);
      const slot = (j + SKYLINE) % SKYLINE;
      const distance = Math.hypot(x + dx * edgeT, z + dz * edgeT);
      if (h > skyline[slot] * distance) {
        skyline[slot] = h / distance;
        inverseRange[slot] = 1 / distance;
      }
    }
  }
  return { skyline, inverseRange };
}

/** Yield between rows. No ray marching or texture updates in the frame loop. */
export function* bakeRidgeLight(
  height: (x: number, z: number) => number,
  range: THREE.BufferGeometry
) {
  const backdrop = yield* skylineSlopes(range);
  const plane = SIZE * SIZE;
  const heights = new Float32Array(plane);
  const data = new Uint8Array(plane * SECTORS * 4);
  const open = new Float32Array(plane);
  const tangent = new Float32Array(plane);
  for (let i = 0; i < plane; i++) {
    if (i % SIZE === 0) yield;
    heights[i] = height(((i % SIZE) - HALF) * STEP, (Math.floor(i / SIZE) - HALF) * STEP);
  }

  for (let sector = 0; sector < SECTORS; sector++) {
    const dx = Math.cos((TAU * sector) / SECTORS);
    const dz = Math.sin((TAU * sector) / SECTORS);
    // Precompute the lattice ray once per bearing. Leave the local stencil
    // to the surface normal. The range is measured to the actual grid point.
    const ray = [];
    for (let r = 2; r < SIZE * 1.42; r += 1) {
      const x = Math.round(dx * r),
        z = Math.round(dz * r);
      ray.push({ x, z, inverse: 1 / (STEP * Math.hypot(x, z)) });
    }
    for (let i = 0; i < plane; i++) {
      if (i % SIZE === 0) yield;
      const x = i % SIZE,
        z = Math.floor(i / SIZE);
      const h = heights[i];
      let slope = 0,
        inverse = 0;
      for (const p of ray) {
        if (x + p.x < 0 || x + p.x >= SIZE || z + p.z < 0 || z + p.z >= SIZE) break;
        const rise = (heights[i + p.x + p.z * SIZE] - h) * p.inverse;
        if (rise > slope) {
          slope = rise;
          inverse = p.inverse;
        }
      }
      // Cosine-weighted sky relative to the local tangent plane, so an
      // otherwise open hillside does not pay for its own inclination twice.
      const gx = heights[i + Number(x < SIZE - 1)] - heights[i - Number(x > 0)];
      const gz = heights[i + SIZE * Number(z < SIZE - 1)] - heights[i - SIZE * Number(z > 0)];
      const local = Math.max(0, (gx * dx + gz * dz) / (2 * STEP));
      open[i] += 1 / (1 + Math.max(local, slope) ** 2);
      tangent[i] += 1 / (1 + local ** 2);
      const o = (sector * plane + i) * 4;
      data[o] = byte(slope);
      data[o + 1] = byte(inverse * STEP);
      data[o + 2] = byte((h + 16) / 80);
    }
  }
  for (let i = 0; i < plane; i++) {
    if (i % SIZE === 0) yield;
    const visibility = byte(open[i] / tangent[i]);
    for (let k = 0; k < SECTORS; k++) data[(k * plane + i) * 4 + 3] = visibility;
  }
  const atlas = new THREE.DataArrayTexture(data, SIZE, SIZE, SECTORS);
  atlas.colorSpace = THREE.NoColorSpace;
  atlas.minFilter = atlas.magFilter = THREE.LinearFilter;
  atlas.needsUpdate = true;
  return { atlas, ...backdrop };
}

export const ridgeUniforms = {
  uRidgeAtlas: { value: null as THREE.DataArrayTexture | null },
  uRidgeSun: { value: new THREE.Vector4() },
  uRidgeInverseRange: { value: 0 },
};

let baked:
  | { atlas: THREE.DataArrayTexture; skyline: Float32Array; inverseRange: Float32Array }
  | undefined;

/** Keep CPU data across adaptive changes, release the GPU copy on downgrade.
 * The mount owns the scheduled work, including a StrictMode rehearsal. */
export function mountRidgeLight(
  height: (x: number, z: number) => number,
  range: THREE.BufferGeometry
) {
  const work = bakeRidgeLight(height, range);
  let timer = 0;
  function advance() {
    if (!baked) {
      const until = performance.now() + 2;
      do {
        const result = work.next();
        if (result.done) {
          baked = result.value;
          break;
        }
      } while (performance.now() < until);
    }
    if (!baked) timer = window.setTimeout(advance, 0);
    else ridgeUniforms.uRidgeAtlas.value = baked.atlas;
  }
  timer = window.setTimeout(advance, 0);
  return () => {
    window.clearTimeout(timer);
    ridgeUniforms.uRidgeSun.value.w = 0;
    ridgeUniforms.uRidgeAtlas.value = null;
    baked?.atlas.dispose();
  };
}

export function updateRidgeSun(sun: THREE.Vector3, strength: number) {
  const state = ridgeUniforms.uRidgeSun.value;
  if (!baked || !ridgeUniforms.uRidgeAtlas.value || strength <= 0 || sun.y <= -0.065) {
    state.w = 0;
    return;
  }
  const bearing = (Math.atan2(sun.z, sun.x) / TAU + 1) % 1;
  const pos = bearing * SKYLINE;
  const lo = Math.floor(pos);
  const hi = (lo + 1) % SKYLINE;
  const { skyline, inverseRange } = baked;
  const distant = THREE.MathUtils.lerp(skyline[lo], skyline[hi], pos - lo);
  ridgeUniforms.uRidgeInverseRange.value = THREE.MathUtils.lerp(
    inverseRange[lo],
    inverseRange[hi],
    pos - lo
  );
  state.set(
    bearing * SECTORS,
    sun.y / Math.max(0.001, Math.hypot(sun.x, sun.z)),
    distant,
    strength * THREE.MathUtils.smoothstep(sun.y, -0.065, -0.01)
  );
}

// xy = direct sun, diffuse sky. The same uniform objects feed the custom
// foothill shader and the existing terrain / world-surface light hook.
export const RIDGE_LIGHT_GLSL = /* glsl */ `
#ifdef USE_SHADOWMAP
uniform highp sampler2DArray uRidgeAtlas;
uniform vec4 uRidgeSun;
uniform float uRidgeInverseRange;
vec2 millosRidgeLight( vec3 p ) {
  if (uRidgeSun.w <= 0.0) return vec2(1.0);
  vec2 uv = p.xz / ${(STEP * SIZE).toFixed(1)} + 0.5;
  float edge = max(abs(p.x), abs(p.z));
  if (edge >= ${(STEP * HALF).toFixed(1)}) return vec2(1.0);
  float a = floor(uRidgeSun.x);
  vec4 sampleA = textureLod(uRidgeAtlas, vec3(uv, a), 0.0);
  vec4 sampleB = textureLod(uRidgeAtlas, vec3(uv, mod(a + 1.0, ${SECTORS.toFixed(1)})), 0.0);
  vec4 h = mix(sampleA, sampleB, fract(uRidgeSun.x));
  float above = max(0.0, p.y - (h.b * 80.0 - 16.0));
  float horizon = max(h.r - above * h.g / ${STEP.toFixed(1)}, uRidgeSun.z - p.y * uRidgeInverseRange);
  float sun = smoothstep(-0.024, 0.024, uRidgeSun.y - horizon);
  float weight = uRidgeSun.w * (1.0 - smoothstep(${(STEP * (HALF - 2)).toFixed(1)}, ${(STEP * HALF).toFixed(1)}, edge));
  return mix(vec2(1.0), vec2(sun, h.a), weight);
}
#endif
`;
