/**
 * ART E1. Where the hills meet the lawn, and how their fields are drawn.
 *
 * The two site hills stand up through the flat valley floor, so the line where
 * they meet it is a level curve and reads as a ruled one: two materials with two
 * greens, two grains and two lights on either side of it. Moving the line hides
 * nothing. What is here makes the hill BE the lawn at the line, and turn into
 * hill country over a wide, broken band above it:
 *
 * - FOOT: up to a few metres of rise (a wandering height, 5 to 30 m of slope)
 *   the hill takes the terrain's own turf: its albedo texture, its 175 m field,
 *   its pasture step (`meadowColour.ts`), its relief, a level shading normal and
 *   its share of sky. Hedges, crops, tracks and woods come in above it.
 * - PASTURE carries the turf's grain up the slope and the lawn's green part way,
 *   in place of dark oval clumps.
 * - ROWS keep one bearing across a holding. The bearing is stored a texel at a
 *   time, and filtering it across a boundary turned the last rows of every
 *   field; it is now read unfiltered. The rows run out to a soft grass margin,
 *   and the band of rows bent round the edge is gone.
 * - HEDGES are lumps of bush with a ragged edge and a broken top, not a rounded
 *   band.
 * - LIGHT: at the line every light the hill takes is the lawn's: a level normal
 *   for the shading, the sun-facing gate and the blades' lean, the same shadows,
 *   the ridge's evening shade. All of it eases into the hill's own over a few
 *   metres of rise. The sward stops shining at a low angle, as the lawn's did
 *   (dry blades have no gloss to give), and rain darkens it like the lawn.
 *
 * The GLSL goes into `hillCountry.ts` at its named points. Everything is behind
 * `uArtE1`, a uniform, so nothing recompiles and at 0 nothing is sampled. The one
 * thing decided when the program is built is the cloud and ridge shadow, which
 * lane `trees` (E6) also gives the hills: `injectCloudShadow` may be called twice.
 */
import * as THREE from 'three';
import { artConst, artOn, artTerm } from '../../runtime/artSwitches';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import { injectCloudShadow } from '../../shaders/skyClouds';
import { SURFACE_WETNESS, WET_GROUND_GLSL } from '../../shaders/surfaceWetness';
import { WET_SOAK } from '../../shaders/wetGround';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { SHARED_TEXTURE_RECIPES } from '../../utils/sharedTextureRecipes';
import {
  LAWN_GREY,
  MEADOW_CALM_GLSL,
  MEADOW_MEAN,
  MEADOW_RIPE_MEAN,
  MEADOW_TURF_GLSL,
} from '../terrain/meadowColour';
import { getGroundCharacterTexture, GRASS_PALETTE, GROUND_TINT } from '../terrain/groundCharacter';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { SPLAT_BOUNDS } from '../terrain/terrainTypes';
import { getTerrainGrassTexture, getTerrainSurfaceMaps } from '../terrain/terrainTextures';

const vec3 = (c: { r: number; g: number; b: number }) =>
  `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;

const tint = (v: readonly number[]) => `vec3(${v.map((c) => c.toFixed(4)).join(', ')})`;
const EARTH_LINEAR = new THREE.Color(GRASS_PALETTE.earth);

/** The hill pastures' share of the lawn's green, and how much paler it is up there. */
export const HILL_PASTURE_LAWN = 0.5;
export const HILL_PASTURE_LIFT = 1.15;
/** Rise above the lawn (m) at which the turf gives way, lowest and highest. */
export const HILL_FOOT_RISE = [0.9, 5.2] as const;

const turf = { value: null as THREE.Texture | null };
const relief = { value: null as THREE.Texture | null };
const macro = { value: null as THREE.Texture | null };
/** Lush, mown and worn ground (`groundCharacter.ts`), which runs on past the join. */
const character = { value: null as THREE.Texture | null };
/** 0 without surface maps (Low), 1 with them, 2 with the near macro tap (High up). */
const detail = { value: 0 };

let bound = false;
/** The lawn's own textures for this quality, asked for once E1 is on. */
function bindTurf() {
  if (!artOn('E1')) return;
  const { quality } = useGraphicsStore.getState().graphics;
  const level = quality === 'low' ? 0 : quality === 'medium' ? 1 : 2;
  detail.value = level;
  if (level === 0) {
    // The lawn's own cached texture. Never import `sharedMaterials.ts` here: this file
    // loads with the first one, and that module draws 43 textures as it is read.
    turf.value = SHARED_TEXTURE_RECIPES.grassColor();
    return;
  }
  const maps = getTerrainSurfaceMaps();
  turf.value = getTerrainGrassTexture();
  relief.value = maps.grass;
  macro.value = maps.macro;
  character.value = getGroundCharacterTexture();
}

/** Bind the foot's uniforms, and the sky's shadows, to a hill program. */
export function injectHillFields(shader: THREE.WebGLProgramParametersWithUniforms): void {
  if (!bound) {
    bound = true;
    onVisualTerm('artE1', bindTurf);
    useGraphicsStore.subscribe(bindTurf);
  }
  Object.assign(shader.uniforms, {
    uArtE1: artTerm('E1'),
    uArtA4: artTerm('A4'),
    uArtTurf: turf,
    uArtTurfRelief: relief,
    uArtTurfField: macro,
    uArtTurfDetail: detail,
    uArtTurfCharacter: character,
    uTerLawnTone: visualTerm('terLawnTone'),
    uSurfaceWetness: SURFACE_WETNESS,
    uWetLook: SURFACE_WETNESS.look,
  });
  // The lawn has both, and a cloud's edge or the ridge's evening shadow stopping
  // at the join would draw the very line this removes.
  // E6 gives the hills the clouds' shadows by itself, where E1 is off.
  if (artOn('E1') || artOn('E6')) injectCloudShadow(shader);
}

/** The program's own part of its cache key. Empty with E1 and E6 off. */
export const hillFieldsKey = () => (artOn('E1') ? '-foot1' : artOn('E6') ? '-cloud1' : '');

/** Declarations. Needs `atmHillNoise`, so it follows the hill's own. */
export const HILL_FIELDS_PARS = /* glsl */ `
float millosTerrainSky = 1.0;
// How far the hill takes its light as the level lawn does: 1 at the line, 0 a few
// metres up. Set in the colour step.
float artLevel = 0.0;
float artGloss = 0.94;
uniform float uWetLook;
#ifdef MILLOS_CLOUD_RECEIVER
#define MILLOS_RIDGE_TERRAIN
#ifdef USE_SHADOWMAP
// The ridge's evening shade is a 12 m lattice, made for flat ground. It must be on
// the hill where the lawn has it; further up the slope's own light says more. It is
// read at the join and carried up, so the two agree there exactly.
vec2 artRidgeLight(vec3 p) {
  vec2 foot = p.xz * min(1.0, ${(SITE_LAYOUT.world.radius + 28).toFixed(1)} / length(p.xz));
  return mix(vec2(1.0), millosRidgeLight(vec3(foot.x, min(p.y, 0.0), foot.y)), artLevel);
}
#define millosRidgeLight artRidgeLight
#endif
#endif
${artConst('uArtE1', 'E1')}
${artConst('uArtA4', 'A4')}
uniform sampler2D uArtTurf;
uniform sampler2D uArtTurfRelief;
uniform sampler2D uArtTurfField;
uniform sampler2D uArtTurfCharacter;
uniform float uArtTurfDetail;
uniform float uTerLawnTone;
${WET_GROUND_GLSL}
${MEADOW_TURF_GLSL}
${MEADOW_CALM_GLSL}
float artFoot = 0.0;
float artWood = 0.0;
float artHedgeRow = 0.0;
vec3 artTilt = vec3(0.0);
float artFar(float metres, float gone, float fp) { return 1.0 - smoothstep(metres, gone, fp); }

// The terrain's grass, as computeTerrain draws it in open meadow: the same
// turned and warped 6.5 m tile, the same field, the same steps in the same order.
vec3 artMeadow(vec2 xz, vec2 dx, vec2 dy, out vec3 tilt) {
  const mat2 turn = mat2(0.819152, 0.573576, -0.573576, 0.819152);
  vec2 uv = turn * xz / 6.5;
  vec2 gx = turn * dx / 6.5, gy = turn * dy / 6.5;
  uv += vec2(0.68, 0.53) * sin(vec2(dot(uv, vec2(0.11, 0.37)), dot(uv, vec2(0.29, -0.13))));
  vec3 grass = textureGrad(uArtTurf, uv, gx, gy).rgb;
  vec3 kind = vec3(1.0);
  float worn = 0.0;
  vec2 lie = vec2(0.0);
  if (uArtTurfDetail > 0.5) {
    vec2 at = (xz - vec2(${SPLAT_BOUNDS.minX.toFixed(1)}, ${SPLAT_BOUNDS.minZ.toFixed(1)}))
      / vec2(${(SPLAT_BOUNDS.maxX - SPLAT_BOUNDS.minX).toFixed(1)}, ${(SPLAT_BOUNDS.maxZ - SPLAT_BOUNDS.minZ).toFixed(1)});
    vec4 ground = textureGrad(uArtTurfCharacter, at, dx / ${(SPLAT_BOUNDS.maxX - SPLAT_BOUNDS.minX).toFixed(1)},
      dy / ${(SPLAT_BOUNDS.maxX - SPLAT_BOUNDS.minX).toFixed(1)});
    float lush = ground.b * 2.0 - 1.0;
    kind = mix(vec3(1.0), lush >= 0.0 ? ${tint(GROUND_TINT.lush)} : ${tint(GROUND_TINT.dry)}, abs(lush))
      * mix(vec3(1.0), ${tint(GROUND_TINT.lawn)}, clamp(ground.a * 2.0 - 1.0, 0.0, 1.0));
    worn = clamp(1.0 - ground.a * 2.0, 0.0, 1.0);
    lie = (ground.rg - 0.5) * 0.5;
  }
  grass *= kind;
  grass = mix(grass, vec3(dot(grass, vec3(0.2126, 0.7152, 0.0722))), ${LAWN_GREY.toFixed(2)} * uTerLawnTone);
  vec3 tint = vec3(1.0);
  float ripe = ${MEADOW_RIPE_MEAN.toFixed(2)};
  float cut = 1.0;
  float patchy = 0.5;
  tilt = vec3(0.0, 0.0, 1.0);
  if (uArtTurfDetail > 0.5) {
    vec4 far = textureGrad(uArtTurfField, xz / 175.0, dx / 175.0, dy / 175.0);
    vec3 a = far.rgb - 0.5;
    vec3 v = a * vec3(0.738241, 0.710634, 1.166190);
    if (uArtTurfDetail > 1.5) {
      const mat2 near = mat2(0.6, 0.8, -0.8, 0.6);
      vec3 b = textureGrad(uArtTurfField, near * xz / 38.0, near * dx / 38.0, near * dy / 38.0).rgb - 0.5;
      v = a * vec3(0.65, 0.55, 1.0) + b * vec3(0.35, 0.45, 0.6);
    }
    float dry = clamp(0.5 + v.r, 0.0, 1.0), soil = clamp(0.5 + v.g, 0.0, 1.0);
    tint = mix(vec3(0.72, 0.80, 0.66), vec3(1.22, 1.26, 0.96), dry) * mix(1.06, 0.94, soil)
      + vec3(0.12, 0.03, -0.09) * v.b;
    ripe = smoothstep(0.19, 0.87, dry + v.b * 0.38 - (soil - 0.5) * 0.22 + (far.a - 0.5) * 0.85);
    cut = 1.0 + (far.a - 0.5) * 0.55;
    patchy = far.a;
    vec4 s = textureGrad(uArtTurfRelief, uv, gx, gy);
    vec2 n = transpose(turn) * (s.rg * 2.0 - 1.0);
    tilt = vec3(n - lie, s.a);
    artGloss = s.b;
    cut *= mix(1.0, mix(0.55, 1.0, smoothstep(0.05, 0.55, s.a)), 0.35);
  }
  grass = mix(grass, meadowCalm(kind, uTerLawnTone), uArtA4 * meadowCalmAt(abs(dx) + abs(dy), patchy));
  // ART A4: the first of the two goes when A4 is on for good
  vec3 cold = vec3(grass.rg * mix(vec2(0.59, 0.83), vec2(1.16, 0.79), ripe),
    grass.b + mix(0.35, 0.16, ripe) * grass.g) * tint;
  vec3 warm = meadowPasture(grass, ripe) * (uArtTurfDetail > 0.5 ? meadowMacro(tint) : tint);
  return mix(mix(cold, warm, uArtA4) * cut, ${vec3(EARTH_LINEAR)} * tint, worn);
}
`;

/** After the bakes are read: one bearing per holding, read unfiltered up close. */
export const HILL_FIELDS_BEARING = /* glsl */ `
  if (uArtE1 > 0.0) {
    ivec2 artAt = ivec2(clamp(atmUV, 0.0, 0.9999) * vec2(textureSize(uAtmHillField, 0)));
    float artBearing = texelFetch(uAtmHillField, artAt, 0).b;
    if (artBearing > 0.05) atmField.b = mix(artBearing, atmField.b, step(2.0, length(fwidth(atmXZ))));
    else atmField.b = min(atmField.b, 0.049);
  }
`;

/** Inside FIELD ROWS, before its tone is used: `atmMargin`, `atmHead`, `atmClump`. */
export const HILL_FIELDS_ROWS = /* glsl */ `
    if (uArtE1 > 0.0) {
      float artEdge = atmEdgeD + (atmHillNoise(atmXZ * 0.31 + 9.7) - 0.5) * 1.6;
      atmMargin = mix(atmMargin, 1.0 - smoothstep(1.7, 3.6, artEdge), uArtE1);
      atmHead *= 1.0 - uArtE1;
    }
`;
export const HILL_FIELDS_PASTURE = /* glsl */ `
    if (uArtE1 > 0.0) {
      // Grazed and ungrazed ground, broad and soft: no clump has an outline.
      float artGraze = (atmHillNoise(atmXZ * 0.052 + 3.9) - 0.5) * 0.16
        + (atmHillNoise(atmXZ * 0.16 + 7.3) - 0.5) * 0.1 * artFar(0.9, 2.2, atmFp);
      atmClump = mix(atmClump, artGraze, uArtE1);
    }
`;

/** After every edge has moved the hedge distance, before its line is drawn. */
export const HILL_FIELDS_HEDGE = /* glsl */ `
  float artBush = 0.5, artLeaf = 0.5;
  if (uArtE1 > 0.0) {
    artBush = mix(0.5, atmHillNoise(atmXZ * 0.43 + 11.3), artFar(0.5, 1.3, atmFp));
    artLeaf = mix(0.5, atmHillNoise(atmXZ * 1.35 + 3.7), artFar(0.16, 0.42, atmFp));
    atmHedgeD += uArtE1 * ((0.5 - artBush) * 1.1 + (0.5 - artLeaf) * 0.6 - 0.45);
  }
`;
export const HILL_FIELDS_HEDGE_TONE = /* glsl */ `
  if (uArtE1 > 0.0) {
    vec3 artHedge = mix(vec3(0.026, 0.042, 0.016), vec3(0.062, 0.088, 0.032), artBush * 0.7 + artLeaf * 0.3)
      * (0.85 + 0.3 * atmHillNoise(atmXZ * 0.021 + 5.5));
    atmHedgeTone = mix(atmHedgeTone, artHedge, uArtE1);
  }
`;

/** Last in the colour step: the pasture's grain, then the lawn itself at the foot. */
export const HILL_FIELDS_FOOT = /* glsl */ `
  if (uArtE1 > 0.0) {
    vec2 artDx = dFdx(atmXZ), artDy = dFdy(atmXZ);
    artWood = atmWood;
    float artGrass = (1.0 - atmRows) * (1.0 - atmTurned) * (1.0 - atmHedge) * (1.0 - atmWood);
    artGrass *= atmDressSward;
    // The rise the turf climbs to wanders at 45, 14 and 4 m, so the lawn runs up
    // into the hill in tongues and nothing follows the contour.
    float artRise = atmHillNoise(atmXZ * 0.022 + 1.9) * 0.55 + atmHillNoise(atmXZ * 0.07 + 8.4) * 0.3
      + atmHillNoise(atmXZ * 0.25 + 4.1) * 0.15;
    float artTop = mix(${HILL_FOOT_RISE[0].toFixed(1)}, ${HILL_FOOT_RISE[1].toFixed(1)}, smoothstep(0.2, 0.8, artRise));
    artFoot = (1.0 - smoothstep(artTop * 0.2, artTop, vAtmHillPos.y)) * uArtE1;
    // The light changes over more ground than the colour, and evenly.
    artLevel = (1.0 - smoothstep(0.25, 8.0, vAtmHillPos.y)) * uArtE1;
    // At the join the turf is read as finely as on level ground. A slope faces the
    // eye, so it took a sharper mip than the lawn beside it: deeper hollows and
    // more contrast, all along the line.
    vec3 artRay = vAtmHillPos - cameraPosition;
    vec2 artAlong = artRay.xz * (1.0 - smoothstep(0.2, 2.5, vAtmHillPos.y)) * uArtE1
      / min(artRay.y, -0.03 * length(artRay));
    artDx -= artAlong * dFdx(vAtmHillPos.y);
    artDy -= artAlong * dFdy(vAtmHillPos.y);
    vec3 artNap = vec3(0.0, 0.0, 1.0);
    vec3 artLawn = vec3(0.0);
    if (max(artFoot, artGrass) > 0.002) artLawn = artMeadow(atmXZ, artDx, artDy, artNap);
    float artPasture = artGrass * uArtE1;
    if (artPasture > 0.002) {
      const vec3 artMean = ${vec3(MEADOW_MEAN)};
      vec3 artGreen = mix(atmAlbedo, artMean * ${HILL_PASTURE_LIFT.toFixed(2)}, ${HILL_PASTURE_LAWN.toFixed(2)});
      float artGrain = dot(artLawn, vec3(0.2126, 0.7152, 0.0722)) / dot(artMean, vec3(0.2126, 0.7152, 0.0722));
      atmAlbedo = mix(atmAlbedo, artGreen * clamp(mix(1.0, artGrain, mix(0.2, 0.6, artFar(0.1, 0.45, atmFp))), 0.6, 1.5), artPasture);
    }
    // Hedges and woods carry on down into the lawn's green, nearly to the level, so
    // the size of the fields can still be read; they stop short of the join.
    float artDown = smoothstep(0.05, 0.9, vAtmHillPos.y);
    float artStand = max(atmHedge, atmWood) * artDown;
    atmAlbedo = mix(atmAlbedo, artLawn, artFoot * (1.0 - artStand));
    atmHedge *= mix(1.0, artDown, uArtE1);
    artTilt = vec3(artNap.xy, artFoot);
    // Rain darkens the slope, and at the foot leaves it as wet as the lawn. With A8
    // the lawn's grass soaks its own way (millosWetSoak), so the foot does too.
    vec3 artDryTone = atmAlbedo;
    float artWetGloss = artGloss;
    millosWetGround(atmAlbedo, artWetGloss);
    if (uWetLook > 0.5) {
      vec3 artSoaked = mix(vec3(dot(artDryTone, vec3(0.2126, 0.7152, 0.0722))), artDryTone, ${(1 + WET_SOAK.deepen).toFixed(2)});
      artSoaked = mix(artDryTone, max(artSoaked, vec3(0.0)) * ${WET_SOAK.grass.toFixed(2)}, smoothstep(0.05, 0.8, uSurfaceWetness));
      atmAlbedo = mix(atmAlbedo, artSoaked, artFoot);
    } else {
      artGloss = artWetGloss;
    }
  }
`;
/** The hedge's height: lumps and hollows on a low bank, for its relief. */
export const HILL_FIELDS_HEDGE_RELIEF = /* glsl */ `
  if (uArtE1 > 0.0)
    atmHillRelief = mix(atmHillRelief, atmWood * ((atmCrown - 0.5) * 0.8 * atmCrownSeen + atmWoodIn * 0.9)
      // Rounded right across: with all its rise at the edge it drew a black crack.
      + atmHedge * max(0.0, 1.0 - atmHedgeD * atmHedgeD / (atmHalf * atmHalf))
        * (0.7 + 1.1 * artBush + 0.5 * artLeaf)
        * smoothstep(1.5, 4.0, 2.0 * atmHalf / atmFp)
      + (atmMottle - 0.5) * 0.16 * atmNear * (1.0 - artFoot), uArtE1);
`;
/** Once the sward is known: where the lawn has covered a track or a yard it stands too. */
export const HILL_FIELDS_SWARD = /* glsl */ `
  atmHillSward = mix(atmHillSward, 1.0, artFoot * (1.0 - max(atmHedge, atmWood)));
  artHedgeRow = atmHedge;
`;

/** In the normal step, on the relief's slope and then on the finished normal. */
export const HILL_FIELDS_SLOPE = /* glsl */ `
  if (uArtE1 > 0.0) {
    // No bump steeper than about 50 degrees: where a hedge stops at a gate its
    // height falls in a pixel, and that drew a thin black line.
    float artRun = max(length(vec2(length(atmDx), length(atmDy))) * 0.7071, 1e-5);
    atmDr *= min(1.0, 1.2 * artRun / max(length(atmDr), 1e-6));
  }
`;
export const HILL_FIELDS_NORMAL = /* glsl */ `
  if (artLevel > 0.0) {
    vec3 artUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    // Level with the lawn at the line, on the hill's own slope some metres up: the
    // shading normal, and the two that say whether the slope faces the sun at all.
    normal = normalize(mix(normal, artUp, artLevel));
    atmGeometric = normalize(mix(atmGeometric, artUp, artLevel));
    nonPerturbedNormal = normalize(mix(nonPerturbedNormal, artUp, artLevel));
    vec2 artLie = artTilt.xy * artFoot * (1.0 - smoothstep(70.0, 165.0, length(vViewPosition)));
    normal = normalize(normal + (viewMatrix * vec4(artLie.x, 0.0, artLie.y, 0.0)).xyz);
    // The turf's own gloss: toward a low sun the lawn took a tenth more light.
    roughnessFactor = mix(roughnessFactor, artGloss, artFoot);
  }
`;

/** After the lights: no gloss on dry grass, and the lawn's sky at the foot. */
export const HILL_FIELDS_LIGHT = /* glsl */ `
if (uArtE1 > 0.0) {
  float artDry = max(atmHillSward, artFoot) * (1.0 - uSurfaceWetness) * uArtE1;
  // Up the slope a low sun still gilds the grass; the lawn's own share at the foot.
  reflectedLight.directSpecular *= mix(1.0, mix(0.6, 0.18, artFoot), artDry);
  reflectedLight.indirectSpecular *= mix(1.0, 0.30, artDry);
  // A hedge swallows the light: with a gloss it shone against a low sun like a road.
  reflectedLight.directSpecular *= 1.0 - 0.9 * artHedgeRow * uArtE1;
  reflectedLight.indirectSpecular *= 1.0 - 0.7 * artHedgeRow * uArtE1;
  if (uWetLook > 0.5) {
    reflectedLight.directSpecular *= mix(1.0, 0.40, uSurfaceWetness * artFoot);
    reflectedLight.indirectSpecular *= mix(1.0, 0.36, uSurfaceWetness * artFoot);
  }
  reflectedLight.indirectDiffuse *= mix(1.0, millosTerrainSky * 0.95, artFoot);
}
`;
