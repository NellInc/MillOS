/**
 * TerrainMaterial - Custom material with splat map-based blending
 *
 * Extends MeshStandardMaterial to blend 4 terrain types based on a
 * splat map texture. Each RGBA channel controls blend weight for:
 * - R: Grass
 * - G: Asphalt
 * - B: Road
 * - A: Dirt / gravel verge
 *
 * This eliminates z-fighting because there's only ONE surface.
 *
 * COLOUR SPACE CONTRACT (read before touching the albedo path)
 * -----------------------------------------------------------
 * Every albedo texture handed to this material is tagged SRGBColorSpace by
 * `createColorDataTexture`, so the GPU decodes it on sample and `uXColor` is
 * already in linear working space. There is deliberately NO sRGB decode in
 * this shader: adding one would double-correct and the ground would go black.
 * The per-channel colour uniform is a TINT that multiplies the albedo tap, so
 * feeding it the same hue the texture already carries applies that hue twice -
 * which is exactly the bug that made the grass a dark, oversaturated green.
 * See TERRAIN_TINTS in terrainTypes.ts.
 *
 * SURFACE DATA
 * The `*Surface` textures pack tangent-normal XY, roughness and height into
 * one RGBA tap each (see terrainTextures.ts). AO is derived from height in
 * the shader. Everything is gated on `uHasSurfaceMaps`, a uniform float, so
 * the `low` tier pays exactly what it paid before and no new #define - and so
 * no new program variant - is introduced.
 *
 * FRAGMENT TAP BUDGET (per fragment, pure grass - most of any exterior frame)
 *   low     2  splat + grass albedo
 *   medium  5  splat + ground character + grass albedo + grass surface + macro (far only)
 *   high    6  ... + macro (near)
 *   ultra   6
 * Worn ground (the character map's wear) adds the two dirt taps where it
 * lies. Worst case, a fragment sitting on a four-way region transition, is 12
 * on high/ultra and 11 on medium.
 *
 * Every gate in this shader is a REAL branch, not a multiply by zero: a
 * multiply still issues the sample and pays for it in full. `uHasSurfaceMaps`,
 * `uMacroAmount`, `uMacroNearAmount` and the `uHasXTexture` flags are uniforms,
 * so those branches are coherent across the whole draw and the sample is
 * genuinely never issued. The per-channel `weights.X > EPS` gates are
 * data-dependent but screen-space coherent, because splat regions are painted
 * at full intensity with edges only a few units wide. Do not "simplify" any of
 * these into arithmetic.
 */

import {
  SURFACE_WETNESS,
  WET_GROUND_GLSL,
  WET_PUDDLE_REFLECTION_GLSL,
} from '../../shaders/surfaceWetness';
import {
  CONCRETE_SLAB_GLSL,
  HARDSTANDING_STRENGTH,
  SLAB_JOINT_PITCH,
  SLAB_JOINT_WIDTH,
} from '../../utils/concreteSlab';
import { WORLD_SURFACE_STRENGTH } from '../../utils/worldSurface';
import { injectCloudShadow } from '../../shaders/skyClouds';
import { WET_CLOSED_SKY_GLSL } from '../../shaders/wetGround';
import { GRASS_GRIT_CELL, SURFACE_GRIT_GLSL } from '../../utils/surfaceGrit';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  TerrainChannel,
  DEFAULT_TERRAIN_MATERIALS,
  TERRAIN_BOUNDS,
  type TerrainBounds,
} from './terrainTypes';
import { POLYGON_OFFSET } from '../../constants/renderLayers';
import { createWaterCausticUniforms, injectWaterCaustics } from '../../utils/waterCaustics';
import { WATER_PROFILES } from '../../utils/waterAppearance';
import { MILLOS_RIVER_CONFIG } from './splatMapGenerator';
import { GRASS_BLADE_LEAN, GRASS_BLADE_LEAN_GLSL, GROUND_TINT, TER_BLADE } from './groundCharacter';
import { visualTerm } from '../../runtime/visualTerms';
import { artConst, artOn, artTerm } from '../../runtime/artSwitches';
import {
  bindSeason,
  SEASON_KEY,
  SEASON_PARS,
  SEASON_TURF_SHADE,
  SEASONS,
} from '../../shaders/seasonShade';
import { MEADOW_CALM_GLSL, MEADOW_TURF_GLSL } from './meadowColour';
import { GROUND_GRAIN_GLSL, GROUND_GRAIN_STRENGTH } from '../../utils/groundGrain';
import { SWARD_KEY, SWARD_PARS, SWARD_PLACE, SWARD_TONE } from './meadowSward';

/** The ground character map's colour and wear (lush / dry, mown, worn earth). */
const TER_GROUND = visualTerm('terGround');
/** The ground character map's undulation normal. */
const TER_RELIEF = visualTerm('terRelief');
/** Grazing sheen on dry grass, the physical stand-in for the old sun-warm gate. */
const TER_SHEEN = visualTerm('terSheen');
/**
 * Lit sward toward olive (2026-12-11): the lawns rendered at b/r 0.52-0.54
 * and g/r 1.34-1.36 in sun (water, village), past the handbook's olive
 * (#4b5d35-#62753f, b/r 0.64-0.71). A share of the grass albedo moves to its
 * own luminance, so mean brightness holds and only the acid goes.
 */
const TER_LAWN_TONE = visualTerm('terLawnTone');
export const TER_LAWN_DESATURATE = 0.16;

const glslVec3 = (v: readonly number[]) => `vec3(${v.map((c) => c.toFixed(4)).join(', ')})`;

/**
 * Mown stripes: 1.4 m passes (a ride-on deck), so 2 pi / 2.8 m of phase per
 * metre across them. They run along world X, the village's and the offices'
 * own grid.
 */
const TER_STRIPE_FREQUENCY = ((2 * Math.PI) / 2.8).toFixed(5);

/**
 * The river has no bed mesh: its bed is this terrain, cut below the -2 m
 * surface. The term is limited to the meandering channel (centreline as
 * `getRiverCenterZ`, half-width plus the bank run-out) so terrain below that
 * datum anywhere else stays dry.
 */
const riverHalfLength = MILLOS_RIVER_CONFIG.length / 2;
const RIVER_BED_CAUSTICS = {
  waterLevel: MILLOS_RIVER_CONFIG.waterLevel,
  speed: WATER_PROFILES.river.speed,
  worldVarying: 'vWorldPosition',
  region: `abs(causticWorld.x - ${MILLOS_RIVER_CONFIG.position[0].toFixed(1)}) < ${riverHalfLength.toFixed(1)}
    && abs(causticWorld.z - ${MILLOS_RIVER_CONFIG.position[1].toFixed(1)}
      - sin((causticWorld.x - ${(MILLOS_RIVER_CONFIG.position[0] - riverHalfLength).toFixed(1)})
        / ${MILLOS_RIVER_CONFIG.length.toFixed(1)} * ${(Math.PI * 2.5).toFixed(6)})
        * ${MILLOS_RIVER_CONFIG.meander.toFixed(1)}) < ${(MILLOS_RIVER_CONFIG.width / 2 + MILLOS_RIVER_CONFIG.bankWidth).toFixed(1)}`,
} as const;
const RIVER_BED_CAUSTIC_UNIFORMS = createWaterCausticUniforms(RIVER_BED_CAUSTICS);

interface TerrainMaterialProps {
  /** The splat map texture (RGBA = grass/asphalt/road/dirt weights) */
  splatMap: THREE.Texture;
  /** Optional: Heightmap texture for vertex displacement (R channel = height) */
  heightmap?: THREE.Texture;
  /** Maximum displacement depth (world units, positive = downward) */
  displacementDepth?: number;
  /**
   * Per-channel colour. Multiplies the albedo tap when a texture is bound
   * (i.e. acts as a tint) and is the flat albedo when one is not.
   */
  grassColor?: THREE.ColorRepresentation;
  asphaltColor?: THREE.ColorRepresentation;
  roadColor?: THREE.ColorRepresentation;
  dirtColor?: THREE.ColorRepresentation;
  /**
   * Albedo textures. The road channel deliberately has none: it samples the
   * asphalt albedo at its own tiling scale, which saves a fragment sampler and
   * is physically right - a road IS asphalt, just a different age and finish.
   */
  grassTexture?: THREE.Texture;
  asphaltTexture?: THREE.Texture;
  dirtTexture?: THREE.Texture;
  /**
   * Packed surface data (R,G = tangent normal XY, B = roughness, A = height).
   * Omit all three to disable normal mapping, per-channel roughness, cavity AO
   * and height blending in one step.
   */
  grassSurface?: THREE.Texture;
  tarmacSurface?: THREE.Texture;
  dirtSurface?: THREE.Texture;
  /**
   * Macro variation control map: R dry, G soiling, B hue, A grass tile-break.
   * The alpha channel replaced a second tap of the grass surface texture, so it
   * must carry that channel's spread - see MACRO_BREAK_STDDEV.
   */
  macroNoise?: THREE.Texture;
  /** Texture tiling scales (world units per repeat) */
  grassScale?: number;
  asphaltScale?: number;
  roadScale?: number;
  dirtScale?: number;
  /** Per-channel tangent-normal XY gain, in TerrainChannel order. */
  normalStrength?: [number, number, number, number];
  /** Per-channel roughness multiplier, in TerrainChannel order. */
  roughnessRemap?: [number, number, number, number];
  /** How strongly cavity AO attenuates indirect light (0-1). */
  aoIntensity?: number;
  /** Height-blend hardness. Smaller interlocks harder; below ~0.12 it jags. */
  blendSharpness?: number;
  /** Macro variation amount (0 disables the macro taps entirely). */
  macroAmount?: number;
  /**
   * Weight of the SECOND (38-unit, rotated) macro tap, 0..1. At 0 the shader
   * takes a real branch around that tap and re-gains the 175-unit tap so the
   * variation keeps the same RMS strength and loses only the 38-unit frequency
   * band. This is the per-fragment cost knob for tiers below `high`.
   */
  macroNearAmount?: number;
  /**
   * The baked ground character map (`groundCharacter.ts`): undulation slope in
   * RG, lush in B, mown / worn in A, over the splat map's own UV. Omit to keep
   * the ground uniform (the `low` tier).
   */
  characterMap?: THREE.Texture;
  /** World bounds the splat map is painted over (SPLAT_BOUNDS, not the mesh). */
  bounds?: TerrainBounds;
}

/** Neutral tint used when a channel has a texture but no explicit colour. */
const NEUTRAL_TINT = 0xffffff;

/**
 * Resolve a channel's colour uniform.
 *
 * With a texture bound the uniform is a tint and must default to white -
 * defaulting it to the channel's base colour is what produced the
 * multiplied-by-itself albedo. With no texture it IS the albedo and keeps the
 * calibrated base colour.
 */
function resolveChannelColor(
  texture: THREE.Texture | undefined,
  override: THREE.ColorRepresentation | undefined,
  channel: TerrainChannel
): THREE.Color {
  if (override !== undefined) return new THREE.Color(override);
  return new THREE.Color(texture ? NEUTRAL_TINT : DEFAULT_TERRAIN_MATERIALS[channel].color);
}

/**
 * Creates the custom shader uniforms for terrain blending
 */
function createTerrainUniforms(props: TerrainMaterialProps) {
  const normalStrength = props.normalStrength ?? [1.0, 0.85, 0.7, 0.95];
  const roughnessRemap = props.roughnessRemap ?? [1.0, 1.0, 0.94, 1.0];
  const hasSurfaceMaps = props.grassSurface || props.tarmacSurface || props.dirtSurface ? 1.0 : 0.0;

  return {
    uSplatMap: { value: props.splatMap },
    uHeightmap: { value: props.heightmap ?? null },
    uHasHeightmap: { value: props.heightmap ? 1.0 : 0.0 },
    uDisplacementDepth: { value: props.displacementDepth ?? 2.5 },
    uGrassColor: {
      value: resolveChannelColor(props.grassTexture, props.grassColor, TerrainChannel.GRASS),
    },
    uAsphaltColor: {
      value: resolveChannelColor(props.asphaltTexture, props.asphaltColor, TerrainChannel.ASPHALT),
    },
    uRoadColor: {
      value: resolveChannelColor(props.asphaltTexture, props.roadColor, TerrainChannel.ROAD),
    },
    uDirtColor: {
      value: resolveChannelColor(props.dirtTexture, props.dirtColor, TerrainChannel.DIRT),
    },
    uGrassTexture: { value: props.grassTexture ?? null },
    uAsphaltTexture: { value: props.asphaltTexture ?? null },
    uDirtTexture: { value: props.dirtTexture ?? null },
    uHasGrassTexture: { value: props.grassTexture ? 1.0 : 0.0 },
    uHasAsphaltTexture: { value: props.asphaltTexture ? 1.0 : 0.0 },
    uHasDirtTexture: { value: props.dirtTexture ? 1.0 : 0.0 },
    uGrassSurface: { value: props.grassSurface ?? null },
    uTarmacSurface: { value: props.tarmacSurface ?? null },
    uDirtSurface: { value: props.dirtSurface ?? null },
    uHasSurfaceMaps: { value: hasSurfaceMaps },
    uMacroNoise: { value: props.macroNoise ?? null },
    uMacroAmount: { value: props.macroNoise ? (props.macroAmount ?? 1.0) : 0.0 },
    uMacroNearAmount: { value: props.macroNoise ? (props.macroNearAmount ?? 1.0) : 0.0 },
    uTerCharacter: { value: props.characterMap ?? null },
    uTerHasCharacter: { value: props.characterMap ? 1.0 : 0.0 },
    // Visual terms, BY REFERENCE (runtime/visualTerms.ts): 0 removes the term.
    uTerGround: TER_GROUND,
    uTerRelief: TER_RELIEF,
    uTerSheen: TER_SHEEN,
    uTerLawnTone: TER_LAWN_TONE,
    uTerBlade: TER_BLADE,
    // The warm meadow green (meadowColour.ts).
    uArtA4: artTerm('A4'),
    // The worn-hardstanding term, declared in CONCRETE_SLAB_GLSL.
    uMatHardstanding: HARDSTANDING_STRENGTH,
    // Chips and pores by your feet (ART D13).
    uGroundGrain: GROUND_GRAIN_STRENGTH,
    uGrassScale: { value: props.grassScale ?? 10.0 },
    uAsphaltScale: { value: props.asphaltScale ?? 5.0 },
    uRoadScale: { value: props.roadScale ?? 8.0 },
    uDirtScale: { value: props.dirtScale ?? 4.5 },
    uNormalStrength: { value: new THREE.Vector4(...normalStrength) },
    uRoughnessRemap: { value: new THREE.Vector4(...roughnessRemap) },
    uAOIntensity: { value: props.aoIntensity ?? 0.8 },
    uBlendSharpness: { value: props.blendSharpness ?? 0.18 },
    // Shared by reference: the sky's frame loop drives it, nothing recompiles.
    uSurfaceWetness: SURFACE_WETNESS,
    uWetLook: SURFACE_WETNESS.look,
    // The world-surface A/B switch, BY REFERENCE: measure:surfaces turns the
    // hardstanding slab grid off here and on the yard planes in the same frame.
    uSurfStrength: WORLD_SURFACE_STRENGTH,
    uTerrainBoundsMin: {
      value: new THREE.Vector2(
        props.bounds?.minX ?? TERRAIN_BOUNDS.minX,
        props.bounds?.minZ ?? TERRAIN_BOUNDS.minZ
      ),
    },
    uTerrainBoundsMax: {
      value: new THREE.Vector2(
        props.bounds?.maxX ?? TERRAIN_BOUNDS.maxX,
        props.bounds?.maxZ ?? TERRAIN_BOUNDS.maxZ
      ),
    },
  };
}

/**
 * Vertex shader additions - heightmap displacement and world position
 */
const vertexShaderPreamble = `
  uniform sampler2D uHeightmap;
  uniform float uHasHeightmap;
  uniform float uDisplacementDepth;
  uniform vec2 uTerrainBoundsMin;
  uniform vec2 uTerrainBoundsMax;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
`;

// Custom vertex displacement - placeholder for future heightmap-based displacement
// CPU-side displacement is now handled in TerrainGround.tsx via createDisplacedGeometry
const vertexShaderDisplacement = `
  // No additional shader displacement - CPU geometry handles terrain carving
`;

// World-space normal for the fragment-side tangent frame.
// MUST be injected after <beginnormal_vertex>, which is where objectNormal is
// defined; before it the symbol does not exist, and after
// <defaultnormal_vertex> only the view-space transformedNormal remains.
const vertexShaderWorldNormal = `
  vWorldNormal = mat3(modelMatrix) * objectNormal;
`;

// World position calculation for fragment shader
const vertexShaderWorldPos = `
  vWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
`;

/**
 * Fragment shader additions - sample splat map and blend terrain surfaces.
 *
 * Results land in globals because the consumers sit at four different chunk
 * boundaries: albedo at <color_fragment>, roughness at <roughnessmap_fragment>,
 * normal at <normal_fragment_maps> and AO at <aomap_fragment> (the only point
 * where reflectedLight is in scope).
 */
const fragmentShaderPreamble = `
  #define MILLOS_RIDGE_TERRAIN
  float millosTerrainSky = 1.0;
  ${WET_GROUND_GLSL}
  ${WET_PUDDLE_REFLECTION_GLSL}
  ${CONCRETE_SLAB_GLSL}
  ${SURFACE_GRIT_GLSL}
  ${GROUND_GRAIN_GLSL}
  uniform float uSurfStrength;
  uniform sampler2D uSplatMap;
  uniform vec3 uGrassColor;
  uniform vec3 uAsphaltColor;
  uniform vec3 uRoadColor;
  uniform vec3 uDirtColor;
  uniform sampler2D uGrassTexture;
  uniform sampler2D uAsphaltTexture;
  uniform sampler2D uDirtTexture;
  uniform float uHasGrassTexture;
  uniform float uHasAsphaltTexture;
  uniform float uHasDirtTexture;
  uniform sampler2D uGrassSurface;
  uniform sampler2D uTarmacSurface;
  uniform sampler2D uDirtSurface;
  uniform float uHasSurfaceMaps;
  uniform sampler2D uMacroNoise;
  uniform float uMacroAmount;
  uniform float uMacroNearAmount;
  uniform float uGrassScale;
  uniform float uAsphaltScale;
  uniform float uRoadScale;
  uniform float uDirtScale;
  uniform vec4 uNormalStrength;
  uniform vec4 uRoughnessRemap;
  uniform float uAOIntensity;
  uniform float uBlendSharpness;
  uniform vec2 uTerrainBoundsMin;
  uniform vec2 uTerrainBoundsMax;
  uniform sampler2D uTerCharacter;
  uniform float uTerHasCharacter;
  uniform float uTerGround;
  uniform float uTerRelief;
  uniform float uTerSheen;
  uniform float uTerLawnTone;
  uniform float uTerBlade;
  ${artConst('uArtA4', 'A4')}
  ${SEASON_PARS}

  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  const vec3 TER_DRY = ${glslVec3(GROUND_TINT.dry)};
  const vec3 TER_LUSH = ${glslVec3(GROUND_TINT.lush)};
  const vec3 TER_LAWN = ${glslVec3(GROUND_TINT.lawn)};

  vec3 gTerrainAlbedo;
  float gTerrainRoughness;
  float gTerrainAO;
  float gTerrainPuddle;
  float gTerrainWetFilm = 0.0;
  float gTerrainWetMargin = 0.0;
  float gTerrainWetFoot = 0.0;
  float gTerrainGrassWeight;
  float gTerrainKept = 0.0;
  vec3 gTerrainNormalWorld;
${GRASS_BLADE_LEAN_GLSL}
${MEADOW_TURF_GLSL}
${MEADOW_CALM_GLSL}${SWARD_PARS}
  // Flat surface: normal straight up in tangent space, mid roughness, mid
  // height. Used for channels whose weight is too small to be worth a tap.
  const vec4 TERRAIN_FLAT_SURFACE = vec4(0.5, 0.5, 0.85, 0.5);
  const float TERRAIN_WEIGHT_EPS = 0.002;

  // The grass channel tiles through a 35-degree rotation to hide axis
  // alignment. Its tangent normal therefore arrives in rotated UV axes and has
  // to come back through the inverse rotation, or the grass lighting sits 35
  // degrees off its own albedo.
  const float TERRAIN_GRASS_COS = 0.819152;
  const float TERRAIN_GRASS_SIN = 0.573576;

  void computeTerrain(vec2 worldXZ) {
    // Slab joints and per-pour tone for the hardstanding channel. Evaluated
    // here, before any branch, because fwidth needs uniform control flow; and
    // on the raw world XZ, never the warped asphalt UV, or the joints bend.
    vec4 slab = millosConcreteSlab(worldXZ, ${SLAB_JOINT_PITCH.toFixed(1)}, ${SLAB_JOINT_WIDTH.toFixed(3)});
    // Blade-clump break-up for the near grass (surfaceGrit.ts), zero at range.
    float grassGritTone = millosGrit(worldXZ, ${GRASS_GRIT_CELL.toFixed(3)});
    // Mown stripes, faded out before a pass narrows to a pixel. Top level for
    // the same fwidth reason as the slab.
    vec2 terFootprint = fwidth(worldXZ);
    float terStripePhase = worldXZ.y * ${TER_STRIPE_FREQUENCY};
    float terStripe = clamp(sin(terStripePhase) * 3.0, -1.0, 1.0) *
      (1.0 - smoothstep(0.35, 0.9, terFootprint.y * ${TER_STRIPE_FREQUENCY}));
    vec2 splatUV = (worldXZ - uTerrainBoundsMin) / (uTerrainBoundsMax - uTerrainBoundsMin);
    vec4 splat = texture2D(uSplatMap, splatUV);

    float totalWeight = splat.r + splat.g + splat.b + splat.a + 0.001;
    vec4 weights = splat / totalWeight;

    // Ground character (groundCharacter.ts), one tap at the splat's own UV.
    // Worn ground is the dirt channel's packed earth, moved over from the grass
    // weight BEFORE the channel gates and the height blend: the earth's own
    // albedo and relief arrive, and the blend frays the boundary against the
    // grass tussocks, so a path shoulder is ragged at centimetre scale from a
    // field baked at half a metre.
    vec4 terChar = vec4(0.5);
    if (uTerHasCharacter > 0.5) terChar = texture2D(uTerCharacter, splatUV);
    float terLush = mix(0.5, terChar.b, uTerGround);
    float terKept = clamp(terChar.a * 2.0 - 1.0, 0.0, 1.0) * uTerGround;
    gTerrainKept = terKept;
    float terWear = clamp(1.0 - terChar.a * 2.0, 0.0, 1.0) * uTerGround;${SWARD_PLACE}
    weights.a += weights.r * terWear;
    weights.r *= 1.0 - terWear;

    vec2 grassUV = vec2(
      worldXZ.x * TERRAIN_GRASS_COS - worldXZ.y * TERRAIN_GRASS_SIN,
      worldXZ.x * TERRAIN_GRASS_SIN + worldXZ.y * TERRAIN_GRASS_COS
    ) / uGrassScale;
    // A continuous, low-frequency warp bends the 6.5 m tile lattice without
    // another texture tap. Both albedo and packed relief follow the same UV.
    // Its Jacobian stays positive, so no folds or hard cell boundaries appear.
    vec2 grassWarpPhase = vec2(
      dot(grassUV, vec2(0.11, 0.37)),
      dot(grassUV, vec2(0.29, -0.13))
    );
    vec2 grassWarpSlope = vec2(0.68, 0.53) * cos(grassWarpPhase);
    grassUV += vec2(0.68, 0.53) * sin(grassWarpPhase);
    vec2 asphaltUV = worldXZ / uAsphaltScale;
    // The same zero-tap warp for the asphalt lattice. Its 3.3 m tile repeats
    // 18 times across the yard, and the eye locked onto it as a scalloped grid
    // in the 'yard' capture. Different coefficients from the grass so the two
    // fields never move together; the Jacobian stays positive (det > 0.8).
    vec2 asphaltWarpPhase = vec2(
      dot(asphaltUV, vec2(0.13, 0.31)),
      dot(asphaltUV, vec2(0.27, -0.17))
    );
    vec2 asphaltWarpSlope = vec2(0.6, 0.55) * cos(asphaltWarpPhase);
    asphaltUV += vec2(0.6, 0.55) * sin(asphaltWarpPhase);
    vec2 roadUV = worldXZ / uRoadScale;
    vec2 dirtUV = worldXZ / uDirtScale;

    bool hasSurface = uHasSurfaceMaps > 0.5;

    // Per-channel gates. Splat regions are painted at full intensity with soft
    // edges only a few units wide, so these branches are strongly screen-space
    // coherent: the pure-grass majority of the frame pays for one channel, not
    // four. Do not replace the gate with anything driven by per-pixel noise.
    vec3 albedoGrass = uGrassColor;
    vec3 albedoAsphalt = uAsphaltColor;
    vec3 albedoRoad = uRoadColor;
    vec3 albedoDirt = uDirtColor;
    vec4 surfGrass = TERRAIN_FLAT_SURFACE;
    vec4 surfAsphalt = TERRAIN_FLAT_SURFACE;
    vec4 surfRoad = TERRAIN_FLAT_SURFACE;
    vec4 surfDirt = TERRAIN_FLAT_SURFACE;

    if (weights.r > TERRAIN_WEIGHT_EPS) {
      if (uHasGrassTexture > 0.5) {
        albedoGrass = texture2D(uGrassTexture, grassUV).rgb * uGrassColor;
      }
      // The grass tile-break term used to be a SECOND tap of this same surface
      // texture at 0.1369x the UV rate. It now rides in the alpha channel of
      // the macro map, which is already being sampled a few lines below, at the
      // same calibrated spread (see MACRO_BREAK_STDDEV in terrainTextures.ts).
      // That deletes one texture tap from every grass fragment on every tier
      // above 'low' - and it was the worst tap in the shader, because two wildly
      // different mip levels of one texture means two separate cache footprints.
      if (hasSurface) surfGrass = texture2D(uGrassSurface, grassUV);
    }
    // Lush toward a deeper cooler green, parched toward straw, mown lawn a
    // fresher even green with its passes. The same numbers as groundTint().
    float terS = terLush * 2.0 - 1.0;
    vec3 terTint = mix(vec3(1.0), terS >= 0.0 ? TER_LUSH : TER_DRY, abs(terS));
    terTint *= mix(vec3(1.0), TER_LAWN, terKept);
    terTint *= 1.0 + 0.07 * terStripe * smoothstep(0.6, 0.85, terKept);
    albedoGrass *= terTint;
    albedoGrass = mix(albedoGrass, vec3(dot(albedoGrass, vec3(0.2126, 0.7152, 0.0722))),
      ${TER_LAWN_DESATURATE.toFixed(2)} * uTerLawnTone);
    if (weights.g > TERRAIN_WEIGHT_EPS) {
      if (uHasAsphaltTexture > 0.5) {
        albedoAsphalt = texture2D(uAsphaltTexture, asphaltUV).rgb * uAsphaltColor;
      }
      if (hasSurface) surfAsphalt = texture2D(uTarmacSurface, asphaltUV);
    }
    if (weights.b > TERRAIN_WEIGHT_EPS) {
      if (uHasAsphaltTexture > 0.5) {
        albedoRoad = texture2D(uAsphaltTexture, roadUV).rgb * uRoadColor;
      }
      if (hasSurface) surfRoad = texture2D(uTarmacSurface, roadUV);
    }
    if (weights.a > TERRAIN_WEIGHT_EPS) {
      if (uHasDirtTexture > 0.5) {
        albedoDirt = texture2D(uDirtTexture, dirtUV).rgb * uDirtColor;
      }
      if (hasSurface) surfDirt = texture2D(uDirtSurface, dirtUV);
    }

    float viewDist = length(vWorldPosition - cameraPosition);

    // Height-based blend. Instead of cross-fading four colours through a band
    // of half-and-half pixels, the taller surface wins locally, so gravel pokes
    // through grass and grass grows into the asphalt joints. ~10 ALU, no extra
    // taps: the height already arrived in the packed surface alpha.
    //
    // Skipped where one channel already owns the fragment, which is most of the
    // frame: with weights (w, 0, 0, 0) the whole operation provably reduces to
    // the identity - the cut only ever subtracts, the three zero channels stay
    // zero, and the surviving channel renormalises back to 1. Measured worst
    // case for the skipped path is a 0.2% weight difference on the one live
    // channel, which cannot be seen. The 0.995 test is screen-space
    // coherent for exactly the reason the per-channel gates above are.
    float peakWeight = max(max(weights.r, weights.g), max(weights.b, weights.a));
    if (hasSurface && peakWeight < 0.995) {
      vec4 heights = vec4(surfGrass.a, surfAsphalt.a, surfRoad.a, surfDirt.a);
      vec4 w = weights * (heights + 0.05);
      float peak = max(max(w.r, w.g), max(w.b, w.a));
      // Relax toward a soft blend with distance: once the surface maps mip out
      // the heights converge on their means, and a hard threshold on converged
      // values would snap the boundary to a straight line.
      float sharpness = mix(uBlendSharpness, 0.65, smoothstep(60.0, 180.0, viewDist));
      // The cut MUST be clamped at zero. Whenever sharpness exceeds the peak -
      // which happens on every pure-grass fragment past 180 units, and in the
      // low tail of the height distribution up close - an unclamped
      // "w - (peak - sharpness)" subtracts a negative and therefore ADDS weight
      // to channels whose weight is exactly zero, washing distant grass with
      // ~10% each of asphalt, road and dirt. Clamped, the operation can only
      // ever reduce, so a zero weight stays zero and the peak channel always
      // retains min(peak, sharpness) > 0.
      float cut = max(peak - sharpness, 0.0);
      w = max(w - cut, 0.0);
      weights = w / (w.r + w.g + w.b + w.a + 1e-4);
    }

    vec3 macroTint = vec3(1.0);
    float grassBreak = 1.0;
    float ripe = 0.38;
    float turfPatchy = 0.5;

    // Macro variation. A low-frequency control map at 175 world units, plus an
    // optional second tap at 38 units (rotated to decorrelate it), shared by all
    // four channels, so the field changes character over spans the eye reads as
    // terrain rather than as texture.
    //
    // The second tap is a REAL branch on a uniform, not a multiply by zero: it
    // is coherent across the entire draw, so on tiers below 'high' the sample
    // is genuinely never issued.
    //
    // The two-tap and one-tap forms are RMS-MATCHED, which is not the same as
    // "give the far tap the whole weight". The control channels are
    // standardised to a known spread and the two taps are decorrelated, so a
    // weighted sum of both partially cancels: 0.65*far + 0.35*near carries
    // sqrt(0.65^2 + 0.35^2) = 0.738 of one channel's spread, not 1.0. Simply
    // dropping the near term would have left medium's ground with 36% MORE
    // macro mottling than ultra's and 14% less hue drift - a tier inversion.
    // Mixing in signed space against the matching gains keeps the variation
    // strength identical across tiers and changes only its frequency content.
    // The nearW = 1 arm is algebraically identical to the original expression.
    if (uMacroAmount > 0.0) {
      vec4 macroFar = texture2D(uMacroNoise, worldXZ / 175.0);
      float nearW = uMacroNearAmount;
      vec3 macroNear = vec3(0.5);
      if (nearW > 0.0) {
        vec2 macroNearUV = vec2(
          worldXZ.x * 0.6 - worldXZ.y * 0.8,
          worldXZ.x * 0.8 + worldXZ.y * 0.6
        ) / 38.0;
        macroNear = texture2D(uMacroNoise, macroNearUV).rgb;
      }

      vec3 farSigned = macroFar.rgb - 0.5;
      vec3 nearSigned = macroNear - 0.5;

      // 0.738241 = length(vec2(0.65, 0.35)), 0.710634 = length(vec2(0.55, 0.45)),
      // 1.166190 = length(vec2(1.0, 0.6)).
      float dry = clamp(0.5 + mix(
        farSigned.r * 0.738241,
        farSigned.r * 0.65 + nearSigned.r * 0.35, nearW), 0.0, 1.0);
      float soil = clamp(0.5 + mix(
        farSigned.g * 0.710634,
        farSigned.g * 0.55 + nearSigned.g * 0.45, nearW), 0.0, 1.0);
      float hue = mix(
        farSigned.b * 1.166190,
        farSigned.b + nearSigned.b * 0.6, nearW);

      // Range kept inside 0.78-1.22 so the field cannot be pushed bright enough
      // to clip against the sky.
      macroTint = mix(vec3(0.72, 0.80, 0.66), vec3(1.22, 1.26, 0.96), dry);
      // Soiling is centred on 1.0, not on 1.0-to-darker: "soil" has mean 0.5, so
      // a mix(1.0, 0.88, soil) would have cost a flat 6% brightness everywhere
      // in exchange for the variation. This keeps the variation and the mean.
      macroTint *= mix(1.06, 0.94, soil);
      macroTint += vec3(hue * 0.12, hue * 0.03, -hue * 0.09);
      vec3 pavedMacro = vec3((0.85 + 0.3 * dry) * mix(1.04, 0.96, soil));
      macroTint = mix(pavedMacro, macroTint, clamp(weights.r + weights.a, 0.0, 1.0));

      // Reuse the two existing scales. The alpha field breaks up the margins
      // of the long dry sweeps without an extra noise sample or varying.
      float exposure = dry + hue * 0.38 - (soil - 0.5) * 0.22 + (macroFar.a - 0.5) * 0.85;
      ripe = mix(ripe, smoothstep(0.19, 0.87, exposure), uMacroAmount);
      // Grass tile break, mean-centred on 0.5 by the generator and standardised
      // to the same spread the grass surface height channel had, so the 0.55
      // stays the value it was calibrated at when this cost its own tap.
      grassBreak = 1.0 + (macroFar.a - 0.5) * 0.55 * weights.r * uMacroAmount;
      turfPatchy = macroFar.a;
    }

    // Green leaves reflect some blue as well as green. Without it the display
    // toe clips the blue channel to black and every sunny verge turns yellow.
    // Dry, exposed tufts tend to straw; shade keeps a cooler, deeper green.
    // Mix the pigments before splatting, so stone and soil keep their colours.
    // ART A4: this step and the bare macroTint on grass go when A4 is on for good
    vec3 meadow = albedoGrass;
    vec3 pasture = mix(vec3(0.59, 0.83, 0.35), vec3(1.16, 0.79, 0.16), ripe);
    albedoGrass.b += pasture.b * albedoGrass.g;
    albedoGrass.rg *= pasture.rg;
    if (uArtA4 > 0.0) {
      meadow = mix(meadow, meadowCalm(terTint, uTerLawnTone) * uGrassColor,
        uArtA4 * meadowCalmAt(terFootprint, turfPatchy));
      albedoGrass = mix(albedoGrass, meadowPasture(meadow, ripe), uArtA4);
      if (uMacroAmount > 0.0)
        macroTint = mix(macroTint, meadowMacro(macroTint), uArtA4 * weights.r);
    }
    vec3 albedo =
      albedoGrass * weights.r +
      albedoAsphalt * weights.g +
      albedoRoad * weights.b +
      albedoDirt * weights.a;
    albedo *= mix(vec3(1.0), macroTint, uMacroAmount);
    albedo *= grassBreak;

    // Poured hardstanding: per-slab tone, the odd paler replaced slab, the
    // sawn joint and the grit either side of it. Weighted by the hardstanding
    // channel alone, so roads, verges and grass never take the grid. The same
    // numbers as the yard planes slab world-surface profile.
    float slabTone = slab.y * 0.08 + slab.w * 0.11;
    float slabDark = max(slab.x * 0.5, slab.z * 0.08);
    albedo *= 1.0 + (slabTone - slabDark) * weights.g * clamp(uSurfStrength, 0.0, 1.0);
    // Worn hardstanding (concreteSlab.ts, term matHardstanding): oil,
    // patch repairs, cracks, chipped arrises, moss in the joints, gullies. The
    // footprint is taken at the top level, so the body runs only where the
    // hardstanding channel lies and grass fragments never pay for it.
    vec3 hardTint = vec3(1.0);
    float hardRough = 0.0;
    float hardHeight = 0.0;
    float hardWeight = weights.g * clamp(uMatHardstanding, 0.0, 1.0);
    if (hardWeight > TERRAIN_WEIGHT_EPS) {
      millosHardstandingWearFw(worldXZ, ${SLAB_JOINT_PITCH.toFixed(1)}, terFootprint, hardTint, hardRough, hardHeight);
      albedo *= mix(vec3(1.0), hardTint, hardWeight);
    }
    float grassGrit = grassGritTone * 0.22 * weights.r * clamp(uSurfStrength, 0.0, 1.0);
    albedo *= 1.0 + grassGrit;${SWARD_TONE}

    float blendedHeight = dot(
      vec4(surfGrass.a, surfAsphalt.a, surfRoad.a, surfDirt.a),
      weights
    );
    // Cavity AO from the height field. This is the contact darkening the ground
    // has never had; SSAO handles where objects meet the ground, this handles
    // the ground's own crevices.
    // The remap is deliberately NOT linear in height. The height channel is
    // mean-centred on 0.5 by the generator (that is what makes it usable as a
    // signed detail term), so a linear mix would put the AVERAGE texel at 0.775
    // and dim all 1.44M square units by a flat 8-18% - a global darkening
    // dressed up as occlusion, on the one surface the audit called too dark.
    // smoothstep leaves the typical texel at ~0.99 and only bites in the low
    // tail, which is what a cavity map is supposed to do.
    gTerrainAO = hasSurface ? mix(0.55, 1.0, smoothstep(0.05, 0.55, blendedHeight)) : 1.0;
    albedo *= mix(1.0, gTerrainAO, 0.35);

    gTerrainAlbedo = albedo;
    gTerrainGrassWeight = weights.r;
${
  SEASONS
    ? `    if (uSeasonCold.w > 0.5)
      gTerrainAlbedo = mix(mix(albedo, seasonEarth(albedo, worldXZ), weights.a), seasonTurf(albedo, worldXZ), weights.r);`
    : ''
}

    vec4 channelRoughness = vec4(
      surfGrass.b, surfAsphalt.b, surfRoad.b, surfDirt.b
    ) * uRoughnessRemap;
    gTerrainRoughness = hasSurface
      ? clamp(dot(channelRoughness, weights) + hardRough * hardWeight, 0.05, 1.0)
      : 0.8;

    vec3 worldNormal = normalize(vWorldNormal);
    gTerrainNormalWorld = worldNormal;

    if (hasSurface) {
      vec2 nGrass = surfGrass.rg * 2.0 - 1.0;
      // Transform the sampled relief gradient by the warp Jacobian transpose
      // before undoing the grass UV rotation, keeping light on the right slope.
      nGrass = vec2(
        (1.0 + 0.11 * grassWarpSlope.x) * nGrass.x + 0.29 * grassWarpSlope.y * nGrass.y,
        0.37 * grassWarpSlope.x * nGrass.x + (1.0 - 0.13 * grassWarpSlope.y) * nGrass.y
      );
      nGrass = vec2(
        TERRAIN_GRASS_COS * nGrass.x + TERRAIN_GRASS_SIN * nGrass.y,
        -TERRAIN_GRASS_SIN * nGrass.x + TERRAIN_GRASS_COS * nGrass.y
      );
      vec2 nAsphalt = surfAsphalt.rg * 2.0 - 1.0;
      // Warp Jacobian transpose, as for the grass, or the relief lights a
      // slope that is no longer under its own albedo.
      nAsphalt = vec2(
        (1.0 + 0.13 * asphaltWarpSlope.x) * nAsphalt.x + 0.27 * asphaltWarpSlope.y * nAsphalt.y,
        0.31 * asphaltWarpSlope.x * nAsphalt.x + (1.0 - 0.17 * asphaltWarpSlope.y) * nAsphalt.y
      );
      vec2 nRoad = surfRoad.rg * 2.0 - 1.0;
      vec2 nDirt = surfDirt.rg * 2.0 - 1.0;

      vec2 tangentXY =
        nGrass * (weights.r * uNormalStrength.x) +
        nAsphalt * (weights.g * uNormalStrength.y) +
        nRoad * (weights.b * uNormalStrength.z) +
        nDirt * (weights.a * uNormalStrength.w);

      // Fade micro-relief out with distance. Beyond ~165 units a texel is far
      // smaller than a pixel and the perturbation only aliases into sparkle.
      tangentXY *= 1.0 - smoothstep(70.0, 165.0, viewDist);

      // Ground undulation from the character map: hummocks of 4-26 m that a
      // low sun rakes across. Metres-scale, so unlike the micro relief above it
      // still resolves at range; it goes only where the map's own texels shrink
      // below a pixel. On grass and worn earth, never on surfaced ground.
      vec2 terSlope = (terChar.rg - 0.5) * 0.5;
      tangentXY -= terSlope * (weights.r + weights.a) * uTerRelief *
        (1.0 - smoothstep(260.0, 420.0, viewDist));

      float tangentZ = sqrt(max(1.0 - dot(tangentXY, tangentXY), 0.05));

      // The tiling UV IS world XZ, so the tangent basis is analytically the
      // world X and Z axes - no derivative-based TBN, no cross product, and no
      // degenerate case to guard against.
      gTerrainNormalWorld = normalize(
        vec3(tangentXY.x, 0.0, tangentXY.y) + worldNormal * max(tangentZ, 0.05)
      );
    }

    // ART D13: the yard planes' and roads' own fine grain, where a pixel can hold it.
    float grainPx = max(terFootprint.x, terFootprint.y);
    float grainHard = (weights.g + weights.b) * uGroundGrain;
    if (grainHard > TERRAIN_WEIGHT_EPS && grainPx < 0.014 && worldNormal.y > 0.8) {
      vec3 grainTint;
      float grainRough;
      vec2 grainSlope;
      millosGroundGrain(worldXZ, weights.g >= weights.b ? 3.0 : 2.0, grainPx, grainTint, grainRough, grainSlope);
      gTerrainAlbedo *= mix(vec3(1.0), grainTint, grainHard);
      gTerrainRoughness = clamp(gTerrainRoughness + grainRough * grainHard, 0.05, 1.0);
      gTerrainNormalWorld = normalize(gTerrainNormalWorld - vec3(grainSlope.x, 0.0, grainSlope.y) * grainHard);
    }

    gTerrainPuddle = 0.0;
    if (uWetLook > 0.5) {
      // Rain as wetGround.ts has it: yard, road and worn earth keep water in
      // the dips the yard slabs share, and wear a thin film between them.
      float wetHard = (weights.g + weights.b + weights.a) * smoothstep(0.82, 0.97, worldNormal.y);
      gTerrainWetFoot = max(terFootprint.x, terFootprint.y);
      gTerrainWetFilm = wetHard * smoothstep(0.15, 0.78, uSurfaceWetness);
      vec2 wetPools = millosWetPools(worldXZ, gTerrainWetFoot, uSurfaceWetness,
        (weights.g + 0.62 * weights.b + 0.72 * weights.a) * step(0.05, wetHard), weights.g);
      gTerrainPuddle = wetPools.x * wetHard;
      gTerrainWetMargin = wetPools.y * wetHard;
      gTerrainNormalWorld = normalize(mix(gTerrainNormalWorld, worldNormal, gTerrainPuddle));
    } else if (uSurfaceWetness > 0.0) {
      // ART A8: this branch goes when A8 is on for good.
      float puddleHard =
        clamp(weights.g + weights.b + weights.a * 0.45, 0.0, 1.0) *
        smoothstep(0.82, 0.97, worldNormal.y);
      if (puddleHard > 0.0) {
        float puddleField =
          millosGritNoise(worldXZ * 0.12 + vec2(4.2, 9.7)) * 0.55 +
          millosGritNoise(worldXZ * 0.32 + vec2(13.1, 2.8)) * 0.30 +
          millosGritNoise(worldXZ * 0.85 + vec2(7.4, 19.3)) * 0.15;
        gTerrainPuddle =
          smoothstep(0.42 - 0.14 * uSurfaceWetness, 0.74 - 0.08 * uSurfaceWetness, puddleField) *
          puddleHard *
          smoothstep(0.20, 0.82, uSurfaceWetness);
        gTerrainNormalWorld = normalize(mix(gTerrainNormalWorld, worldNormal, gTerrainPuddle * 0.9));
      }
    }
  }
`;

// Replace the diffuseColor calculation
const fragmentShaderDiffuseReplace = `
  computeTerrain(vWorldPosition.xz);
  diffuseColor.rgb *= gTerrainAlbedo;
`;

const fragmentShaderRoughnessReplace = `
  roughnessFactor = gTerrainRoughness;
  // Rain soaks the ground: darker albedo, glossier film. Inert while dry.
  vec3 terrainWetAlbedo = diffuseColor.rgb;
  if (uWetLook > 0.5) {
    if (uSurfaceWetness > 0.0) {
      millosWetSoak(terrainWetAlbedo, 1.0, gTerrainGrassWeight, uSurfaceWetness);
      roughnessFactor *= mix(1.0, WET_FILM_ROUGHNESS, gTerrainWetFilm);
      roughnessFactor = mix(roughnessFactor, min(roughnessFactor, WET_MARGIN_ROUGHNESS), gTerrainWetMargin);
      terrainWetAlbedo *= 1.0 - WET_BED_SHADE * gTerrainPuddle;
      roughnessFactor = mix(roughnessFactor, 0.05, gTerrainPuddle);
    }
  } else {
    // ART A8: this branch goes when A8 is on for good.
  millosWetGround( terrainWetAlbedo, roughnessFactor );
  if (gTerrainPuddle > 0.0) {
    terrainWetAlbedo *= 1.0 - 0.22 * gTerrainPuddle;
    roughnessFactor = mix(roughnessFactor, 0.06, gTerrainPuddle);
  }
  }
  diffuseColor.rgb = terrainWetAlbedo;
`;

// <normal_fragment_maps> compiles to nothing without USE_NORMALMAP, and sits
// immediately after <normal_fragment_begin> where `normal` is defined - the
// correct anchor for replacing the shading normal.
const fragmentShaderNormalReplace = `
  normal = normalize((viewMatrix * vec4(gTerrainNormalWorld, 0.0)).xyz);
  // Standing blades face a low sun (groundCharacter.ts, GRASS_BLADE_LEAN):
  // grass only, by its cover, less where it is mown short. Earth, paths,
  // hardstanding and rock keep their own normal.
  #if NUM_DIR_LIGHTS > 0
    float terLean = gTerrainGrassWeight * uTerBlade *
      mix(${GRASS_BLADE_LEAN.meadow.toFixed(3)}, ${GRASS_BLADE_LEAN.lawn.toFixed(3)}, gTerrainKept);
    if (terLean > 0.0005) {
      vec3 terUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
      vec3 terGeometric = normalize((viewMatrix * vec4(normalize(vWorldNormal), 0.0)).xyz);
      normal = terBladeLean(normal, terGeometric, terUp, directionalLights[0].direction, terLean);
    }
  #endif
`;

// <aomap_fragment> is the first point at which reflectedLight is in scope.
/**
 * Turf in a hedge's shade was as black as oil, a twentieth of the turf beside it, while
 * paving in the same shade was not: the sky is its only fill, and a sward's blades also
 * hand on the light of the sunlit grass round them (finFields). By day only, and only
 * what comes from all round, so sunlit turf, night and rain keep their tone.
 * Rimed turf is pale already, and with this it went mint green (E17).
 */
const TURF_SHADE = artOn('finFields')
  ? `
  #if NUM_DIR_LIGHTS > 0
    reflectedLight.indirectDiffuse *= 1.0 + vec3(1.5, 1.75, 1.35) * gTerrainGrassWeight${SEASONS ? ' * (1.0 - min(1.0, 1.5 * uSeasonCold.x))' : ''}
      * smoothstep(0.05, 0.6, dot(directionalLights[0].color, vec3(0.2126, 0.7152, 0.0722)));
  #endif`
  : '';

const fragmentShaderAOReplace = `
  float terrainAOFactor = mix(1.0, gTerrainAO, uAOIntensity);
  reflectedLight.indirectDiffuse *= terrainAOFactor * millosTerrainSky;${TURF_SHADE}${SEASON_TURF_SHADE}
  reflectedLight.indirectSpecular *= terrainAOFactor;
  float dryGrass = gTerrainGrassWeight * (1.0 - uSurfaceWetness);
  // A8: a wet sward is dark, not varnished: its blades still break the sky up.
  if (uWetLook > 0.5) {
    float wetGrass = gTerrainGrassWeight * uSurfaceWetness;
    reflectedLight.directSpecular *= mix(1.0, 0.40, wetGrass);
    reflectedLight.indirectSpecular *= mix(1.0, 0.36, wetGrass);
  }
  if (dryGrass > 0.001) {
    reflectedLight.directSpecular *= mix(1.0, 0.18, dryGrass);
    reflectedLight.indirectSpecular *= mix(1.0, 0.30, dryGrass);
    // Grazing sheen: seen low, a sward shows more of its blades' sunlit sides
    // and their translucency, a little paler and warmer. This replaced a gate
    // that multiplied every sunlit grass fragment by (1.85, 1.52, 0.56) and
    // added a yellow on top, which is what turned an olive albedo into the
    // #6fcf2f lime of every exterior frame. Only the sun's own diffuse scales,
    // so shade, night and rain are untouched.
    float bladeSheen = pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 2.0);
    reflectedLight.directDiffuse *= 1.0 + vec3(0.16, 0.15, 0.06) * bladeSheen * dryGrass * uTerSheen;
  }
  if (uWetLook > 0.5) {
    if (gTerrainWetFilm > 0.0) {
      #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
        vec3 terrainWetSky = radiance;
      #elif defined( USE_FOG )
        vec3 terrainWetSky = fogColor;
      #else
        vec3 terrainWetSky = vec3(0.032, 0.048, 0.072);
      #endif
      millosWetMirror(
        vWorldPosition, vec3(0.0, 1.0, 0.0), normalize(geometryViewDir * mat3(viewMatrix)),
        gTerrainPuddle, gTerrainWetFilm, gTerrainWetFoot, terrainWetSky, reflectedLight.indirectSpecular
      );${WET_CLOSED_SKY_GLSL && `\n      ${WET_CLOSED_SKY_GLSL}`}
    }
  } else if (gTerrainPuddle > 0.0) {
    // ART A8: this branch goes when A8 is on for good.
    #ifdef USE_FOG
      vec3 puddleRaw = max(fogColor, vec3(0.028, 0.044, 0.068));
    #else
      vec3 puddleRaw = vec3(0.032, 0.048, 0.072);
    #endif
    millosWetPuddleReflection(
      vWorldPosition, gTerrainNormalWorld, normal, geometryViewDir,
      gTerrainPuddle, 0.0, puddleRaw,
      reflectedLight.directSpecular, reflectedLight.indirectSpecular
    );
  }
`;

/**
 * Replace a three.js shader chunk include, failing loudly in development.
 *
 * A missing anchor makes String.replace a silent no-op, which shows up as
 * "the feature just does nothing" rather than as an error - the exact failure
 * mode the normal/roughness/AO injections are most exposed to.
 */
function injectAfter(source: string, anchor: string, addition: string): string {
  if (!source.includes(anchor)) {
    if (import.meta.env.DEV) {
      console.error(`[TerrainMaterial] shader anchor not found: ${anchor}`);
    }
    return source;
  }
  return source.replace(anchor, `${anchor}\n${addition}`);
}

/** Apply every terrain injection to a compiled-in shader object. */
function injectTerrainShader(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.vertexShader = injectAfter(shader.vertexShader, '#include <common>', vertexShaderPreamble);
  shader.vertexShader = injectAfter(
    shader.vertexShader,
    '#include <beginnormal_vertex>',
    vertexShaderWorldNormal
  );
  shader.vertexShader = injectAfter(
    shader.vertexShader,
    '#include <begin_vertex>',
    vertexShaderDisplacement
  );
  shader.vertexShader = injectAfter(
    shader.vertexShader,
    '#include <worldpos_vertex>',
    vertexShaderWorldPos
  );

  shader.fragmentShader = injectAfter(
    shader.fragmentShader,
    '#include <common>',
    fragmentShaderPreamble
  );
  shader.fragmentShader = injectAfter(
    shader.fragmentShader,
    '#include <color_fragment>',
    fragmentShaderDiffuseReplace
  );
  shader.fragmentShader = injectAfter(
    shader.fragmentShader,
    '#include <roughnessmap_fragment>',
    fragmentShaderRoughnessReplace
  );
  shader.fragmentShader = injectAfter(
    shader.fragmentShader,
    '#include <normal_fragment_maps>',
    fragmentShaderNormalReplace
  );
  shader.fragmentShader = injectAfter(
    shader.fragmentShader,
    '#include <aomap_fragment>',
    fragmentShaderAOReplace
  );
}

/**
 * TerrainMaterial component - use as <meshStandardMaterial> replacement
 *
 * Usage:
 * <mesh>
 *   <planeGeometry args={[width, height]} />
 *   <TerrainMaterial splatMap={mySplatMap} />
 * </mesh>
 */
export function TerrainMaterial(props: TerrainMaterialProps) {
  const materialRef = useRef<THREE.MeshStandardMaterial>(null);
  // Lazy: useRef's argument is evaluated on every render, which would build and
  // discard a whole uniform set each time.
  const uniformsRef = useRef<ReturnType<typeof createTerrainUniforms> | null>(null);
  if (uniformsRef.current === null) uniformsRef.current = createTerrainUniforms(props);

  // Update uniforms when props change
  useEffect(() => {
    const uniforms = uniformsRef.current!;
    if (props.splatMap) {
      uniforms.uSplatMap.value = props.splatMap;
    }
    if (props.heightmap !== undefined) {
      uniforms.uHeightmap.value = props.heightmap;
      uniforms.uHasHeightmap.value = props.heightmap ? 1.0 : 0.0;
    }
    if (props.displacementDepth !== undefined) {
      uniforms.uDisplacementDepth.value = props.displacementDepth;
    }
    // CRITICAL: Update bounds uniforms - without this, UV mapping is wrong!
    if (props.bounds) {
      uniforms.uTerrainBoundsMin.value.set(props.bounds.minX, props.bounds.minZ);
      uniforms.uTerrainBoundsMax.value.set(props.bounds.maxX, props.bounds.maxZ);
    }
    uniforms.uGrassColor.value.copy(
      resolveChannelColor(props.grassTexture, props.grassColor, TerrainChannel.GRASS)
    );
    uniforms.uAsphaltColor.value.copy(
      resolveChannelColor(props.asphaltTexture, props.asphaltColor, TerrainChannel.ASPHALT)
    );
    uniforms.uRoadColor.value.copy(
      resolveChannelColor(props.asphaltTexture, props.roadColor, TerrainChannel.ROAD)
    );
    uniforms.uDirtColor.value.copy(
      resolveChannelColor(props.dirtTexture, props.dirtColor, TerrainChannel.DIRT)
    );
    if (props.grassTexture !== undefined) {
      uniforms.uGrassTexture.value = props.grassTexture;
      uniforms.uHasGrassTexture.value = props.grassTexture ? 1.0 : 0.0;
    }
    if (props.asphaltTexture !== undefined) {
      uniforms.uAsphaltTexture.value = props.asphaltTexture;
      uniforms.uHasAsphaltTexture.value = props.asphaltTexture ? 1.0 : 0.0;
    }
    if (props.dirtTexture !== undefined) {
      uniforms.uDirtTexture.value = props.dirtTexture;
      uniforms.uHasDirtTexture.value = props.dirtTexture ? 1.0 : 0.0;
    }
    // Surface maps arrive or disappear as a set when the quality tier changes.
    uniforms.uGrassSurface.value = props.grassSurface ?? null;
    uniforms.uTarmacSurface.value = props.tarmacSurface ?? null;
    uniforms.uDirtSurface.value = props.dirtSurface ?? null;
    uniforms.uHasSurfaceMaps.value =
      props.grassSurface || props.tarmacSurface || props.dirtSurface ? 1.0 : 0.0;
    uniforms.uMacroNoise.value = props.macroNoise ?? null;
    uniforms.uMacroAmount.value = props.macroNoise ? (props.macroAmount ?? 1.0) : 0.0;
    uniforms.uMacroNearAmount.value = props.macroNoise ? (props.macroNearAmount ?? 1.0) : 0.0;
    if (props.grassScale !== undefined) {
      uniforms.uGrassScale.value = props.grassScale;
    }
    if (props.asphaltScale !== undefined) {
      uniforms.uAsphaltScale.value = props.asphaltScale;
    }
    if (props.roadScale !== undefined) {
      uniforms.uRoadScale.value = props.roadScale;
    }
    if (props.dirtScale !== undefined) {
      uniforms.uDirtScale.value = props.dirtScale;
    }
    if (props.normalStrength) {
      uniforms.uNormalStrength.value.set(...props.normalStrength);
    }
    if (props.roughnessRemap) {
      uniforms.uRoughnessRemap.value.set(...props.roughnessRemap);
    }
    if (props.aoIntensity !== undefined) {
      uniforms.uAOIntensity.value = props.aoIntensity;
    }
    if (props.blendSharpness !== undefined) {
      uniforms.uBlendSharpness.value = props.blendSharpness;
    }
    uniforms.uTerCharacter.value = props.characterMap ?? null;
    uniforms.uTerHasCharacter.value = props.characterMap ? 1.0 : 0.0;
  }, [props]);

  // Create material with custom shader injection
  // IMPORTANT: Include heightmap in deps so material recreates when texture changes
  const displacementScale = props.displacementDepth ?? 2.5;
  const material = useMemo(() => {
    const hasDisplacement = !!props.heightmap;

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff, // White base, terrain colors applied in shader
      roughness: 0.8, // Overridden per fragment when surface maps are bound
      metalness: 0.0,
      side: THREE.FrontSide,
      // The unified terrain is the exterior base layer. Bias it away from the
      // camera so authored roads, paths, shorelines, and water remain visible.
      polygonOffset: true,
      polygonOffsetFactor: POLYGON_OFFSET.exteriorBase.factor,
      polygonOffsetUnits: POLYGON_OFFSET.exteriorBase.units,
      // NOTE: We use CUSTOM vertex shader displacement instead of built-in displacementMap
      // This is more reliable when combined with onBeforeCompile shader injection
    });

    // The exterior terrain already uses all 16 fragment samplers on Metal.
    // The hall's local emitters cannot reach it. Omit their texture and the
    // indoor vertex field before three generates either shader prefix.
    mat.defines = { ...mat.defines, MILLOS_NO_SPILL: 1, MILLOS_NO_HALL_CACHE: 1 };

    // Stable cache key - only changes when displacement config changes (not every frame!)
    // Everything added since is gated on uniform floats rather than #defines, so
    // there are still exactly two program variants and this key stays correct.
    const hasDisplacementKey = hasDisplacement ? 'disp' : 'nodisp';
    // v13: wet-ground response. v12: continuous grass UV warp and matching relief Jacobian. three uses this key
    // INSTEAD of hashing the injected source, so it has to be bumped whenever
    // that source changes or a warm program cache could serve the old one.
    // v15: river-bed caustics after the light loop (utils/waterCaustics.ts).
    // v16: ground character map (groundCharacter.ts), mown stripes, the
    // sun-warm gate replaced by a grazing sheen.
    // v17: the included concrete wear code changed (concreteSlab.ts, 2026-12-11).
    mat.customProgramCacheKey = () =>
      `terrain_v17_${hasDisplacementKey}_cloud1_meadow1_ridge1_grain1${SEASON_KEY}${artOn('finFields') ? '_shade1' : ''}${SWARD_KEY}`;

    // Inject custom shader code
    mat.onBeforeCompile = (shader) => {
      // Uniforms are shared BY REFERENCE, so textures that arrive later flip a
      // uniform without triggering a shader recompile.
      Object.assign(shader.uniforms, uniformsRef.current!);
      bindSeason(shader.uniforms);
      injectTerrainShader(shader);
      injectCloudShadow(shader);
      injectWaterCaustics(shader, RIVER_BED_CAUSTICS, RIVER_BED_CAUSTIC_UNIFORMS);
    };

    // Force shader recompilation when uniforms change
    mat.needsUpdate = true;

    return mat;
  }, [props.heightmap, displacementScale]);

  // Update material ref
  useEffect(() => {
    if (materialRef.current !== material) {
      (materialRef as React.MutableRefObject<THREE.MeshStandardMaterial | null>).current = material;
    }
  }, [material]);

  // Dispose the material (and its compiled shader program) when it is replaced
  // or the terrain unmounts, preventing a GPU resource leak on quality toggles.
  useEffect(() => () => material.dispose(), [material]);

  return <primitive object={material} attach="material" />;
}
