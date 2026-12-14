/**
 * Layered sky clouds: tiling value-noise field, coverage masking, sun-side
 * silvering.
 *
 * WHAT IT REPLACES. The analytic sky drew "clouds" from six sin/cos terms
 * evaluated straight on the view direction. A unit direction spans [-1, 1], so
 * at frequencies 12 to 38 that is two to six cycles across the ENTIRE sky - an
 * interference lattice, not cloud shapes - and a band mask deliberately erased
 * it at the zenith, where clouds should be densest. The final blend capped at
 * `1.0 * 1.0 * 0.2 * 0.78 = 0.156`, so clear weather could never produce more
 * than a 15% tint. The sky was, in practice, an empty gradient.
 *
 * WHY A TEXTURE AND NOT A RUNTIME FBM. The dome covers essentially the whole
 * screen every frame, so its fragment cost is paid at full resolution. Two
 * mipmapped texture fetches are cheaper than the sixteen `sin()` calls that
 * ship today, and far cheaper than a per-pixel fbm loop. The octaves are
 * collapsed into the texture once, on the CPU, at module scope.
 *
 * THE SEAM. Commit ff00221 fixed a hard vertical line splitting the sky: the
 * old mapping used `theta = atan(dir.z, dir.x)`, which has a branch cut at the
 * -x meridian where theta jumps from +PI to -PI, and noise is not periodic
 * across that jump. The direction vector itself is continuous everywhere, so
 * this module keeps that commit's fix - project from `dir.xz` with a continuous elevation denominator -
 * and adds the second requirement the projection implies: because the
 * projection walks off the edge of the texture, the noise ITSELF has to tile,
 * or `RepeatWrapping` reintroduces a seam of its own. Hence the wrapped lattice
 * below, pinned by `__tests__/skyClouds.test.ts`.
 *
 * COVERAGE, NOT OPACITY. `cloudAmount` used to scale the blend, so overcast
 * weather produced a thicker uniform haze. Here it moves a THRESHOLD instead:
 * clear weather yields sparse but genuinely opaque cumulus, and storms close
 * the sky over. That is the difference between weather you can see and weather
 * you can only measure.
 */

import * as THREE from 'three';
import type { GraphicsQuality, PerfDebugSettings } from '../stores/graphicsStore';
import { RIDGE_LIGHT_GLSL, ridgeUniforms } from './ridgeLight';

export const CLOUD_NOISE_SIZE = 256;

/** Resolve the live preset every frame so an adaptive downgrade also drops the march. */
export function cloudVolumeSteps(
  quality: GraphicsQuality,
  mode: string | null,
  deck: number,
  debug: Pick<PerfDebugSettings, 'disableCloudVolume' | 'denseCloudVolume'>
): 0 | 4 | 8 {
  if (quality === 'low' || mode === 'flat' || debug.disableCloudVolume || deck >= 0.999) return 0;
  if (quality === 'medium' && mode !== 'volume') return 0;
  return debug.denseCloudVolume ? 8 : 4;
}

/** Lattice frequency and weight per octave. Frequencies must divide the size. */
const CLOUD_OCTAVES: readonly (readonly [number, number])[] = [
  [4, 0.5],
  [8, 0.26],
  [16, 0.15],
  [32, 0.09],
];

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

/**
 * Integer lattice hash, wrapped to the octave frequency.
 *
 * The wrap is the entire reason the field tiles: lattice cell `f` is the same
 * cell as `0`, so the interpolated value at u = 1 equals the value at u = 0.
 */
function latticeHash(ix: number, iy: number, frequency: number, seed: number): number {
  const x = ((ix % frequency) + frequency) % frequency;
  const y = ((iy % frequency) + frequency) % frequency;
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function valueNoise(u: number, v: number, frequency: number, seed: number): number {
  const x = u * frequency;
  const y = v * frequency;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = latticeHash(ix, iy, frequency, seed);
  const n10 = latticeHash(ix + 1, iy, frequency, seed);
  const n01 = latticeHash(ix, iy + 1, frequency, seed);
  const n11 = latticeHash(ix + 1, iy + 1, frequency, seed);
  const top = n00 + (n10 - n00) * sx;
  const bottom = n01 + (n11 - n01) * sx;
  return top + (bottom - top) * sy;
}

/**
 * Build the tiling field and stretch it to fill [0, 1].
 *
 * Summed octaves cluster hard around 0.5, which would make the coverage
 * threshold operate on the steepest part of the distribution and turn a small
 * weather change into an all-or-nothing sky. Remapping against the measured
 * extent restores usable range on both sides of the threshold.
 */
/**
 * Billows: inverted cellular (Worley F1) distance on a wrapped lattice, so the
 * cloud outline is a run of rounded lobes rather than value noise's smooth
 * blob. `frequency` cells per tile; the wrap keeps it tiling like the rest.
 */
function billowNoise(u: number, v: number, frequency: number, seed: number): number {
  const x = u * frequency;
  const y = v * frequency;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let nearest = Infinity;
  for (let oy = -1; oy <= 1; oy += 1) {
    for (let ox = -1; ox <= 1; ox += 1) {
      const cx = ix + ox;
      const cy = iy + oy;
      const px = cx + 0.15 + 0.7 * latticeHash(cx, cy, frequency, seed);
      const py = cy + 0.15 + 0.7 * latticeHash(cx, cy, frequency, seed + 977);
      const distance = (px - x) * (px - x) + (py - y) * (py - y);
      if (distance < nearest) nearest = distance;
    }
  }
  return 1 - Math.min(1, Math.sqrt(nearest) / 0.85);
}

/**
 * CUMULUS, NOT FOG. The field is a coverage term (the octaves below, which
 * decide where cloud is) with cellular billows layered on its upper half, so
 * the threshold cuts a cauliflower outline of rounded lobes and the cores
 * gather density for the thickness shading. Value noise alone thresholded to
 * smooth soap-film streaks (the baseline overview).
 */
const CLOUD_BILLOWS: readonly (readonly [number, number])[] = [
  [8, 0.55],
  [16, 0.3],
  [32, 0.15],
];

function buildCloudNoise(size: number): Float32Array {
  const data = new Float32Array(size * size);
  let minimum = Infinity;
  let maximum = -Infinity;
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      let coverage = 0;
      for (let octave = 0; octave < CLOUD_OCTAVES.length; octave += 1) {
        const [frequency, weight] = CLOUD_OCTAVES[octave];
        coverage += valueNoise(u, v, frequency, octave * 7 + 3) * weight;
      }
      let billows = 0;
      for (let octave = 0; octave < CLOUD_BILLOWS.length; octave += 1) {
        const [frequency, weight] = CLOUD_BILLOWS[octave];
        billows += billowNoise(u, v, frequency, octave * 13 + 41) * weight;
      }
      // Billows count only where coverage already leans toward cloud, so the
      // clear sky between banks stays clean.
      const lean = Math.max(0, Math.min(1, (coverage - 0.38) / 0.24));
      const sum = coverage + (billows - 0.45) * 0.34 * lean;
      data[y * size + x] = sum;
      if (sum < minimum) minimum = sum;
      if (sum > maximum) maximum = sum;
    }
  }
  const span = maximum - minimum || 1;
  for (let index = 0; index < data.length; index += 1) {
    data[index] = (data[index] - minimum) / span;
  }
  return data;
}

const cloudNoiseData = buildCloudNoise(CLOUD_NOISE_SIZE);

/**
 * CPU twin of the GPU fetch: wrapped bilinear sample of the same array.
 *
 * Exported so anything that needs the cloud field OFF the GPU - cloud shadows
 * on the key light being the obvious one - reads the identical data and cannot
 * drift out of sync with what the sky is drawing.
 */
export function sampleCloudNoise(u: number, v: number): number {
  const size = CLOUD_NOISE_SIZE;
  const x = u * size;
  const y = v * size;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const wrap = (value: number): number => ((value % size) + size) % size;
  const x0 = wrap(ix);
  const y0 = wrap(iy);
  const x1 = wrap(ix + 1);
  const y1 = wrap(iy + 1);
  const n00 = cloudNoiseData[y0 * size + x0];
  const n10 = cloudNoiseData[y0 * size + x1];
  const n01 = cloudNoiseData[y1 * size + x0];
  const n11 = cloudNoiseData[y1 * size + x1];
  const top = n00 + (n10 - n00) * fx;
  const bottom = n01 + (n11 - n01) * fx;
  return top + (bottom - top) * fy;
}

/**
 * Coverage threshold for a given cloud amount.
 *
 * Shared by the shader and by any CPU consumer, so "is this direction inside a
 * cloud" has exactly one answer. Inverted on purpose: more cloud means a LOWER
 * threshold, so more of the field passes.
 */
export function cloudCoverThreshold(cloudAmount: number): number {
  return 0.7 + (0.24 - 0.7) * clamp01(cloudAmount);
}

let cloudNoiseTexture: THREE.DataTexture | null = null;

/** Lazily upload the field as a tiling single-channel texture. */
export function getCloudNoiseTexture(): THREE.DataTexture {
  if (cloudNoiseTexture) return cloudNoiseTexture;
  const bytes = new Uint8Array(cloudNoiseData.length);
  for (let index = 0; index < cloudNoiseData.length; index += 1) {
    bytes[index] = Math.round(clamp01(cloudNoiseData[index]) * 255);
  }
  const texture = new THREE.DataTexture(bytes, CLOUD_NOISE_SIZE, CLOUD_NOISE_SIZE, THREE.RedFormat);
  texture.name = 'MillOS Cloud Noise';
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  // Raw scalar coverage, not colour. Tagging it sRGB would gamma-decode the
  // mask and push every cloud edge in the sky toward transparent.
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  cloudNoiseTexture = texture;
  return texture;
}

// Project the same noise field that the sky sees along the solar ray. One
// prefiltered fetch per receiver: no new light, shadow pass or texture upload.
// xy = phase at ground zero, z = coverage threshold, w = direct light lost.
const cloudPatch = { value: new THREE.Vector4() };
const cloudSlope = { value: new THREE.Vector2() };
const CLOUD_PERIOD = 440;

/** Keep the weather's wind speed without re-scaling the entire history of
 * the mill when it changes. Clock seeks start at their deterministic phase. */
export class CloudClock {
  private minutes = NaN;
  private phase = 0;

  sample(minutes: number, wind: number) {
    const elapsed = minutes - this.minutes;
    const rate = 0.35 + wind * 1.15;
    this.phase = elapsed >= 0 && elapsed < 5 ? this.phase + elapsed * rate : minutes * rate;
    this.minutes = minutes;
    return this.phase;
  }
}

export function updateCloudShadow(
  sun: THREE.Vector3,
  drift: THREE.Vector2,
  amount: number,
  deck: number,
  enabled: boolean
) {
  const scale = 0.715 / (Math.max(sun.y, 0) + 0.12);
  const strength = enabled ? 0.58 * THREE.MathUtils.smoothstep(sun.y, 0.04, 0.24) * (1 - deck) : 0;
  cloudPatch.value.set(
    drift.x + sun.x * scale,
    drift.y + sun.z * scale,
    cloudCoverThreshold(amount),
    strength
  );
  const slope = -1 / (CLOUD_PERIOD * Math.max(sun.y, 0.15));
  cloudSlope.value.set(sun.x * slope, sun.z * slope);
}

export function injectCloudShadow(shader: THREE.WebGLProgramParametersWithUniforms) {
  if (shader.uniforms.uCloudPatch === cloudPatch) return;
  Object.assign(shader.uniforms, ridgeUniforms);
  shader.uniforms.uCloudPatch = cloudPatch;
  shader.uniforms.uCloudSlope = cloudSlope;
  shader.uniforms.uCloudField = { value: getCloudNoiseTexture() };
  shader.fragmentShader =
    /* glsl */ `
#define MILLOS_CLOUD_RECEIVER
${RIDGE_LIGHT_GLSL}
uniform sampler2D uCloudField;
uniform vec4 uCloudPatch;
uniform vec2 uCloudSlope;
float millosCloudSun( vec3 viewPos ) {
  if ( uCloudPatch.w <= 0.0 ) return 1.0;
  vec3 p = ( viewPos - viewMatrix[3].xyz ) * mat3( viewMatrix );
  vec2 uv = p.xz / ${CLOUD_PERIOD.toFixed(1)} + uCloudSlope * p.y + uCloudPatch.xy;
  float field = textureLod( uCloudField, uv, 2.4 ).r;
  return 1.0 - uCloudPatch.w * smoothstep( -0.075, 0.115, field - uCloudPatch.z );
}
` + shader.fragmentShader;
}

/**
 * Cloud-top plane over cloud-base plane. Fair-weather cumulus stand about as
 * tall as their base is high; 1.16 keeps the towers' parallax within a cloud
 * width at the 4-10 degree elevations the exterior cameras see.
 */
export const CLOUD_TOWER_SCALE = 1.16;

/**
 * Fragment-stage cloud layer.
 *
 * Expects `uCloudNoise` (sampler2D), `uCloudDrift` and `uCirrusDrift` (vec2,
 * pre-wrapped to [0,1) on the CPU so long sessions cannot lose texture-space
 * precision), `uCloudLit`, `uCloudShadow` and `uSunTint` (vec3).
 *
 * Returns rgb = lit cloud colour, a = coverage to blend over the sky.
 */
export const SKY_CLOUD_GLSL = /* glsl */ `
uniform sampler2D uCloudNoise;
uniform vec2 uCloudDrift;
uniform vec2 uCirrusDrift;
uniform vec3 uCloudLit;
uniform vec3 uCloudShadow;
uniform float uAtmClouds;
uniform int uVolumeSteps;

// March through a finite bank, front to back. The coarse field determines
// tower height; sheared finer noise erodes the shoulders. One offset sample
// towards the sun estimates optical depth above each occupied point.
vec4 millosCloudVolume( vec2 uv, vec3 dir, vec3 sun, vec3 tint, float cover ) {
  float stepSize = 1.0 / float( uVolumeSteps );
  vec2 span = dir.xz * ( 0.040 / ( 0.22 + dir.y ) );
  vec2 lightStep = sun.xz * 0.034;
  float through = 1.0;
  float light = 0.0;
  float forward = pow( max( dot( dir, sun ), 0.0 ), 8.0 );
  for ( int i = 0; i < 8; ++i ) {
    if ( i >= uVolumeSteps || through < 0.025 ) break;
    float h = ( float( i ) + 0.5 ) * stepSize;
    vec2 q = uv + ( h - 0.5 ) * span;
    float body = textureLod( uCloudNoise, q, 0.65 ).r;
    float detail = textureLod( uCloudNoise, q * 4.0 + vec2( 0.12, -0.08 ) * h, 0.8 ).r;
    float density = body - cover + (detail - 0.5) * 0.24 + 0.052 - 0.48 * (h-0.42) * (h-0.42);
    float alpha = 1.0 - exp2( -stepSize * 7.0 * smoothstep(0.0, 0.17, density) );
    float above = textureLod( uCloudNoise, q + lightStep, 1.45 ).r - cover;
    float sunlit = exp2( -max(0.0, above + 0.06 - h * 0.12) * 8.0 );
    light += through * alpha * (0.14 + 0.36 * h + 0.62 * sunlit);
    through *= 1.0 - alpha;
  }
  float opacity = 1.0 - through;
  vec3 colour = mix( uCloudShadow, uCloudLit, light / max(0.001, opacity) );
  colour += tint * forward * through * 0.95;
  return vec4( colour, opacity * smoothstep(0.0, 0.075, dir.y) );
}

vec4 millosSkyClouds( vec3 dir, float cloudAmount, vec3 sunDir, vec3 sunTint ) {
	// Branch-cut-free projection compresses distant banks toward the horizon.
	vec2 p = dir.xz / ( abs( dir.y ) + 0.12 ) * 0.65;

	vec2 cloudUv = p * 1.1 + uCloudDrift;
	float cover = mix( ${cloudCoverThreshold(0).toFixed(2)}, ${cloudCoverThreshold(1).toFixed(2)}, clamp( cloudAmount, 0.0, 1.0 ) );
	if ( uVolumeSteps > 0 ) {
		if ( dir.y <= 0.0 ) return vec4(0.0);
		return millosCloudVolume( cloudUv, dir, sunDir, sunTint, cover );
	}
	float cumulus = texture2D( uCloudNoise, cloudUv ).r;
	// Cirrus is combed out by the wind aloft: the tap is stretched along one
	// axis (uAtmClouds), so the veil runs in long streaks converging on the
	// horizon instead of a second layer of round blots.
	vec2 cirrusScale = mix( vec2( 0.19 ), vec2( 0.07, 0.3 ), uAtmClouds );
	float cirrus = texture2D( uCloudNoise, p * cirrusScale + uCirrusDrift + vec2( 0.37, 0.11 ) ).r;
	float shape = cumulus * 0.78 + cirrus * 0.22;

	// COVERAGE, not opacity: the threshold moves, the blend stays near opaque.
	float mask = smoothstep( cover, cover + 0.09, shape );

	// CUMULUS HAVE HEIGHT (uAtmClouds). The field above is where a ray from
	// the ground meets the cloud BASE plane. The same ray meets a plane
	// ${CLOUD_TOWER_SCALE.toFixed(2)}x higher farther out (uv scales with distance), and where only the
	// thick cores reach that plane the ray sees a cloud's lit side and top. A
	// base hit hides what is behind it, so overhead you see flat grey bases and
	// toward the horizon the banks stack up as sunlit towers over darker
	// bases: the perspective of a real cumulus field, for one extra tap.
	vec2 towerUv = p * ${(1.1 * CLOUD_TOWER_SCALE).toFixed(3)} + uCloudDrift;
	float towerField = texture2D( uCloudNoise, towerUv ).r * 0.78 + cirrus * 0.22;
	float tower = smoothstep( cover + 0.07, cover + 0.2, towerField ) * uAtmClouds;

	// The projection already pinches toward the zenith, so only the horizon
	// needs a fade, and it has to be SHALLOW. A cut at 0.14 looks reasonable in
	// isolation and is wrong for this scene: the overview camera pitches 23
	// degrees down, so its entire visible sky band sits below 0.16 elevation and
	// a 0.14 fade deletes every cloud from the money shot. Real cloud decks run
	// all the way to the horizon, compressed - which is exactly what the
	// projection already does.
	float horizonFade = smoothstep( -0.06, 0.045, dir.y );
	mask *= horizonFade;
	tower *= horizonFade;

	float mu = max( dot( dir, sunDir ), 0.0 );

	// Shape-dependent self-shading makes each bank read as volume even away
	// from the sun. One offset tap lights its sunward slope; thicker cores shade.
	// With the towers the tap moves to the tower plane, where the lit faces are.
	vec2 sunward = sunDir.xz / max( length( sunDir.xz ), 0.01 );
	vec2 slopeUv = mix( cloudUv, towerUv, uAtmClouds );
	float slopeBase = mix( cumulus, towerField, uAtmClouds );
	float slope = texture2D( uCloudNoise, slopeUv + sunward * 0.008 ).r - slopeBase;
	float thickness = smoothstep( cover, cover + 0.28, shape );
	float faceLight = clamp( 0.80 - thickness * 0.28 + slope * 3.0, 0.32, 0.96 );
	vec3 lit = mix( uCloudShadow, uCloudLit, faceLight );
	// Sides and tops: bright, lit from the sunward slope, hardly self-shaded.
	vec3 towerLit = mix( uCloudShadow, uCloudLit, clamp( 0.9 + slope * 3.2, 0.55, 1.0 ) );
	// Bases: flat, grey and darkest under thick cores, paler at thin edges
	// where light comes through.
	vec3 baseLit = mix( uCloudShadow, uCloudLit, 0.22 + 0.5 * ( 1.0 - thickness ) );
	vec3 volumeLit = mix( towerLit, baseLit, mask / max( mask + tower * ( 1.0 - mask ), 0.001 ) );
	lit = mix( lit, volumeLit, uAtmClouds );
	mask = mask + ( 1.0 - mask ) * tower;

	// Silver lining. rim is high exactly where the field is just BELOW the
	// coverage threshold, i.e. at the ragged edge of a cloud, so the blow-out
	// lands on edges facing the sun instead of on whole cloud bodies.
	float rim = 1.0 - smoothstep( cover, cover + 0.05, shape );
	float lowSun = ( 1.0 - smoothstep( 0.06, 0.42, sunDir.y ) ) * smoothstep( -0.04, 0.04, sunDir.y );
	lit += sunTint * ( rim * mask * pow( mu, 9.0 ) * 1.22 + lowSun * mask * pow( mu, 2.2 ) * 0.24 );
	// A low sun lights cloud from the side and below: warm bases and towers on
	// the sun's half of the sky at golden hour, none at noon (lowSun is 0).
	lit += sunTint * lowSun * mask * ( 0.18 + 0.42 * pow( mu, 1.6 ) ) * uAtmClouds;

	// High-altitude wispy cirrus streaks reuse the existing cirrus tap (zero
	// extra fetches), softening empty clear-sky domes and catching warm dawn/dusk glow.
	float cirrusVeil = smoothstep( 0.58, 0.86, cirrus ) * smoothstep( 0.01, 0.14, dir.y ) * ( 1.0 - smoothstep( 0.48, 0.88, dir.y ) ) * ( 1.0 - mask ) * 0.44;
	vec3 cirrusLit = mix( uCloudLit, mix( uCloudLit, sunTint, 0.52 ), lowSun * ( 0.45 + 0.55 * pow( mu, 2.0 ) ) );
	float totalAlpha = clamp( mask * 0.92 + cirrusVeil, 0.0, 0.96 );
	vec3 finalLit = mix( lit, cirrusLit, cirrusVeil / max( totalAlpha, 0.001 ) );

	return vec4( finalLit, totalAlpha );
}
`;

/**
 * Neutral photographic cumulus detail, shared for the scene lifetime. The
 * procedural field remains active until the image has actually loaded.
 * Working if a failed atlas request leaves the existing weather sky intact,
 * and every graphics tier shares one colour-correct RGBA upload.
 */
interface CumulusAtlas {
  texture: THREE.Texture;
  ready: { value: number };
}
let cumulusAtlas: CumulusAtlas | null = null;
export function getCumulusAtlas(): CumulusAtlas {
  if (cumulusAtlas) return cumulusAtlas;
  const ready = { value: 0 };
  const texture = new THREE.TextureLoader().load(
    `${import.meta.env.BASE_URL}textures/clouds-cumulus-v1.png`,
    () => {
      ready.value = 1;
    },
    undefined,
    () => {
      ready.value = 0;
    }
  );
  texture.name = 'MillOS Cumulus Atlas';
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  cumulusAtlas = { texture, ready };
  return cumulusAtlas;
}

/**
 * One extra texture fetch, no extra geometry or draw call. Longitude repeats
 * an integer number of times and its random seeds use the wrapped column,
 * so both sides of atan's branch cut sample the same cell and atlas texel.
 * The cells fade before the polar singularity. The original projection still
 * supplies cirrus, the zenith, overcast weather and the loading fallback.
 */
export const CUMULUS_ATLAS_GLSL = /* glsl */ `
uniform sampler2D uCloudAtlas;
uniform float uCloudAtlasReady;

vec4 millosCumulusBanks( vec3 dir, float amount, vec3 sunDir, vec3 sunTint ) {
  // Derivatives precede every direction-dependent return. Different atlas cells
  // must not become a gigantic mip footprint at fract()/tile/azimuth seams.
  // Working if minified cloud cutouts keep their alpha without rectangular cards.
  vec3 directionDx = dFdx( dir );
  vec3 directionDy = dFdy( dir );
  float radialSquared = max( dot( dir.xz, dir.xz ), 0.00001 );
  float longitudeScale = 14.0 / ( 6.28318530718 * radialSquared );
  vec2 gridDx = vec2( ( dir.x * directionDx.z - dir.z * directionDx.x ) * longitudeScale, directionDx.y * 7.2 );
  vec2 gridDy = vec2( ( dir.x * directionDy.z - dir.z * directionDy.x ) * longitudeScale, directionDy.y * 7.2 );
  if ( uCloudAtlasReady < 0.5 || dir.y < -0.02 || dir.y > 0.90 ) return vec4( 0.0 );
  // Integer repeat count and wrapped cell seeds close the azimuth branch cut.
  float longitude = atan( dir.z, dir.x ) / 6.28318530718;
  vec2 grid = vec2( longitude * 14.0 + uCloudDrift.x * 14.0, dir.y * 7.2 );
  float column = mod( floor( grid.x ), 14.0 );
  float columnSeed = fract( sin( column * 127.1 + 311.7 ) * 43758.5453 );
  grid.y += ( columnSeed - 0.5 ) * 0.55;
  vec2 cell = floor( grid );
  float seed = fract( sin( column * 127.1 + cell.y * 311.7 ) * 43758.5453 );
  float chosen = floor( fract( seed * 7.131 ) * 4.0 );
  vec2 tile = vec2( mod( chosen, 2.0 ), floor( chosen / 2.0 ) );
  float size = 0.96 + fract( seed * 13.21 ) * 0.78;
  vec2 local = ( fract( grid ) - 0.5 ) * size + 0.5;
  local.y += ( fract( seed * 23.17 ) - 0.5 ) * 0.22;
  float mirror = step( 0.5, fract( seed * 17.13 ) );
  local.x = mix( local.x, 1.0 - local.x, mirror );
  float bounds = step( 0.0, local.x ) * step( local.x, 1.0 ) * step( 0.0, local.y ) * step( local.y, 1.0 );
  vec2 atlasScale = vec2( 1.0 - 2.0 * mirror, 1.0 ) * size * 0.5;
  vec4 cloud = textureGrad( uCloudAtlas, ( tile + clamp( local, 0.002, 0.998 ) ) * 0.5, gridDx * atlasScale, gridDy * atlasScale );
  float coverageWeight = smoothstep( seed - 0.12, seed + 0.12, 0.18 + amount * 0.88 );
  float alpha = cloud.a * bounds * coverageWeight * smoothstep( -0.02, 0.045, dir.y ) * ( 1.0 - smoothstep( 0.58, 0.90, dir.y ) ) * uCloudAtlasReady;
  alpha *= mix( 0.58, 1.0, smoothstep( 0.04, 0.24, dir.y ) );
  float light = pow( clamp( ( cloud.r - 0.20 ) / 0.80, 0.0, 1.0 ), 0.94 );
  vec3 colour = mix( uCloudShadow, uCloudLit, light );
  float mu = max( dot( dir, sunDir ), 0.0 );
  float lowSun = ( 1.0 - smoothstep( 0.06, 0.42, sunDir.y ) ) * smoothstep( -0.04, 0.04, sunDir.y );
  colour += sunTint * ( pow( mu, 9.0 ) * ( 1.0 - cloud.a ) * 0.52 + lowSun * pow( mu, 2.0 ) * ( 0.20 + 0.32 * ( 1.0 - light ) ) );
  return vec4( colour, alpha );
}

`;
