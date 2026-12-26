/**
 * Machine surface materials for the LIVE machine renderer
 * (`src/components/machines/CompactMachines.tsx`).
 *
 * `src/components/Machines.tsx` and the `Instanced*.tsx` tree are unreachable
 * dead code - nothing imports them. Anything authored there renders nothing.
 * This module is the single owner of every material the mill's machines use.
 *
 * ---------------------------------------------------------------------------
 * WHY THIS FILE EXISTS - three failures the previous material set had
 * ---------------------------------------------------------------------------
 *
 * 1. THE ROUGHNESS MAP WAS A MATHEMATICAL NO-OP.
 *    Twelve materials carried `roughnessMap: PROCEDURAL_TEXTURES.brushedMetal`.
 *    `generateBrushedMetal` packs R = roughness, G = metalness, B = AO, but
 *    three samples `roughnessMap.g` (`roughnessmap_fragment.glsl.js:9`). Every
 *    one of those materials was multiplying its roughness by the METALNESS
 *    channel - a flat 0.90-1.00 - so the map contributed nothing but a texture
 *    fetch. `generateMachineORM` packs the glTF order (R = AO, G = roughness,
 *    B = metalness) and its G channel spans 0.35-0.85 with mean ~0.582, so it
 *    is a real multiplier. Base `roughness` is therefore authored at or near 1
 *    here and the MAP is the authority, matching the shell in
 *    `OptimizedFactoryInfrastructure.tsx`.
 *
 * 2. THE NORMAL MAP WAS SUB-PIXEL. `generatePanelNormal(256, 8, 0.02)` makes a
 *    bevel 0.02 x (1/8) = 0.0025 UV wide - 0.64 px at 256 - which the mip chain
 *    erases outright, and it was then applied at normalScale 0.06-0.08.
 *    `generateMachinePanelNormal` specifies the bevel in PIXELS and clamps it
 *    to >= 4 px, so it survives mipping. Applied here at 0.5-0.75.
 *
 * 3. PAINTED EQUIPMENT WAS AUTHORED AS HALF-METAL (0.16-0.48). Painted and
 *    powder-coated steel are DIELECTRICS. The 0.05-0.5 band has neither a full
 *    diffuse albedo nor a real specular; it is what makes colours read chalky.
 *    Metalness here is a hard binary: 0 or 1, nothing between.
 *
 * ---------------------------------------------------------------------------
 * WHICH SURFACES ARE CONDUCTORS
 * ---------------------------------------------------------------------------
 * metalness 1.0 means diffuse is ZERO and the albedo hex becomes F0, the
 * specular reflectance. Real metals have F0 around 0.4-0.95 linear and are
 * NEUTRAL or warm - there is no such thing as a dark blue conductor. Measured
 * linear values of the existing palette:
 *
 *   silo      #c2c9c7 -> 0.539, 0.584, 0.571   galvanised steel      OK
 *   roller    #d0d7d7 -> 0.631, 0.680, 0.680   polished chill roll   OK
 *   hardware  #a8b2b4 -> 0.392, 0.445, 0.456   zinc-plated fittings  OK
 *   siloRoof  #718087 -> 0.165, 0.216, 0.242   far too dark to be a metal
 *   millTrim  #40565b -> 0.056, 0.101, 0.116   far too dark to be a metal
 *
 * So the conductor set is exactly { silo skin, chill rolls, hardware }. Every
 * coloured hex is a painted dielectric. Promoting the dark blue-greys to
 * metalness 1 - as a naive "bare metal is 1.0" pass would - turns them into
 * near-black mirrors.
 *
 * ---------------------------------------------------------------------------
 * ALBEDO RE-BALANCE
 * ---------------------------------------------------------------------------
 * Dropping metalness m -> 0 multiplies the diffuse term by 1/(1-m), which is up
 * to 1.9x on `millPanel`. To hold the tonal design while still letting the
 * colours come up, each painted hex is scaled in LINEAR space by (1 - m)^0.75:
 * full compensation would cancel the whole point of the fix, none of it would
 * blow the palette out. The exponent leaves painted surfaces roughly 10-15%
 * brighter than before, which is wanted - the lighting rebalance (ambient 0.76
 * -> 0.22, hemisphere 0.7 -> 0.22) took about half the fill off interior faces.
 *
 * NOTE ON TINTS: not one material here has an albedo `map:`, so every `color:`
 * IS the albedo and none of them is a compensating tint for the DataTexture
 * colour-space bug. Nothing was reverted to #ffffff; the only hex changes are
 * the deliberate dielectric rebalance above. The ORM and normal maps are
 * linear/NoColorSpace data and do not multiply hue.
 */

import * as THREE from 'three';
import {
  generateMachineORM,
  generateMachinePanelNormal,
  generateProceduralNormal,
} from '../../textures';
import { applyWorldSurface } from '../../utils/worldSurface';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import { artOn } from '../../runtime/artSwitches';
import { smoothPaint } from './machinePaint';
import { LOW_SUN_KEY_GAIN_APPLIED } from '../environment/keyLight';
import { POLYGON_OFFSET } from '../../constants/renderLayers';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { generateGalvanizedORM, generateGalvanizedNormal } from '../../textures/brushedMetal';
import { generateEnamelORM } from '../../textures/paintedMetal';
import { createColorDataTexture, getTexture } from '../../utils/textureGenerator';

// ===========================================================================
// SOURCE TEXTURES
// ===========================================================================

/**
 * Clone a shared procedural texture and give it its own tiling.
 *
 * `repeat` and `offset` are NOT part of three's `getTextureCacheKey`
 * (`WebGLTextures.js`), so a clone that differs only in tiling resolves to the
 * same `__webglTexture`: free in VRAM, one extra JS object. `anisotropy` IS in
 * that key, so raising it does buy a second upload - only the silo skin, which
 * is a 12.5 m vertical surface always seen at a grazing angle, pays for it.
 *
 * NEVER mutate the shared source. `getTexture` in `textureGenerator.ts` hands
 * the same instance to every caller with the same parameters, and two of these
 * keys are shared with the factory shell.
 */
function band(
  source: THREE.Texture,
  repeatX: number,
  repeatY: number,
  options: { readonly anisotropy?: number } = {}
): THREE.Texture {
  const texture = source.clone();
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = THREE.NoColorSpace;
  if (options.anisotropy !== undefined) texture.anisotropy = options.anisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Both ORM keys are deliberately identical to the two the factory shell
 * already generates (`STRUCTURAL_ORM` / `DECK_ORM` in
 * `OptimizedFactoryInfrastructure.tsx`), so the texture cache hands back the
 * same objects and the machines add ZERO new ORM texture memory.
 *
 * R = AO, G = roughness, B = metalness (glTF packing).
 */
const SKIN_ORM = generateMachineORM(512, 'vertical', 96);
const HOUSING_ORM = generateMachineORM(512, 'horizontal', 128);
const ENAMEL_ORM = generateEnamelORM();

/** Same key as the shell's `CLADDING_PANEL_NORMAL`; also a free cache hit. */
const PANEL_NORMAL = generateMachinePanelNormal(512, 4, 7);

/**
 * Mean of the ORM green channel. `final roughness = base * this`, so a base of
 * 1.0 lands at ~0.58 with a 0.35-0.85 spread. Exported for the invariant test.
 */
export const MACHINE_ORM_MEAN_ROUGHNESS = 0.582;

/** Extremes of the ORM green channel, for the same reason. */
export const MACHINE_ORM_ROUGHNESS_RANGE = { min: 0.35, max: 0.85 } as const;

// ===========================================================================
// TEXEL DENSITY BANDS
// ===========================================================================
//
// One 256 px tile used to be stretched from the 12.5 m silo body to a 0.065 m
// ladder rung - a 190x range on one `repeat = (1,1)` texture. Each band below
// states the world size of the surface it is cut for and the resulting tile
// size in metres, so the next person can check the arithmetic rather than
// guess. Target is 1.0-1.6 m per ORM tile on large housings and 0.4-0.6 m on
// panels; the panel-relief normal is tiled so its 4-panel grid lands at a
// ~1.2 m pitch, which is roughly one real sheet-metal panel.
//
// Sub-0.25 m members (ladder rails and rungs, vents, guides, guards,
// suspensions, fan grilles) get NO detail maps at all. A grid or a brush streak
// tiled onto a 0.075 m rail is sub-pixel noise that mips to a flat constant -
// the same inert-detail failure this file exists to fix. That follows the
// shell's `steelTrim` precedent.

/** Installed 12 m bins: about 1.5 m of zinc stock per ORM tile.
 * Their corrugation and joints have geometry; cladding's dark grid would add
 * seams where none exist. Working if the same-camera finish loses those seams
 * while the 15.6 cm normal corrugation remains visible in supporting views.
 */
const GALVANIZED_ORM = generateGalvanizedORM();
const SILO_SKIN_ORM = band(GALVANIZED_ORM, 25, 16, { anisotropy: 8 });
const SILO_SKIN_NORMAL = band(generateGalvanizedNormal(true), 25, 8, { anisotropy: 8 });
const SILO_TRIM_ORM = band(GALVANIZED_ORM, 25, 3);
const SILO_TRIM_NORMAL = band(generateGalvanizedNormal(false), 25, 3);

/** Silo legs: 0.24 x 3 m box. Tile ~0.5 m, no relief (too slender). */
const SILO_LEG_ORM = band(SKIN_ORM, 0.5, 6);

/** Cast enamel has fine orange peel; its seams now belong to actual fittings. */
const MILL_SKIN_ORM = band(ENAMEL_ORM, 4, 4);
const MILL_SKIN_NORMAL = band(generateProceduralNormal(256, 0.18, 24), 2, 2);

/** Mill base 5.2 x 4.4 m, hopper cone, sifter inlet. Tile ~1.2 m. */
const MILL_TRIM_ORM = band(HOUSING_ORM, 4, 2);
const MILL_TRIM_NORMAL = band(PANEL_NORMAL, 1.3, 1.1);

/** Enamel control strip: 3.5 x 0.46 m. Tile 0.5 m. Strip - no panel grid. */
const MILL_PANEL_ORM = band(HOUSING_ORM, 7, 1);

/** Recessed inspection panels: 3.65 x 2.7, 2.45 x 1.82, 2.65 x 1.65 m. */
const RECESS_ORM = band(HOUSING_ORM, 5, 3);
const RECESS_NORMAL = band(PANEL_NORMAL, 1.5, 1);

/** Chill rolls: circumference 3.02 m x 3.25 m long. Tile ~0.4 m. */
const ROLLER_ORM = band(SKIN_ORM, 8, 8);

/** Sifter body: 6.5 x 3.35 m face. Satin enamel over the existing panel relief. */
const SIFTER_SKIN_ORM = band(ENAMEL_ORM, 5, 3);
const SIFTER_SKIN_NORMAL = band(PANEL_NORMAL, 1.5, 0.75);

/** Sifter trays 6.8 x 5.95 m and lid 5.6 x 4.8 m. Tile ~1.2 m. */
const SIFTER_TRAY_ORM = band(HOUSING_ORM, 5, 5);

/** Sifter platform deck: 7.8 x 6.8 m. Tile ~1.2 m; plate pitch ~1.2 m. */
const PLATFORM_ORM = band(HOUSING_ORM, 6, 6);
const PLATFORM_NORMAL = band(PANEL_NORMAL, 1.6, 1.4);

/** Packer body: 3.7 x 4.75 m face. Same enamel, independently tiled. */
const PACKER_SKIN_ORM = band(ENAMEL_ORM, 3, 4);
const PACKER_SKIN_NORMAL = band(PANEL_NORMAL, 0.8, 1);

/** Packer base 4.5 x 4.25 m, hopper cone, fill head. Tile ~1.1 m. */
const PACKER_TRIM_ORM = band(HOUSING_ORM, 4, 2);
const PACKER_TRIM_NORMAL = band(PANEL_NORMAL, 1.1, 1.1);

/** Drive motors: circumference 4.27 m x 1.35 m. Tile ~0.6 m. */
const MOTOR_ORM = band(HOUSING_ORM, 7, 2);

/** Hatch plate 0.95 x 1.25 m and the thin accent strips. Tile ~0.5 m. */
const PLATE_ORM = band(HOUSING_ORM, 4, 2);

// ===========================================================================
// GRIME / DUST / EDGE-WEAR SHADER
// ===========================================================================

/**
 * Constant. CLAUDE.md bans `Date.now()` / `Math.random()` in
 * `customProgramCacheKey` - a changing key recompiles the shader every frame,
 * which is a documented 60-recompiles-per-second bug in this repo. Bump the
 * version suffix BY HAND when the injected GLSL below changes.
 *
 * Every machine material injects BYTE-IDENTICAL source and differs only in
 * uniform VALUES, so one key is correct: three folds the parameter defines
 * (USE_ROUGHNESSMAP, USE_AOMAP, USE_NORMALMAP, USE_INSTANCING_COLOR, ...) into
 * the program key alongside this string (`WebGLPrograms.getProgramCacheKey`),
 * so permutations still split properly.
 */
export const MACHINE_WEAR_CACHE_KEY = 'machineWear_v13_skirt1';

/** Share of the silo drum's 180 streak columns that carry run-off, per ring. */
export const SILO_STREAK_LIVE_FRACTION = 0.16;

/**
 * World-space reflection Y over which the silo's reflected environment goes
 * from the sky band (untouched) to the ground band (neutralised).
 */
export const SILO_GROUND_HORIZON = [0.05, -0.25] as const;

/** How far the silo patina's diffuse bounce is pulled to its own luminance. */
export const SILO_GROUND_BOUNCE = 0.7;

/** TS mirror of the shader's ground weight for a world reflection Y. */
export function siloGroundWeight(reflectY: number, strength = 1): number {
  const [edge0, edge1] = SILO_GROUND_HORIZON;
  const t = THREE.MathUtils.clamp((reflectY - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t) * THREE.MathUtils.clamp(strength, 0, 1);
}

/** TS mirror of the shader's neutralisation: lerp to luminance by `weight`. */
export function neutraliseSiloGround(target: THREE.Color, weight: number): THREE.Color {
  const luminance = 0.2126 * target.r + 0.7152 * target.g + 0.0722 * target.b;
  return target.lerp(new THREE.Color(luminance, luminance, luminance), weight);
}

// ---------------------------------------------------------------------------
// Silo drum corrugation, shaded analytically
// ---------------------------------------------------------------------------

/**
 * The corrugated shell lathe (`createSiloShellGeometry` in CompactMachines):
 * `ridges` waves over the unit height, `depth` of the unit radius. Installed at
 * 6 m x 25 m that is a 0.625 m wave 24 mm deep.
 *
 * That wave keeps the silhouette and is NOT shaded. Its vertex normals carry a
 * 0.12 slope (6.9 degrees), which swung the reflected ray 14 degrees either
 * way: from a camera above the battery that is across the horizon, so every
 * wave flipped between sky and the brown hills and read as smeared horizontal
 * brown bands (final3-med-12 silos; gone with the vertex normals smoothed, one
 * page load). Shaded at a third of that (0.04) the bands were as strong as
 * ever, since the reflection sits on the horizon edge, and under the night
 * floods the same wave striped every grazing scallop (r4 tune probes). The
 * crisp corrugation is the fine one in the normal map, 15.6 cm.
 */
export const SILO_SHELL_PROFILE = { ridges: 40, depth: 0.004 } as const;
/** Installed drum radius and shell height, metres (`SITE_LAYOUT` silo 12 x 32). */
export const SILO_DRUM_RADIUS = 6;
export const SILO_DRUM_SHELL_HEIGHT = 25;
/** Fine corrugation in the skin normal map: 20 ridges per tile, 8 tiles up the drum. */
export const SILO_FINE_RIDGES = 160;

/**
 * Cycles per pixel over which a corrugation term fades to its mean (the plain
 * cylinder normal). Below 0.15 a ridge spans 6+ px and is drawn in full; by
 * 0.45 it spans ~2 px, where it can only alias into moire bands.
 */
export const SILO_CORRUGATION_FADE = [0.15, 0.45] as const;

/** TS mirror of the shader's derivative fade. */
export function siloCorrugationFade(cyclesPerPixel: number): number {
  const [edge0, edge1] = SILO_CORRUGATION_FADE;
  const t = THREE.MathUtils.clamp((cyclesPerPixel - edge0) / (edge1 - edge0), 0, 1);
  return 1 - t * t * (3 - 2 * t);
}

/**
 * The galvanised patina as a film: its share of each fragment is
 * mean + spread * (field - 0.5), times the material's patina share. It was
 * smoothstep( 0.2, 0.8, field ), which ran the share from none to all across
 * a few metres, so the drum alternated between sky-mirroring conductor and
 * sunlit matte grey. At 12:00 those patches read as dents and folds in the
 * sheet (r4 fold probe, tune-d4yard12: patina 0 alone gave a rigid cylinder;
 * the maps, axis shading, aureole and ground pull did not).
 */
export const SILO_PATINA_FILM = { mean: 0.7, spread: 0.2 } as const;

/** TS mirror of the shader's patina share for a noise field value in 0-1. */
export function siloPatinaCoverage(field: number, share: number): number {
  return (
    THREE.MathUtils.clamp(SILO_PATINA_FILM.mean + SILO_PATINA_FILM.spread * (field - 0.5), 0, 1) *
    share
  );
}

/**
 * The drum's ribbed read at distance (final4-med-12 overview and farm, low-12:
 * five drums as one flat white plaster block). Once the fine 15.6 cm ribs fade
 * to their mean (SILO_CORRUGATION_FADE) nothing was left to say "corrugated".
 * Their place is taken by a TONE band at the lathe's own 0.625 m wave
 * (SILO_SHELL_PROFILE): the up-facing flank of each wave lighter and glossier,
 * the down-facing flank darker and duller, mean-preserving, box-filtered over
 * the pixel footprint so it converges to the mean before it can alias. No
 * normal is tilted, so the sky-to-horizon flip that smeared final3's bands
 * cannot come back, and close up, where the fine ribs are drawn, it is off.
 *
 *   albedo     crest-to-trough swing on the diffuse colour (and the metal F0)
 *   roughness  the same band on roughness, glossier on the up-facing flank
 */
export const SILO_RIB_TONE = { albedo: 0.04, roughness: 0.047 } as const;
/**
 * Coarse-wave cycles per pixel over which the tone band itself fades out (4 px
 * to 2.2 px a period), so it is the mean before Nyquist. Round 6: the band was
 * 0.12 / 0.14, three times the fine ribs it replaces (SILO_FINE_RIB_TONE_EQUIV),
 * so the drums got MORE striped with distance: final5-med-12 silos 2-5 read
 * bold 12.5-25 px stripes at hp 4.9-8.7 against final4's 1.1-1.6, and beat
 * against the half-faded ribs at 18:30 and 19:00. At the ribs' own strength the
 * handover is a crossfade (`siloRibContrast` never rises with distance).
 */
export const SILO_RIB_TONE_FADE = [0.25, 0.45] as const;

/**
 * TS mirror of the shader's coarse rib band, -1..1 before its amplitudes: the
 * lathe wave's up-facing flank positive. `phase` in coarse cycles, `cyclesPerPixel`
 * its footprint, `fineFade` the fine ribs' own fade (1 = drawn, 0 = gone).
 */
export function siloRibBand(phase: number, cyclesPerPixel: number, fineFade: number): number {
  const w = Math.max(cyclesPerPixel, 1e-4);
  const box = Math.sin(Math.PI * Math.min(w, 1)) / (Math.PI * w);
  const [edge0, edge1] = SILO_RIB_TONE_FADE;
  const t = THREE.MathUtils.clamp((w - edge0) / (edge1 - edge0), 0, 1);
  const keep = box * (1 - t * t * (3 - 2 * t));
  return Math.sin(2 * Math.PI * phase) * keep * (1 - THREE.MathUtils.clamp(fineFade, 0, 1));
}

/**
 * The ceiling on the band, as a lower bound on the fine ribs' contrast in its
 * units, so the handover never adds stripes. Measured narrow-band on the silos
 * camera (final4/final5-med-12): the band at 0.12 read rms 4.0-4.7 sRGB levels
 * on bins 3-5, where final4 (no band) read 0.9-1.7 and no judge saw stripes;
 * 0.12 x 1.5 / 4.5 = 0.04. The near bin's drawn ribs read 3.5-4.7, well above.
 */
export const SILO_FINE_RIB_TONE_EQUIV = 0.04;

/**
 * Total ribbed contrast at a coarse-wave footprint of `w` cycles a pixel: the
 * fine ribs while they are drawn, the band as they fade. TS mirror of the
 * shader's crossfade, for the never-strengthens-with-distance contract.
 */
export function siloRibContrast(w: number): number {
  const fine = siloCorrugationFade(w * (SILO_FINE_RIDGES / SILO_SHELL_PROFILE.ridges));
  return (
    SILO_FINE_RIB_TONE_EQUIV * fine + SILO_RIB_TONE.albedo * Math.abs(siloRibBand(0.25, w, fine))
  );
}

/**
 * Run-off stains that survive distance. The ring run-off (`machineGalvRun`)
 * lives in 0.2 m columns and fades with them, so from the overview the drums
 * carried no weathering at all. These sit in 48 columns (0.79 m), a share of
 * them live, each a soft streak running 0.75-3.5 m down from a ring or the
 * eave: darker zinc, duller.
 */
export const SILO_STAIN = { columns: 48, liveFraction: 0.45, strength: 0.16 } as const;

/**
 * Per-bin offset on the run-off and stain column hashes, from the bin's world
 * XZ axis (rounded, so the interpolated varying cannot flip it). Without it
 * every drum carried the same streaks in the same columns: the double dark
 * streak under the first ring sat in one place on silos 2-5 (final5-med-12).
 */
export function siloWeatherSeed(axisX: number, axisZ: number): number {
  return Math.floor(axisX * 3 + axisZ * 7 + 0.5);
}

const fract = (value: number) => value - Math.floor(value);

/** TS mirror of the shader's `machineGalvHash`. */
export function siloGalvHash(x: number, y: number, z: number): number {
  const px = fract(x * 0.3183099 + 0.71) * 17;
  const py = fract(y * 0.3183099 + 0.113) * 17;
  const pz = fract(z * 0.3183099 + 0.419) * 17;
  return fract(px * py * pz * (px + py + pz));
}

/**
 * Live columns of one ring's run-off (`salt` 3, ring step 7) or stains (`salt`
 * 23, ring step 5) on the bin with weather seed `seed`. TS mirror, for tests.
 */
export function siloLiveColumns(
  seed: number,
  columns: number,
  liveFraction: number,
  ring: number,
  salt: number
): number[] {
  const ringStep = salt === 3 ? 7 : 5;
  const live: number[] = [];
  for (let column = 0; column < columns; column++) {
    if (siloGalvHash(column + seed, ring * ringStep, salt) >= 1 - liveFraction) live.push(column);
  }
  return live;
}

/**
 * The 1 m valley between neighbouring bins. Each drum's face toward its
 * neighbour sees mostly the neighbour's wall, not sky, so its indirect light
 * (sky diffuse and reflection) is occluded. Without it the five drums merged
 * into one white slab at distance. `pitch` is the bin spacing along world Z;
 * the end bins have one neighbour.
 */
export const SILO_VALLEY = { occlusion: 0.4, faceCos: [0.55, 1] as const } as const;

/** The battery's bin axes along world Z (SITE_LAYOUT): first, last, spacing. */
export function siloBatteryExtent(): [number, number, number] {
  const zs = SITE_LAYOUT.machines.silos.map((silo) => silo.position[2]).sort((a, b) => a - b);
  const pitch = zs.length > 1 ? zs[1] - zs[0] : 0;
  return [zs[0] ?? 0, zs[zs.length - 1] ?? 0, pitch];
}

/**
 * TS mirror of the shader's valley occlusion: the factor (1 = open) on the
 * indirect light of a drum face whose outward XZ direction is `outward`, on
 * the bin whose axis is at world Z `axisZ`.
 */
export function siloValleyOcclusion(
  outward: readonly [number, number],
  axisZ: number,
  strength: number = SILO_VALLEY.occlusion
): number {
  const [zMin, zMax, pitch] = siloBatteryExtent();
  if (!(pitch > 0)) return 1;
  const length = Math.hypot(outward[0], outward[1]) || 1;
  const z = outward[1] / length;
  const plus = axisZ + pitch <= zMax + 0.5 ? smoothstepValue(...SILO_VALLEY.faceCos, z) : 0;
  const minus = axisZ - pitch >= zMin - 0.5 ? smoothstepValue(...SILO_VALLEY.faceCos, -z) : 0;
  return 1 - strength * Math.max(plus, minus);
}

function smoothstepValue(edge0: number, edge1: number, value: number): number {
  const t = THREE.MathUtils.clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------------
// Silo floods, lit through the galvanised BRDF
// ---------------------------------------------------------------------------

/**
 * The ground floods on the battery (`SiloFloodlights`) as a real light on the
 * galvanised materials: a point source per flood head, inverse-square,
 * Lambert-cosine, shaded by three's own `RE_Direct`, so it falls on the skirt,
 * the corrugation and the rings as light on geometry. No scene light is added
 * (a punctual light is a loop iteration on every lit fragment of every
 * material); this runs only on the five drums' own materials, and not at all
 * while the lamps are off.
 *
 * x = lamp level (0 by day), y = head distance from the bin axis, z = head
 * height, w = head standoff from the 6 m wall. `SiloFloodlights` writes it.
 */
export const SILO_FLOOD_LIGHT = { value: new THREE.Vector4(0, 0, 0, 0) };
/** Flood colour, linear. Same warm white as the lamp lenses. */
export const SILO_FLOOD_COLOR = { value: new THREE.Color('#ffd59a') };

/**
 * Where the heads stand round each bin, degrees in XZ from +X toward +Z, each
 * aimed at the axis. A head 0.94 m off a 6 m wall can only see the wall within
 * 30 degrees of its own line (the tangent), so the first pair on +-X alone lit
 * two thin stripes and left the drum the camera faces dark. The diagonals light
 * the quadrants between; 90 and 270 face the neighbouring bin 1 m away.
 */
export const SILO_FLOOD_HEAD_ANGLES = [0, 45, 135, 180, 225, 315] as const;

/** Unit XZ direction from a bin's axis to the head at `degrees`. */
export function siloFloodHeadDirection(degrees: number): [number, number] {
  const radians = THREE.MathUtils.degToRad(degrees);
  // Rounded so the axial heads are exact (cos 90 is 6e-17, not 0).
  const round = (value: number) => Math.round(value * 1e9) / 1e9;
  return [round(Math.cos(radians)), round(Math.sin(radians))];
}

/**
 * The flood's candela distribution, stated as the irradiance it delivers up
 * the line of wall facing it (`h` metres above the head): a rise over the
 * first metre (the head is aimed up, not along the paving), then an
 * exponential decay to a floor, cut off just above the eave. A wall-grazing
 * uplight 1.2 m off a 30 m drum is exactly this shape; pure inverse-square from
 * a bare bulb would light the bottom 3 m and nothing else.
 */
export const SILO_FLOOD_PROFILE = {
  peak: 5,
  floor: 0.14,
  decay: 9,
  rise: [-0.3, 1] as const,
  /** Metres above the head where the beam ends: the eave, not beyond it. */
  top: [30.5, 33] as const,
  /**
   * Most irradiance any surface takes from one head, as a multiple of `peak`.
   * The beam that reaches the top of a grazed wall is near-vertical and very
   * intense; a ring underside or the eave, square to it, would take ~35x the
   * wall beside it. A real head's candela is finite, so the ledges get a
   * bright edge, not a blaze. The wall itself never reaches the cap.
   */
  cap: 1.2,
} as const;

/**
 * World normal Y over which a down-facing face loses the floods: from -0.3
 * (a wall tilted 17 degrees down still takes them) to nothing at -0.6. The
 * only down faces round a head are the roof's eave overhang (the rings are
 * open-ended). Square to the near-vertical beam it took the ledge cap between
 * heads and a sixth of that over each one, where its ray left the beam: a
 * sub-pixel ring 1.4x as bright as the wall, broken into six dashes a bin
 * (final4-med-22 yard). A ground uplight's beam ends at the eave.
 */
export const SILO_FLOOD_LEDGE = [-0.6, -0.3] as const;

/**
 * The floods' response on the galvanised film, rebalanced for patina 0.5.
 * They land mostly on the patina's diffuse share (a ground uplight's mirror
 * direction runs up past every camera), and round 5 cut that share from 0.56
 * to 0.35 of each fragment: final5-med-22 silos read 0.895 of final4 in sRGB
 * on every bin (0.856-0.919), about 0.78 in linear light. Scaling the flood
 * term alone puts the night drum back without touching the day film.
 */
export const SILO_FLOOD_PATINA_GAIN = 1.28;

const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = THREE.MathUtils.clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Irradiance up the wall line facing a flood, `h` metres above its head. Mirrors GLSL. */
export function siloFloodFacing(h: number): number {
  const p = SILO_FLOOD_PROFILE;
  return (
    p.peak *
    smoothstep(p.rise[0], p.rise[1], h) *
    (1 - smoothstep(p.top[0], p.top[1], h)) *
    (p.floor + (1 - p.floor) * Math.exp(-Math.max(h, 0) / p.decay))
  );
}

/**
 * Flood irradiance (colour units) at a world point with world normal `normal`
 * on the bin whose axis is at `axis` (x, z). Mirrors `machineFloodCandela` and
 * the light body: candela(direction) * max(n.l, 0) / r^2, summed over the heads.
 */
export function siloFloodIrradiance(
  point: readonly [number, number, number],
  normal: readonly [number, number, number],
  axis: readonly [number, number],
  flood: THREE.Vector4 = SILO_FLOOD_LIGHT.value
): number {
  return SILO_FLOOD_HEAD_ANGLES.reduce<number>(
    (sum, degrees) => sum + siloFloodHeadIrradiance(point, normal, axis, degrees, flood),
    0
  );
}

/** One head's share of `siloFloodIrradiance`: the head at `degrees` (SILO_FLOOD_HEAD_ANGLES). */
export function siloFloodHeadIrradiance(
  point: readonly [number, number, number],
  normal: readonly [number, number, number],
  axis: readonly [number, number],
  degrees: number,
  flood: THREE.Vector4 = SILO_FLOOD_LIGHT.value
): number {
  const [level, offset, headY, standoff] = flood.toArray();
  if (!(level > 0)) return 0;
  const [dx, dz] = siloFloodHeadDirection(degrees);
  const toFlood = [
    axis[0] + dx * offset - point[0],
    headY - point[1],
    axis[1] + dz * offset - point[2],
  ];
  const r2 = Math.max(toFlood[0] ** 2 + toFlood[1] ** 2 + toFlood[2] ** 2, 0.25);
  const r = Math.sqrt(r2);
  const q = Math.max(Math.hypot(toFlood[0], toFlood[2]), 1e-3);
  const tanPhi = -toFlood[1] / q;
  // The beam leaves the head toward the axis, -(dx, dz).
  const aim = Math.max((toFlood[0] * dx + toFlood[2] * dz) / q, 0);
  const candela =
    siloFloodFacing(standoff * tanPhi) *
    standoff *
    standoff *
    Math.pow(1 + tanPhi * tanPhi, 1.5) *
    aim;
  const ndl = Math.max(
    (normal[0] * toFlood[0] + normal[1] * toFlood[1] + normal[2] * toFlood[2]) / r,
    0
  );
  return (
    level *
    smoothstep(SILO_FLOOD_LEDGE[0], SILO_FLOOD_LEDGE[1], normal[1]) *
    Math.min((candela * ndl) / r2, SILO_FLOOD_PROFILE.cap * SILO_FLOOD_PROFILE.peak)
  );
}

/**
 * The bin wall's bolted sheets, in world metres (`MCH_SILO_SHEETS`, visual
 * term `mchSiloSheets`). Courses 1.22 m tall, sixteen bays around, their
 * vertical seams under the stiffeners (`SILO_STIFFENER` in plantAnatomyGeometry.ts:
 * seams at (k + 0.5)/16 of a turn from +Z). The upper sheet laps outside the
 * lower, so each course edge throws a thin lip shadow (`lapWidth`, `lapDark`).
 * Each sheet is its own zinc batch: its tone (the conductor's F0) and
 * roughness are offset by a hash of (bin, course, bay), +-`tone` and
 * +-`roughness`, and each bin as a whole by +-`binTone`, so the battery is
 * five weathered individuals, not one drum stamped five times.
 */
export const SILO_SHEETS = {
  course: 1.22,
  bays: 16,
  lapWidth: 0.035,
  // 0.38 read as a tile grid through the milling hall's glazing at noon.
  lapDark: 0.3,
  // Sheet to sheet 0.07 / 0.08 read as a checker from `yard` and `farm`.
  tone: 0.02,
  roughness: 0.035,
  courseTone: 0.03,
  binTone: 0.05,
} as const;

/**
 * Weathering of the bin wall by height and aspect, in WORLD metres (visual term
 * `mchSiloWeather`, same `MCH_SILO_SHEETS` block). The drum runs from the pad
 * (0.16 m) to the shell top (30 m; the drum is installed at x2 in y). High zinc keeps its spangle: brighter, a touch cooler, smoother.
 * Low zinc is dulled by splash and handling, and the foot carries a darker
 * splash band. Rust-brown weeps run from the eave down and from the base ring
 * down to the pad, in hashed columns. The west (weather) face is duller.
 */
export const SILO_WEATHER = {
  lowY: 3,
  highY: 26,
  low: [0.9, 0.9, 0.885],
  high: [1.03, 1.04, 1.06],
  roughLow: 0.1,
  roughHigh: -0.05,
  splashTop: 1.4,
  splash: [0.62, 0.58, 0.52],
  // Shell top: SILO_SHELL_SPAN 8.75 + 12.5 / 2 = 15.0 in the frame, x2 installed.
  eaveY: 30,
  baseRingY: 1.6,
  weepColumns: 72,
  weepLive: 0.32,
  rust: [0.58, 0.4, 0.27],
  weepStrength: 0.5,
  weatherFace: 0.05,
} as const;

/**
 * Run-off under the drum's lower lip (B10), in metres of world height. Rain sheds
 * from the collar where the corrugated drum meets the plain skirt (y 4.94), so
 * that is where a stain starts: tight under the lip, thinning out down the skirt
 * until nothing is left of it.
 */
export const SILO_SKIRT_RUN = {
  lipY: 4.98,
  fadeIn: 0.05,
  shortest: 0.35,
  spread: 1.15,
} as const;

/**
 * What runs down a silo's foot. The first text starts every weep at y 1.6, where
 * no ring is, and never fades it: a row of dark bars round the foot of every bin.
 */
const MCH_BASE_WEEP = artOn('B10')
  ? /* glsl */ `  float mchSkirtBelow = ${SILO_SKIRT_RUN.lipY.toFixed(2)} - mchY;
  float mchBaseWeep = step( ${(1 - SILO_WEATHER.weepLive).toFixed(3)}, mchSeedB ) *
    smoothstep( 0.0, ${SILO_SKIRT_RUN.fadeIn.toFixed(2)}, mchSkirtBelow ) *
    exp( - max( mchSkirtBelow, 0.0 ) / ( ${SILO_SKIRT_RUN.shortest.toFixed(2)} + ${SILO_SKIRT_RUN.spread.toFixed(2)} * fract( mchSeedB * 13.3 ) ) ) *
    ( 0.3 + 0.4 * fract( mchSeedB * 5.3 ) );
`
  : // ART B10: goes when B10 is on for good
    /* glsl */ `  float mchBaseBelow = ${SILO_WEATHER.baseRingY.toFixed(2)} - mchY;
  float mchBaseWeep = step( ${(1 - SILO_WEATHER.weepLive).toFixed(3)}, mchSeedB ) *
    smoothstep( -0.05, 0.1, mchBaseBelow ) * ( 0.5 + 0.5 * fract( mchSeedB * 5.3 ) );
`;

/**
 * Sub-pixel stiffener filter (`MCH_SEAM_FILTER`, visual term `mchSeamFilter`).
 * The wall stiffeners (`SILO_STIFFENER`) stand 5.6 cm proud of the corrugation
 * crest, and their flanks dip into it with every 0.625 m wave. Past ~2 px a
 * flank is either covered or not, and a lit flank was a column of bright dashes
 * (`yard` at golden hour). The flank's drawn width in pixels is its proud depth
 * over the per-pixel change of radius from the bin axis (fwidth). From `fullPx`
 * down to `gonePx` the flank's normal hands over to the bin's radial normal, so
 * a sub-pixel flank shades exactly as the drum, coverage no longer matters and
 * the stiffener settles to a faint line or nothing; a flank wider than `fullPx`
 * keeps its relief. A first version faded on the world footprint of a pixel and
 * took the stiffeners off the close `silos` camera too; so did a band of 3 px
 * down to 1.2 px (5.6% of that frame at noon), since from 40 m a flank is at
 * most about 1.9 px wide. The band now starts under that. Wall only (below the
 * shell top): the roof ribs keep their own normals.
 */
export const SILO_SEAM_FILTER = {
  proudMetres: 0.056,
  gonePx: 0.7,
  fullPx: 1.6,
  wallTop: 29.9,
} as const;

/**
 * Highlight shoulder on the galvanised parts at a low sun (visual term
 * `mchSpecShoulder`). At 17.25 the key rakes the drums and their specular lobe
 * stood far above display white: in `overview` 1.2% of the frame clipped in
 * red, one flat band per drum (HEAD: 0.4%). Above `knee` the specular, direct
 * and reflected together, is compressed as knee + soft * ln(1 + over / soft):
 * slope 1 at the knee, then logarithmic, so the band keeps a gradient where it
 * had a plateau. `hue` of the compression holds the hue and the rest works per
 * channel, between an orange stripe and a bleached one. It comes in with the
 * key's low-sun gain (full once the gain passes 1 + `fullGain`), so noon and
 * night never reach it.
 *
 * The drum only. Over every galvanised face the knee of 0.5 brought the clip
 * to 0.24% of that frame but took the sun glints off the cone roofs in `farm`
 * (red 237-246 down to 191-208, "dull grey cones" in a blind read), and a knee
 * of 0.75, set to start above those glints, left the drums clipped (1.14%
 * against 1.30% with the term off). Those glints stand on the roof ribs'
 * flanks along the cone's silhouette, faces as upright as the drum's, so a
 * test of the facing spared nothing. The weight goes by height instead: 1 on
 * the drum, falling to 0 over the last `roofFade` metres under the wall top
 * (`SILO_SEAM_FILTER.wallTop`), where the roof begins.
 */
export const SILO_SPEC_SHOULDER = {
  knee: 0.5,
  soft: 0.1,
  hue: 0.5,
  fullGain: 0.3,
  roofFade: 0.3,
} as const;

/**
 * Bolted zinc, not quilted panels (visual term `mchSiloZinc`; 0 is the first
 * pass's sheet). The second-pass read of `yard` and `silos` at noon and 17.25
 * found the bins a grid of dark tiles: shell luma 99 where the original drew
 * 108, a light line at every course (the lap's roughness bump catches the sky
 * from above), sheet-to-sheet tone steps, orange weeps under the eave, and the
 * fine ribs as stacked louvres. Each `before` / `after` pair is what the term
 * blends between on one page.
 *
 *   colour        the drum's zinc F0, lighter; the trim stock stays, so the
 *                 stiffeners and rings sit a shade under the sheet, not over it
 *   normalScale   the fine ribs' slope: 2.05 tilted each flank 16 degrees, so
 *                 every rib flipped its reflection between sky and pad
 *   tone          scale on the sheet, course and bin tone offsets
 *   lap           scale on the lap's shadow line; `lapFadePx` (lap widths a
 *                 pixel) takes it out once a pixel spans the lap, and with it
 *                 the lap's roughness bump
 *   weep          scale on the eave and base-ring weeps, toward `rust`, a
 *                 grey-brown zinc run-off rather than an orange rust
 *   stain, drips  the drum's broad run-off and ring drips (`SILO_STAIN`)
 *   stiffenerRoughness  the hat sections: smooth and unribbed they mirrored
 *                 the sky as bright rules
 *   trimColour    stiffeners and rings, lifted with the sheet: left at the old
 *                 zinc they drew a dark grid over the lighter drum at 17.25
 *                 (p2-gold `yard`), and darker still at 0.95 roughness
 */
export const SILO_ZINC = {
  colour: { before: '#969b9f', after: '#a6aaad' },
  normalScale: { before: 2.05, after: 1.35 },
  tone: { before: 1, after: 0.45 },
  lap: { before: 1, after: 0.7 },
  lapFadePx: [0.5, 1.5] as const,
  weep: { before: 1, after: 0.35 },
  rust: { before: [0.58, 0.4, 0.27], after: [0.78, 0.72, 0.64] },
  stain: { before: SILO_STAIN.strength, after: 0.09 },
  drips: { before: 0.98, after: 0.55 },
  stiffenerRoughness: { before: 0.42, after: 0.6 },
  trimColour: { before: '#9b9fa2', after: '#a4a8ab' },
} as const;

/**
 * Specular anti-aliasing on every worn machine material (visual term
 * `mchSpecAA`). three widens the lobe by the GEOMETRIC normal's change over a
 * pixel only; the normal maps' bumps (the mill enamel's 24-cell grain at 0.82,
 * roughness about 0.24) are far below a pixel from the hall cameras, and each
 * one that turned the key or a fitting into the eye lit a single white pixel:
 * the specks on the roller-mill casings. Tokuyoshi and Kaplanyan's filter:
 * alpha^2 += min(variance x (|dN/dx|^2 + |dN/dy|^2), cap), on the shading
 * normal after every map and term.
 */
export const MCH_SPEC_AA = { variance: 0.5, cap: 0.18 } as const;

/**
 * What the ladder and cage hand over to as their bars fall below a pixel
 * (visual term `mchCageDrum`; 0 is the first pass's matt grey). A matt grey bar
 * on a zinc drum still read as a beaded line at 17.25 from `yard` (D-129): the
 * 2 cm hoops break into one dot each, whatever their colour, unless the dot is
 * the drum's own tone. So the faded bar takes the drum's zinc (`SILO_ZINC`),
 * its radial normal and about its gloss and metal share.
 */
export const SILO_CAGE_FADE = {
  metalness: 0.8,
  roughness: 0.45,
} as const;

/**
 * What the drum mirrors below the horizon (visual term `mchSiloGroundLit`).
 * The environment's lower band is the grass albedo, so the first passes pulled
 * it to its own luminance (`SILO_GROUND_HORIZON`): the shaded flank seen from
 * above was a flat grey with no bounce. The drum stands on a concrete pad lit
 * by the key and the sky, so it now mirrors that pad: `albedo` x (key x its
 * height x `sunShare` + sky fill + ambient) / pi, through the same
 * environment BRDF, taken for its hue at the brighter of its own level and the
 * band's (the pure estimate drew the noon `yard` flank 23% darker than the
 * band did). `sunShare` stands for the part of the reflected pad that lies in
 * the battery's own shadow. Warm at a low amber key, near neutral at noon.
 */
export const SILO_GROUND_LIT = {
  albedo: '#9a968d',
  sunShare: 0.6,
  // The pad's full hue under the amber key read the shaded drums pink (p2-gold),
  // and 0.45 still mauve under the x2.4 dusk key (r1-gold).
  hue: 0.3,
} as const;

const mchVec3 = (v: readonly number[]) => `vec3( ${v.map((c) => c.toFixed(3)).join(', ')} )`;

const WEAR_VERTEX_PARS = /* glsl */ `
varying vec3 vMachineWorldPos;
varying vec3 vMachineWorldNormal;
#ifdef MACHINE_GALVANISED
varying vec3 vMachineObject;
varying vec2 vMachineAxis;
#endif
`;

/**
 * `worldPosition` from three's `<worldpos_vertex>` is NOT usable here: that
 * chunk is guarded by `USE_ENVMAP || DISTANCE || USE_SHADOWMAP ||
 * USE_TRANSMISSION || NUM_SPOT_LIGHT_COORDS > 0`, and on the 'low' tier (no
 * shadow maps) referencing it is a COMPILE ERROR - black machines. Recompute
 * it, including `instanceMatrix`.
 *
 * The world normal likewise cannot be `mat3(modelMatrix) * objectNormal`: that
 * drops `instanceMatrix`, and every part here is non-uniformly instance-scaled,
 * so the up-facing dust mask would point the wrong way. `transformedNormal` has
 * already been through three's per-instance inverse-transpose and the normal
 * matrix, leaving it in VIEW space; multiplying on the right by
 * `mat3(viewMatrix)` is the transpose, which takes it back to world space.
 */
const WEAR_VERTEX_BODY = /* glsl */ `
vec4 machineWorld = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  machineWorld = instanceMatrix * machineWorld;
#endif
vMachineWorldPos = ( modelMatrix * machineWorld ).xyz;
vMachineWorldNormal = normalize( transformedNormal * mat3( viewMatrix ) );
#ifdef MACHINE_GALVANISED
vMachineObject = transformed;
// The bin's axis in world XZ: every galvanised part is instanced centred on it.
vec4 machineAxis = vec4( 0.0, 0.0, 0.0, 1.0 );
#ifdef USE_INSTANCING
  machineAxis = instanceMatrix * machineAxis;
#endif
vMachineAxis = ( modelMatrix * machineAxis ).xz;
#endif
`;

const WEAR_FRAGMENT_PARS = /* glsl */ `
uniform vec3 uMachineGrime;
uniform vec3 uMachineDust;
uniform vec3 uMachineBare;
uniform vec4 uMachineWear;
uniform float uMachineDeck;
uniform float uMchSpecAA;
varying vec3 vMachineWorldPos;
varying vec3 vMachineWorldNormal;
#if defined( MCH_SEAM_FILTER ) || defined( MCH_SUBPIXEL_FADE )
uniform float uMchSeamFilter;
#endif
#if defined( MACHINE_GALVANISED ) || defined( MCH_SUBPIXEL_FADE )
uniform float uKeyLowSunGain;
#endif
#ifdef MCH_SUBPIXEL_FADE
uniform vec2 uMchFadeWidth;
uniform vec2 uMchFadeWidthLow;
uniform vec3 uMchFadeColour;
uniform float uMchCageDrum;
uniform vec3 uMchDrumZinc;
#endif
#ifdef MACHINE_GALVANISED
uniform vec4 uMachineGalv;
uniform float uMchAureoleKey;
uniform float uMchSpecShoulder;
uniform vec4 uMachineRings;
uniform float uMachineGalvGround;
uniform vec2 uMachineCorrugation;
uniform vec2 uMachinePatina;
uniform vec4 uMachineFlood;
uniform vec3 uMachineFloodColor;
uniform vec4 uMachineRib;
uniform vec4 uMachineBattery;
uniform vec2 uMachineGroundHorizon;
varying vec3 vMachineObject;
varying vec2 vMachineAxis;
uniform float uMchGroundLit;
uniform vec3 uMchGroundAlbedo;
#ifdef MCH_SILO_SHEETS
uniform float uMchSheets;
uniform float uMchWeather;
uniform vec4 uMchZinc;
uniform vec3 uMchRust;
#endif
// SILO_FLOOD_PROFILE: irradiance up the wall line facing a flood, h above its head.
float machineFloodFacing( float h ) {
  return ${SILO_FLOOD_PROFILE.peak.toFixed(3)} *
    smoothstep( ${SILO_FLOOD_PROFILE.rise[0].toFixed(3)}, ${SILO_FLOOD_PROFILE.rise[1].toFixed(3)}, h ) *
    ( 1.0 - smoothstep( ${SILO_FLOOD_PROFILE.top[0].toFixed(3)}, ${SILO_FLOOD_PROFILE.top[1].toFixed(3)}, h ) ) *
    ( ${SILO_FLOOD_PROFILE.floor.toFixed(3)} + ${(1 - SILO_FLOOD_PROFILE.floor).toFixed(3)} * exp( - max( h, 0.0 ) / ${SILO_FLOOD_PROFILE.decay.toFixed(3)} ) );
}
// SILO_FLOOD_HEAD_ANGLES: unit XZ directions from a bin's axis to its heads.
const vec2 MACHINE_FLOOD_HEADS[ ${SILO_FLOOD_HEAD_ANGLES.length} ] = vec2[ ${SILO_FLOOD_HEAD_ANGLES.length} ](
  ${SILO_FLOOD_HEAD_ANGLES.map((degrees) => {
    const [x, z] = siloFloodHeadDirection(degrees);
    return `vec2( ${x.toFixed(6)}, ${z.toFixed(6)} )`;
  }).join(',\n  ')}
);
// Candela of the head at heads[ k ] toward a fragment ( toFlood = head - fragment ).
// The facing line receives exactly machineFloodFacing; every other point gets the
// same beam through its own distance and cosine (siloFloodIrradiance mirrors this).
float machineFloodCandela( vec3 toFlood, vec2 head ) {
  float q = max( length( toFlood.xz ), 1e-3 );
  float tanPhi = - toFlood.y / q;
  float s = uMachineFlood.w;
  float aim = max( dot( toFlood.xz, head ) / q, 0.0 );
  return machineFloodFacing( s * tanPhi ) * s * s * pow( 1.0 + tanPhi * tanPhi, 1.5 ) * aim;
}
float machineGalvHash( vec3 p ) {
  p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) );
  p *= 17.0;
  return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
float machineGalvNoise( vec3 p ) {
  vec3 i = floor( p );
  vec3 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( mix( machineGalvHash( i ), machineGalvHash( i + vec3( 1, 0, 0 ) ), f.x ),
      mix( machineGalvHash( i + vec3( 0, 1, 0 ) ), machineGalvHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
    mix( mix( machineGalvHash( i + vec3( 0, 0, 1 ) ), machineGalvHash( i + vec3( 1, 0, 1 ) ), f.x ),
      mix( machineGalvHash( i + vec3( 0, 1, 1 ) ), machineGalvHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ),
    f.z
  );
}
// One ring's run-off in one column. Live in SILO_STREAK_LIVE_FRACTION of
// columns; each live streak takes its own centre, width, strength and length
// (most short, a few long), broken along its run so it is not a ruled line.
float machineGalvRun( float datum, float ring, float column, float across, float y ) {
  float below = datum - y;
  float seed = machineGalvHash( vec3( column, ring * 7.0, 3.0 ) );
  float shape = machineGalvHash( vec3( column, ring * 7.0, 11.0 ) );
  float streakCentre = 0.25 + 0.5 * shape;
  float streakWidth = 0.08 + 0.22 * fract( shape * 7.3 );
  float profile = 1.0 - smoothstep( 0.0, streakWidth, abs( across - streakCentre ) );
  float lengthSeed = fract( seed * 13.7 );
  float runLength = mix( 0.008, 0.12, lengthSeed * lengthSeed );
  float broken = 0.45 + 0.55 * machineGalvNoise( vec3( column * 3.1, y * 90.0, ring ) );
  float strength = 0.45 + 0.55 * fract( seed * 5.1 );
  return step( ${(1 - SILO_STREAK_LIVE_FRACTION).toFixed(3)}, seed ) * profile * strength * broken *
    smoothstep( 0.0, 0.006, below ) * exp( - max( below, 0.0 ) / runLength );
}
// SILO_STAIN: broad run-off that survives distance, one ring or the eave per call.
float machineGalvStain( float datum, float ring, float column, float across, float y ) {
  float below = datum - y;
  float seed = machineGalvHash( vec3( column, ring * 5.0, 23.0 ) );
  float shape = machineGalvHash( vec3( column, ring * 5.0, 29.0 ) );
  float profile = 1.0 - smoothstep( 0.0, 0.15 + 0.25 * fract( shape * 5.7 ), abs( across - ( 0.3 + 0.4 * shape ) ) );
  float runLength = mix( 0.03, 0.14, fract( seed * 11.3 ) );
  float strength = 0.4 + 0.6 * fract( seed * 3.7 );
  return step( ${(1 - SILO_STAIN.liveFraction).toFixed(3)}, seed ) * profile * strength *
    smoothstep( 0.0, 0.01, below ) * exp( - max( below, 0.0 ) / runLength );
}
#endif
`;

/**
 * Galvanised drum finish (`MACHINE_GALVANISED`, the silo skin only).
 *
 * WHY. A metalness-1 skin has no diffuse term, so the battery's sunlit and
 * shaded faces differed by under 3 sRGB levels (final-med-12: (74,116,126)
 * against (77,119,129)) and the whole drum was a mirror of the cyan sky fill.
 * Weathered galvanising is not one surface: bright zinc spangle (a conductor)
 * among a dull white-grey zinc-carbonate patina (a dielectric), both far below
 * a pixel. The aggregate is what this models - per FRAGMENT it is a coverage
 * fraction, not a half-metal paint, so the hard-binary rule above (which is
 * about coatings) does not apply. Three terms, all analytic:
 *
 *   patina  world-space mottling (2-4 m, stretched down the drum by run-off)
 *           trading metalness for a diffuse grey, which is what gives the
 *           cylinder Lambert form shading under the key light;
 *   spangle the remaining metal at roughness ~0.4 instead of ~0.6;
 *   drips   faint run-off streaks under each stiffener ring and the eave, in
 *           ~0.2 m columns around the drum (an integer count, so the angle
 *           seam is exact), smoothstepped at both ends and faded by the pixel
 *           footprint before the columns can alias.
 *
 * Gated by a define rather than a branch, so every other worn material keeps
 * byte-identical source and its own program.
 */
const GALVANISED_FRAGMENT_BODY = /* glsl */ `
#ifdef MACHINE_GALVANISED
#ifdef MCH_SEAM_FILTER
{
  vec3 mchRadial = normalize( ( viewMatrix * vec4( vMachineWorldPos.x - vMachineAxis.x, 0.0, vMachineWorldPos.z - vMachineAxis.y, 0.0 ) ).xyz );
  float mchFlankPx = ${SILO_SEAM_FILTER.proudMetres.toFixed(3)} / max( fwidth( length( vMachineWorldPos.xz - vMachineAxis ) ), 1e-5 );
  float mchFade = ( 1.0 - smoothstep( ${SILO_SEAM_FILTER.gonePx.toFixed(2)}, ${SILO_SEAM_FILTER.fullPx.toFixed(2)}, mchFlankPx ) ) *
    ( 1.0 - step( ${SILO_SEAM_FILTER.wallTop.toFixed(2)}, vMachineWorldPos.y ) ) * uMchSeamFilter;
  normal = normalize( mix( normal, mchRadial, mchFade ) );
}
#endif
// Corrugated drum (uMachineCorrugation.y = 1, the skin only): the wall normal
// comes from the bin axis, not the lathe's wave (SILO_SHELL_PROFILE), and what
// the maps added on top (the fine corrugation) is kept, faded to its mean as
// its ridges approach a pixel (SILO_CORRUGATION_FADE) so it cannot alias.
float galvRibBand = 0.0;
if ( uMachineCorrugation.y > 0.5 ) {
  vec3 galvRadial = vec3( vMachineWorldPos.x - vMachineAxis.x, 0.0, vMachineWorldPos.z - vMachineAxis.y );
  galvRadial = normalize( ( viewMatrix * vec4( galvRadial, 0.0 ) ).xyz );
  float galvFinePhase = ( vMachineObject.y + 0.5 ) * uMachineCorrugation.x;
  float galvFineFade = 1.0 - smoothstep( ${SILO_CORRUGATION_FADE[0].toFixed(3)}, ${SILO_CORRUGATION_FADE[1].toFixed(3)}, fwidth( galvFinePhase ) );
  vec3 galvCorrugated = normalize( galvRadial + ( normal - nonPerturbedNormal ) * galvFineFade );
  // Wall only: the lathe's end caps sit under the roof and on the skirt.
  normal = mix( normal, galvCorrugated, 1.0 - step( 0.7, abs( vMachineWorldNormal.y ) ) );
  // SILO_RIB_TONE: the lathe wave as a box-filtered tone band, taking over as
  // the fine ribs fade; positive on the up-facing flank (sin of the phase).
  float galvCoarsePhase = ( vMachineObject.y + 0.5 ) * ${SILO_SHELL_PROFILE.ridges.toFixed(1)};
  float galvCoarseW = max( fwidth( galvCoarsePhase ), 1e-4 );
  float galvCoarseKeep = sin( PI * min( galvCoarseW, 1.0 ) ) / ( PI * galvCoarseW ) *
    ( 1.0 - smoothstep( ${SILO_RIB_TONE_FADE[0].toFixed(3)}, ${SILO_RIB_TONE_FADE[1].toFixed(3)}, galvCoarseW ) );
  galvRibBand = sin( 6.28318530718 * galvCoarsePhase ) * galvCoarseKeep * ( 1.0 - galvFineFade ) *
    ( 1.0 - step( 0.7, abs( vMachineWorldNormal.y ) ) );
}
// Patina as weathering runs: long down the drum, narrow around it.
float galvPatinaField =
  machineGalvNoise( vMachineWorldPos * vec3( 0.45, 0.07, 0.45 ) ) * 0.65 +
  machineGalvNoise( vMachineWorldPos * vec3( 1.1, 0.18, 1.1 ) + vec3( 7.1, 3.3, 1.7 ) ) * 0.35;
// A film of near-even coverage (SILO_PATINA_FILM), not metal and matte patches.
float galvPatina = clamp( uMachinePatina.x + uMachinePatina.y * ( galvPatinaField - 0.5 ), 0.0, 1.0 ) * uMachineGalv.x;
float galvColumns = ( atan( vMachineObject.z, vMachineObject.x ) / 6.28318530718 + 0.5 ) * 180.0;
// Per-bin hash offset (siloWeatherSeed): each drum its own live columns.
float galvSiloSeed = floor( vMachineAxis.x * 3.0 + vMachineAxis.y * 7.0 + 0.5 );
float galvColumn = floor( galvColumns );
float galvAcross = fract( galvColumns );
// Written out, not looped: no dynamic vector indexing for the ANGLE backends.
float galvDrip = max(
  max(
    machineGalvRun( uMachineRings.x, 0.0, galvColumn + galvSiloSeed, galvAcross, vMachineObject.y ),
    machineGalvRun( uMachineRings.y, 1.0, galvColumn + galvSiloSeed, galvAcross, vMachineObject.y )
  ),
  max(
    machineGalvRun( uMachineRings.z, 2.0, galvColumn + galvSiloSeed, galvAcross, vMachineObject.y ),
    machineGalvRun( uMachineRings.w, 3.0, galvColumn + galvSiloSeed, galvAcross, vMachineObject.y )
  )
);
galvDrip *= ( 1.0 - smoothstep( 0.25, 0.6, fwidth( galvColumns ) ) ) * uMachineGalv.w;
float galvStain = 0.0;
if ( uMachineRib.z > 0.0 ) {
  float galvStainColumns = ( atan( vMachineObject.z, vMachineObject.x ) / 6.28318530718 + 0.5 ) * ${SILO_STAIN.columns.toFixed(1)};
  float galvStainColumn = floor( galvStainColumns );
  float galvStainAcross = fract( galvStainColumns );
  galvStain = max(
    max(
      machineGalvStain( uMachineRings.x, 0.0, galvStainColumn + galvSiloSeed, galvStainAcross, vMachineObject.y ),
      machineGalvStain( uMachineRings.y, 1.0, galvStainColumn + galvSiloSeed, galvStainAcross, vMachineObject.y )
    ),
    max(
      machineGalvStain( uMachineRings.z, 2.0, galvStainColumn + galvSiloSeed, galvStainAcross, vMachineObject.y ),
      machineGalvStain( uMachineRings.w, 3.0, galvStainColumn + galvSiloSeed, galvStainAcross, vMachineObject.y )
    )
  ) * ( 1.0 - smoothstep( 0.35, 0.7, fwidth( galvStainColumns ) ) ) * uMachineRib.z;
}
metalnessFactor *= 1.0 - galvPatina;
roughnessFactor = mix( roughnessFactor * uMachineGalv.y, 0.82, galvPatina );
diffuseColor.rgb *= 1.0 - 0.07 * galvPatina - 0.22 * galvDrip - galvStain;
diffuseColor.rgb *= 1.0 + uMachineRib.x * galvRibBand;
roughnessFactor = clamp( roughnessFactor + 0.18 * galvDrip + 0.6 * galvStain - uMachineRib.y * galvRibBand, 0.04, 1.0 );
#ifdef MCH_SILO_SHEETS
{
  vec2 mchOut = vMachineWorldPos.xz - vMachineAxis;
  float mchTurn = atan( mchOut.x, mchOut.y ) / 6.28318530718;
  float mchBay = floor( mod( mchTurn * ${SILO_SHEETS.bays.toFixed(1)} - 0.5, ${SILO_SHEETS.bays.toFixed(1)} ) );
  float mchCourseCoord = vMachineWorldPos.y / ${SILO_SHEETS.course.toFixed(3)};
  float mchCourse = floor( mchCourseCoord );
  float mchSheetTone = machineGalvHash( vec3( mchBay + 0.37, mchCourse * 1.73 + 0.5, galvSiloSeed * 0.61 + 5.0 ) ) - 0.5;
  float mchCourseTone = machineGalvHash( vec3( mchCourse * 0.83 + 0.5, galvSiloSeed * 1.37 + 2.0, 29.0 ) ) - 0.5;
  float mchSheetRough = machineGalvHash( vec3( mchCourse + 0.11, mchBay * 2.31 + 0.5, galvSiloSeed * 0.29 + 13.0 ) ) - 0.5;
  float mchBinTone = machineGalvHash( vec3( galvSiloSeed + 0.5, 41.0, 7.0 ) ) - 0.5;
  float mchBelow = ( 1.0 - fract( mchCourseCoord ) ) * ${SILO_SHEETS.course.toFixed(3)};
  float mchPx = max( fwidth( vMachineWorldPos.y ), 1e-5 );
  float mchLap = ( 1.0 - smoothstep( 0.0, ${SILO_SHEETS.lapWidth.toFixed(3)} + mchPx, mchBelow ) ) *
    min( 1.0, ${SILO_SHEETS.lapWidth.toFixed(3)} / mchPx );
  // SILO_ZINC: the lap is a shadow line only where it is drawn wider than
  // lapFade pixels; area-averaged below that it ruled a grid at every course.
  mchLap *= mix( 1.0, 1.0 - smoothstep( ${SILO_ZINC.lapFadePx[0].toFixed(2)}, ${SILO_ZINC.lapFadePx[1].toFixed(2)}, mchPx / ${SILO_SHEETS.lapWidth.toFixed(3)} ), uMchZinc.w );
  float mchWall = ( 1.0 - step( 0.7, abs( vMachineWorldNormal.y ) ) ) * uMchSheets;
  diffuseColor.rgb *= 1.0 + mchWall * ( uMchZinc.x * (
    ${(SILO_SHEETS.tone * 2).toFixed(3)} * mchSheetTone +
    ${(SILO_SHEETS.courseTone * 2).toFixed(3)} * mchCourseTone +
    ${(SILO_SHEETS.binTone * 2).toFixed(3)} * mchBinTone ) -
    ${SILO_SHEETS.lapDark.toFixed(3)} * uMchZinc.y * mchLap );
  roughnessFactor = clamp( roughnessFactor + mchWall * (
    ${(SILO_SHEETS.roughness * 2).toFixed(3)} * uMchZinc.x * mchSheetRough +
    0.12 * ( 1.0 - uMchZinc.w ) * mchLap ), 0.04, 1.0 );

  float mchWeather = ( 1.0 - step( 0.7, abs( vMachineWorldNormal.y ) ) ) * uMchWeather;
  float mchY = vMachineWorldPos.y;
  float mchHigh = smoothstep( ${SILO_WEATHER.lowY.toFixed(2)}, ${SILO_WEATHER.highY.toFixed(2)}, mchY );
  vec3 mchTint = mix( ${mchVec3(SILO_WEATHER.low)}, ${mchVec3(SILO_WEATHER.high)}, mchHigh );
  float mchRough = mix( ${SILO_WEATHER.roughLow.toFixed(3)}, ${SILO_WEATHER.roughHigh.toFixed(3)}, mchHigh );
  float mchSplash = 1.0 - smoothstep( 0.2, ${SILO_WEATHER.splashTop.toFixed(2)}, mchY );
  mchTint *= mix( vec3( 1.0 ), ${mchVec3(SILO_WEATHER.splash)}, mchSplash );
  mchRough += 0.22 * mchSplash;
  float mchFace = max( 0.0, - normalize( mchOut + vec2( 1e-5 ) ).x );
  mchTint *= 1.0 - ${SILO_WEATHER.weatherFace.toFixed(3)} * mchFace;
  mchRough += 0.06 * mchFace;
  float mchCols = ( mchTurn + 0.5 ) * ${SILO_WEATHER.weepColumns.toFixed(1)};
  float mchCol = floor( mchCols );
  float mchAcross = fract( mchCols );
  float mchSeedA = machineGalvHash( vec3( mchCol + 0.5, galvSiloSeed * 0.73 + 3.0, 61.0 ) );
  float mchSeedB = machineGalvHash( vec3( mchCol + 0.5, galvSiloSeed * 0.41 + 9.0, 67.0 ) );
  float mchProfile = 1.0 - smoothstep( 0.08, 0.32, abs( mchAcross - 0.3 - 0.4 * fract( mchSeedA * 7.1 ) ) );
  float mchEaveBelow = ${SILO_WEATHER.eaveY.toFixed(2)} - mchY;
  float mchEaveWeep = step( ${(1 - SILO_WEATHER.weepLive).toFixed(3)}, mchSeedA ) *
    smoothstep( -0.05, 0.15, mchEaveBelow ) * exp( - max( mchEaveBelow, 0.0 ) / ( 0.6 + 3.0 * fract( mchSeedA * 13.3 ) ) );
${MCH_BASE_WEEP}  float mchWeep = max( mchEaveWeep, mchBaseWeep ) * mchProfile *
    ( 1.0 - smoothstep( 0.35, 0.7, fwidth( mchCols ) ) );
  mchTint = mix( mchTint, mchTint * uMchRust, ${SILO_WEATHER.weepStrength.toFixed(3)} * uMchZinc.z * mchWeep );
  mchRough += 0.25 * uMchZinc.z * mchWeep;
  diffuseColor.rgb *= mix( vec3( 1.0 ), mchTint, mchWeather );
  roughnessFactor = clamp( roughnessFactor + mchWeather * mchRough, 0.04, 1.0 );
}
#endif
#endif
`;

/**
 * The sky's aureole, reflected. The environment carries the sun as a 6 degree
 * disc and nothing around it, but the clear sky is several times brighter
 * within a few tens of degrees of the sun, and that brightness is what a
 * weathered metal drum reflects as a soft vertical highlight on its sun side.
 * A broad lobe (cos^6, ~35 degrees) on the reflection vector, scaled by the
 * key light's own colour and the blended F0, so it fades with the sun and
 * carries no highlight on the patina. Unshadowed on purpose: it is sky light.
 */
const GALVANISED_LIGHT_BODY = /* glsl */ `
#if defined( MACHINE_GALVANISED ) && NUM_DIR_LIGHTS > 0
{
  vec3 galvReflect = reflect( - geometryViewDir, normal );
  vec3 galvAureole = vec3( 0.0 );
  // three's own unroll (its pattern needs the index named i), as for its lights.
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
    galvAureole += directionalLights[ i ].color * pow( max( dot( galvReflect, directionalLights[ i ].direction ), 0.0 ), 6.0 );
  }
  #pragma unroll_loop_end
  // The key's low-sun gain is a gain on the sun, and this is the sky round it:
  // divided back out, so the glow keeps its level when the key is raised.
  reflectedLight.indirectSpecular += galvAureole *
    ( uMachineGalv.z / mix( 1.0, uKeyLowSunGain, uMchAureoleKey ) ) * material.specularColorBlended;
}
#endif
#ifdef MACHINE_GALVANISED
{
  // The environment's lower band is the grass albedo, but the battery stands
  // on a concrete pad: a drum seen from above mirrored a green-brown blotch
  // onto its lower third. Pull what it reflects BELOW the horizon, and the
  // diffuse bounce on the patina, to their own luminance.
  vec3 galvReflectWorld = inverseTransformDirection( reflect( - geometryViewDir, normal ), viewMatrix );
  float galvGround = smoothstep( uMachineGroundHorizon.x, uMachineGroundHorizon.y, galvReflectWorld.y ) * uMachineGalvGround;
  float galvSpecLuma = dot( reflectedLight.indirectSpecular, vec3( 0.2126, 0.7152, 0.0722 ) );
  vec3 galvGroundSpec = vec3( galvSpecLuma );
  // SILO_GROUND_LIT: the sunlit pad instead of the grass band's grey.
  if ( uMchGroundLit > 0.0 && galvGround > 0.0 ) {
    vec3 mchUp = normalize( viewMatrix[ 1 ].xyz );
    vec3 mchPadIrradiance = ambientLightColor;
  #if NUM_DIR_LIGHTS > 0
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
      mchPadIrradiance += directionalLights[ i ].color * max( dot( directionalLights[ i ].direction, mchUp ), 0.0 ) * ${SILO_GROUND_LIT.sunShare.toFixed(3)};
    }
    #pragma unroll_loop_end
  #endif
  #if NUM_HEMI_LIGHTS > 0
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
      mchPadIrradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], mchUp );
    }
    #pragma unroll_loop_end
  #endif
    vec3 mchPadSpec = uMchGroundAlbedo * mchPadIrradiance * RECIPROCAL_PI *
      EnvironmentBRDF( geometryNormal, geometryViewDir, material.specularColorBlended, material.specularF90, material.roughness );
    // The pad's hue, at the brighter of the two levels: the environment band
    // was tuned with the exposure, the pad estimate carries the key's colour.
    float mchPadLuma = dot( mchPadSpec, vec3( 0.2126, 0.7152, 0.0722 ) );
    vec3 mchPadHue = mchPadSpec / max( mchPadLuma, 1e-5 );
    vec3 mchPadTarget = mix( vec3( 1.0 ), mchPadHue, ${SILO_GROUND_LIT.hue.toFixed(3)} ) * max( galvSpecLuma, mchPadLuma );
    galvGroundSpec = mix( galvGroundSpec, mchPadTarget, uMchGroundLit );
  }
  reflectedLight.indirectSpecular = mix( reflectedLight.indirectSpecular, galvGroundSpec, galvGround );
  float galvDiffLuma = dot( reflectedLight.indirectDiffuse, vec3( 0.2126, 0.7152, 0.0722 ) );
  reflectedLight.indirectDiffuse = mix(
    reflectedLight.indirectDiffuse,
    vec3( galvDiffLuma ),
    ${SILO_GROUND_BOUNCE.toFixed(3)} * uMachineGalvGround
  );
}
// SILO_VALLEY: the face toward a neighbouring bin 1 m away sees its wall, not
// the sky. Occludes the indirect light only, as three's own aoMap does.
if ( uMachineBattery.w > 0.0 && uMachineBattery.z > 0.0 ) {
  vec2 galvOut = vMachineWorldPos.xz - vMachineAxis;
  galvOut /= max( length( galvOut ), 1e-3 );
  float galvPlus = step( vMachineAxis.y + uMachineBattery.z, uMachineBattery.y + 0.5 ) *
    smoothstep( ${SILO_VALLEY.faceCos[0].toFixed(3)}, ${SILO_VALLEY.faceCos[1].toFixed(3)}, galvOut.y );
  float galvMinus = step( uMachineBattery.x - 0.5, vMachineAxis.y - uMachineBattery.z ) *
    smoothstep( ${SILO_VALLEY.faceCos[0].toFixed(3)}, ${SILO_VALLEY.faceCos[1].toFixed(3)}, - galvOut.y );
  float galvValley = 1.0 - uMachineBattery.w * max( galvPlus, galvMinus );
  reflectedLight.indirectDiffuse *= galvValley;
  reflectedLight.indirectSpecular *= galvValley;
}
// The ground floods round this bin (SILO_FLOOD_LIGHT), through the same BRDF
// as the sun: diffuse on the patina, a specular lobe on the spangle, the
// corrugation catching it. Skipped outright while the lamps are off.
// Down-facing faces (the eave overhang) take none (SILO_FLOOD_LEDGE).
float galvFloodLedge = smoothstep( ${SILO_FLOOD_LEDGE[0].toFixed(3)}, ${SILO_FLOOD_LEDGE[1].toFixed(3)}, vMachineWorldNormal.y );
if ( uMachineFlood.x > 0.0 && galvFloodLedge > 0.0 ) {
  IncidentLight galvFlood;
  galvFlood.visible = true;
  for ( int k = 0; k < ${SILO_FLOOD_HEAD_ANGLES.length}; k ++ ) {
    vec2 headDir = MACHINE_FLOOD_HEADS[ k ];
    vec3 head = vec3( vMachineAxis.x + headDir.x * uMachineFlood.y, uMachineFlood.z, vMachineAxis.y + headDir.y * uMachineFlood.y );
    vec3 toFlood = head - vMachineWorldPos;
    float r2 = max( dot( toFlood, toFlood ), 0.25 );
    galvFlood.direction = normalize( ( viewMatrix * vec4( toFlood, 0.0 ) ).xyz );
    // RE_Direct multiplies by n.l; cap the product (SILO_FLOOD_PROFILE.cap).
    float galvFloodNdl = max( dot( geometryNormal, galvFlood.direction ), 1e-4 );
    float galvFloodE = min(
      machineFloodCandela( toFlood, headDir ) * galvFloodNdl / r2,
      ${(SILO_FLOOD_PROFILE.cap * SILO_FLOOD_PROFILE.peak).toFixed(3)}
    );
    galvFlood.color = uMachineFloodColor * ( uMachineFlood.x * galvFloodLedge * galvFloodE / galvFloodNdl ) * ${SILO_FLOOD_PATINA_GAIN.toFixed(3)};
    RE_Direct( galvFlood, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
}
// SILO_SPEC_SHOULDER: at a low sun the raking key put the specular lobe far
// above display white, one flat clipped band per drum. What stands above the
// knee is compressed logarithmically (slope 1 at the knee), part hue-true and
// part per channel. It comes in with the key's low-sun gain: noon and night
// never reach it. The drum only: above the wall top the roof and its ribs
// keep their glints.
{
  float galvWall = 1.0 - smoothstep( ${(SILO_SEAM_FILTER.wallTop - SILO_SPEC_SHOULDER.roofFade).toFixed(2)}, ${SILO_SEAM_FILTER.wallTop.toFixed(2)}, vMachineWorldPos.y );
  float galvLow = clamp( ( uKeyLowSunGain - 1.0 ) / ${SILO_SPEC_SHOULDER.fullGain.toFixed(3)}, 0.0, 1.0 ) * uMchSpecShoulder * galvWall;
  vec3 galvSpec = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
  float galvPeak = max( galvSpec.r, max( galvSpec.g, galvSpec.b ) );
  if ( galvLow > 0.0 && galvPeak > ${SILO_SPEC_SHOULDER.knee.toFixed(3)} ) {
    vec3 galvPerChannel = min( galvSpec, vec3( ${SILO_SPEC_SHOULDER.knee.toFixed(3)} ) ) +
      ${SILO_SPEC_SHOULDER.soft.toFixed(3)} * log( 1.0 + max( galvSpec - ${SILO_SPEC_SHOULDER.knee.toFixed(3)}, 0.0 ) / ${SILO_SPEC_SHOULDER.soft.toFixed(3)} );
    float galvPeakSoft = ${SILO_SPEC_SHOULDER.knee.toFixed(3)} +
      ${SILO_SPEC_SHOULDER.soft.toFixed(3)} * log( 1.0 + ( galvPeak - ${SILO_SPEC_SHOULDER.knee.toFixed(3)} ) / ${SILO_SPEC_SHOULDER.soft.toFixed(3)} );
    vec3 galvSoft = mix( galvPerChannel, galvSpec * ( galvPeakSoft / galvPeak ), ${SILO_SPEC_SHOULDER.hue.toFixed(3)} );
    vec3 galvScale = mix( vec3( 1.0 ), galvSoft / max( galvSpec, vec3( 1e-4 ) ), galvLow );
    reflectedLight.directSpecular *= galvScale;
    reflectedLight.indirectSpecular *= galvScale;
  }
}
#endif
`;

/**
 * Injected AFTER `<normal_fragment_maps>`, which is the first point in
 * `meshphysical_frag` where `normal` (the view-space shading normal) exists and
 * still early enough that `diffuseColor`, `roughnessFactor` and
 * `metalnessFactor` are all live - they are consumed by
 * `<lights_physical_fragment>` further down.
 *
 * Three masks, all analytic - no extra texture, no extra pass:
 *   grime  dirt splash climbing the bottom `uMachineWear.w` metres ABOVE THE
 *          DECK THE MACHINE STANDS ON. That datum is `uMachineDeck`, not zero:
 *          the mill has two production floors, and the plansifters sit on the
 *          elevated one at y = 9 (MillScene zone 3). Measuring from world zero
 *          put every sifter surface 9 m up, where `smoothstep` saturates and
 *          the whole grime term silently evaluates to nothing.
 *   dust   flour settling on up-facing faces
 *   edge   a fresnel curvature proxy: paint rubbed through to bare metal on
 *          silhouette edges, which is what makes a machine read at distance.
 *          A true curvature mask needs a baked map; this is the cheap stand-in.
 */
const WEAR_FRAGMENT_BODY = /* glsl */ `
float machineGround = 1.0 - smoothstep( 0.0, uMachineWear.w, vMachineWorldPos.y - uMachineDeck );
float machineUp = clamp( vMachineWorldNormal.y, 0.0, 1.0 );
machineUp *= machineUp;
float machineFacing = abs( dot( normalize( vViewPosition ), normal ) );
float machineEdge = pow( max( 0.0, 1.0 - machineFacing ), 4.0 );
// Use the existing finish map as the deposit key. Smooth enamel sheds
// flour; rough castings retain it. Keep the grain of the underlying normal.
float machineTooth = smoothstep( 0.22, 0.78, roughnessFactor );
float machineGrimeMask = machineGround * uMachineWear.x * ( 1.0 - machineUp );
float machineDustMask = machineUp * uMachineWear.y * mix( 0.58, 1.0, machineTooth );
float machineWearMask = machineEdge * uMachineWear.z;
diffuseColor.rgb = mix( diffuseColor.rgb, uMachineGrime, machineGrimeMask );
diffuseColor.rgb = mix( diffuseColor.rgb, uMachineDust, machineDustMask );
diffuseColor.rgb = mix( diffuseColor.rgb, uMachineBare, machineWearMask );
roughnessFactor = mix( roughnessFactor, 0.95, clamp( machineGrimeMask + machineDustMask, 0.0, 1.0 ) );
roughnessFactor = clamp( mix( roughnessFactor, 0.3, machineWearMask ), 0.04, 1.0 );
metalnessFactor = clamp( mix( metalnessFactor, 1.0, machineWearMask * 0.6 ), 0.0, 1.0 );
// MCH_SPEC_AA: the shading normal's own spread over the pixel widens the lobe.
// Not on the galvanised battery: its ribs fade by their own footprint, and a
// wider lobe there widened the band that clips at 17.25 (D-138).
#ifndef MACHINE_GALVANISED
{
  vec3 mchDnx = dFdx( normal );
  vec3 mchDny = dFdy( normal );
  float mchKernel = min( ${MCH_SPEC_AA.variance.toFixed(3)} * ( dot( mchDnx, mchDnx ) + dot( mchDny, mchDny ) ), ${MCH_SPEC_AA.cap.toFixed(3)} );
  float mchAlpha2 = roughnessFactor * roughnessFactor * roughnessFactor * roughnessFactor;
  roughnessFactor = mix( roughnessFactor, sqrt( sqrt( clamp( mchAlpha2 + mchKernel, 0.0, 1.0 ) ) ), uMchSpecAA );
}
#endif
#ifdef MCH_SUBPIXEL_FADE
{
  vec3 mchFootS = fwidth( vMachineWorldPos );
  float mchPxS = max( max( mchFootS.x, mchFootS.y ), mchFootS.z );
  // A raking sun makes each sub-pixel bar sparkle, so the band comes in nearer
  // with the key's low-sun gain (uMchFadeWidthLow).
  vec2 mchBandS = mix( uMchFadeWidth, uMchFadeWidthLow,
    clamp( ( uKeyLowSunGain - 1.0 ) / ${SILO_SPEC_SHOULDER.fullGain.toFixed(3)}, 0.0, 1.0 ) );
  float mchFadeS = smoothstep( mchBandS.x, mchBandS.y, mchPxS ) * uMchSeamFilter;
#ifdef MACHINE_GALVANISED
  // SILO_CAGE_FADE: a sub-pixel bar takes the drum's own zinc, normal and
  // gloss, so where its coverage breaks up it breaks up into the drum.
  float mchDrumS = mchFadeS * uMchCageDrum;
  vec3 mchRadialS = normalize( ( viewMatrix * vec4( vMachineWorldPos.x - vMachineAxis.x, 0.0, vMachineWorldPos.z - vMachineAxis.y, 0.0 ) ).xyz );
  normal = normalize( mix( normal, mchRadialS, mchDrumS ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, mix( uMchFadeColour, uMchDrumZinc, uMchCageDrum ), mchFadeS );
  roughnessFactor = mix( roughnessFactor, mix( 0.9, ${SILO_CAGE_FADE.roughness.toFixed(3)}, uMchCageDrum ), mchFadeS );
  metalnessFactor = mix( metalnessFactor, ${SILO_CAGE_FADE.metalness.toFixed(3)} * uMchCageDrum, mchFadeS );
#else
  diffuseColor.rgb = mix( diffuseColor.rgb, uMchFadeColour, mchFadeS );
  roughnessFactor = mix( roughnessFactor, 0.9, mchFadeS );
  metalnessFactor = mix( metalnessFactor, 0.0, mchFadeS );
#endif
}
#endif
`;

// The slab occludes the bottom of the reflected sky. Preserve direct
// work lights and emissive readouts; galvanised bins have their own horizon.
const MACHINE_RETURN = /* glsl */ `
#ifndef MACHINE_GALVANISED
  float machineOcclusion = machineGround * ( 1.0 - machineUp );
  reflectedLight.indirectDiffuse *= 1.0 - machineOcclusion * 0.38;
  reflectedLight.indirectSpecular *= 1.0 - machineOcclusion * 0.24;
  // A band of cooler window light above the warmer slab return. Preserve
  // the original colour of the casting, the map and direct task lighting.
  float machineSky = smoothstep( -0.48, 0.18, vMachineWorldNormal.y );
  float machineSide = (1.0 - machineUp) * (1.0 - machineGround * 0.75);
  vec3 enamelReturn = mix( vec3(0.23,0.11,0.045), vec3(0.26,0.49,0.66), machineSky );
  reflectedLight.indirectDiffuse *= 1.0 + enamelReturn * (1.0 - 0.65 * machineTooth) * machineSide;
  reflectedLight.indirectSpecular *= 1.0 + 0.38 * machineSide * machineSky;
#endif
`;

/** Wet-dirt splash colour at the base of a machine. */
const GRIME_COLOUR = '#6b5f4a';
/** Settled flour / dust on up-facing faces. */
const DUST_COLOUR = '#b8ac93';
/** Bare steel showing through worn paint on edges. */
const BARE_COLOUR = '#9aa0a2';

export interface MachineWearOptions {
  /** 0-1. Strength of the ground-up dirt gradient. */
  readonly grime?: number;
  /** 0-1. Strength of the settled-dust term on up-facing faces. */
  readonly dust?: number;
  /** 0-1. Strength of the fresnel edge-wear term. */
  readonly edge?: number;
  /** Metres. Height the dirt gradient climbs above `deck`. */
  readonly grimeHeight?: number;
  /**
   * World Y of the floor this material's parts stand on. 0 for the slab, 9 for
   * the plansifter deck. Only the three sifter-exclusive materials use 9; every
   * other material is shared across floors, and on those the grime term is a
   * minor contribution to small parts (inlet, service panel, accent strips).
   */
  readonly deck?: number;
  /**
   * Thin parts (bars a few cm across): as a pixel's world footprint grows from
   * `fromMetres` to `toMetres`, hand the finish over to `colour`, matt and
   * dielectric, so a bar seen sub-pixel stops flashing on and off
   * (`MCH_SUBPIXEL_FADE`, visual term `mchSeamFilter`). Under a low sun, when
   * every bar catches the key, the `lowSun` band applies instead.
   */
  readonly subPixelFade?: {
    readonly fromMetres: number;
    readonly toMetres: number;
    readonly lowSunFromMetres: number;
    readonly lowSunToMetres: number;
    readonly colour: string;
  };
  /** The galvanised drum terms (`GALVANISED_FRAGMENT_BODY`); the silo skin only. */
  readonly galvanised?: {
    /** 0-1. Share of the mottled patina that turns dielectric. */
    readonly patina: number;
    /** Multiplier on the ORM roughness for the bare spangle. */
    readonly spangleRoughness: number;
    /** Aureole reflection, as a fraction of the key light's colour. */
    readonly aureole: number;
    /** 0-1. Strength of the run-off streaks under the rings and eave. */
    readonly drips: number;
    /** The corrugated drum only: shade its waves analytically (`GALVANISED_FRAGMENT_BODY`). */
    readonly corrugated?: boolean;
    /** 0-1. Broad run-off that survives distance (`SILO_STAIN`); the drum only. */
    readonly stains?: number;
    /** 0-1. Indirect occlusion on faces toward a neighbouring bin (`SILO_VALLEY`). */
    readonly valley?: number;
    /** The bolted wall only (drum and skirt): sheet courses and laps (`MCH_SILO_SHEETS`). */
    readonly sheets?: boolean;
    /** Wall stiffeners: sub-pixel flanks shade as the drum (`MCH_SEAM_FILTER`). */
    readonly seamFilter?: boolean;
  };
}

/** The silo drum's shell instance, in the assembly frame (`CompactMachines`). */
export const SILO_SHELL_SPAN = { centreY: 8.75, height: 12.5 } as const;
/** Stiffener ring centres in the same frame. */
export const SILO_RING_HEIGHTS = [5.25, 9.1, 12.95] as const;
/**
 * Where run-off starts, in the shell's unit space: under each ring band
 * (0.08 x 1.25 = 0.1 m tall in the assembly frame) and at the eave, the
 * shell's top.
 */
export const SILO_DRIP_DATUMS_UNIT: readonly [number, number, number, number] = [
  ...SILO_RING_HEIGHTS.map((y) => (y - 0.05 - SILO_SHELL_SPAN.centreY) / SILO_SHELL_SPAN.height),
  0.5,
] as [number, number, number, number];

/** Elevated plansifter deck, MillScene zone 3. */
export const SIFTER_DECK_Y = 9;

/**
 * The aureole is a fraction of the key light's colour, tuned when the noon key
 * was 3.1. The energy contract (D-124) raised the key to 5.1 (`SUN_KEY_NOON`), which made
 * the same sky glow 1.65x stronger: at 17.25 a fifth of each drum's width clipped
 * in red. The glow belongs to the sky around the sun, not to the sun, so it keeps
 * the level it was tuned at. Term `mchAureoleKey`: 0 gives the unscaled fraction
 * back. `galvanisedSilo.test.ts` ties the 5.1 here to `SUN_KEY_NOON`.
 *
 * For the same reason the glow does not follow the key's low-sun gain
 * (`lowSunKeyGain` in `keyLight.ts`): the shader divides it back out through
 * `LOW_SUN_KEY_GAIN_APPLIED`, under the same term.
 */
export const SILO_AUREOLE_KEY_RATIO = 3.1 / 5.1;

/**
 * `SILO_ZINC`'s shader factors, shared by every sheeted material: x tone, y lap,
 * z weep, w the lap's footprint fade (1 on). Written by the `mchSiloZinc` term.
 */
const SILO_ZINC_FACTORS = { value: new THREE.Vector4(1, 1, 1, 0) };
const SILO_ZINC_RUST = { value: new THREE.Vector3(...SILO_ZINC.rust.before) };
const SILO_GROUND_ALBEDO = { value: new THREE.Color(SILO_GROUND_LIT.albedo) };
/** The drum's zinc as the `mchSiloZinc` term leaves it, for the faded cage. */
const SILO_DRUM_ZINC = { value: new THREE.Color(SILO_ZINC.colour.after) };

/** The `SILO_ZINC` shader factors at term strength `t` (0 the first pass, 1 authored). */
export function siloZincFactors(t: number): {
  tone: number;
  lap: number;
  weep: number;
  lapFade: number;
  rust: [number, number, number];
} {
  const s = THREE.MathUtils.clamp(t, 0, 1);
  const lerp = (pair: { before: number; after: number }) =>
    THREE.MathUtils.lerp(pair.before, pair.after, s);
  return {
    tone: lerp(SILO_ZINC.tone),
    lap: lerp(SILO_ZINC.lap),
    weep: lerp(SILO_ZINC.weep),
    lapFade: s,
    rust: SILO_ZINC.rust.before.map((before, i) =>
      THREE.MathUtils.lerp(before, SILO_ZINC.rust.after[i], s)
    ) as [number, number, number],
  };
}

/**
 * Attach the shared grime/dust/edge-wear injection to a machine material.
 *
 * Uniform objects are created once per material and captured by the closure, so
 * they survive every recompile (`onBeforeCompile` runs again on each program
 * build and re-assigns the SAME objects into `shader.uniforms`).
 *
 * The resolved options are mirrored onto `userData.machineWear` because uniform
 * values are otherwise unreachable from a test.
 */
function withWear<T extends THREE.MeshStandardMaterial>(
  material: T,
  options: MachineWearOptions = {}
): T {
  const resolved = {
    grime: options.grime ?? 0.22,
    dust: options.dust ?? 0.12,
    edge: options.edge ?? 0.14,
    grimeHeight: options.grimeHeight ?? 2.2,
    deck: options.deck ?? 0,
  };
  material.userData.machineWear = resolved;
  const uniforms = {
    uMachineGrime: { value: new THREE.Color(GRIME_COLOUR) },
    uMachineDust: { value: new THREE.Color(DUST_COLOUR) },
    uMachineBare: { value: new THREE.Color(BARE_COLOUR) },
    uMachineWear: {
      value: new THREE.Vector4(resolved.grime, resolved.dust, resolved.edge, resolved.grimeHeight),
    },
    uMachineDeck: { value: resolved.deck },
    uMchSpecAA: visualTerm('mchSpecAA'),
  };
  const fade = options.subPixelFade;
  if (fade) {
    Object.assign(uniforms, {
      uMchSeamFilter: visualTerm('mchSeamFilter'),
      uMchFadeWidth: { value: new THREE.Vector2(fade.fromMetres, fade.toMetres) },
      uMchFadeWidthLow: {
        value: new THREE.Vector2(fade.lowSunFromMetres, fade.lowSunToMetres),
      },
      uMchFadeColour: { value: new THREE.Color(fade.colour) },
      uKeyLowSunGain: LOW_SUN_KEY_GAIN_APPLIED,
      uMchCageDrum: visualTerm('mchCageDrum'),
      uMchDrumZinc: SILO_DRUM_ZINC,
    });
    material.defines = { ...material.defines, MCH_SUBPIXEL_FADE: '' };
  }
  const galvanised = options.galvanised;
  if (galvanised) {
    // Mirrored on userData so a probe can switch the terms off on one page load.
    const galv = {
      value: new THREE.Vector4(
        galvanised.patina,
        galvanised.spangleRoughness,
        galvanised.aureole,
        galvanised.drips
      ),
    };
    // The aureole holds its tuned level under the brighter key (SILO_AUREOLE_KEY_RATIO).
    onVisualTerm('mchAureoleKey', (strength) => {
      galv.value.z = galvanised.aureole * THREE.MathUtils.lerp(1, SILO_AUREOLE_KEY_RATIO, strength);
    });
    // 1 = the grass outside is neutralised in what the drum reflects (paired control).
    const galvGround = { value: 1 };
    // Film coverage at the field's mean, and its swing (SILO_PATINA_FILM).
    const patina = { value: new THREE.Vector2(SILO_PATINA_FILM.mean, SILO_PATINA_FILM.spread) };
    // Fine ridge count, enabled.
    const corrugation = {
      value: galvanised.corrugated
        ? new THREE.Vector2(SILO_FINE_RIDGES, 1)
        : new THREE.Vector2(0, 0),
    };
    // Rib tone (albedo, roughness; the corrugated drum only), stains, unused.
    const rib = {
      value: new THREE.Vector4(
        galvanised.corrugated ? SILO_RIB_TONE.albedo : 0,
        galvanised.corrugated ? SILO_RIB_TONE.roughness : 0,
        galvanised.stains ?? 0,
        0
      ),
    };
    // First and last bin axis along world Z, spacing, valley occlusion.
    const battery = { value: new THREE.Vector4(...siloBatteryExtent(), galvanised.valley ?? 0) };
    const groundHorizon = { value: new THREE.Vector2(...SILO_GROUND_HORIZON) };
    Object.assign(uniforms, {
      uMachineRib: rib,
      uMachineBattery: battery,
      uMachineGroundHorizon: groundHorizon,
      uMachineGalv: galv,
      // The sky glow holds its level under the key's low-sun gain too (shared objects).
      uMchAureoleKey: visualTerm('mchAureoleKey'),
      uKeyLowSunGain: LOW_SUN_KEY_GAIN_APPLIED,
      // The low-sun highlight shoulder (SILO_SPEC_SHOULDER).
      uMchSpecShoulder: visualTerm('mchSpecShoulder'),
      uMachineRings: { value: new THREE.Vector4(...SILO_DRIP_DATUMS_UNIT) },
      uMachineGalvGround: galvGround,
      uMachineCorrugation: corrugation,
      uMachinePatina: patina,
      // Shared by every galvanised material: one write lights the whole battery.
      uMachineFlood: SILO_FLOOD_LIGHT,
      uMachineFloodColor: SILO_FLOOD_COLOR,
    });
    // Shared by reference: `setVisualTerm('mchSiloSheets', 0)` removes the sheets.
    Object.assign(uniforms, {
      uMchSheets: visualTerm('mchSiloSheets'),
      uMchWeather: visualTerm('mchSiloWeather'),
      uMchSeamFilter: visualTerm('mchSeamFilter'),
      uMchZinc: SILO_ZINC_FACTORS,
      uMchRust: SILO_ZINC_RUST,
      uMchGroundLit: visualTerm('mchSiloGroundLit'),
      uMchGroundAlbedo: SILO_GROUND_ALBEDO,
    });
    material.defines = {
      ...material.defines,
      MACHINE_GALVANISED: '',
      ...(galvanised.sheets ? { MCH_SILO_SHEETS: '' } : {}),
      ...(galvanised.seamFilter ? { MCH_SEAM_FILTER: '' } : {}),
    };
    material.userData.machineGalvanised = galv;
    material.userData.machineGalvanisedGround = galvGround;
    material.userData.machineCorrugation = corrugation;
    material.userData.machinePatina = patina;
    material.userData.machineFlood = SILO_FLOOD_LIGHT;
    material.userData.machineRib = rib;
    material.userData.machineBattery = battery;
    material.userData.machineGroundHorizon = groundHorizon;
  }

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WEAR_VERTEX_PARS}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${WEAR_VERTEX_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${WEAR_FRAGMENT_PARS}`)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>\n${GALVANISED_FRAGMENT_BODY}\n${WEAR_FRAGMENT_BODY}`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>\n${GALVANISED_LIGHT_BODY}\n${MACHINE_RETURN}`
      );
  };
  material.customProgramCacheKey = () => MACHINE_WEAR_CACHE_KEY;
  return material;
}

// ===========================================================================
// MATERIALS
// ===========================================================================
//
// Brushed ORM has G in 0.35-0.85, mean 0.582. Enamel narrows it to 0.50-0.66
// without painted-on scratches or cavity shadows. Each entry states its FINAL
// roughness after multiplication, before the analytic wear layer.
//
// `metalness` is 0 or 1. Nothing in between.
//
// On brushed surfaces, `aoMap` shares the ORM texture with `roughnessMap` - three reads .r
// for AO and .g for roughness, and `Texture.channel` defaults to 0 so no uv2 is
// needed. The three enamel housings have no baked cavities and leave AO unbound.
// `metalnessMap` is deliberately NOT assigned: `generateMachineORM`
// writes a constant 1 into B, so it would be a no-op on conductors (1 x 1) AND
// on dielectrics (0 x 1) while still costing a texture fetch and a shader
// permutation. Do not "add the missing map".

/**
 * A shared dark instrument display with a process schematic, without invented
 * readings or machine-state colours. The separate beacon owns live status.
 * Working if the bezel surrounds a legible dark screen rather than a cyan tile,
 * including on low where the same emissive map is rendered without bloom.
 */
export function getMachineScreenTexture(): THREE.DataTexture {
  return getTexture('machine-instrument-screen-v1', () => {
    const width = 128;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    const rect = (u: number, v: number, x: number, y: number, w: number, h: number) =>
      u >= x && u < x + w && v >= y && v < y + h;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const u = x / width;
        const v = y / height;
        let rgb = [9, 20, 28];
        if (rect(u, v, 0.05, 0.77, 0.9, 0.16)) rgb = [23, 48, 58];
        // Header strokes and four linked process blocks remain readable when
        // the HMI occupies only a few dozen pixels. DataTexture row zero is down.
        if (rect(u, v, 0.09, 0.82, 0.23, 0.035)) rgb = [206, 219, 214];
        if (rect(u, v, 0.18, 0.45, 0.63, 0.03)) rgb = [75, 122, 124];
        for (let node = 0; node < 4; node++) {
          const left = 0.1 + node * 0.21;
          if (rect(u, v, left, 0.34, 0.16, 0.25)) rgb = [98, 163, 158];
          if (rect(u, v, left + 0.025, 0.38, 0.11, 0.17)) rgb = [20, 52, 59];
        }
        if (rect(u, v, 0.1, 0.15, 0.35, 0.035)) rgb = [112, 137, 140];
        if (rect(u, v, 0.64, 0.14, 0.2, 0.055)) rgb = [166, 157, 129];
        const offset = (y * width + x) * 4;
        data.set(rgb, offset);
        data[offset + 3] = 255;
      }
    }
    const texture = createColorDataTexture(data, width, height);
    texture.anisotropy = 8;
    return texture;
  });
}

/**
 * The skin's galvanised terms. Tuned on one page load (silos-tune): patina
 * 0.6 -> 0.8 and aureole 0.07 -> 0.1 took the near drum from 9 to 10.5 sRGB
 * levels sun side to shade side; sparse irregular streaks
 * (SILO_STREAK_LIVE_FRACTION) at 0.8 read as faint run-off. Round 5 (s5 probe,
 * one page load per scene): at 0.8 the film left the drum about 0.44 metal at
 * roughness ~0.64, matte plaster to every judge; 0.5 leaves ~0.65 metal at
 * ~0.55 and keeps the Lambert form, with the rib tone carrying the rest.
 */
const SILO_SKIN_GALVANISED = {
  patina: 0.22,
  spangleRoughness: 0.42,
  aureole: 0.24,
  drips: 0.98,
  corrugated: true,
  stains: SILO_STAIN.strength,
  valley: SILO_VALLEY.occlusion,
} as const;

export const MACHINE_MATERIALS = {
  /**
   * Galvanised silo skin. A CONDUCTOR with a dielectric patina: spangle at
   * roughness ~0.35, patina at 0.82 (`GALVANISED_FRAGMENT_BODY`). Neutral
   * silver: the old '#c2c9c7' was blue-green-biased, and as the F0 of a full
   * conductor that bias multiplied straight into the cyan sky it mirrored.
   */
  silo: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-silo-skin',
      color: '#969b9f',
      roughnessMap: SILO_SKIN_ORM,
      aoMap: SILO_SKIN_ORM,
      aoMapIntensity: 0.9,
      normalMap: SILO_SKIN_NORMAL,
      // The fine corrugation is now the only shaded corrugation, faded by its own
      // fwidth, so it can carry crisp ridge contrast near and stay band-free afar.
      normalScale: new THREE.Vector2(2.05, 2.05),
      roughness: 1,
      metalness: 1,
      envMapIntensity: 1.78,
    }),
    {
      grime: 0.3,
      dust: 0.05,
      edge: 0.1,
      grimeHeight: 3.2,
      galvanised: { ...SILO_SKIN_GALVANISED, sheets: true },
    }
  ),

  /**
   * The skirt: the grounded discharge enclosure under the drum, 0-5 m. It was
   * the bare-metal trim, so at noon it read as a flat grey band under a warm
   * patinated drum with a hard step at the seam, and at night it stayed black
   * under its own floods: a full conductor has no diffuse term for them to
   * land on. Same stock, patina and grass-free reflection as the skin (the
   * patina is sampled in world space, so it runs on across the seam); no
   * corrugation and no ring run-off of its own. Splash grime stays low but
   * reads: rain splash off the pad climbs the bottom half-metre or so (0.12
   * over 1.2 m was invisible in every final4 frame; the skin's own grime
   * term starts at 0 m and the skin at 5 m, so it never reaches the drum).
   */
  siloSkirt: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-silo-skirt',
      color: '#9b9fa2',
      roughnessMap: SILO_TRIM_ORM,
      aoMap: SILO_TRIM_ORM,
      aoMapIntensity: 0.85,
      normalMap: SILO_TRIM_NORMAL,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 1,
      metalness: 1,
      envMapIntensity: 1.58,
    }),
    {
      grime: 0.32,
      dust: 0.05,
      edge: 0.1,
      grimeHeight: 0.75,
      galvanised: {
        ...SILO_SKIN_GALVANISED,
        drips: 0,
        corrugated: false,
        stains: 0,
        sheets: true,
      },
    }
  ),

  /** Galvanised roof (bare trim). The stiffener rings have their own `siloRing`. */
  siloRoof: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-silo-trim',
      color: '#9b9fa2',
      roughnessMap: SILO_TRIM_ORM,
      aoMap: SILO_TRIM_ORM,
      aoMapIntensity: 0.8,
      normalMap: SILO_TRIM_NORMAL,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 1,
      metalness: 1,
      envMapIntensity: 1.58,
    }),
    {
      grime: 0.05,
      dust: 0.24,
      edge: 0.16,
      grimeHeight: 2.2,
      // Same neutral silver and grass-free reflection as the skin: the rings
      // mirrored the grass band as teal stripes. Bare metal, no patina or streaks.
      galvanised: { patina: 0, spangleRoughness: 1, aureole: 0.1, drips: 0 },
    }
  ),

  /**
   * Stiffener rings: the trim's maps and wear, the drum's patina film. As bare
   * trim (a full mirror) the top ring, at 25.8-26 m and seen edge-on from the
   * silos camera at y 26, reflected only the environment's horizon band and
   * drew a flat cyan line across all five drums on the horizon row, where the
   * half-patina drum around it did not (final3/final4 silos, med-12). Same
   * stock and exposure as the drum, so the same film; no run-off or
   * corrugation of their own.
   */
  siloRing: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-silo-ring',
      color: '#9b9fa2',
      roughnessMap: SILO_TRIM_ORM,
      aoMap: SILO_TRIM_ORM,
      aoMapIntensity: 0.8,
      normalMap: SILO_TRIM_NORMAL,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 1,
      metalness: 1,
      envMapIntensity: 1.58,
    }),
    {
      grime: 0.05,
      dust: 0.24,
      edge: 0.16,
      grimeHeight: 2.2,
      galvanised: { ...SILO_SKIN_GALVANISED, drips: 0, corrugated: false, stains: 0 },
    }
  ),

  /**
   * The wall stiffeners and roof ribs (`PlantAnatomy`): the ring stock, plus the
   * sub-pixel filter (`SILO_SEAM_FILTER`) that the 10 cm rings do not need.
   */
  siloStiffener: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-silo-stiffener',
      color: '#9b9fa2',
      roughnessMap: SILO_TRIM_ORM,
      aoMap: SILO_TRIM_ORM,
      aoMapIntensity: 0.8,
      normalMap: SILO_TRIM_NORMAL,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 1,
      metalness: 1,
      envMapIntensity: 1.58,
    }),
    {
      grime: 0.05,
      dust: 0.24,
      edge: 0.16,
      grimeHeight: 2.2,
      galvanised: {
        ...SILO_SKIN_GALVANISED,
        drips: 0,
        corrugated: false,
        stains: 0,
        seamFilter: true,
      },
    }
  ),

  /** Painted structural legs. Final 0.35-0.85. */
  siloLeg: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-silo-leg',
      color: '#48565c',
      roughnessMap: SILO_LEG_ORM,
      aoMap: SILO_LEG_ORM,
      aoMapIntensity: 0.7,
      roughness: 1,
      metalness: 0,
    }),
    { grime: 0.42, dust: 0.08, edge: 0.16, grimeHeight: 1.6 }
  ),

  /**
   * Stored grain. Never metal, never WEAR-shaded - it is a product, not a
   * surface, and a grime gradient climbing a heap of wheat is a mistake.
   *
   * It does take the analytic `vegetation` finish, which is the profile for
   * crop: no grime, no dust, the whole budget in macro tonal drift. 26.6 m over
   * five draws, and a heap of grain that is one flat gold is the one thing in
   * the mill that should obviously not be.
   */
  grain: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'machine-grain',
      color: '#bf8b36',
      roughness: 0.92,
      metalness: 0,
    }),
    'vegetation',
    { indoorBounce: 0.85 }
  ),

  /**
   * The silo ring footings (`plantAnatomyGeometry.ts`): a separate concrete pour, its
   * vertex colour darkening it toward the drum where run-off lands. Natural
   * concrete albedo, world-space slab finish, no maps.
   */
  siloPlinth: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'machine-silo-ring-footing',
      color: '#9a968d',
      vertexColors: true,
      roughness: 0.88,
      metalness: 0,
    }),
    'slab'
  ),

  /**
   * Safety-yellow ladder cages and roof handrails on the silo battery
   * (`plantAnatomyGeometry.ts`). In galvanised stock they vanished into the
   * drum; painted, the hoops and rail read against it by colour and by the
   * highlight each round bar catches. Same yellow as the battery's ground-level
   * cage and the mills' safety fittings.
   */
  siloCage: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-silo-cage-yellow',
      // The paint is the vertex colour (`SILO_ACCESS_PAINT`): yellow cage and
      // rail, zinc ladders. A white base so the vertex colour IS the albedo.
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.46,
      metalness: 0,
    }),
    {
      grime: 0.12,
      dust: 0.08,
      edge: 0.18,
      grimeHeight: 2.5,
      // For the bin axis and the pad-lit reflection only: no patina, no glow,
      // no run-off, so the paint is untouched until its bars go sub-pixel.
      galvanised: { patina: 0, spangleRoughness: 1, aureole: 0, drips: 0 },
      // 2 cm bars. Faded over 0.010-0.022 m a pixel at every hour, the cage was
      // grey from 20 m out, the close `silos` camera at noon included. By day
      // it now keeps its yellow to 0.09 m a pixel and is the drum's grey by
      // 0.16 (an oblique bar reads about twice its face-on footprint); the
      // near band is kept for a low sun, where each hoop caught the key and
      // the cage was a beaded orange line across the shaded drums.
      subPixelFade: {
        fromMetres: 0.09,
        toMetres: 0.16,
        lowSunFromMetres: 0.01,
        lowSunToMetres: 0.022,
        colour: '#8a8d8e',
      },
    }
  ),

  /** Petrol enamel housing. Final roughness 0.21-0.28 retains crisp highlights. */
  mill: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-mill-body',
      color: '#2d6872',
      roughnessMap: MILL_SKIN_ORM,
      normalMap: MILL_SKIN_NORMAL,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughness: 0.42,
      metalness: 0,
      envMapIntensity: 1.38,
    }),
    { grime: 0.2, dust: 0.085, edge: 0.07, grimeHeight: 1.5 }
  ),

  /**
   * The mill guard in two tones: the same enamel as `mill`, its colour carried
   * by the guard's vertex colours (`MILL_GUARD_LIVERY`: teal casting, light
   * service door, dark steel under the motor). White base so the vertex colour
   * IS the albedo; `mill` itself stays for the body and feeder.
   */
  millGuard: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-mill-guard-two-tone',
      color: '#ffffff',
      vertexColors: true,
      roughnessMap: MILL_SKIN_ORM,
      normalMap: MILL_SKIN_NORMAL,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughness: 0.42,
      metalness: 0,
      envMapIntensity: 1.38,
    }),
    { grime: 0.2, dust: 0.085, edge: 0.07, grimeHeight: 1.5 }
  ),

  /** A narrow brushed-brass trim, distinct from yellow safety paint. */
  millAccent: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-mill-brass-trim',
      color: '#d9c082',
      roughness: 0.18,
      metalness: 1,
      envMapIntensity: 1.56,
    }),
    { grime: 0, dust: 0.04, edge: 0.02, grimeHeight: 1.2 }
  ),

  /** Painted mill base, hopper and sifter inlet. Final 0.27-0.66. */
  millTrim: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-mill-trim',
      color: '#34474c',
      roughnessMap: MILL_TRIM_ORM,
      aoMap: MILL_TRIM_ORM,
      aoMapIntensity: 0.8,
      normalMap: MILL_TRIM_NORMAL,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.78,
      metalness: 0,
      envMapIntensity: 1.1,
    }),
    { grime: 0.34, dust: 0.18, edge: 0.2, grimeHeight: 1.2 }
  ),

  /** Fresh enamel control strip - the one deliberately glossy paint. Final 0.25-0.6. */
  millPanel: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-mill-panel',
      color: '#31605d',
      roughnessMap: MILL_PANEL_ORM,
      aoMap: MILL_PANEL_ORM,
      aoMapIntensity: 0.6,
      roughness: 0.56,
      metalness: 0,
      envMapIntensity: 1.12,
    }),
    { grime: 0.06, dust: 0.08, edge: 0.22, grimeHeight: 1.2 }
  ),

  /** Shadowed recessed inspection panels. Final 0.33-0.81. */
  recess: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-recess',
      color: '#212f33',
      roughnessMap: RECESS_ORM,
      aoMap: RECESS_ORM,
      aoMapIntensity: 0.9,
      normalMap: RECESS_NORMAL,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.95,
      metalness: 0,
    }),
    { grime: 0.14, dust: 0.06, edge: 0.24, grimeHeight: 1.2 }
  ),

  /**
   * Polished chill rolls. CONDUCTOR, and the one surface authored deliberately
   * below the map's authority so it stays glossy: final 0.16-0.38.
   */
  roller: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-chill-roll',
      color: '#dbe2e2',
      roughnessMap: ROLLER_ORM,
      aoMap: ROLLER_ORM,
      aoMapIntensity: 0.5,
      roughness: 0.32,
      metalness: 1,
      envMapIntensity: 1.52,
    }),
    { grime: 0, dust: 0.08, edge: 0.06, grimeHeight: 1 }
  ),

  /** Light grey enamel casing (`SIFTER_LIVERY`). Final 0.22-0.30. */
  sifter: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-sifter-body',
      color: '#c4c3bb', // SIFTER_LIVERY.after.casing
      roughnessMap: SIFTER_SKIN_ORM,
      normalMap: SIFTER_SKIN_NORMAL,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughness: 0.44,
      metalness: 0,
      envMapIntensity: 1.55,
    }),
    { grime: 0.18, dust: 0.15, edge: 0.08, grimeHeight: 1.4, deck: SIFTER_DECK_Y }
  ),

  /** Timber-framed sifter trays and lid. Final 0.29-0.70. */
  sifterTray: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-sifter-tray',
      color: '#b48f5a', // SIFTER_LIVERY.after.frames
      roughnessMap: SIFTER_TRAY_ORM,
      aoMap: SIFTER_TRAY_ORM,
      aoMapIntensity: 0.8,
      roughness: 0.82,
      metalness: 0,
      envMapIntensity: 1.06,
    }),
    { grime: 0.1, dust: 0.36, edge: 0.12, grimeHeight: 1.2, deck: SIFTER_DECK_Y }
  ),

  /** Painted walkway deck. Final 0.22-0.54. */
  platform: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-platform',
      color: '#3a464d',
      roughnessMap: PLATFORM_ORM,
      aoMap: PLATFORM_ORM,
      aoMapIntensity: 0.85,
      normalMap: PLATFORM_NORMAL,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.48,
      metalness: 0,
      envMapIntensity: 1.62,
    }),
    { grime: 0.4, dust: 0.28, edge: 0.16, grimeHeight: 0.6, deck: SIFTER_DECK_Y }
  ),

  /** Satin-painted packer housing. Final roughness 0.24-0.32 for rich enamel sheen. */
  packer: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-packer-body',
      color: '#346d6c',
      roughnessMap: PACKER_SKIN_ORM,
      normalMap: PACKER_SKIN_NORMAL,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.48,
      metalness: 0,
      envMapIntensity: 1.46,
    }),
    { grime: 0.24, dust: 0.22, edge: 0.18, grimeHeight: 1.5 }
  ),

  /** Painted packer base, hopper and fill head. Final 0.22-0.53. */
  packerTrim: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-packer-trim',
      color: '#293d40',
      roughnessMap: PACKER_TRIM_ORM,
      aoMap: PACKER_TRIM_ORM,
      aoMapIntensity: 0.82,
      normalMap: PACKER_TRIM_NORMAL,
      normalScale: new THREE.Vector2(0.58, 0.58),
      roughness: 0.62,
      metalness: 0,
      envMapIntensity: 1.28,
    }),
    { grime: 0.34, dust: 0.18, edge: 0.2, grimeHeight: 1.2 }
  ),

  /**
   * Paper sack. Dielectric, unmapped cloth with a separately fitted raster print.
   *
   * No map, but a `fabric` finish: that profile exists for exactly this, and a
   * human-scale sack retains its restrained weave at the packing camera.
   * The output sack moves on the filling cycle. Rest-space sampling keeps the
   * weave welded to the cloth rather than sliding through a world-space field.
   * Working if bag travel changes the transform, never the cloth's field point.
   */
  bag: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'machine-bag',
      color: '#ded0aa',
      roughness: 0.92,
      metalness: 0,
    }),
    'fabric',
    { objectSpace: 1, indoorBounce: 0.85 }
  ),

  /** Painted drive motors. Final 0.27-0.66. */
  motor: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-motor',
      color: '#385c68',
      roughnessMap: MOTOR_ORM,
      aoMap: MOTOR_ORM,
      aoMapIntensity: 0.75,
      roughness: 0.78,
      metalness: 0,
    }),
    { grime: 0.12, dust: 0.22, edge: 0.24, grimeHeight: 1.2 }
  ),

  /**
   * Zinc-plated fittings: ladder rails and rungs, vents, guides, fan grilles,
   * suspensions. CONDUCTOR, lifted from #9aa7aa so its F0 (0.39-0.46 linear)
   * sits in a plausible band for weathered galvanising. NO detail maps: every
   * member here is under 0.25 m across, and a tiled grid on a 0.075 m rail is
   * sub-pixel noise that mips to a flat constant.
   *
   * THE "NO MAPS" ARGUMENT IS ABOUT TEXTURES AND DOES NOT REACH THIS ONE.
   * At 195.2 m over 88 instances this is the single largest untreated surface
   * left in the scene - `test-results/pass7/unfinished-models.mjs` measures it,
   * and four work orders read past it because the standing closure ("sub-0.25 m
   * members, a grid on a 0.075 m rail mips to a flat constant") is entirely
   * correct AND entirely about a UV-tiled map. `utils/worldSurface` has no UVs,
   * no texture unit and no tiling: it samples an analytic field in METRES, so a
   * 0.075 m rail and a 120 m batten cut from the same box both get
   * metre-correct detail. That is the same ground on which the module's own
   * header reopened `world-factory-infrastructure` and `authored-village`.
   *
   * `metal`, and the term that pays for it is `edge` rather than `meso`. A thin
   * member is near-grazing over most of its visible area, so the fresnel wear
   * toward bare steel is what gives a ladder rail a silhouette at 20 m; the
   * 0.4 m meso period is longer than any single fitting, which means it varies
   * fitting-to-fitting rather than within one - exactly the read this row
   * needed and could not get from a tiled map.
   */
  hardware: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'machine-hardware',
      color: '#a8b2b4',
      roughness: 0.42,
      metalness: 1,
      envMapIntensity: 1.08,
    }),
    'metal',
    // The mill deck, not world zero - the same datum every other surface in
    // this module measures from, and the reason `uMachineDeck` exists.
    { datum: 0, indoorBounce: 0.85 }
  ),

  /**
   * HMI screen. Its sparse backlit schematic shares the scene's tone curve.
   * Colour and emissive maps use the same sRGB source. `emissiveIntensity` is
   * raised above 1 only when the composer is mounted; see
   * `setMachineScreenGlow`.
   */
  screen: new THREE.MeshStandardMaterial({
    name: 'machine-screen',
    color: '#ffffff',
    map: getMachineScreenTexture(),
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: getMachineScreenTexture(),
    emissiveIntensity: 1,
    roughness: 0.14,
    metalness: 0,
  }),

  /** Painted hazard plate: hatch cover and the accent strips. Final 0.27-0.65. */
  maintenancePlate: withWear(
    new THREE.MeshStandardMaterial({
      name: 'machine-hazard-plate',
      color: '#c6a748',
      roughnessMap: PLATE_ORM,
      aoMap: PLATE_ORM,
      aoMapIntensity: 0.7,
      roughness: 0.76,
      metalness: 0,
      envMapIntensity: 1.08,
    }),
    { grime: 0.2, dust: 0.18, edge: 0.26, grimeHeight: 1.2 }
  ),

  /** Vertex-colored grounded safety bollard with bolted dark baseplate & hazard collars. */
  packerGuardPost: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'packer-guard-post-enamel',
      vertexColors: true,
      roughness: 0.38,
      metalness: 0,
      envMapIntensity: 1.1,
    }),
    'painted',
    { indoorBounce: 0.85 }
  ),

  /**
   * The lens carries neutral vertex gains, multiplied by the status held in
   * instanceColor. The base and housing stay on the lit hardware material.
   */
  beacon: new THREE.MeshBasicMaterial({ name: 'machine-beacon', vertexColors: true }),
} as const;

/** The skirt follows the drum's zinc (`SILO_ZINC.colour`), so their seam stays unseen. */
export const SILO_SKIRT_ZINC = { before: '#9b9fa2', after: '#abafb2' } as const;

const _zincBefore = new THREE.Color();
const _zincAfter = new THREE.Color();

// Authored off: with it the silos read clean, the weathering streaks went, and
// `silos` and `yard` lost their blind read at noon and at 17.25 (D-142).
visualTerm('mchSiloZinc').value = 0;

onVisualTerm('mchSiloZinc', (strength) => {
  const t = THREE.MathUtils.clamp(strength, 0, 1);
  const lerp = (pair: { before: number; after: number }) =>
    THREE.MathUtils.lerp(pair.before, pair.after, t);
  const factors = siloZincFactors(t);
  SILO_ZINC_FACTORS.value.set(factors.tone, factors.lap, factors.weep, factors.lapFade);
  SILO_ZINC_RUST.value.set(...factors.rust);
  const { silo, siloSkirt, siloStiffener } = MACHINE_MATERIALS;
  silo.color
    .copy(_zincBefore.set(SILO_ZINC.colour.before))
    .lerp(_zincAfter.set(SILO_ZINC.colour.after), t);
  SILO_DRUM_ZINC.value.copy(silo.color);
  siloSkirt.color
    .copy(_zincBefore.set(SILO_SKIRT_ZINC.before))
    .lerp(_zincAfter.set(SILO_SKIRT_ZINC.after), t);
  silo.normalScale.setScalar(lerp(SILO_ZINC.normalScale));
  (silo.userData.machineRib as { value: THREE.Vector4 }).value.z = lerp(SILO_ZINC.stain);
  (silo.userData.machineGalvanised as { value: THREE.Vector4 }).value.w = lerp(SILO_ZINC.drips);
  (siloStiffener.userData.machineGalvanised as { value: THREE.Vector4 }).value.y = lerp(
    SILO_ZINC.stiffenerRoughness
  );
  for (const trim of [siloStiffener, MACHINE_MATERIALS.siloRing]) {
    trim.color
      .copy(_zincBefore.set(SILO_ZINC.trimColour.before))
      .lerp(_zincAfter.set(SILO_ZINC.trimColour.after), t);
  }
});

/**
 * Plansifter livery (visual term `mchSifterLivery`). Before: casing #d2ba80
 * and sieve frames #c3b182, two near-identical golds that drew the stack as
 * one crate under the hue-keeping tone curve. After: a light grey enamel
 * casing and honey-timber sieve frames and lid, so the seven frame courses
 * read as a stack clamped inside a cabinet.
 */
export const SIFTER_LIVERY = {
  before: { casing: '#d2ba80', frames: '#c3b182' },
  after: { casing: '#c4c3bb', frames: '#b48f5a' },
} as const;

const _liveryBefore = new THREE.Color();
const _liveryAfter = new THREE.Color();
onVisualTerm('mchSifterLivery', (strength) => {
  const t = THREE.MathUtils.clamp(strength, 0, 1);
  const { before, after } = SIFTER_LIVERY;
  MACHINE_MATERIALS.sifter.color
    .copy(_liveryBefore.set(before.casing))
    .lerp(_liveryAfter.set(after.casing), t);
  MACHINE_MATERIALS.sifterTray.color
    .copy(_liveryBefore.set(before.frames))
    .lerp(_liveryAfter.set(after.frames), t);
});

/**
 * Smooth painted steel (B10): `machinePaint.ts` says what was a tile grid and
 * which paint replaces it. Both arms are texture swaps on a bound slot, so no
 * program is compiled when the switch moves.
 */
onVisualTerm(
  'artB10',
  smoothPaint(MACHINE_MATERIALS, {
    peel: MILL_SKIN_NORMAL,
    satin: MILL_SKIN_ORM,
  })
);

/**
 * Emissive above 1.0 linear only behaves inside the composer. On the 'low' tier
 * there is no composer, so a high emissive clamps to a flat white blob with no
 * bloom to justify it. Called from the renderer with
 * `isPostProcessingActive(graphics)`.
 */
export function setMachineScreenGlow(composerActive: boolean): void {
  MACHINE_MATERIALS.screen.emissiveIntensity = composerActive ? 1.35 : 1;
}

/** Borrow the approved raster, own only this opaque, ordinary lit ink material.
 * Working if the print follows the bag in one shared instance draw, stays dark
 * at night without a light and never disposes the shared texture on unmount.
 */
export function createPackerPrintMaterial(map: THREE.Texture): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    name: 'packer-millos-raster-ink',
    color: '#ffffff',
    map,
    roughness: 0.95,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.standard.factor,
    polygonOffsetUnits: POLYGON_OFFSET.standard.units,
  });
}

/**
 * Deterministic 0-1 hash of a machine id. Never `Math.random()`: the fleet must
 * look the same on every reload, and a random seed would also make the layout
 * effect non-idempotent across React strict-mode double invocation.
 */
export function machineHash01(id: string, salt: number): number {
  let h = 0x811c9dc5 ^ salt;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return ((h >>> 0) % 100000) / 100000;
}

/**
 * Per-instance albedo multiplier for one machine.
 *
 * Writes into `instanceColor`, which three multiplies onto the material colour
 * (`color_vertex.glsl.js` seeds `vColor = vec3(1.0)` under
 * `USE_INSTANCING_COLOR` and multiplies, so `material.vertexColors` must stay
 * FALSE - setting it would make three expect a `color` attribute as well).
 *
 * Values are written in the working (linear) colour space on purpose: they are
 * MULTIPLIERS around 1, not colours, so they must not go through the sRGB
 * transfer function.
 *
 * Amplitude is deliberately small. Beyond about +/-6% lightness the fleet stops
 * reading as one product line and starts reading as a bug.
 */
export function machineInstanceTint(target: THREE.Color, id: string, amount: number): THREE.Color {
  if (amount <= 0) {
    target.setRGB(1, 1, 1, THREE.LinearSRGBColorSpace);
    return target;
  }
  const lightness = 1 + (machineHash01(id, 17) - 0.5) * 0.08 * amount;
  const warm = 1 + (machineHash01(id, 53) - 0.5) * 0.03 * amount;
  const cool = 1 + (machineHash01(id, 91) - 0.5) * 0.03 * amount;
  target.setRGB(lightness * warm, lightness, lightness * cool, THREE.LinearSRGBColorSpace);
  return target;
}
