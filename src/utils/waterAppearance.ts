import * as THREE from 'three';
import { RAIN_FAR, RAIN_RING_STRENGTH, RAIN_RINGS_GLSL } from '../shaders/rainRings';
import { visualTerm } from '../runtime/visualTerms';
import { CANAL_FOOTBRIDGE_ACCESS } from '../constants/publicRealmLayout';

/** The canal crossing lamps' lenses: CANAL_CROSSING_LAMPS (ExteriorLighting.tsx) at lens height. */
const CANAL_CROSSING_LENSES = [-1, 1].map((side): [number, number, number] => {
  const bridge = CANAL_FOOTBRIDGE_ACCESS;
  const edge = side < 0 ? bridge.minX : bridge.maxX;
  return [
    edge + side * (bridge.steps * bridge.going + 1.5),
    4.1,
    bridge.z + bridge.halfWidth + 0.75,
  ];
});

/**
 * Inland water: metres of swell and independent micro-slope, never slowed ocean waves.
 *
 * `speed` scales every travelling term's rate against WATER_VISUAL_TIME, which
 * is render seconds. At 0.38 / 0.085 / 0.065 / 0.025 the lake's main ripple
 * train took 60 s per cycle and its bed caustics 30-60 s, so water read as a
 * still print even on the right clock (2026-11-07). These values give the lake
 * an 8 s main ripple cycle and a 4-8 s caustic one, a river about twice that, and a
 * pond that still breathes (its slope 0.055 -> 0.12, still under the canal's).
 * Pond speed stays a multiple of 0.025 for NaturalDuckPond's wrap period.
 * `drift` (m/s) carries the whole ripple field down `flowDirection`, so moving
 * water reads as flowing rather than as chop travelling both ways.
 * Working if every body visibly moves within two seconds of watching it.
 */
export const WATER_PROFILES = {
  river: {
    speed: 0.9,
    drift: 0.45,
    waveHeight: 0.012,
    rippleStrength: 0.48,
    roughness: 0.14,
    shoreFoam: 0.12,
  },
  canal: {
    speed: 0.4,
    drift: 0.03,
    waveHeight: 0.002,
    rippleStrength: 0.28,
    roughness: 0.075,
    shoreFoam: 0,
  },
  lake: {
    speed: 0.5,
    drift: 0,
    waveHeight: 0.004,
    rippleStrength: 0.25,
    roughness: 0.1,
    shoreFoam: 0,
  },
  pond: {
    speed: 0.35,
    drift: 0,
    waveHeight: 0.0005,
    rippleStrength: 0.15,
    roughness: 0.065,
    shoreFoam: 0,
  },
  fountain: {
    speed: 0.7,
    drift: 0,
    waveHeight: 0.001,
    rippleStrength: 0.7,
    roughness: 0.18,
    shoreFoam: 0,
  },
} as const;

export type WaterKind = keyof typeof WATER_PROFILES;

/**
 * Sky weight of the analytic water reflection, as a function of N.V.
 *
 * Schlick's fifth power is the physical curve, and at the 18-25 degree views
 * every site camera has of the pond and canal it leaves 8-15% sky: the water
 * read as a flat dark-centre gel (water/village, final-med-12). A cubic keeps
 * water's 2% head-on floor and lets the far bank take the sky first.
 * Working if water lightens toward the far bank at noon and stays dark overhead.
 */
export const WATER_FRESNEL_EXPONENT = 3;
/**
 * The physical curve, kept where no metre-scale ripple is drawn (Low). The
 * cubic stands in for the tilted normals of that ripple; on an unbroken
 * mirror it laid 23% sky over the whole pond at the water camera's ~23 degree
 * view and erased the deep centre (final-low-12 against base-low-12).
 * Working if the Low pond keeps a dark centre and Medium is unchanged.
 */
export const WATER_FRESNEL_EXPONENT_FLAT = 5;
export function waterFresnel(normalDotView: number, rippleDetail = 1): number {
  const facing = Math.min(1, Math.max(0, normalDotView));
  const detail = Math.min(1, Math.max(0, rippleDetail));
  const exponent =
    WATER_FRESNEL_EXPONENT_FLAT + (WATER_FRESNEL_EXPONENT - WATER_FRESNEL_EXPONENT_FLAT) * detail;
  return Math.min(0.95, Math.max(0.02, 0.02 + 0.98 * (1 - facing) ** exponent));
}

/**
 * Mirrored cloud deck and cat's paws on Medium and up (`WATER_SKY_DETAIL`).
 * `deckScale` maps the reflected ray's deck offset (x/y, z/y) to noise cells,
 * `cloud` thresholds the deck noise (cover shifts it), `cloudWeight` is the
 * mirrored cloud's share of the sky colour; `pawScale` is gust cells per metre
 * (about 14 m patches), `paw` thresholds them and `pawReflectance` is the sky
 * weight a full patch adds at 0.5 wind.
 */
export const WATER_SKY_DETAIL_PROFILE = {
  /**
   * The ray meets the deck at xz / (y + deckLift): smooth at every elevation.
   * The former max(y, 0.12) floor kinked the mapping and, under a 0.28-wide
   * cloud ramp at 0.55 weight, printed a hard diagonal edge across the pond
   * (final4-med-12 water).
   */
  deckLift: 0.25,
  deckScale: 3.2,
  /**
   * The deck is a finite height above the water, so the mirrored point moves
   * with the reflection point as well as the reflected direction: a world term
   * of deckScale / deckHeightMetres cells per metre. On direction alone a 12 m
   * canal seen from 70-150 m mirrored one uniform patch of deck along its whole
   * 220 m (final5-med-12 village).
   */
  deckHeightMetres: 200,
  cloud: [0.42, 0.86],
  cloudWeight: 0.38,
  /**
   * The deck's weight on a bounded radial surface (lake, ponds). Its cells are
   * the lake's own size, so at 0.38 one cloud-free cell read as a dark smudge
   * at the centre beside cloud-lit water (92 against 74 sRGB luma), and the
   * high-Fresnel far side printed near-white clouds (final6-med-12 water). The
   * canal crosses many cells along its 220 m and keeps `cloudWeight`.
   */
  radialCloudWeight: 0.19,
  pawScale: 0.07,
  paw: [0.45, 0.85],
  pawReflectance: 0.07,
  /**
   * `watCloudTrue`: the mirrored deck and cloud band keep `clearShare` of their
   * weight under a clear sky (cover 0.2), all of it from `cover[1]` up. The
   * clear sky holds a faint high field, and the water mirrored white cumulus
   * the sky above it did not hold (D-134).
   */
  clearShare: 0.22,
  cover: [0.25, 0.6],
} as const;

/**
 * Natural body for the lake, pond and canal on Medium and up: `weight` of the
 * way from the authored cyan toward `tint` (normalised to unit luminance) at
 * the same luminance. final4-med-12 rubric: "saturated cyan"; round 5's olive
 * at 0.7 read muddy at dawn and dusk (final5-med-06, 18:30), so the tint is a
 * muted blue-green between the two.
 */
export const WATER_NATURAL_PROFILE = {
  weight: 0.55,
  tint: [0.68, 1.08, 0.78],
  /**
   * Still water's deep end moves this far toward the shallows (Medium and
   * up). The lake's #143b48 deep is a sixth of its shallows' luminance, so the
   * fully deep core read as a dark smudge at noon beside water still on the
   * depth ramp (land7-med-12: sRGB luma 74 against 88; round 5 82 against 83).
   */
  deepLift: 0.19,
} as const;

/** CPU mirror of the still-water deep end on Medium, before the natural shift. */
export function stillWaterDeepBody(deep: THREE.Color, shallow: THREE.Color): THREE.Color {
  return deep.lerp(shallow, WATER_NATURAL_PROFILE.deepLift);
}

/** CPU mirror of the shader's natural-body shift, on a linear colour. */
export function naturalWaterBody(colour: THREE.Color, weight: number): THREE.Color {
  const luma = colour.r * 0.2126 + colour.g * 0.7152 + colour.b * 0.0722;
  const [r, g, b] = WATER_NATURAL_PROFILE.tint;
  const tintLuma = r * 0.2126 + g * 0.7152 + b * 0.0722;
  return colour.lerp(new THREE.Color(r, g, b).multiplyScalar(luma / tintLuma), weight);
}

/**
 * Far-bank reflection on bounded water (Medium and up). The reflected ray is
 * walked to the shore (`bankRadii`, metres: an ellipse, or straight walls
 * across U on a `crossOnly` canal); where it has risen less than the bank it
 * sees bank rather than sky, and the reflected sky darkens to `shade` at the
 * same hue. The bank's height is `bankMetres`, wandering by `bankVariation`
 * along the shore and broken by a finer reed and shrub term (`reedVariation`
 * at `reedScale`); the darkening ramps over `ramp` x that height. Round 5 put
 * a constant olive-green there over a 0.8 m ramp: a flat teal band along the
 * far shore (final5-med-06, 18:30, 22:00 water).
 */
export const WATER_BANK_PROFILE = {
  bankMetres: 2.65,
  bankVariation: 0.4,
  reedVariation: 0.35,
  reedScale: 9,
  ramp: [0.3, 1.7],
  shade: 0.14,
} as const;

/** CPU mirror of the bank term on the reflected colour: darker, same hue. */
export function waterBankReflection(reflected: THREE.Color, bankHit: number): THREE.Color {
  const hit = Math.min(1, Math.max(0, bankHit));
  return reflected.multiplyScalar(1 + (WATER_BANK_PROFILE.shade - 1) * hit);
}

/**
 * CPU mirror of the mirrored-cloud deck coordinate (time term omitted): the
 * reflected direction projected onto the deck plus the reflection point's own
 * offset under it.
 */
export function waterDeckCoord(
  reflected: THREE.Vector3,
  worldX: number,
  worldZ: number
): THREE.Vector2 {
  const { deckLift, deckScale, deckHeightMetres } = WATER_SKY_DETAIL_PROFILE;
  const perMetre = Number((deckScale / deckHeightMetres).toFixed(4));
  const lift = reflected.y + deckLift;
  return new THREE.Vector2(
    (reflected.x / lift) * deckScale + worldX * perMetre,
    (reflected.z / lift) * deckScale + worldZ * perMetre
  );
}

/**
 * Night sheen on still water (lake, pond, canal; Medium and up). Steep views
 * reflect the zenith, nearly black at night, over a body lit at 14%: the lake
 * centre went near-black at 22:00 (final5-med-22 water). After dark the
 * reflectance keeps `floor` and the reflection leans `horizon` of the way to
 * the night horizon's glow. Full below daylight[0], none above daylight[1]
 * (18:30 is 0.23, 19:00 is 0.046).
 */
export const WATER_NIGHT_PROFILE = {
  floor: 0.16,
  horizon: 0.5,
  daylight: [0.0, 0.3],
  /**
   * `watNightMirror`: the floor and horizon lean above made still water a pale
   * milky sheet at 22:00 (the canal 14/24/37 from `yard`, the river 21/34/51 in
   * `overview`), brighter than everything round it. Under the term the floor
   * is `floor`, the lean `horizon`, and the whole night mirror (rivers too) is
   * `dim` of the sky it reflects (n2: canal from `village` luma 23 -> 17, the
   * yard's river 19 -> 15).
   */
  // dim 0.6 took the village canal from luma 25 to 16, a black strip (n1).
  mirror: { floor: 0.05, horizon: 0.2, dim: 0.75 },
} as const;

/** Reflectance floor of the night sheen at a daylight value. */
export function waterNightSheen(daylight: number): number {
  const [start, end] = WATER_NIGHT_PROFILE.daylight;
  return WATER_NIGHT_PROFILE.floor * (1 - THREE.MathUtils.smoothstep(daylight, start, end));
}

/**
 * Weight of the mirrored cloud deck in the reflected sky. The far bank hides
 * the sky, so it hides the mirrored cloud as well (`bankHit` 1 leaves none):
 * darkened at its own hue, a cloud there still printed a white glare band along
 * the lake's far shore (final6-med-12 water).
 */
export function waterMirroredCloudWeight(bankHit: number, radial: boolean): number {
  const hit = Math.min(1, Math.max(0, bankHit));
  const { cloudWeight, radialCloudWeight } = WATER_SKY_DETAIL_PROFILE;
  return (radial ? radialCloudWeight : cloudWeight) * (1 - hit);
}

/** Paired control for the bank reflection: 0 restores the sky exactly. */
export const WATER_BANK_DETAIL = { value: 1 };
/** Paired control for the deck and paws: 0 restores the earlier sky exactly. */
export const WATER_SKY_DETAIL = { value: 1 };
/** The displayed sky's cloud amount and lit cloud colour, written each frame. */
export const WATER_CLOUD_COVER = { value: 0.2 };
export const WATER_CLOUD_TONE = { value: new THREE.Color('#f4f6f2') };

/**
 * Render seconds, owned by WaterAnimationManager; held while the world is paused,
 * under reduced motion and during a frame hold. Small retained PBR surfaces share it.
 */
export const WATER_VISUAL_TIME = { value: 0 };
export const WATER_WIND = { value: 0.2 };

/**
 * Shared precipitation 0-1 for water that has no per-material weather uniform
 * (the duck pond's retained atlas). Written beside WATER_WIND each frame from
 * the same atmosphere state, so every water surface rings together.
 */
export const WATER_PRECIPITATION = { value: 0 };

// Three curved, metre-scaled wave trains. Screen filtering removes unresolved
// slopes before specular shading, so quiet water stays quiet at a distance.
export const WATER_MICRO_NORMAL_GLSL = `
  vec2 millosWaterSlope(vec2 p, float t, float strength) {
    float c = dot(p, vec2(0.6, -0.8)) * 4.9 + t * 0.63;
    float a = dot(p, vec2(0.96, 0.28)) * 7.3 + t * 1.62 + cos(c) * 0.85;
    float b = dot(p, vec2(-0.45, 0.89)) * 11.7 - t * 1.09 + sin(a) * 0.35;
    vec3 filterWidth = vec3(fwidth(a), fwidth(b), fwidth(c));
    vec3 resolved = 1.0 - smoothstep(vec3(0.7), vec3(2.4), filterWidth);
    vec2 dc = -sin(c) * 4.9 * vec2(0.6, -0.8);
    vec2 da = cos(a) * (7.3 * vec2(0.96, 0.28) + dc * 0.85);
    vec2 db = cos(b) * (11.7 * vec2(-0.45, 0.89) + da * 0.35);
    return (da * resolved.x * 0.0048 + db * resolved.y * 0.0015
      + dc * resolved.z * 0.0028) * strength;
  }
`;

/** Pure water surfaces retain standard scene lights, environment, fog and tone mapping. */
export function applyWaterRipples(
  material: THREE.MeshStandardMaterial,
  time = WATER_VISUAL_TIME,
  kind: WaterKind = 'pond'
) {
  const profile = WATER_PROFILES[kind];
  material.roughness = profile.roughness;
  material.metalness = 0;
  material.name = `MillOS ${kind} water`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.millosWaterTime = time;
    shader.uniforms.millosWaterWind = WATER_WIND;
    shader.uniforms.millosWaterSpeed = { value: profile.speed };
    shader.uniforms.millosWaterStrength = { value: profile.rippleStrength };
    shader.uniforms.millosWaterRain = WATER_PRECIPITATION;
    shader.uniforms.millosWaterRainRings = RAIN_RING_STRENGTH;
    shader.vertexShader = `varying vec3 vMillosWaterPosition;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvMillosWaterPosition = (modelMatrix * vec4(position, 1.0)).xyz;'
    );
    shader.fragmentShader = `
      varying vec3 vMillosWaterPosition;
      uniform float millosWaterTime;
      uniform float millosWaterWind;
      uniform float millosWaterSpeed;
      uniform float millosWaterStrength;
      uniform float millosWaterRain;
      uniform float millosWaterRainRings;
      ${WATER_MICRO_NORMAL_GLSL}
      ${RAIN_RINGS_GLSL}
      ${shader.fragmentShader}`.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      vec2 waterSlope = millosWaterSlope(vMillosWaterPosition.xz,
        millosWaterTime * millosWaterSpeed,
        millosWaterStrength * mix(0.7, 1.25, clamp(millosWaterWind, 0.0, 1.0)));
      // Rain rings (shaders/rainRings.ts): drawn near, a rougher glint far.
      float waterRain = millosWaterRain * millosWaterRainRings;
      float waterRainFar = waterRain
        * millosRainUnresolved(length(fwidth(vMillosWaterPosition.xz)));
      if (waterRain > 0.0) {
        // 2.0, not the lake's gain: the generated fountain's water is an
        // overlay at opacity 0.3, and at 0.6 a close camera measured nothing.
        waterSlope += millosRainRings(vMillosWaterPosition.xz, millosWaterTime, waterRain).xy * 2.0;
      }
      roughnessFactor = min(roughnessFactor + length(fwidth(waterSlope)) * 0.5 + ${RAIN_FAR.roughness.toFixed(2)} * waterRainFar, 1.0);
      normal = normalize(normal + mat3(viewMatrix) * vec3(waterSlope.x, 0.0, waterSlope.y));`
    );
  };
  material.customProgramCacheKey = () => 'millos-lit-water-ripples-v3';
}

/** Aerated splash footprints, shaded as matter. Each merged disc keeps its own UVs. */
export function applyFountainFoam(material: THREE.MeshStandardMaterial, time = WATER_VISUAL_TIME) {
  material.roughness = 0.65;
  material.metalness = 0;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.millosFoamTime = time;
    shader.vertexShader = `varying vec2 vMillosFoamUv;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvMillosFoamUv = uv;'
    );
    shader.fragmentShader = `
      varying vec2 vMillosFoamUv;
      uniform float millosFoamTime;
      ${shader.fragmentShader}`.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec2 foamGrid = vMillosFoamUv * 13.0;
      vec2 foamCell = floor(foamGrid);
      float foamSeed = fract(sin(dot(foamCell, vec2(127.1, 311.7))) * 43758.5453);
      float bubble = length(fract(foamGrid) - 0.5);
      float bubbleRim = smoothstep(0.15, 0.3, bubble) * (1.0 - smoothstep(0.3, 0.48, bubble));
      float foamEdge = 1.0 - smoothstep(0.55, 1.0, length(vMillosFoamUv * 2.0 - 1.0));
      float turnover = 0.7 + 0.3 * sin(millosFoamTime * 4.0 + foamSeed * 6.283185);
      diffuseColor.rgb *= mix(vec3(0.65, 0.78, 0.73), vec3(1.0), bubbleRim);
      diffuseColor.a *= foamEdge * (0.35 + 0.65 * bubbleRim) * turnover;`
    );
  };
  material.customProgramCacheKey = () => 'millos-fountain-impact-foam-v1';
}

/**
 * Body colours of each water body (sRGB hex, the in-scattered light of the
 * water itself) and, for water with a real bed under it, its `turbidity`: how
 * many optical metres one physical metre reads as. The lake basin is 0.12 to
 * 0.5 m deep (terrain/lakeBasin.ts), so as clear water it showed its whole bed
 * like a swimming pool (base-land lakeside). At 3 the shelf stays clear and
 * warm, the middle goes green-brown and the centre a deep blue-green; the river's 2 m
 * channel shows its bed only over the shallows. Kept here, not in the JSX, so
 * the colours can be tuned without touching FactoryExterior.tsx.
 */
export const WATER_BODY = {
  // Clear green-blue, lightly turbid: at 3 the lake read as a dark olive slurry
  // pond from 14-26 m up (lake, farm). Its body reaches 63% of the deep
  // colour at `bodyDepth` metres of bed (0.33 over the 0.12 m shelf, 0.8 in
  // the 0.5 m middle); the pale warm shelf bed shows through within metres of the bank.
  lake: {
    deep: '#1a4852',
    shallow: '#4d7a6e',
    reflection: '#b9d3d8',
    turbidity: 1.5,
    bodyDepth: 0.3,
  },
  river: {
    deep: '#0e2729',
    shallow: '#36462f',
    reflection: '#5f8696',
    turbidity: 2.2,
    bodyDepth: 0.5,
  },
  canal: { deep: '#0a1d22', shallow: '#16302f', reflection: '#6f99a3', turbidity: 1, bodyDepth: 1 },
  pond: { deep: '#122823', shallow: '#33523b', reflection: '#c8dfe6', turbidity: 1, bodyDepth: 1 },
  // The material's own defaults: fountain basins are not tuned here.
  fountain: {
    deep: '#153747',
    shallow: '#3f7f8c',
    reflection: '#b9dce3',
    turbidity: 1,
    bodyDepth: 1,
  },
} as const satisfies Record<
  WaterKind,
  { deep: string; shallow: string; reflection: string; turbidity: number; bodyDepth: number }
>;

/**
 * Depth-driven optics (`watOptics`). Over a real bed the body colour runs from
 * shallow to deep by 1 - exp(-bed depth / WATER_BODY.bodyDepth) instead of by the
 * distance to the bank, and the surface clears to `edgeClear` transmission over
 * the last `edgeBand` of the shore-normalised edge distance, so the waterline
 * dissolves into the wet bank instead of ending on a cut polygon. The river's
 * ripple slope is scaled by `riffle` over the shallows and `pool` over the deep
 * channel, between `riffleDepth` (fraction of the channel's depth). A `mirror`
 * body (the sheltered canal) weights its sky by (1 - N.V)^`mirrorExponent`
 * where that is larger than the shared Fresnel, and reflects the sky rather
 * than its authored reflection tint by `mirrorSky`.
 */
export const WATER_OPTICS = {
  // About 2 m of the lake's 14-19 m radius: the pale warm shelf shows through
  // within a few metres of the bank (the lake had read as one dark body).
  edgeBand: 0.14,
  edgeClear: 0.9,
  riffle: 1.9,
  pool: 0.55,
  riffleDepth: [0.08, 0.7],
  mirrorExponent: 2,
  mirrorSky: 0.92,
} as const;

/**
 * The glitter path (`watGlint`): where the reflected ray falls within the
 * path lobe of the sun (the moon after dark), facets twinkle as points rather
 * than one smooth highlight. The lobe's exponent runs from `pathExponent[0]`
 * in calm air to `[1]` in full wind; `sparkleScale` is sparkle cells per metre,
 * thresholded over `sparkle`; once a pixel covers a cell the twinkle relaxes
 * to its mean, `meanSparkle`, so a distant path is a soft sheen, not noise.
 * The moon's glint is `moon` of the moon's tint at full moon opacity.
 */
export const WATER_GLINT = {
  pathExponent: [60, 24],
  sparkleScale: 3.1,
  sparkle: [0.62, 0.9],
  // 2.4 under the 3.1 key; D-124's key is 1.65x brighter.
  gain: 1.45,
  meanSparkle: 0.12,
  moon: 0.3,
  moonTint: '#9fb2d6',
  /**
   * Lamp lenses the still water mirrors after dark (world metres; PathLamp
   * lens about 4.1 m over its base): the west and east canal towpath rows, the
   * three lakeside lamps and the two canal crossing lamps by the footbridge. A lens is caught within about 0.02 rad of the
   * reflected ray (`lampSharpness` = 1 / (1 - cos)), which the ripples smear
   * into a streak toward the viewer; `lampGain` x the Fresnel weight.
   */
  lamps: [
    [-156.7, 4.1, 80],
    [-156.7, 4.1, 40],
    [-156.7, 4.1, 0],
    [-156.7, 4.1, -80],
    [-134.8, 5, 71.5],
    [-134.8, 5, 83.5],
    [-134.8, 5, -67.5],
    [-134.8, 5, -82.5],
    [98, 4.1, 120],
    [142, 4.1, 120],
    [120, 4.1, 142],
    ...CANAL_CROSSING_LENSES,
    // The canal-side lanterns of the bank dressing (FactoryExterior.tsx, by
    // their recorded bases; lens about 3.4 m, the bollard's about 1.1 m): the
    // village and yard cameras look across the canal at them after dark.
    [-153.5, 3.4, 12.8],
    [-153.5, 3.4, 21.4],
    [-134.2, 3.4, -15.4],
    [-135.75, 3.4, -40.75],
    [-134.15, 3.4, -46.25],
    [-135.55, 3.4, 45.7],
    [-134.75, 3.4, 52.85],
    [-135.45, 1.1, 58.65],
    [-133.45, 3.4, 61.15],
    [-148.6, 3.4, 112.4],
    [-133.15, 3.4, -99.85],
    [-155.65, 3.4, -113.65],
  ] as readonly (readonly [number, number, number])[],
  lampSharpness: 5000,
  lampGain: 3,
  /** No occlusion test: a lamp fades out between these distances (metres,
   * plan) from the water, so a canal lamp never glints on the lake behind
   * banks and buildings while the canal keeps lamps 120 m down its length. */
  lampReach: [120, 160],
} as const;

/**
 * The sky mirror by angle (`watSkyMirror`), on every open body but the
 * sheltered `mirror` canal: water reflects the sky's own gradient at its
 * Fresnel weight, F0 + (1 - F0)(1 - N.V)^`fresnelExponent` (Schlick, water's
 * F0 0.02), rather than a sky darkened to 70% and mixed with an authored tint
 * at a cubic weight. Grazing water far off goes near the horizon sky; water
 * seen steeply goes to its body and bed. The whole lakeside surface read as one
 * dark slate-teal, darker than the sky it mirrors (`lakeside` at noon).
 */
export const WATER_SKY_MIRROR = {
  f0: 0.02,
  fresnelExponent: 3.5,
  /**
   * The rippled-surface mean: the ripples tilt much of the surface toward
   * grazing, so the Fresnel weight is read at N.V x `rippleCos`. Flat-water
   * Schlick left a small lake seen from 14-26 m up as its body alone
   * (`lake`): now about 0.4-0.55 there, 0.7 at grazing.
   */
  rippleCos: 0.5,
  /** Resolved ripples need no mean: N.V x `nearCos` within `blend[0]` metres of
   * the camera, easing to `rippleCos` by `blend[1]`, so near water seen steeply
   * stays dark and shows its body and bed (`lakeside`). */
  nearCos: 0.85,
  blend: [6, 30],
  /**
   * Low sun (sun height, sin of elevation, from `lowSun[1]` down to
   * `lowSun[0]`; off again below the horizon): the mirrored sky is bright and
   * warm toward the sun and dim away from it. Near-horizon reflections dim to
   * `antiSolar` on the side away from the sun and take the key's hue by up to
   * `warm` toward it. Without it the lake at 17.25 mirrored the uniformly
   * pale, zenith-warmed sky as a milky plate brighter than the lawn
   * (`lake` at golden hour).
   */
  lowSun: [0.3, 0.55],
  antiSolar: 0.55,
  warm: 0.7,
  /**
   * At a low sun the body's scattered light and the mirrored sky scale by
   * `lowBody` and `lowReflection`: the body was lit at its noon level while the
   * lawn fell with the key, so the lake at 17.25 read 105 sRGB luma against a
   * sunlit lawn's 63 (`lake`).
   */
  lowBody: 0.25,
  lowReflection: 0.45,
  /**
   * `watLowSun`. The contract's fill holds near its noon level at a low sun,
   * and the two scales above then left the water 40% darker than its
   * surroundings and grey (a blind read at golden hour). With the term on, the
   * water takes no scale of its own at a low sun. The body follows the same
   * daylight as before, the mirrored sky is the dome's own horizon and zenith
   * colours, and the frame's exposure and tone curve apply to both. Water
   * therefore follows any fill and exposure retune without a constant
   * here. The key's hue tints only a narrow fan toward the sun (`warm` x
   * sunward^`warmFan`), so the rest of the mirror keeps the sky's blue. The
   * anti-solar dim is off, and the land behind a lake or pond reaches
   * `landRise` x `landReach` at `landWeight` x `landShare`.
   */
  warmFan: 8,
  landReach: 0.7,
  landShare: 0.35,
  /**
   * `watLowSun` v2, after the blind read of v1: the mirror was about 3x too strong
   * at moderate angles and too cyan for an evening. The mirror's share runs
   * from `mirrorFloor` where the flat surface is seen at a view cosine of
   * `grazing[1]` up to full at `grazing[0]` (edge-on: the canal's far end and
   * the distant rivers keep v1). The body keeps `body` of its light. The dome
   * shape takes `zenithShare` of the zenith and `deepShare` of the deepening,
   * so the mirror leans toward the horizon colour. The key's hue reaches the
   * whole near-horizon mirror at `warmFloor` beside the sunward fan. The land
   * echo's lobes calm to `landCalm` of their variation over a `landRamp` x
   * wider ramp.
   */
  /** v3: |N.V| is the sine of the grazing angle: full below about 5 degrees, floor above about 30. */
  grazing: [0.09, 0.5],
  mirrorFloor: 0.28,
  /** The canal and rivers (not radial) keep more: the canal reads by its mirror. */
  channelFloor: 0.75,
  body: 0.6,
  zenithShare: 0.7,
  deepShare: 0.55,
  warmFloor: 0.4,
  landCalm: 0.2,
  landRamp: 0.45,
  /**
   * v3 hue rule (a blind read: jade, teal): under the term the body keeps its level but
   * takes `bodyCool` of a cool grey `coolTint` (G/R 1.14, B/G 1.12), and the broad
   * near-horizon warmth stays on the canal and rivers (the ponds keep only the fan).
   */
  bodyCool: 0.7,
  coolTint: [0.86, 0.98, 1.1],
} as const;

/**
 * The far bank's reflection (`watBankEcho`): where the reflected ray, walked
 * to the shore, rises less than the bank (WATER_BANK_PROFILE, scaled by
 * `heightScale` for the trees and hedges set back behind it), the water shows
 * a soft inverted echo of the bank in `tint` (lit vegetation, sRGB), at the
 * Fresnel weight, broken by the ripples' bend of the ray, over `band` of the
 * bank's height. It replaces the old darkened-sky band, which read as more
 * slate rather than as a mirrored shore.
 */
export const WATER_BANK_ECHO = {
  // 1.5 echoed the whole far half of the lake from the lakeside camera
  // at noon: the bank behind is grass with trees set well back.
  heightScale: 0.85,
  band: [0.65, 1.15],
  tint: '#3d4f2e',
  /** The echo is lit vegetation: `fill` x body illumination plus `key` x the
   * sun's colour, so it warms and darkens with the key at a low sun. */
  fill: 0.3,
  key: 0.75,
  /**
   * The land behind a lake or pond at a low sun: a reflected ray rising less
   * than `landRise` (sin of the skyline's elevation, wandering by
   * `landVariation` with heading) sees the trees and hill, not the sky, in the
   * key-lit `tint` at `landWeight`. Gated by WATER_SKY_MIRROR.lowSun, so noon
   * keeps its sky-dominated lake. From the lake camera (14 m up, 31-65 m off)
   * the far third of the water reflects at about 0.2-0.25.
   */
  landRise: 0.25,
  landVariation: 0.45,
  landWeight: 0.85,
} as const;

/**
 * Wind lanes and calm patches (`watLanes`): a low-frequency field, stretched
 * `along` the breeze `heading` (cycles per metre along, `across`), scales the
 * ripple slope between `calm` and `rough`, so glassy patches mirror the sky
 * cleanly between darker, rougher lanes a few metres across. Calm by intent
 * (D-016): no whitecaps, no streaks.
 */
export const WATER_LANES = {
  heading: [0.83, 0.56],
  along: 0.05,
  across: 0.22,
  calm: 0.3,
  rough: 1.4,
  drift: 0.035,
  /**
   * The lattice breaker, under the same term. The metre-scale ripple trains
   * cross at near-right angles and printed a regular honeycomb on the canal
   * at a low sun (`village`). Their coordinate is warped by
   * `warp` metres of value noise at `warpScale` and 1.31 x it (no common
   * period), and each train fades from `filter[0]` to `filter[1]` radians of
   * phase per pixel (cells about 16 px down to 3.5 px) instead of 0.7-2.4.
   */
  warpScale: 0.09,
  warp: 4.5,
  filter: [0.4, 1.8],
} as const;

/**
 * Lamp streaks (`watLampStreak`): a lamp on rippled water is a column of light
 * standing on the water between the lamp and the viewer. The water's facets
 * tilt the reflected ray far more in elevation (along the view) than in
 * heading, so the lobe is anisotropic: a reflected ray catches a lamp when its
 * heading is within `side` (sine of the bearing difference) of the lamp's and
 * its elevation within `rise` (sine) of the lamp's. Every pixel in the
 * vertical plane through the camera and the lamp shares that heading, so the
 * streak is vertical on screen and only ever stands under its lamp, on the
 * water between lamp and camera. The heading takes `ripple` of the rippled
 * reflection's departure from the flat one, so the ripples wobble the column's
 * edges, and the elevation reads the rippled ray in full, which breaks it into
 * dashes along its length; `gain` x the Fresnel weight. (v2 r1 mixed in 65% of
 * the rippled heading's lobe: the ripples scattered it into a pale sheet
 * across the whole village canal, 4.6% of the frame.)
 * Lamps beside the camera reflect on their own bank (their mirror point is at
 * their foot): only lamps across or along the water streak, as in life.
 * v1, a Beckmann lobe over 1/d^2, drew nothing visible (n1: 0.3% of `village`
 * by 0.4 levels at gain 3; 1.7% by 1.0 at gain 40).
 */
export const WATER_LAMP_STREAK = {
  // r2 (side 0.022, rise 0.2): the west-bank lamps' columns, each 0.2 of
  // elevation long, overlapped down the canal into one sheet (3.7% of `village`);
  // r3 (0.018, 0.09, gain 2.2) left faint dashes by the bridge only (0.23%).
  side: 0.02,
  rise: 0.14,
  ripple: 0.3,
  gain: 3.2,
} as const;

/**
 * Depth colour on lakes and ponds (`watShelf`). The core (shore-normalised edge
 * distance from `core[0]` to `core[1]`) moves `deepWeight` toward a deep
 * blue-green `deep`; a pond with no real bed takes `shelfWeight` of a pale
 * shallow `shelf` within `band` of its bank (over a real bed, the bed shows).
 * The mirror's shore darkening and the damp margin, which read as a hard dark
 * lip, lift `lipLift` of the way to the water's own colour; and the sky mirror
 * reads N.V x `rippleCos` at exponent `fresnelExponent`, so at the site
 * cameras' 20-30 degree views water shows a fifth sky and four fifths body,
 * not half and half, while grazing water still mirrors. The deep core and the
 * steeper mirror fade out as the sun falls through WATER_SKY_MIRROR.lowSun, where
 * the low-sun mirror (D-134) takes over: at 17.25 they made the lake a charcoal
 * slab (centre luma 78 -> 49). The lip lift and shelf hold at every hour. Readers credited the
 * original's pond with a readable shelf and a deeper colour; this one read as a
 * flat grey mirror (D-141).
 */
export const WATER_SHELF = {
  band: 0.14,
  core: [0.25, 0.8],
  // r1 at #1d4f55 x 0.55 darkened the lake centre (luma 120 -> 93) but left it
  // blue-grey (saturation 50 -> 37); r2 at #0f4b4c x 0.75 read a dull grey teal
  // (60, 89, 95), saturation 35: the body needs still less red.
  deep: '#044a48',
  deepWeight: 0.85,
  shelf: '#5f7a5a',
  shelfWeight: 0.6,
  lipLift: 0.8,
  rippleCos: 0.75,
  fresnelExponent: 5,
} as const;

export const WATER_LAMP_STREAK_STRENGTH = visualTerm('watLampStreak');
export const WATER_SHELF_STRENGTH = visualTerm('watShelf');
export const WATER_NIGHT_MIRROR_STRENGTH = visualTerm('watNightMirror');
// Half strength: at 1 the village canal fell to luma 9 at 22:00 and two blind
// readers found it near black with the sky reflection gone (D-142).
WATER_NIGHT_MIRROR_STRENGTH.value = 0.5;
export const WATER_CLOUD_TRUE_STRENGTH = visualTerm('watCloudTrue');
export const WATER_OPTICS_STRENGTH = visualTerm('watOptics');
export const WATER_GLINT_STRENGTH = visualTerm('watGlint');
export const WATER_RIFFLE_STRENGTH = visualTerm('watRiffle');
export const WATER_SKY_MIRROR_STRENGTH = visualTerm('watSkyMirror');
export const WATER_BANK_ECHO_STRENGTH = visualTerm('watBankEcho');
export const WATER_LANES_STRENGTH = visualTerm('watLanes');
export const WATER_LOW_SUN_STRENGTH = visualTerm('watLowSun');
/** Direction to the light the glitter path mirrors, and its colour; written each frame. */
export const WATER_GLINT_DIRECTION = { value: new THREE.Vector3(0.35, 0.86, 0.37) };
export const WATER_GLINT_COLOUR = { value: new THREE.Color(0, 0, 0) };

/**
 * A wet band on the bank above the waterline (`watShoreWet`): soaked ground
 * is darker (`darken` on the albedo) and smoother (`roughness`), up to `band`
 * above the water with `jitter` of wander along the shore, and a faint drift
 * line (`line`) at its top edge. The lake bank measures this across the bank
 * (its `watShore` attribute, metres from the waterline); the river shore by
 * height above its level, so a gentle bank carries a wider band. The lake's
 * shore read as a clean ruler line between water and a dry ring (base-land
 * lake, lakeside).
 */
export const WATER_SHORE_WET = {
  band: 0.16,
  jitter: 0.06,
  darken: 0.52,
  roughness: 0.32,
  lineWidth: 0.025,
  lineTint: [0.8, 0.74, 0.64],
  lineWeight: 0.5,
} as const;
export const WATER_SHORE_WET_STRENGTH = visualTerm('watShoreWet');

/** CPU mirror of the wet fraction at `above` metres over the waterline, before jitter. */
export function waterShoreWetness(above: number): number {
  const { band } = WATER_SHORE_WET;
  return 1 - THREE.MathUtils.smoothstep(above, band * 0.55, band);
}

const glsl = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value));

/**
 * Add the wet band to a bank material. `attribute` reads the geometry's
 * `watShore` (metres from the waterline across the bank); otherwise `level` is
 * the water's world height and the band is measured in height above it.
 */
export function applyShoreWetness(
  material: THREE.MeshStandardMaterial,
  source: { attribute: true } | { level: number }
): THREE.MeshStandardMaterial {
  const byAttribute = 'attribute' in source;
  const level = 'level' in source ? source.level : 0;
  const { band, jitter, darken, roughness, lineWidth, lineTint, lineWeight } = WATER_SHORE_WET;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWatShoreWet = WATER_SHORE_WET_STRENGTH;
    shader.uniforms.uWatShoreLevel = { value: level };
    shader.vertexShader =
      `${byAttribute ? 'attribute float watShore;\n' : ''}uniform float uWatShoreLevel;
varying float vWatShore;
varying vec2 vWatShoreXZ;
${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      vec4 watShoreWorld = modelMatrix * vec4(transformed, 1.0);
      vWatShoreXZ = watShoreWorld.xz;
      vWatShore = ${byAttribute ? 'watShore' : 'watShoreWorld.y - uWatShoreLevel'};`
      );
    shader.fragmentShader = `uniform float uWatShoreWet;
varying float vWatShore;
varying vec2 vWatShoreXZ;
${shader.fragmentShader}`
      .replace(
        '#include <color_fragment>',
        // The tide mark wanders along the shore at metre and decimetre scale.
        `#include <color_fragment>
      float watShoreJitter = (sin(vWatShoreXZ.x * 1.31 + sin(vWatShoreXZ.y * 0.73) * 2.0) * 0.5
        + sin(vWatShoreXZ.y * 2.17 + vWatShoreXZ.x * 0.41) * 0.3
        + sin((vWatShoreXZ.x + vWatShoreXZ.y) * 4.7) * 0.2) * ${glsl(jitter)};
      float watShoreTop = ${glsl(band)} + watShoreJitter;
      // Wet above the waterline only: under the water the water itself darkens
      // the bank, and the doubled darkening drew a dark ring through the shallows.
      float watShoreWet = (1.0 - smoothstep(watShoreTop - ${glsl(band * 0.45)}, watShoreTop, vWatShore))
        * smoothstep(${glsl(-band)}, 0.0, vWatShore) * uWatShoreWet;
      // Squared by hand: pow() of a negative base is undefined in GLSL ES, and the
      // distance is negative everywhere below the tide mark.
      float watShoreOff = (vWatShore - watShoreTop) / ${glsl(lineWidth)};
      float watShoreLine = exp(-watShoreOff * watShoreOff) * ${glsl(lineWeight)} * uWatShoreWet;
      diffuseColor.rgb *= mix(1.0, ${glsl(darken)}, watShoreWet);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(${lineTint.map(glsl).join(', ')}), watShoreLine);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, min(roughnessFactor, ${glsl(roughness)}), watShoreWet);`
      );
  };
  material.customProgramCacheKey = () =>
    `millos-water-shore-wet-v3-${byAttribute ? 'attribute' : 'height'}`;
  material.needsUpdate = true;
  return material;
}
