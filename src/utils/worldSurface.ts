/**
 * World surface treatment: the analytic finish for authored primitive surfaces.
 *
 * ===========================================================================
 * WHY THIS EXISTS, AND WHY IT IS NOT A TEXTURE
 * ===========================================================================
 *
 * The measured work list this repo steers by (`audit-scene-models.mjs`, FLAT
 * MATERIALS BY WORLD SIZE) has had the same three rows at the top for three
 * passes:
 *
 *     MeshStandardMaterial #ffffff   3953 m   217 meshes   499 inst
 *     factory-trim                   3488 m     2 meshes    87 inst
 *     factory-accent                  762 m     1 mesh       8 inst
 *
 * Every previous pass reached for a texture and stopped, for three reasons that
 * are all correct and all recorded in the source:
 *
 * 1. NO SINGLE TILING CAN BE CORRECT. `InstancedBoxes` draws every instance
 *    from one shared `UNIT_BOX`, so a UV repeat stretches with each instance's
 *    scale. `factory-trim` alone spans 118 x 0.3 x 0.3 trusses, 120 x 0.18 x
 *    0.22 eave trim and 5 x 1 x 3 roof units - over 300:1 of aspect variation
 *    against one UV layout. `vehicleSurface.ts` documents the same constraint
 *    for the trucks, and `ChamferStrip` for geometry.
 *
 * 2. THE BIG ROW IS NOT A MATERIAL. `MeshStandardMaterial #ffffff` is the
 *    output of `StaticMeshBatch.createMergedGeometry`; the real colours ride a
 *    `color` attribute. There is no source material to texture - there are 579
 *    material elements in `FactoryExterior.tsx` and 492 in `TruckBay.tsx` that
 *    feed it.
 *
 * 3. A SHADER ON A SOURCE MATERIAL DESTROYS BATCHING.
 *    `StaticMeshBatch.isSupportedMaterial` rejects any material carrying an own
 *    `onBeforeCompile` or `customProgramCacheKey`. `FactoryExterior.tsx` says
 *    so at its GRAVITY WEATHERING block and chose decal quads instead; so does
 *    `FarmArea.tsx` ("Do NOT do this to a building material"). Both are right.
 *
 * This module is the move all three of those constraints point at and none of
 * them took: attach the finish to the material the BATCHER PRODUCES, in world
 * and object space rather than UV space, with no texture taps at all.
 *
 *   - Zero draw-call cost. The injection lands after the merge, so nothing is
 *     evicted from a batch. The bounded worst case the predecessor measured for
 *     the texture route - +139 calls out of 1,227, 11% - is not spent.
 *   - Zero VRAM. Analytic noise, no texture unit, no upload, no mip chain.
 *   - Scale invariant. A 120 m batten and a 0.3 m bolt cut from the same unit
 *     box both get metre-correct detail, because the field is sampled in metres
 *     and not in UV.
 *
 * WHAT THIS OVERTURNS, DELIBERATELY. Pass 3 closed `world-factory-infrastructure`
 * and `authored-village` as JUDGED rather than as work lists, and the judgement
 * was sound on the evidence available: no UV tiling can serve that instanced
 * set, so "add the missing map" was the wrong instruction. A world-space field
 * is precisely the thing that defeats that objection, so those closures are
 * reopened here on new grounds rather than re-litigated on the old ones. The
 * reasons those materials have no `map:` still stand and no `map:` is added.
 *
 * ===========================================================================
 * COORDINATE SPACES, AND WHY EACH TERM USES THE ONE IT DOES
 * ===========================================================================
 *
 * | term  | space                  | why                                      |
 * |-------|------------------------|------------------------------------------|
 * | macro | field (world or object)| metre-scale tonal drift                   |
 * | meso  | field (world or object)| material-scale break-up and relief        |
 * | grime | WORLD Y minus a datum  | height above the floor it stands on       |
 * | dust  | WORLD normal Y         | which way is up, at any height            |
 * | edge  | VIEW normal + position | silhouette curvature proxy                |
 *
 * The FIELD space is selected per profile, and this is the part that is easy to
 * get wrong. A world-space field on a static building is what makes two copies
 * of the same prefab stop reading as two copies. The same field on a WALKING
 * WORKER makes the detail swim: the field is nailed to the world and the body
 * moves through it. Anything that translates, rotates or deforms therefore
 * samples in OBJECT space, which is welded to the body - the same choice
 * `vehicleSurface.ts` made for the trailers' ribs, for the same reason.
 *
 * Object space is taken from `position`, not from `transformed`. For a
 * `SkinnedMesh` `transformed` is the DEFORMED position, so a field sampled
 * there would slide over the mesh as the clip plays; `position` is the rest
 * pose and stays put. That also sidesteps the reason `world-personnel` has had
 * no albedo for four passes - `SharedWorkerMaterials` records that the GLB
 * unwrap spans roughly U/V [-1.0, 1.5] with no atlas intent, so no map can be
 * bound to it. A rest-space field needs no unwrap at all.
 *
 * INSTANCING. `transformed` does NOT carry `instanceMatrix` - three applies it
 * inside `<project_vertex>`, at the point this injects - so the object matrix is
 * composed explicitly and the same material gives the same answer on a `Mesh`
 * and on an `InstancedMesh`.
 *
 * WORLD NORMAL. `mat3( modelMatrix ) * objectNormal` is wrong here because it
 * drops `instanceMatrix`, and these instanced sets are non-uniformly scaled per
 * instance, which would point the up-facing dust mask sideways.
 * `transformedNormal` has already been through three's per-instance
 * inverse-transpose and the normal matrix, leaving it in VIEW space; multiplying
 * on the right by `mat3( viewMatrix )` is the transpose, which returns it to
 * world space. `machineSurfaces.ts` documents the same manoeuvre.
 *
 * WORLD POSITION IS RECOMPUTED, never taken from `<worldpos_vertex>`: that chunk
 * is guarded by `USE_ENVMAP || DISTANCE || USE_SHADOWMAP || USE_TRANSMISSION ||
 * NUM_SPOT_LIGHT_COORDS > 0`, so on the `low` tier - no shadow maps - reading
 * `worldPosition` is a COMPILE ERROR and the surfaces go black. That failure is
 * already written up in `machineSurfaces.ts`; it is repeated here because this
 * module reaches far more materials than that one does.
 *
 * ===========================================================================
 * THE GROUND DATUM IS A PARAMETER, BECAUSE A SATURATED SMOOTHSTEP IS INERT
 * ===========================================================================
 *
 * `machineSurfaces` measures grime from `uMachineDeck` rather than zero because
 * the plansifters stand on the elevated floor at y = 9, where a zero-datum
 * `smoothstep` saturates and the whole grime term silently evaluates to
 * nothing. The surfaces this module reaches span the yard at y = 0, walkway
 * decks, the factory roof around y = 15 and the village. Every profile
 * therefore carries its own datum, and the two terms that must still work at
 * height - dust and edge wear - are deliberately datum-free.
 *
 * ===========================================================================
 * HOW A CHANGE HERE IS VERIFIED
 * ===========================================================================
 *
 * `audit-scene-models.mjs` CANNOT verify this module. It classifies a mesh as
 * finished when `material.shaderInjected` is true, so attaching any injection
 * removes these rows from the work list whether or not a pixel changed. An
 * inert treatment and a working one score identically there.
 *
 * `scripts/measure-surface-contrast.mjs` is the paired control. Every material
 * here shares ONE `uSurfStrength` uniform object, so the treatment switches off
 * between two frames of the same render - one page load, one variable - and the
 * script reports the changed-pixel fraction and the local-contrast ratio inside
 * the changed region. An exactly-zero changed fraction means the term is not
 * there. Read a green audit as evidence of nothing.
 *
 * CACHE KEY. One fixed literal for every profile, versioned by hand. The
 * profiles differ only in UNIFORM VALUES, so they must share one program: three
 * folds the parameter defines into the key alongside this string, so
 * USE_INSTANCING / USE_COLOR / shadow permutations still split properly.
 * NEVER put `Date.now()` or `Math.random()` in it - that recompiles the program
 * every frame, which is a documented 60-recompiles-per-second bug in this repo.
 */

import * as THREE from 'three';
import {
  bindSeason,
  SEASON_KEY,
  SEASON_PARS,
  SEASON_ROOF_PARS,
  SEASON_ROOFS,
  SEASONS,
} from '../shaders/seasonShade';
import { injectCloudShadow } from '../shaders/skyClouds';
import { OLD_PUDDLE_GLSL, SURFACE_WETNESS, WET_GROUND_GLSL } from '../shaders/surfaceWetness';
import {
  WET_CLOSED_SKY_GLSL,
  WET_FIELD_GLSL,
  WET_FLAGS,
  WET_MIRROR_GLSL,
} from '../shaders/wetGround';
import { applyRainCoat, RAIN_COAT_GLSL, RAINED_KEY, RAINED_WORK } from '../shaders/rainCoat';
import { artOn } from '../runtime/artSwitches';
import { visualTerm } from '../runtime/visualTerms';
import { SHELTER_GLSL } from '../simulation/rainShelters';
import {
  CONCRETE_SLAB_GLSL,
  HARDSTANDING_STRENGTH,
  SLAB_JOINT_PITCH,
  SLAB_JOINT_WIDTH,
} from './concreteSlab';
import { GROUND_GRAIN_GLSL, GROUND_GRAIN_STRENGTH, groundGrainKind } from './groundGrain';
import { AGEING_BODY_GLSL, AGEING_PARS_GLSL } from './surfaceAgeing';
import { CLOTH_WEAVE_GLSL, LATTICE_HASH_GLSL } from './surfaceClose';

/** Bump BY HAND whenever the injected GLSL below changes. Never derive this. */
const WORLD_SURFACE_PROGRAM_VERSION = 'v28';

/** Where a rib's crown sits within its pitch, 0-1 (the trapezoid in FRAGMENT_BODY). */
export const RIB_CROWN_PHASE = 0.4;

/**
 * The filtered rib's trapezoid, in fractions of a pitch: 0 to 0.1 trough, a
 * linear web up to the crown at 0.24, crown to 0.56, web down to 0.7, trough
 * to the end. Centred on RIB_CROWN_PHASE like the default path's smoothstep
 * edges, which it approximates with straight webs so it can be integrated.
 */
const RIB_EDGES = { riseStart: 0.1, riseEnd: 0.24, fallStart: 0.56, fallEnd: 0.7 } as const;
/** The trapezoid's mean over one pitch: crown 0.32 plus two half-webs of 0.07. */
export const RIB_PROFILE_MEAN = 0.46;

/** Integral of the trapezoid from 0 to `u` pitches. Mirrors `surfRibIntegral`. */
function ribIntegral(u: number): number {
  const t = u - Math.floor(u);
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const web = RIB_EDGES.riseEnd - RIB_EDGES.riseStart;
  const r = clamp(t, RIB_EDGES.riseStart, RIB_EDGES.riseEnd) - RIB_EDGES.riseStart;
  const f = clamp(t, RIB_EDGES.fallStart, RIB_EDGES.fallEnd) - RIB_EDGES.fallStart;
  return (
    Math.floor(u) * RIB_PROFILE_MEAN +
    (r * r) / (2 * web) +
    clamp(t, RIB_EDGES.riseEnd, RIB_EDGES.fallStart) -
    RIB_EDGES.riseEnd +
    f -
    (f * f) / (2 * web)
  );
}

/** The rib profile box-filtered over a footprint of `w` pitches at `u`. */
export function ribFilteredValue(u: number, w: number): number {
  const width = Math.max(w, 1e-4);
  return (ribIntegral(u + width / 2) - ribIntegral(u - width / 2)) / width;
}

/** Crown-to-trough swing (0-1) left after filtering over `w` pitches. */
export function ribFilteredSwing(w: number): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < 200; i++) {
    const value = ribFilteredValue(i / 200, w);
    lo = Math.min(lo, value);
    hi = Math.max(hi, value);
  }
  return hi - lo;
}

/**
 * Footprint, in pitches a pixel, over which the filtered rib's swing fades out.
 *
 * A box filter is not a low-pass. Over a footprint of `w` pitches the
 * trapezoid keeps 85% of its swing at w 0.5 (two pixels a pitch: Nyquist) and
 * 20-28% at w 1.25-1.5, and all of that aliases: final4's roof liner read as a
 * dot grid from interior, milling and every hall camera.
 *
 * Nor is a resolved pitch calm. Faded at 0.2-0.42 (r5shell5 probe, interior
 * med-12), the liner's 0.25 m ribs still drew at 4 px a pitch across the top
 * right of the frame, chopped every 11 px by the purlins into the same
 * checkerboard.
 *
 * Nor at 6-7 px a pitch. Faded at 0.1-0.25 (final5 med-12 interior, upper
 * right; milling; low-12 as a brick moire), the interior camera looks along
 * +X while the ribs vary along Z, so up there a pitch lies ACROSS the view,
 * unforeshortened: 0.106 pitches a pixel on Medium at the very top row, where
 * the fade still kept 99% of the swing, against purlins every 10-12 px. A rib
 * that resolves still draws a grid against the purlins. So the swing is full
 * only below 0.04 (25 px a pitch, looking up at the deck from under it) and
 * gone by 0.09 (11 px a pitch). `fwidth` sums |dFdx| and |dFdy|, so the
 * measured footprint errs long, toward the calm side.
 */
export const RIB_NYQUIST_FADE = { from: 0.04, to: 0.09 } as const;

/**
 * The thin-seam profile's fade (a membrane lap, `ribSeamWidth`): round 5's
 * 0.1-0.25. A seam is a single line a pitch, not a grid, and the overview
 * resolves the roof's 1.8 m laps at ~0.14 pitches a pixel; the deck fade
 * above would erase them.
 */
export const SEAM_NYQUIST_FADE = { from: 0.1, to: 0.25 } as const;

/** Paired rendered control for that fade (0 = the box filter alone), shared by reference. */
export const RIB_NYQUIST_STRENGTH: { value: number } = { value: 1 };

/**
 * Fraction of the filtered swing kept at footprint `w` pitches, fade at
 * strength `fade`; `seam` takes the thin-seam profile's range.
 */
export function ribNyquistKeep(w: number, fade = 1, seam = false): number {
  const { from, to } = seam ? SEAM_NYQUIST_FADE : RIB_NYQUIST_FADE;
  const t = Math.min(1, Math.max(0, (w - from) / (to - from)));
  return 1 - fade * t * t * (3 - 2 * t);
}

/** Integral from 0 to `u` pitches of a seam: 0 over its first `width` pitches, 1 after. */
function seamIntegral(u: number, width: number): number {
  const t = u - Math.floor(u);
  return Math.floor(u) * (1 - width) + Math.max(0, t - width);
}

/** A seam of `width` pitches box-filtered over a footprint of `w` pitches at `u`. */
export function ribSeamFilteredValue(u: number, w: number, width: number): number {
  const span = Math.max(w, 1e-4);
  return (seamIntegral(u + span / 2, width) - seamIntegral(u - span / 2, width)) / span;
}

function seamFilteredSwing(w: number, width: number): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < 400; i++) {
    const value = ribSeamFilteredValue(i / 400, w, width);
    lo = Math.min(lo, value);
    hi = Math.max(hi, value);
  }
  return hi - lo;
}

/**
 * The swing that reaches the frame: the box-filtered profile (a trapezoid, or
 * a seam of `seamWidth` pitches) times the Nyquist fade at strength `fade`.
 * Mirrors the filtered branch of FRAGMENT_BODY.
 */
export function ribRenderedSwing(w: number, seamWidth = 0, fade = 1): number {
  const swing = seamWidth > 0 ? seamFilteredSwing(w, seamWidth) : ribFilteredSwing(w);
  return swing * ribNyquistKeep(w, fade, seamWidth > 0);
}

const RIB_INTEGRAL_GLSL = /* glsl */ `
float surfRibIntegral( float u ) {
  float t = fract( u );
  float r = clamp( t, ${RIB_EDGES.riseStart.toFixed(2)}, ${RIB_EDGES.riseEnd.toFixed(2)} ) - ${RIB_EDGES.riseStart.toFixed(2)};
  float f = clamp( t, ${RIB_EDGES.fallStart.toFixed(2)}, ${RIB_EDGES.fallEnd.toFixed(2)} ) - ${RIB_EDGES.fallStart.toFixed(2)};
  return floor( u ) * ${RIB_PROFILE_MEAN.toFixed(2)} + r * r / ${(2 * (RIB_EDGES.riseEnd - RIB_EDGES.riseStart)).toFixed(2)}
    + clamp( t, ${RIB_EDGES.riseEnd.toFixed(2)}, ${RIB_EDGES.fallStart.toFixed(2)} ) - ${RIB_EDGES.riseEnd.toFixed(2)}
    + f - f * f / ${(2 * (RIB_EDGES.fallEnd - RIB_EDGES.fallStart)).toFixed(2)};
}
// A seam of width w pitches: 0 over the seam, 1 elsewhere. Mirrors seamIntegral.
float surfSeamIntegral( float u, float w ) {
  return floor( u ) * ( 1.0 - w ) + max( fract( u ) - w, 0.0 );
}
`;

/** The program cache key every profile shares. Exported for the invariant test. */
export const WORLD_SURFACE_CACHE_KEY = `millos_world_surface_${WORLD_SURFACE_PROGRAM_VERSION}${SEASON_KEY}`;

/**
 * The A/B kill switch, shared BY REFERENCE with every material this module
 * touches.
 *
 * three re-uploads a material's whole uniform list whenever a different
 * material was bound last (`WebGLRenderer.js`: `refreshMaterial = true` on
 * `material.id !== _currentMaterialId`), and resets `_currentMaterialId` to -1
 * at the end of every `render()`. So writing `.value` here reaches every
 * treated surface on the next frame with no recompile and no per-material
 * bookkeeping. Verified against the installed three source, not assumed.
 *
 * `SurfaceTreatmentIsolation` owns the writes in the app. The object is also
 * the visual term `matSurface`, so a capture can take the whole treatment off
 * and on within one page load (`__MILLOS_RUNTIME__.setVisualTerm`).
 */
export const WORLD_SURFACE_STRENGTH: { value: number } = visualTerm('matSurface');
/** Additional close relief, independent of the global surface isolation control. */
export const SURFACE_DEPTH = { value: 0 };

/**
 * Surface families. A profile is a bundle of uniform VALUES, not a program.
 *
 * Frequencies are authored as a PERIOD IN METRES and inverted at construction,
 * because the number that matters when reading this table is "how big is one
 * feature", and CLAUDE.md's procedural-texture rule 5 is about exactly that:
 * a feature period that lands under ~4-6 px at the viewing distance aliases and
 * then averages to a flat constant one mip level down - a mathematical no-op
 * dressed as detail. The meso term is additionally faded out past
 * `mesoFadeMetres` so it cannot shimmer at the site-scale cameras.
 */
export interface WorldSurfaceProfile {
  /** Metres. Period of the tonal drift that breaks up large flat areas. */
  readonly macroPeriod: number;
  /** 0-1. Amplitude of that drift as a fraction of albedo. */
  readonly macro: number;
  /** Metres. Period of the material-scale break-up. */
  readonly mesoPeriod: number;
  /** 0-1. Amplitude of the break-up in albedo and roughness. */
  readonly meso: number;
  /**
   * METRES of bump amplitude derived from the meso height field. 0 disables it.
   *
   * THE UNIT IS THE WHOLE POINT, and getting it wrong is what the first capture
   * of this treatment shipped. `surfPerturbNormal` is three's `perturbNormalArb`,
   * which takes `dHdxy` in the SAME LENGTH UNITS as its `surf_pos` argument -
   * and `surf_pos` here is `-vViewPosition`, i.e. view-space METRES. So the
   * shader consumes this number as a height in metres, while it was authored as
   * a 0-1 "strength": `painted` asked for 0.35 m of relief over a 0.55 m period,
   * which is a slope of 1.27, a 52 degree surface tilt. On the frame that showed
   * up as a lamp post rendered in hard light and dark blocks - one per noise
   * cell up its length - because each cell was lighting as a differently angled
   * facet.
   *
   * Author it against the period: real micro-relief on paint, render and
   * asphalt is a few per cent of its feature spacing. `worldSurface.test.ts`
   * pins every profile below a 0.12 slope so this cannot drift back.
   */
  readonly reliefMetres: number;
  /** Metres. View distance at which the meso term has faded out completely. */
  readonly mesoFadeMetres: number;
  /** 0-1. Strength of the dirt gradient climbing from `datum`. */
  readonly grime: number;
  /** Metres. Height above `datum` the dirt gradient climbs. */
  readonly grimeHeight: number;
  /** World Y of the floor these surfaces stand on. */
  readonly datum: number;
  /** 0-1. Settled dust on up-facing faces. Datum-free, so it works at height. */
  readonly dust: number;
  /** 0-1. Fresnel curvature proxy: paint worn through on silhouette edges. */
  readonly edge: number;
  /** 0 samples the detail field in world space, 1 in object rest space. */
  readonly objectSpace: 0 | 1;
  /** Wet-dirt colour at the base of the surface. */
  readonly grimeColor: string;
  /** Settled dust / flour colour on up-facing faces. */
  readonly dustColor: string;
  /** Substrate showing through on worn edges. */
  readonly bareColor: string;
  /**
   * Metres between saw-cut slab joints in world X and Z (`concreteSlab.ts`).
   * Omitted or 0 leaves the slab term off; only poured hardstanding sets it.
   */
  readonly slabPitch?: number;
  /** 0-1. How dark a fully covered joint is. */
  readonly slabJoint?: number;
  /** 0-1. Slab-to-slab tone spread, as a fraction of albedo. */
  readonly slabTone?: number;
  /**
   * Metres between the ridges of a periodic ridge-and-trough relief, measured
   * along `ribAxis`: the ribs of a profiled steel deck, the furrows of a
   * ploughed field. Omitted or 0 leaves the term off. The crowns sit at 0.4 of
   * each pitch (`RIB_CROWN_PHASE`). Relief and trough shading are in WORLD
   * space, because a deck panel is an instance of one unit box whose UV repeat
   * stretches with every panel's length, and a field has no UVs at all.
   */
  readonly ribPeriod?: number;
  /** Metres from rib crown to trough. */
  readonly ribDepth?: number;
  /** Damp earth and clod colour in the troughs of planted rows. */
  readonly tilled?: boolean;
  /** The world axis the rib profile varies along: 0 = X, 1 = Z. */
  readonly ribAxis?: 0 | 1;
  /**
   * 0-1. Opt in to the BOX-FILTERED rib, with this crown-to-trough albedo
   * swing about the profile's mean. Omitted, the rib keeps the default path:
   * a fixed 0.14 trough darkening faded out by footprint, which is gone once a
   * pixel covers 35% of the pitch. The filtered rib integrates the trapezoid
   * over the footprint instead, so it holds to ~3 px a pitch and converges to
   * the mean (no tone shift, no aliasing) below that. See `ribFilteredValue`.
   */
  readonly ribFilteredTone?: number;
  /**
   * 0-1, with `ribFilteredTone`: replace the trapezoid with a thin dark seam
   * this many PITCHES wide (a membrane lap), box-filtered and Nyquist-faded the
   * same way. Its swing is the seam's darkening against the field between.
   */
  readonly ribSeamWidth?: number;
  /**
   * 0-1. How far the INDIRECT diffuse is pulled to its own luminance. For an
   * indoor surface facing the hall floor: the sky rig's lower band is the
   * grass and masonry outside, so a downward face indoors was being lit green
   * and khaki by ground it cannot see. Luminance is kept exactly.
   */
  readonly indoorBounce?: number;
  /**
   * AGEING (`surfaceAgeing.ts`, ported from glsl-studies' wear collection).
   * Each is 0-1 and omitted means off; each runs in its own uniform branch.
   *
   * `streak`: rain run-off down open vertical faces, in columns `streakPitch`
   * metres wide and bands four columns tall.
   */
  readonly streak?: number;
  /** Metres. Column pitch of the run-off. */
  readonly streakPitch?: number;
  /** 0-1. Rising damp: a wet band, tide line and salt bloom up a wall. */
  readonly damp?: number;
  /** Metres above `datum` the damp tide reaches on average. */
  readonly dampHeight?: number;
  /** 0-1. Lichen colonies on open tops: copings, sills, roofs. */
  readonly lichen?: number;
  /** Metres. Period of the colony field. */
  readonly lichenPeriod?: number;
  /** 0-1. Paint failing over rusting steel on open faces. Raises coverage. */
  readonly corrosion?: number;
  /** Metres. Period of the corrosion field. */
  readonly corrosionPeriod?: number;
  /** 0-1. Sun-lit diffuse leaf translucency & crown-vs-inner canopy contrast (vegetation only). */
  readonly foliageTranslucency?: number;
  /**
   * FINISH (`matFinish`). The rt6 judge's lowest axis: painted steel, plastic
   * and concrete "share one soft sheen". A coat is not one roughness: the sun
   * chalks its exposed faces (up, then site-south) paler and rougher, and a
   * sheltered face keeps its gloss, so the same paint reads glossy on a north
   * wall and chalky on a roof. Exposure is read from `RAIN_SHELTERS` 0.35 m out
   * along the face, like the ageing terms, so the hall's inner faces never
   * bleach. Each is 0-1 and omitted means off.
   *
   * `bleach`: how far a full sun dose fades and chalks the coat.
   */
  readonly bleach?: number;
  /** Roughness swing over the macro and meso fields, so a highlight breaks up. */
  readonly roughBreakup?: number;
  /** Fraction of roughness a fully sheltered face loses: kept gloss. */
  readonly shelterGloss?: number;
  /**
   * 0-1. How far a fragment whose albedo reads as a COAT (saturated, not an
   * earth tone, not a leaf green) is pulled to a semi-gloss enamel roughness,
   * ~0.4. Set on the batch profiles that receive painted steel authored rough.
   */
  readonly enamel?: number;
  /**
   * METRES. Radius of the rounded arris on unit-box faces (matEdge): rolled
   * and folded steel 8-12 mm, joinery 3-5 mm, cast concrete 15-25 mm. Clamped
   * in the shader to a quarter of the box's smallest dimension.
   */
  readonly edgeRadius?: number;
  /** Albedo change on the arris band (signed, |x| <= 0.1): rubbed or chipped. */
  readonly edgeWearTint?: number;
  /** Roughness change on the arris band: negative rubbed smooth, positive chipped. */
  readonly edgeWearRough?: number;
  /**
   * SHEEN BY CLASS (`matSheen`, see SHEEN_CLASSES). What an UNCOATED fragment of
   * this profile is: `mineral` (concrete, kerb, render, tarmac: matt) or, by
   * default, paint. `plastic` reads this profile's coats as moulded plastic
   * rather than painted steel. Per fragment, metal, rubber and timber are read
   * from the authored metalness and albedo whatever the profile says. `paint`
   * is painted steel whatever its authored roughness: never read as mineral.
   * The tank shells author 0.72 under a 0.3-0.85 map (0.22-0.61 drawn), and
   * read off the 0.72 they went to concrete (roughness 0.86-1, F90 0.3): the
   * white tanks turned grey at noon (final round, left head 91 against 112).
   */
  readonly substrate?: 'mineral' | 'plastic' | 'paint';
}

/**
 * SHEEN BY CLASS (`matSheen`). The judge's heaviest defect, two passes running:
 * one satin sheen across unlike materials (bollards, kerbs, the bin, interior
 * pipes, tanks). Three things made it, all here:
 *
 * - the rim term (`surfEdge`, Fresnel curvature) pulled EVERY profile's
 *   silhouette to roughness 0.32 and half metal, so every cylinder, painted,
 *   concrete or rubber, wore the same glossy steel rim;
 * - `enamel` collapsed every saturated coat to 0.40-0.54 whatever it was
 *   authored at, and `shelterGloss` then took 30% off every face the sun does
 *   not reach, which is every face indoors: the hall's pipes and glazing bars
 *   all went satin, and the bars drew a fitting as a cross-shaped glint
 *   (D-141: bar patch peak 230 with the finish, 89 without);
 * - every dielectric kept a full Fresnel rise (F90 1) at grazing, so the sky
 *   lay over a kerb as it lies over paint.
 *
 * Under the term each fragment is read as one of six classes from what it
 * was AUTHORED with (the batch is colour-blind, the fragment is not): metal
 * (metalness), rubber (near-black and authored rough), timber and brick (an
 * earth tone), a coat (saturated: painted steel, or moulded plastic on a
 * `plastic` profile), and plain: `mineral` on a mineral profile or anything
 * plain authored at 0.6 or rougher, else neutral paint. A coat authored rough
 * on a mineral profile is road or kerb paint on concrete and reads as mineral.
 * Each class maps the authored roughness into its own range (neutral paint is
 * only clamped), so two members keep their order; the rim's roughness pull is
 * kept for paint, coats on steel and metal, its metalness for metal only
 * (paint is metalness 0); shelter gloss only for a coat on an OPEN face out of
 * the sun; and the grazing rise (F90) is held to 0.3 on mineral, 0.4 on
 * rubber, 0.5 on timber, which is what micro-shadowing does to a rough
 * surface. F0 is never touched: every dielectric stays at the handbook's 0.04.
 *
 * Why the ranges are wide: the props the judge names are AUTHORED satin
 * (bollard 0.40, jack 0.38, bin 0.44, chock 0.52, lid 0.48; LoadingProps.tsx
 * and DockYardDressing.tsx), so a mapping that keeps a coat near what it was
 * authored at keeps the one sheen (bollard highlight-to-median 1.453 against
 * 1.454 with the term off, r4-noon). Enamel goes to 0.14-0.30, rubber and
 * mineral to 0.85 and over, and the four read as four materials.
 *
 * Plastic and painted steel cannot be told apart by albedo: the profile
 * decides (signage reads as plastic). 0 reproduces the old finish exactly.
 */
export const SHEEN_CLASSES = {
  metal: { lo: 0.25, hi: 0.75, f90: 1 },
  rubber: { lo: 0.85, hi: 0.98, f90: 0.4 },
  timber: { lo: 0.72, hi: 0.95, f90: 0.5 },
  // A coat authored under 0.6 is enamel on steel (0.14-0.30); one authored
  // rougher is masonry paint, matt, rising to 0.85 (see COAT_KNEE).
  coat: { lo: 0.14, hi: 0.85, f90: 1 },
  plastic: { lo: 0.42, hi: 0.85, f90: 1 },
  mineral: { lo: 0.86, hi: 1, f90: 0.3 },
  // Neutral paint keeps what it was authored at, inside these bounds (the
  // tanks' own roughness map is the variation). Mapped like the others, a
  // white tank went from 0.4 to 0.52 and its clipped sun lobe from 16% to 22%
  // of the `silos` LPG heads (r5-noon, before `litShoulder`).
  paint: { lo: 0.3, hi: 0.85, f90: 1 },
} as const;
/** Authored roughness at which a coat stops reading as enamel on steel, and the roughness there. */
export const COAT_KNEE = { at: 0.6, roughness: 0.3 } as const;

/** The class term, shared by reference by every treated material. */
export const WORLD_SURFACE_SHEEN_STRENGTH: { value: number } = visualTerm('matSheen');

/**
 * KERB PAINT WEAR (`matClassTone`). Gloss alone cannot part the named props:
 * at F0 0.04 a vertical cylinder at noon carries almost no specular toward
 * these cameras, and at 17.25 the `logistics-close` island is in the hall's
 * shadow (matSheen on/off, bollard |d| 1.2 levels at noon, 0.8 at 17.25).
 * What tells kerb paint from the enamel on the bollard beside it is the
 * surface: road paint on concrete chips through to the concrete where it is
 * trodden and struck. Ragged flakes (the meso field broken by a finer noise
 * `chipScale` times its frequency, cut hard between `wornFrom` and `wornTo`),
 * biased onto the top face by `topBias`. Only up to `kerbHeight` metres over
 * the datum (kerbs stand 0.15-0.3 m): a rough coat higher up is a painted
 * plate (the tank-farm panel canopy took concrete-grey flakes in r9-noon).
 *
 * The first form, a soft cut on the meso field alone, read as round grey
 * blots, and its other half (meso tone scaled down on enamel and rubber, up
 * on kerb paint) moved no bollard or bin pixel by 4 levels (r8-noon): that
 * half was removed.
 */
export const CLASS_TONE = {
  chipScale: 5,
  wornFrom: 0.64,
  wornTo: 0.67,
  topBias: 0.06,
  kerbHeight: 0.45,
} as const;

/**
 * The class tone term, shared by reference by every treated material. AUTHORED
 * OFF: the second form reads as chipped kerb paint (15.6% of the yellow kerb
 * worn, r9-noon `logistics-close`) but missed both rules written before its
 * renders (a fixed kerb rect moving 8%: 0.9%; control level off the yard: 0.19%
 * of `cars` and 0.11% of `square`, brown planter mulch read as kerb paint,
 * r13-noon). On for a blind read only.
 */
export const WORLD_SURFACE_CLASS_TONE_STRENGTH: { value: number } = visualTerm('matClassTone');
WORLD_SURFACE_CLASS_TONE_STRENGTH.value = 0;

// The pale albedo ceiling (`matPale`) was removed: it missed its rule in two
// forms (`silos` tank patch at 250 or above: 21.7% off, 11.3% and 5.1% on),
// and the clip it chased was the display curve, which `light`'s shoulder
// (`litShoulder`) now holds.

/** Defaults for the ageing spans when a profile turns a term on. */
const AGEING_SPAN_DEFAULTS = {
  streakPitch: 0.9,
  dampHeight: 0.75,
  lichenPeriod: 1.6,
  corrosionPeriod: 1.2,
} as const;

const GRIME_BROWN = '#5d5342';
const DUST_PALE = '#b3aa96';
const BARE_STEEL = '#9aa0a2';
const BARE_CONCRETE = '#a49d92';

/**
 * The named families, and the one-line reason each differs from `painted`.
 *
 * These are art direction, so they are tuned by eye against captured frames and
 * not derived. The numbers that are NOT free choices are called out.
 */
const SLAB_SURFACE_PROFILE = {
  macroPeriod: 11,
  macro: 0.2,
  mesoPeriod: 0.6,
  meso: 0.04,
  // endGround: a poured slab is level to a millimetre or two over this span.
  // ART endGround: the 0.004 goes when endGround is on for good.
  reliefMetres: artOn('endGround') ? 0.0012 : 0.004,
  mesoFadeMetres: 40,
  grime: 0,
  grimeHeight: 1,
  datum: 0,
  dust: 0,
  edge: 0,
  objectSpace: 0,
  grimeColor: GRIME_BROWN,
  dustColor: DUST_PALE,
  bareColor: BARE_CONCRETE,
  slabPitch: SLAB_JOINT_PITCH,
  slabJoint: 0.5,
  slabTone: 0.08,
  roughBreakup: 0.1,
  substrate: 'mineral',
} as const;

/**
 * Painted and powder-coated steel: cladding, trim, sills, rails, plant.
 * The default for anything the batcher hands over that is not obviously
 * something else. Named so the sheet-roof profiles can extend it.
 */
const PAINTED_SURFACE_PROFILE = {
  macroPeriod: 11,
  macro: 0.14,
  mesoPeriod: 0.55,
  meso: 0.13,
  reliefMetres: 0.018,
  mesoFadeMetres: 55,
  grime: 0.3,
  grimeHeight: 2.2,
  datum: 0,
  dust: 0.15,
  edge: 0.2,
  objectSpace: 0,
  grimeColor: GRIME_BROWN,
  dustColor: DUST_PALE,
  bareColor: BARE_STEEL,
  // Ageing: run-off down open faces (the hall's inner cladding is sheltered).
  // Paint failure is opt-in per material (`corrosion`): this profile also
  // reaches road paint, bollards, signs and wheels, and the first capture
  // rusted every one of them.
  streak: 0.45,
  // Finish: a well-kept coat, chalking on its roofs and south faces and
  // glossy where it is sheltered, its sheen broken over metres.
  bleach: 0.28,
  roughBreakup: 0.2,
  shelterGloss: 0.3,
  enamel: 0.8,
  // Rolled and folded steel: a 10 mm arris, its paint rubbed lighter and smoother.
  edgeRadius: 0.01,
  edgeWearTint: 0.06,
  edgeWearRough: -0.12,
} as const;

export const WORLD_SURFACE_PROFILES = {
  painted: PAINTED_SURFACE_PROFILE,
  /**
   * Concrete, brick, stone, render, tarmac. Rougher meso, shorter period,
   * stronger relief, and almost no edge wear - masonry does not rub through to
   * a brighter substrate the way paint does.
   */
  masonry: {
    macroPeriod: 8,
    // Raised from 0.14/0.13 after the relief units were corrected. The first
    // build's apron read as aggregate only because `reliefMetres` was 30x too
    // large and the normal perturbation was doing the work; with relief made
    // physical, receiving's contrast ratio fell to 1.00 - the term was still
    // there and no longer visible.
    //
    // The lever had to change with it. Real asphalt aggregate is 5-15 mm chips
    // at 10-25 mm spacing, which at these cameras' 10-40 m is one to three
    // pixels: it cannot be rendered as relief at all, only aliased. What a yard
    // this size actually shows at this distance is TONAL - patch repairs, oil,
    // wear lanes, damp - so the budget moves into albedo and roughness, where
    // it is resolvable, and the relief stays at a plausible 6 degrees of
    // undulation rather than an implausible 57.
    macro: 0.17,
    mesoPeriod: 0.35,
    meso: 0.2,
    reliefMetres: 0.02,
    mesoFadeMetres: 45,
    grime: 0.34,
    grimeHeight: 1.6,
    datum: 0,
    // 0.24 first time out. On the yard utility shed - a flat roof 3 m up, which
    // is `surfUp` 1 and `surfLedge` 1, i.e. the dust term at its maximum - that
    // replaced enough of the albedo to take the roof from teal to olive. It
    // should read as dusty, not as a different material.
    //
    // STILL THE SITE TO WATCH, AND THERE IS NO PER-ROOF LEVER. A blind A/B
    // judge, told nothing about what it was looking at, independently named the
    // same surface a pass later and in the same direction: the roof "goes from a
    // smooth teal slab to a khaki-olive dust cake whose hue and value land close
    // to the surrounding yard dirt", weakening roof-to-ground separation. Two
    // passes, two methods, one surface - a replication, not an opinion. It
    // stopped short of calling it a defect, so 0.18 stands.
    //
    // What the arithmetic says at 0.18: on a flat roof `surfUp` and `surfLedge`
    // are both 1 above y = 1, so `surfDust` = 0.18 * (0.5 + surfMesoRaw) over
    // surfMesoRaw's [0,1], i.e. 0.09 to 0.27 - up to 27% of the roof's albedo
    // replaced by DUST_PALE. On a dark blue-grey that is a hue change, not a
    // soiling.
    //
    // The reason this is a PROFILE-level number rather than a per-site override:
    // all four outbuilding roofs are inline JSX in `FactoryExterior.tsx` at
    // roughness 0.85 (the shared `OUTBUILDING_SURFACE`), so they reach the frame
    // through `StaticMeshBatch` and take their profile from
    // `resolveBatchSurfaceProfile`, which is colour-blind by construction and
    // has no override channel. Cutting for that roof therefore cuts every ledge,
    // sill, walkway deck and factory roof on the site. Anyone who wants the roof
    // alone has to give the batcher a per-mesh profile channel first; anyone who
    // wants it cut site-wide should validate the cut with its own blind A/B and
    // not by eye.
    dust: 0.18,
    edge: 0.08,
    objectSpace: 0,
    grimeColor: GRIME_BROWN,
    dustColor: DUST_PALE,
    bareColor: BARE_CONCRETE,
    // Ageing: run-off, rising damp from the ground, lichen on open tops.
    streak: 0.4,
    damp: 0.55,
    lichen: 0.45,
    // Finish: no coat to chalk; only the polish and wash that vary a
    // concrete or render sheen over metres. `enamel` is for the painted steel
    // the batcher files here because it was authored at roughness 0.8+.
    roughBreakup: 0.1,
    enamel: 0.8,
    // Cast concrete: a 20 mm arris, chipped lighter and rougher.
    edgeRadius: 0.02,
    edgeWearTint: 0.06,
    edgeWearRough: 0.08,
    substrate: 'mineral',
  },
  /**
   * Tiled ground and wall substrates that already carry their own aggregate:
   * the shared tarmac and concrete maps. A MACRO TERM AND ALMOST NOTHING ELSE.
   *
   * These surfaces are mapped, so the automatic paths decline them (see
   * `isOutOfSurfaceScope`), and that left the truck yard - the tarmac tile at
   * 18 x 18 over 60 m - with nothing varying above its 3.3 m tile: luma std 7.3
   * across the lower 40% of `shipping`. CLAUDE.md rule 7 asks for exactly the
   * term a tiling map cannot carry, a sub-tile-frequency macro. The map opts in
   * through `markSurfaceSubstrate`, on the texture, so every tiling cloned from
   * it inherits the flag without its call site changing.
   *
   * Meso and relief are token values, not zero: the map already draws the
   * aggregate and a second fine field would double it, but the profile
   * invariants require a datum-free term and a physical relief slope. No grime,
   * dust or edge wear: on a road those read as a repainted surface, and the
   * 60 m apron has already been turned into a sand beach once (see `masonry`).
   * The 11 m macro period spans 3.3 yard tiles, so the drift cannot lock to the
   * repeat; 0.2 is masonry's 0.17 raised by the share the meso term gave up.
   */
  paving: {
    macroPeriod: 11,
    macro: 0.2,
    mesoPeriod: 0.6,
    meso: 0.04,
    // endGround: rolled, as the slab is (ART: the 0.004 goes when it is on for good).
    reliefMetres: artOn('endGround') ? 0.0015 : 0.004,
    mesoFadeMetres: 40,
    grime: 0,
    grimeHeight: 1,
    datum: 0,
    dust: 0,
    edge: 0,
    objectSpace: 0,
    grimeColor: GRIME_BROWN,
    dustColor: DUST_PALE,
    bareColor: BARE_CONCRETE,
    // Traffic polish and fresh patches vary a road's sheen over metres.
    roughBreakup: 0.1,
    // Kerbs and setts: a 20 mm arris, chipped.
    edgeRadius: 0.02,
    edgeWearTint: 0.05,
    edgeWearRough: 0.06,
    substrate: 'mineral',
  },
  /**
   * Factory-painted pressure vessels: the utility and LPG tank shells. ALMOST
   * NOTHING, on purpose. A white cylinder is the one surface where every term
   * `painted` carries shows as a defect: its 0.55 m meso at +-26% albedo, the
   * splash grime climbing the lower shell and the dust on the crown turned the
   * tanks into cotton with no highlight (final-med-12 tank-farm, judged "cotton
   * or marshmallow, not painted steel"). The shell reads as steel through ONE
   * clean highlight running its length, which needs a near-constant albedo and
   * roughness; a faint long-period drift keeps it from looking like plastic.
   * Pinned at the material (`pinSurfaceProfile`), because the batcher's
   * colour-blind resolver would otherwise hand the merged shells `painted`.
   */
  vessel: {
    macroPeriod: 9,
    macro: 0.04,
    mesoPeriod: 0.9,
    meso: 0.025,
    reliefMetres: 0.002,
    mesoFadeMetres: 40,
    grime: 0,
    grimeHeight: 1,
    datum: 0,
    dust: 0,
    edge: 0.05,
    objectSpace: 0,
    grimeColor: GRIME_BROWN,
    dustColor: DUST_PALE,
    bareColor: BARE_STEEL,
    // Finish: kept faint, for the same reason as everything else here: one
    // clean highlight, a touch glossier on the sheltered side.
    roughBreakup: 0.05,
    shelterGloss: 0.15,
    edgeRadius: 0.01,
    edgeWearTint: 0.04,
    edgeWearRough: -0.08,
    substrate: 'paint',
  },
  /**
   * Poured concrete hardstanding: `paving` plus the slab grid.
   *
   * The truck yards and dock aprons are concrete laid in slabs, and the slabs
   * are what make 3,600 m^2 of flat ground read as concrete rather than sand:
   * sawn joints every `SLAB_JOINT_PITCH` and a slightly different tone per pour.
   * The terrain's hardstanding channel draws the same grid from the same chunk,
   * so the joints run straight across the seam where a yard plane meets it.
   *
   * Opted in on the yard and apron TILINGS in `yardSurfaces.ts`, not on the
   * shared tarmac and concrete sources: those also tile the roads and dozens of
   * plinths, and a road with 5 m square joints is a different road.
   */
  slab: SLAB_SURFACE_PROFILE,
  // Only explicitly pinned yard/apron owners opt into exposed rain response.
  exteriorSlab: SLAB_SURFACE_PROFILE,
  /**
   * Bare, galvanised and plated metal. Metalness 1 means diffuse is ZERO, so a
   * diffuse-side grime tint barely reads and the work has to be done by
   * roughness and by the edge term - which is also what makes a metal silhouette
   * read at distance. Low grime is not timidity, it is where the signal is.
   */
  metal: {
    macroPeriod: 13,
    macro: 0.1,
    mesoPeriod: 0.4,
    meso: 0.08,
    reliefMetres: 0.012,
    mesoFadeMetres: 50,
    grime: 0.16,
    grimeHeight: 1.4,
    datum: 0,
    dust: 0.12,
    // 0.34 first time out. A thin metal member is near-grazing over most of its
    // visible area, so a strong rim toward pale steel covered a whole lamp post
    // rather than picking out its edge.
    edge: 0.24,
    objectSpace: 0,
    grimeColor: GRIME_BROWN,
    dustColor: DUST_PALE,
    bareColor: BARE_STEEL,
    // Ageing: run-off only; corrosion is opt-in, as for `painted`.
    streak: 0.25,
    // Finish: galvanising dulls in the sun; bare metal's highlight is where
    // its polish shows, so it breaks up hardest.
    bleach: 0.08,
    roughBreakup: 0.24,
    shelterGloss: 0.2,
    // Bar, angle and plate: an 8 mm arris, polished by handling.
    edgeRadius: 0.008,
    edgeWearTint: 0.04,
    edgeWearRough: -0.1,
  },
  /**
   * Foliage, hedging, thatch, crop. No grime and no dust: a leaf is not a
   * horizontal ledge, and a dirt gradient up a hedge reads as a mistake. The
   * whole budget goes into macro variation, which is what stops a hundred
   * instances of one bush reading as a hundred instances of one bush.
   *
   * WHO WEARS THIS, AND WHO DELIBERATELY DOES NOT.
   *
   * Every green surface in this repo already owned a shader before this profile
   * existed, which is why it was authored, unit-tested and applied to NOTHING
   * for two passes - a blind A/B judge measured exactly 0.000 change on the
   * grass in `overview` and `yard` and flagged the surface as outside the
   * treated set without being told what it was looking at.
   *
   * Worn, through `composeWorldSurface` (the wind injection runs first, the
   * surface terms after it, under a new cache key), all at `worldRest`:
   *
   *   `scenery/InstancedFoliage`  BROADLEAF_MATERIAL, NEEDLE_MATERIAL, CLUTTER
   *   `FarmArea`                  SM.cornGreen, the grain field
   *
   * NOT worn, on grounds that are about the surface and not about reach:
   *
   *   `terrain/TerrainMaterial` - the site's grass is not flat and has not been
   *     for some time. It carries a 175-unit macro control map (dry / soiling /
   *     hue) plus a dedicated grass tile-break in that map's alpha, on every
   *     tier, with a second 38-unit rotated tap on high and ultra; the splat
   *     shader also binds a packed grass surface map for normal, roughness and
   *     cavity AO from medium up. A second macro field on top would double-dip
   *     the term this profile exists to supply, and the injection would be
   *     declined anyway. This closes the "grass is one flat colour plus a tiled
   *     texture" reading on new grounds rather than re-litigating it.
   *
   *   the batched greens - the embankment meadow top in `FactoryExterior`,
   *     `VillageArea`'s thatch - reach the frame through
   *     `StaticMeshBatch`, whose `resolveBatchSurfaceProfile` is deliberately
   *     BLIND TO COLOUR (see that function: one merge group legitimately holds
   *     a green hedge and a red postbox), so they take `masonry` and are
   *     treated rather than untreated. Applying `vegetation` at the source
   *     material would change nothing, because the batcher re-treats the clone
   *     it merges into.
   */
  vegetation: {
    macroPeriod: 6,
    macro: 0.18,
    mesoPeriod: 0.3,
    meso: 0.12,
    reliefMetres: 0.014,
    mesoFadeMetres: 40,
    grime: 0,
    grimeHeight: 1,
    datum: 0,
    dust: 0,
    edge: 0.05,
    objectSpace: 0,
    grimeColor: GRIME_BROWN,
    dustColor: DUST_PALE,
    bareColor: BARE_CONCRETE,
    foliageTranslucency: 1,
  },
  /**
   * Anything that drives or is carried: forklift bodies, cargo, trailers not
   * already covered by `vehicleSurface`. OBJECT space, or the detail swims.
   * Short macro period because the subject is metres, not tens of metres.
   */
  vehicle: {
    macroPeriod: 3,
    macro: 0.1,
    mesoPeriod: 0.25,
    meso: 0.13,
    reliefMetres: 0.008,
    mesoFadeMetres: 30,
    grime: 0.24,
    grimeHeight: 1.3,
    datum: 0,
    dust: 0.14,
    edge: 0.26,
    objectSpace: 1,
    grimeColor: '#463c2e',
    dustColor: DUST_PALE,
    bareColor: BARE_STEEL,
    bleach: 0.12,
    roughBreakup: 0.12,
    shelterGloss: 0.2,
    enamel: 0.5,
  },
  /**
   * Worker clothing and hi-viz. Object REST space, so the weave stays welded to
   * the garment through the walk cycle.
   *
   * `mesoPeriod` 0.055 m is the one number here with a hard floor under it: at
   * the `personnel-close` camera a 1.75 m worker covers roughly 500 px, so one
   * period lands at ~16 px - comfortably above CLAUDE.md's 4-6 px aliasing
   * floor. Do not shorten it without redoing that arithmetic, and note the
   * meso fade at 14 m is what protects the wide cameras from it.
   */
  fabric: {
    macroPeriod: 1.2,
    macro: 0.09,
    // Cloth is the one surface here where the WEAVE is the point, so it gets the
    // largest meso amplitude and the relief to go with it - a garment reads as
    // cloth through its micro-shadowing, not through a tint. Slope 0.09 against
    // the 0.055 m period, still inside the units invariant.
    mesoPeriod: 0.055,
    meso: 0.22,
    reliefMetres: 0.005,
    mesoFadeMetres: 14,
    grime: 0.15,
    grimeHeight: 0.85,
    datum: 0,
    dust: 0.1,
    edge: 0.16,
    objectSpace: 1,
    grimeColor: '#4e4536',
    dustColor: '#c4bda8',
    bareColor: '#cfc9bb',
  },
  /**
   * Skin: hands, forearms, faces. Almost nothing - a fine pore-scale break-up
   * and a weak rim. No grime and no dust at all; the failure mode here is a
   * worker who looks diseased, and it is far worse than a worker who looks
   * clean.
   */
  skin: {
    macroPeriod: 0.6,
    macro: 0.03,
    mesoPeriod: 0.028,
    meso: 0.05,
    reliefMetres: 0.0008,
    // 10 m first time out, which `worldSurface.test.ts` rejected: a 0.028 m pore
    // period at 10 m is 3.84 screen pixels on the capture viewport, under
    // CLAUDE.md's 4-6 px floor, so the last two metres of that fade were drawing
    // detail that averages to a flat constant. The personnel cameras sit within
    // a few metres of their subject, so nothing is lost.
    mesoFadeMetres: 8,
    grime: 0,
    grimeHeight: 0.5,
    datum: 0,
    dust: 0,
    edge: 0.09,
    objectSpace: 1,
    grimeColor: GRIME_BROWN,
    dustColor: DUST_PALE,
    bareColor: '#e8c9ae',
  },
  /**
   * Signage, safety markings, moulded plastic, lamp housings. Deliberately the
   * lightest profile: these surfaces are meant to read as clean, recently
   * painted and legible, and a hi-viz chevron that has been weathered into the
   * background has been broken rather than finished.
   */
  signage: {
    macroPeriod: 4,
    macro: 0.05,
    mesoPeriod: 0.3,
    meso: 0.06,
    reliefMetres: 0.006,
    mesoFadeMetres: 30,
    grime: 0.16,
    grimeHeight: 1,
    datum: 0,
    dust: 0.12,
    edge: 0.1,
    objectSpace: 0,
    grimeColor: GRIME_BROWN,
    dustColor: DUST_PALE,
    bareColor: BARE_CONCRETE,
    // Legible and clean: a light chalk, the sheen kept.
    bleach: 0.12,
    roughBreakup: 0.06,
    shelterGloss: 0.15,
    enamel: 0.6,
    // Sign boards and cabinets: joinery, a 4 mm arris.
    edgeRadius: 0.004,
    edgeWearTint: 0.03,
    edgeWearRough: -0.05,
    substrate: 'plastic',
  },
} as const satisfies Record<string, WorldSurfaceProfile>;

export type WorldSurfaceProfileName = keyof typeof WORLD_SURFACE_PROFILES;

/** Per-profile overrides, for the sites whose floor is not world zero. */
export type WorldSurfaceOverrides = Partial<WorldSurfaceProfile> & {
  /** Opt an outdoor surface into rain darkening and sheen (`SURFACE_WETNESS`). */
  readonly weatherWet?: boolean;
  /** How well level ground keeps standing water, 0 to 1 (`wetGround.ts`, art A8). */
  readonly wetPools?: number;
  /** Out of doors with its feet on the ground: snow lies on its low ledges too, or on its `soil` (art E17). */
  readonly snows?: true | 'soil';
};

/** `userData` key of ground that rain reaches: how well it keeps standing water, 0 to 1. */
export const WET_GROUND_KEY = 'millosWetGround';

/**
 * Tell the automatic paths that rain soaks this ground (art A8). On an albedo
 * map it speaks for every surface laid with that tiling, clones included, and
 * for a whole merge group, because the batcher keys groups on the map. On a
 * plain material it speaks for that material. Read only while A8 is on.
 */
export function markWetGround<T extends THREE.Texture | THREE.Material>(target: T, pools = 0): T {
  target.userData[WET_GROUND_KEY] = pools;
  return target;
}

/** The `paving` profile with every dry term at rest: rain, and nothing else. */
const RAIN_ONLY: WorldSurfaceOverrides = {
  macro: 0,
  meso: 0,
  reliefMetres: 0,
  mesoFadeMetres: 1,
  roughBreakup: 0,
  edgeRadius: 0,
  edgeWearTint: 0,
  edgeWearRough: 0,
};

/** The standing water a source asks for, or null for ground nobody marked (and with A8 off). */
function wetGroundPools(source: THREE.Material): number | null {
  if (SURFACE_WETNESS.look.value < 0.5) return null;
  const marked =
    source.userData[WET_GROUND_KEY] ??
    (source as THREE.MeshStandardMaterial).map?.userData?.[WET_GROUND_KEY];
  if (typeof marked === 'number') return marked;
  // Ground its owner already finished: a merge keeps only the profile, so ask the uniforms.
  const owned = (source as unknown as WorldSurfaceMaterial).userData.millosWorldSurface;
  return owned?.uSurfWeatherWetness === RAINED_GROUND && owned.uSurfBevel.value.w > 0
    ? owned.uSurfBevel.value.w
    : null;
}

/** Finish marked ground with rain on top of `profile`, or with rain alone. */
function applyWetGround(
  target: THREE.Material,
  profile: WorldSurfaceProfileName | null,
  wetPools: number
): WorldSurfaceProfileName {
  applyWorldSurface(target, profile ?? 'paving', {
    ...(profile ? null : RAIN_ONLY),
    weatherWet: true,
    wetPools,
  });
  return profile ?? 'paving';
}

/** A `ref` for ground outside every static batch: takes the rain while A8 is on. */
export const soakGround = (material: THREE.Material | null): void => {
  const pools = material ? wetGroundPools(material) : null;
  if (material && pools !== null) applyWetGround(material, null, pools);
};

/** Independent same-page isolation of the opted-in wet finish. */
export const WORLD_SURFACE_WEATHER_STRENGTH = { value: 1 };

/**
 * Same-page isolation of the ageing terms (`surfaceAgeing.ts`), shared BY
 * REFERENCE like `WORLD_SURFACE_STRENGTH`. The main switch multiplies it, so
 * the treatment off takes ageing with it; `disableSurfaceAgeing` takes ageing
 * alone, which is the only toggle that can show a new term is not inert: the
 * whole-treatment toggle would credit it with the older terms' pixels.
 */
export const WORLD_SURFACE_AGEING_STRENGTH: { value: number } = visualTerm('matAgeing');

/** Same-page control of the finish terms (`bleach`, `roughBreakup`, `shelterGloss`). */
export const WORLD_SURFACE_FINISH_STRENGTH: { value: number } = visualTerm('matFinish');
/** The rounded-arris term on unit boxes (see the EDGE block). */
export const WORLD_SURFACE_EDGE_STRENGTH: { value: number } = visualTerm('matEdge');

/** Fraction of the radius past which a face's round runs on at 45 degrees. */
const EDGE_ROUND_KNEE = Math.SQRT1_2;

/**
 * Height of the rounded arris at `e` metres from the nearest edge, radius `r`.
 * Mirrors the EDGE block: the quarter circle down to 45 degrees, then slope 1
 * to the edge, so the two faces meet with continuous normals.
 */
export function edgeRoundHeight(e: number, r: number): number {
  const t = Math.max(r - e, 0);
  const t1 = Math.min(t, EDGE_ROUND_KNEE * r);
  return -(r - Math.sqrt(Math.max(r * r - t1 * t1, 0)) + (t - t1));
}
const DRY_SURFACE_WEATHER = Object.freeze({ value: 0 });
/** The wetness of ground that only takes the rain with A8 on, so switching A8 off dries it. */
const RAINED_GROUND = {
  get value() {
    return SURFACE_WETNESS.look.value > 0.5 ? SURFACE_WETNESS.value : 0;
  },
};
/** finSky: rain on what stands (`rainCoat.ts`), and flags that carry their own lie. */
const RAINED_WALLS = artOn('finSky');
/** endGround: the steep sides of ground that pools (a kerb, a coping, a bollard) wet as a wall does. */
const WET_STEEP_GLSL =
  RAINED_WALLS && artOn('endGround')
    ? `
      #if SURF_RAINED > 1
      else {
        diffuseColor.rgb = surfDryAlbedo;
        roughnessFactor = surfDryRough;
        millosRainCoat( diffuseColor.rgb, roughnessFactor, vSurfWorld, vSurfNormalW, uSurfWeatherWetness );
      }
      #endif`
    : '';
const FLAG_VARYING = RAINED_WALLS
  ? `#if defined( SURF_RAINED ) && SURF_RAINED > 1
varying vec2 vSurfFlag;
#endif`
  : '';
/** What stands in the rain: marked by its owner, through every clone and merge. */
const standsInRain = (material: THREE.Material): boolean =>
  RAINED_WALLS && material.userData[RAINED_KEY] === true;
const SURFACE_WEATHER_GLSL = WET_GROUND_GLSL.replaceAll(
  'uSurfaceWetness',
  'uSurfWeatherWetness'
).replaceAll('millosWetGround', 'surfWetGround');

interface WorldSurfaceUniforms {
  readonly uSurfWeatherWetness: { value: number };
  readonly uSurfWeatherStrength: { value: number };
  readonly uSurfDepth: { value: number };
  readonly uSurfStrength: { value: number };
  /** x grime, y dust, z edge, w macro amplitude. */
  readonly uSurfMask: { value: THREE.Vector4 };
  /** x meso amplitude, y meso frequency (1/m), z relief, w meso fade metres. */
  readonly uSurfDetail: { value: THREE.Vector4 };
  /** Cloth, skin, tilled ground. Uniform selectors keep the shared program. */
  /** `outdoors` rides the row's spare place: 1, snow lies on it at any height; 2, it is soil (E17). */
  readonly uSurfFibre: { value: THREE.Vector3; readonly outdoors?: number };
  /** x datum Y, y grime height, z macro frequency (1/m), w object-space select. */
  readonly uSurfSpan: { value: THREE.Vector4 };
  readonly uSurfGrime: { value: THREE.Color };
  readonly uSurfDust: { value: THREE.Color };
  readonly uSurfBare: { value: THREE.Color };
  /** x slab pitch (0 = off), y joint darkness, z slab tone, w joint width. */
  readonly uSurfSlab: { value: THREE.Vector4 };
  /** x rib period (0 = off), y rib depth, z axis (0 X, 1 Z), w indoor bounce. */
  readonly uSurfDeck: { value: THREE.Vector4 };
  /** x filtered-rib albedo swing, y 1 = box-filtered rib (0 = faded default), z seam width (pitches, 0 = trapezoid). */
  readonly uSurfRib: { value: THREE.Vector4 };
  /** The shared Nyquist-fade control, `RIB_NYQUIST_STRENGTH`. */
  readonly uSurfRibNyquist: { value: number };
  /** The shared ageing isolation, `WORLD_SURFACE_AGEING_STRENGTH`. */
  readonly uSurfAgeing: { value: number };
  /** x streak, y damp, z lichen, w corrosion (0 = off). */
  readonly uSurfAge: { value: THREE.Vector4 };
  /** x streak pitch, y damp height, z lichen period, w corrosion period (metres). */
  readonly uSurfAgeSpan: { value: THREE.Vector4 };
  /** The worked-yard term (`concreteSlab.ts`), `HARDSTANDING_STRENGTH`, shared by reference. */
  readonly uMatHardstanding: { value: number };
  /** x bleach, y roughness break-up, z shelter gloss, w enamel (profile values). */
  readonly uSurfFinish: { value: THREE.Vector4 };
  /** The finish term, `WORLD_SURFACE_FINISH_STRENGTH`, shared by reference. */
  readonly uMatFinish: { value: number };
  /** x edge radius (m), y edge-wear albedo, z edge-wear roughness (profile values), w standing water kept. */
  readonly uSurfBevel: { value: THREE.Vector4 };
  /** The edge term, `WORLD_SURFACE_EDGE_STRENGTH`, shared by reference. */
  readonly uMatEdge: { value: number };
  /** x mineral substrate, y plastic coats, z painted steel (never mineral), w class sheen on (profile values). */
  readonly uSurfClass: { value: THREE.Vector4 };
  /** The class term, `WORLD_SURFACE_SHEEN_STRENGTH`, shared by reference. */
  readonly uMatSheen: { value: number };
  /** The class tone term, `WORLD_SURFACE_CLASS_TONE_STRENGTH`, shared by reference. */
  readonly uMatClassTone: { value: number };
}

/** Materials publish their live uniforms so a caller can retune at runtime. */
export interface WorldSurfaceMaterial extends THREE.Material {
  userData: {
    millosWorldSurface?: WorldSurfaceUniforms;
    millosWorldSurfaceProfile?: string;
    /** Set when the treatment declined a material that already owns a shader. */
    millosWorldSurfaceSkipped?: string;
    /** Set by `composeWorldSurface`: this material carries a HOST injection too. */
    millosWorldSurfaceComposed?: boolean;
  };
}

/**
 * EDGE (matEdge): a rounded arris on every unit-box face, so primary edges
 * catch a highlight instead of meeting at a razor 90 degrees. A uniform branch;
 * `vSurfBox.w` (set per vertex) is 0 off a unit-box corner, else the face's
 * axis (1, 2, 3 for x, y, z, from the vertex normal). The fragment requires w
 * to be that whole number, so only a triangle whose three vertices are all
 * corners of one face carries it (a segmented box's inner triangles would
 * otherwise interpolate a partial flag and a wrong half extent).
 *
 * - The distance to the nearest edge is the smaller of the face's two in-plane
 *   slab distances. Knowing the face axis (not taking the median of three)
 *   lets the distance go negative past the edge, and the height keeps its
 *   slope there unclamped, so the derivative quads on a face's last pixel row
 *   see one smooth ramp. With the median, those helper pixels read a flat
 *   plateau and the edge rendered as a dotted line.
 * - The round's height on each face follows the quarter circle down to 45
 *   degrees, then runs on at slope 1, so the two faces' normals meet
 *   continuously at the edge. `edgeRoundHeight` mirrors it; the test pins the
 *   slope at 1.
 * - The radius is clamped to a quarter of the box's smallest dimension, and a
 *   round narrower than about a pixel does nothing (fade 0.6 to 1.6 px; at 1.5
 *   to 4 px the 4-20 mm rounds vanished from every judged pose).
 * - Wear on the same band: rubbed paint lighter and smoother, a chipped
 *   concrete arris lighter and rougher. Profile values, under 10% albedo.
 *
 * Its height joins `surfDh` with the other reliefs. Explanations live here,
 * not in the GLSL, to keep the shader strings small.
 */
const EDGE_BODY_GLSL = /* glsl */ `
  float surfEdgeHeight = 0.0;
  if ( uSurfBevel.x > 0.0 && uMatEdge > 0.0 ) {
    vec3 surfEdgeD = vSurfBox.xyz - abs( vSurfObject );
    float surfEdgeAx = floor( vSurfBox.w + 0.5 );
    vec3 surfEdgeFace = vec3( equal( vec3( surfEdgeAx ), vec3( 1.0, 2.0, 3.0 ) ) );
    surfEdgeD += surfEdgeFace * 1e3;
    float surfEdgeE = min( surfEdgeD.x, min( surfEdgeD.y, surfEdgeD.z ) );
    float surfEdgeR = max( min( uSurfBevel.x,
      0.5 * min( vSurfBox.x, min( vSurfBox.y, vSurfBox.z ) ) ), 1e-5 );
    float surfEdgeW = max( fwidth( surfEdgeE ), 1e-5 );
    float surfEdgeK = step( 0.5, surfEdgeAx ) * step( abs( vSurfBox.w - surfEdgeAx ), 0.001 )
      * smoothstep( 0.6, 1.6, surfEdgeR / surfEdgeW )
      * clamp( uMatEdge, 0.0, 1.0 ) * surfKill;
    float surfEdgeT = max( surfEdgeR - surfEdgeE, 0.0 );
    float surfEdgeT1 = min( surfEdgeT, ${EDGE_ROUND_KNEE.toFixed(8)} * surfEdgeR );
    surfEdgeHeight = -( surfEdgeR - sqrt( max( surfEdgeR * surfEdgeR - surfEdgeT1 * surfEdgeT1, 0.0 ) )
      + ( surfEdgeT - surfEdgeT1 ) ) * surfEdgeK;
    float surfEdgeBand = min( surfEdgeT / surfEdgeR, 1.0 ) * surfEdgeK;
    diffuseColor.rgb *= 1.0 + uSurfBevel.y * surfEdgeBand;
    roughnessFactor = clamp( roughnessFactor + uSurfBevel.z * surfEdgeBand, 0.04, 1.0 );
  }
`;

const VERTEX_PARS = /* glsl */ `
varying vec3 vSurfWorld;
varying vec3 vSurfObject;
varying vec3 vSurfNormalW;
varying vec4 vSurfBox;
${FLAG_VARYING}
`;

const VERTEX_ANCHOR = '#include <project_vertex>';

/**
 * `transformed` for anything that does not deform in the vertex shader, and
 * `position` for anything that does.
 *
 * This anchor sits AFTER `<begin_vertex>`, so by the time it runs a vertex
 * shader that sways, skins or displaces has already moved `transformed`.
 * Sampling the world field there nails the field to the world and lets the
 * geometry travel through it - the detail crawls over the surface instead of
 * being welded to it. That is the same failure `vSurfObject` avoids for skinned
 * meshes below, arriving through the world half instead of the object half.
 *
 * It is only worth paying for where a deformation exists: `worldRest` costs a
 * program variant, and for a rigid mesh `position` and `transformed` are the
 * same vector at this point.
 *
 * `vSurfBox` (matEdge): xyz the half extents in the same metres as
 * `vSurfObject` (at a unit-box corner `abs( vSurfObject )` IS the half extent,
 * the same at all three vertices of a corner triangle); w whether this vertex
 * is a corner of a unit box (every
 * |coordinate| 0.5). A triangle reads 1 only when all three of its vertices are
 * corners, so cylinders, cones, merged batches (positions baked in world space)
 * and any non-unit box get no bevel.
 */
const vertexBody = (worldSource: 'transformed' | 'position'): string => /* glsl */ `
  mat4 surfObjectMatrix = modelMatrix;
  #ifdef USE_INSTANCING
    surfObjectMatrix = surfObjectMatrix * instanceMatrix;
  #endif
  vSurfWorld = ( surfObjectMatrix * vec4( ${worldSource}, 1.0 ) ).xyz;
  // position, not transformed: for a SkinnedMesh transformed is the deformed
  // vertex and a field sampled there slides over the body as the clip plays.
  // position is the rest pose.
  vSurfObject = position * vec3(
    length( surfObjectMatrix[ 0 ].xyz ),
    length( surfObjectMatrix[ 1 ].xyz ),
    length( surfObjectMatrix[ 2 ].xyz )
  );
  vec3 surfAbsPos = abs( position );
  vec3 surfAbsN = abs( normal );
  vSurfBox = vec4(
    abs( vSurfObject ),
    step( 0.499, min( surfAbsPos.x, min( surfAbsPos.y, surfAbsPos.z ) ) )
      * step( max( surfAbsPos.x, max( surfAbsPos.y, surfAbsPos.z ) ), 0.501 )
      * ( surfAbsN.x >= max( surfAbsN.y, surfAbsN.z ) ? 1.0
        : ( surfAbsN.y >= surfAbsN.z ? 2.0 : 3.0 ) )
  );
  vSurfNormalW = normalize( transformedNormal * mat3( viewMatrix ) );
${
  RAINED_WALLS
    ? `  #if defined( SURF_RAINED ) && SURF_RAINED > 1
    vSurfFlag = uv;
  #endif`
    : ''
}
`;

const VERTEX_BODY = vertexBody('transformed');
const VERTEX_BODY_REST = vertexBody('position');

// WebGLUniforms uploads a flat vec4 array in one call. Read the live values
// on binding, including dock relief, spout dust and the shared isolation
// controls. Keep the scratch buffer on the compiled shader, out of userData
// (which Three serialises when cloning a material).
export function surfaceRows(u: WorldSurfaceUniforms) {
  const rows = new Float32Array(14 * 4);
  return {
    get value() {
      u.uSurfMask.value.toArray(rows, 0);
      u.uSurfDetail.value.toArray(rows, 4);
      u.uSurfFibre.value.toArray(rows, 8);
      rows[11] = u.uSurfFibre.outdoors ?? 0;
      u.uSurfSpan.value.toArray(rows, 12);
      u.uSurfGrime.value.toArray(rows, 16);
      u.uSurfDust.value.toArray(rows, 20);
      u.uSurfBare.value.toArray(rows, 24);
      u.uSurfSlab.value.toArray(rows, 28);
      u.uSurfDeck.value.toArray(rows, 32);
      u.uSurfFinish.value.toArray(rows, 36);
      u.uSurfBevel.value.toArray(rows, 40);
      u.uSurfClass.value.toArray(rows, 44);
      rows[48] = u.uSurfStrength.value;
      rows[49] = u.uSurfDepth.value;
      rows[50] = u.uSurfRibNyquist.value;
      rows[51] = u.uSurfWeatherStrength.value;
      rows[52] = u.uMatFinish.value;
      rows[53] = u.uMatEdge.value;
      rows[54] = u.uMatSheen.value;
      rows[55] = u.uMatClassTone.value;
      return rows;
    },
  };
}

/**
 * The hash is deliberately transcendental-free. A `sin()`-based hash costs a
 * transcendental per corner - eight per noise sample, three samples per
 * fragment - on surfaces that cover most of the frame.
 */
const FRAGMENT_PARS = /* glsl */ `${SEASON_PARS}${SEASON_ROOF_PARS}
#ifdef MILL_SEPARATE_SURFACE_FIELDS
uniform float uSurfStrength;
uniform float uSurfDepth;
uniform vec4 uSurfMask;
uniform vec4 uSurfDetail;
uniform vec3 uSurfFibre;
uniform vec4 uSurfSpan;
uniform vec3 uSurfGrime;
uniform vec3 uSurfDust;
uniform vec3 uSurfBare;
uniform vec4 uSurfSlab;
uniform vec4 uSurfDeck;
uniform float uSurfRibNyquist;
uniform vec4 uSurfFinish;
uniform float uMatFinish;
uniform vec4 uSurfBevel;
uniform float uMatEdge;
uniform vec4 uSurfClass;
uniform float uMatSheen;
uniform float uMatClassTone;
uniform float uSurfWeatherStrength;
#else
uniform vec4 millSurfaceRows[14];
#define uSurfMask millSurfaceRows[0]
#define uSurfDetail millSurfaceRows[1]
#define uSurfFibre millSurfaceRows[2].xyz
#define uSurfSpan millSurfaceRows[3]
#define uSurfGrime millSurfaceRows[4].xyz
#define uSurfDust millSurfaceRows[5].xyz
#define uSurfBare millSurfaceRows[6].xyz
#define uSurfSlab millSurfaceRows[7]
#define uSurfDeck millSurfaceRows[8]
#define uSurfFinish millSurfaceRows[9]
#define uSurfBevel millSurfaceRows[10]
#define uSurfClass millSurfaceRows[11]
#define uSurfStrength millSurfaceRows[12].x
#define uSurfDepth millSurfaceRows[12].y
#define uSurfRibNyquist millSurfaceRows[12].z
#define uSurfWeatherStrength millSurfaceRows[12].w
#define uMatFinish millSurfaceRows[13].x
#define uMatEdge millSurfaceRows[13].y
#define uMatSheen millSurfaceRows[13].z
#define uMatClassTone millSurfaceRows[13].w
#endif
uniform vec4 uSurfRib;
varying vec3 vSurfWorld;
varying vec3 vSurfObject;
varying vec3 vSurfNormalW;
varying vec4 vSurfBox;
${FLAG_VARYING}
${SURFACE_WEATHER_GLSL}
// Rain's text is long and compiles once a program, so only what rain reaches has
// it (A8): SURF_RAINED is 1 for long grass, 2 for ground that can hold a pool.
#ifdef SURF_RAINED
${WET_FIELD_GLSL}
#if SURF_RAINED > 1
${WET_MIRROR_GLSL}
#endif
#else
uniform float uWetLook;
#endif
${RAINED_WALLS ? RAIN_COAT_GLSL : ''}
${OLD_PUDDLE_GLSL}
bool surfRainSheltered( vec3 p ) {
  float within = 0.0;
${SHELTER_GLSL}
  return within > 0.0;
}
${CONCRETE_SLAB_GLSL}
${GROUND_GRAIN_GLSL}
${RIB_INTEGRAL_GLSL}

${LATTICE_HASH_GLSL}
float surfHash( vec3 p ) {
  // Callers here pass whole cells plus offsets in tenths.
  if ( uArtA12.x > 0.5 ) return millosLatticeHash( ivec3( floor( p * 10.0 + 0.5 ) ) );
  // ART A12: this hash goes when A12 is on for good. See surfaceClose.ts.
  p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) );
  p *= 17.0;
  return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}

// A fixed orthonormal rotation applied to every sample position.
//
// THIS IS A FIX, NOT A FLOURISH. Value-noise cell boundaries are axis-aligned
// planes, and a SLENDER member samples a one-dimensional slice through them: a
// 0.15 m lamp post crossing a 0.55 m field picks up one near-constant value per
// cell along its length, so the post renders as a stack of hard light and dark
// blocks perpendicular to its axis - measured, in receiving-on.png, on the first
// capture of this treatment. Rotating the sample basis makes those boundaries
// oblique to the world axes and to the post, which is far less legible; the
// second octave below does the rest. The matrix is orthonormal (det 1) so it
// rotates the field without rescaling its frequency.
const mat3 surfBasis = mat3(
  0.879776, -0.075342, 0.469380,
  0.349864, 0.771090, -0.531992,
  -0.321854, 0.632253, 0.704746
);

// Value noise with a smoothstep fade, which is C1 continuous across cell
// boundaries. That matters here beyond looks: the relief term differentiates
// this function, and a C0 field would put a visible crease on every cell edge.
float surfNoise( vec3 p ) {
  if ( uArtA12.x > 0.5 ) return millosLatticeNoise( p );
  // ART A12: the rest goes when A12 is on for good.
  vec3 cell = floor( p );
  vec3 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  float n000 = surfHash( cell );
  float n100 = surfHash( cell + vec3( 1.0, 0.0, 0.0 ) );
  float n010 = surfHash( cell + vec3( 0.0, 1.0, 0.0 ) );
  float n110 = surfHash( cell + vec3( 1.0, 1.0, 0.0 ) );
  float n001 = surfHash( cell + vec3( 0.0, 0.0, 1.0 ) );
  float n101 = surfHash( cell + vec3( 1.0, 0.0, 1.0 ) );
  float n011 = surfHash( cell + vec3( 0.0, 1.0, 1.0 ) );
  float n111 = surfHash( cell + vec3( 1.0, 1.0, 1.0 ) );
  return mix(
    mix( mix( n000, n100, f.x ), mix( n010, n110, f.x ), f.y ),
    mix( mix( n001, n101, f.x ), mix( n011, n111, f.x ), f.y ),
    f.z
  );
}

// Two octaves at a NON-INTEGER ratio, so no two cell lattices ever line up and
// the field has no single dominant feature size to read as a pattern. One octave
// on its own is what produced the blocked lamp post; 2.17 rather than 2.0 keeps
// the second lattice from landing on the first every other cell.
float surfFbm( vec3 p ) {
  return surfNoise( p ) * 0.65 + surfNoise( p * 2.17 + vec3( 11.3, 5.7, 17.1 ) ) * 0.35;
}

// three's own perturbNormalArb, inlined: bumpmap_pars_fragment only reaches the
// shader when USE_BUMPMAP is defined, and defining that would require a bump
// texture and its UVs - which is the whole thing this module exists to avoid.
// Screen-space derivatives of an analytic height need neither.
//
// THE RESULT IS GUARDED, AND THE GUARD IS LOAD-BEARING. This runs after
// <alphatest_fragment>, and GLSL leaves a derivative undefined once a fragment
// of its 2x2 quad has been discarded. A leaf atlas is nearly all cutout edge, so
// on a driver that returns zero there (NVIDIA through ANGLE's GL backend) the
// determinant and the gradient are both zero, and normalize( vec3( 0.0 ) ) is
// NaN: every tree crown, hedge and grass tuft shaded solid black on a Tesla T4
// (2026-12-08), while Apple GPUs, which keep discarded fragments running as
// helpers, drew the same frame correctly. A zero or NaN result now returns the
// normal it was given. Elsewhere the value is unchanged.
vec3 surfPerturbNormal( vec3 surfPos, vec3 surfNorm, vec2 dHdxy ) {
  vec3 sigmaX = dFdx( surfPos );
  vec3 sigmaY = dFdy( surfPos );
  vec3 R1 = cross( sigmaY, surfNorm );
  vec3 R2 = cross( surfNorm, sigmaX );
  float det = dot( sigmaX, R1 ) * ( gl_FrontFacing ? 1.0 : -1.0 );
  vec3 grad = sign( det ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
  vec3 surfBent = abs( det ) * surfNorm - grad;
  float surfBentSq = dot( surfBent, surfBent );
  // A NaN fails this comparison too, so it takes the same way out.
  return surfBentSq > 0.0 ? surfBent * inversesqrt( surfBentSq ) : surfNorm;
}
${AGEING_PARS_GLSL}
`;

/**
 * Injected AFTER `<normal_fragment_maps>`, which is the first point in
 * `meshphysical_frag` where the shading `normal` exists and still early enough
 * that `diffuseColor`, `roughnessFactor` and `metalnessFactor` are all live -
 * `<lights_physical_fragment>` consumes them further down. `<color_fragment>`
 * has already applied the merged batch's per-vertex tint, so `diffuseColor` at
 * this point is the real albedo of the surface and the treatment modulates it
 * rather than replacing it.
 *
 * BRANCHLESS on `uSurfStrength`, on purpose. A `if ( uSurfStrength > 0.0 )`
 * wrapper would make the A/B arms differ in shader cost as well as in pixels,
 * and the whole value of the toggle is that it changes exactly one thing.
 */
const num3 = (v: number) => v.toFixed(3);
const C = SHEEN_CLASSES;
/** The six classes' weights (they sum to 1), from the authored values. See SHEEN_CLASSES. */
const SHEEN_CLASS_GLSL = /* glsl */ `
  float surfSpecF90 = 1.0;
  float surfShK = surfKill * clamp( uMatSheen, 0.0, 1.0 ) * uSurfClass.w;
  // The class is read from the AUTHORED values (material colour times the
  // batch's vertex tint, the roughness and metalness uniforms), never from
  // what a map made of them: per texel, an atlas or roughness map crossing a
  // class edge flipped neighbouring texels between enamel and matt and drew
  // dark chevrons on the milling door pier (two blind readers, v22). Every edge is
  // a smoothstep, so two near-identical materials never land far apart.
  vec3 surfA0 = diffuse;
  #if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
    surfA0 *= vColor.rgb;
  #endif
  float surfR0 = roughness;
  // The mapped roughness is still what each class's range maps, per texel:
  // the ranges are continuous, so a map's variation is compressed, never cut.
  float surfRMap = roughnessFactor;
  float surfA0Max = max( max( surfA0.r, surfA0.g ), surfA0.b );
  float surfA0Sat = ( surfA0Max - min( min( surfA0.r, surfA0.g ), surfA0.b ) ) / max( surfA0Max, 1e-4 );
  float surfA0Luma = dot( surfA0, vec3( 0.2126, 0.7152, 0.0722 ) );
  // Earth tones run red over green over blue; foliage greens run green over red.
  float surfA0Earth = smoothstep( -0.02, 0.02, surfA0.r - surfA0.g ) * smoothstep( -0.02, 0.02, surfA0.g - surfA0.b );
  float surfA0Leaf = smoothstep( -0.02, 0.02, surfA0.g - surfA0.r * 1.25 ) * smoothstep( -0.02, 0.02, surfA0.g - surfA0.b );
  float surfClsMetal = smoothstep( 0.35, 0.65, metalness );
  float surfClsD = 1.0 - surfClsMetal;
  float surfClsRubber = surfClsD * ( 1.0 - smoothstep( 0.02, 0.05, surfA0Luma ) )
    * ( 1.0 - smoothstep( 0.3, 0.6, surfA0Sat ) ) * smoothstep( 0.55, 0.7, surfR0 );
  surfClsD -= surfClsRubber;
  float surfClsTimber = surfClsD * surfA0Earth
    * smoothstep( 0.15, 0.3, surfA0Sat ) * ( 1.0 - smoothstep( 0.16, 0.3, surfA0Luma ) );
  surfClsD -= surfClsTimber;
  float surfClsCoat = surfClsD * smoothstep( 0.25, 0.5, surfA0Sat ) * ( 1.0 - surfA0Leaf )
    * ( 1.0 - smoothstep( 0.3, 0.45, surfA0Luma ) * ( 1.0 - smoothstep( 0.75, 0.9, surfA0Sat ) ) );
  float surfClsPlain = surfClsD - surfClsCoat;
  float surfClsMineral = surfClsPlain * max( uSurfClass.x, smoothstep( 0.6, 0.75, surfR0 ) )
    * ( 1.0 - uSurfClass.z );
  // Kerb and road paint: a rough coat on a mineral profile is the concrete under it.
  float surfClsKerb = surfClsCoat * uSurfClass.x * smoothstep( 0.55, 0.7, surfR0 );
  surfClsCoat -= surfClsKerb;
  surfClsPlain += surfClsKerb;
  surfClsMineral += surfClsKerb;
  float surfClsRim = 1.0 - surfShK * ( surfClsMineral + surfClsRubber + surfClsTimber + surfClsCoat * uSurfClass.y );
  float surfClsRimMetal = 1.0 - surfShK * ( 1.0 - surfClsMetal );
`;
const sheenRange = (k: { lo: number; hi: number }) =>
  `mix( ${num3(k.lo)}, ${num3(k.hi)}, surfRMap )`;
/** A coat's range, kneed at COAT_KNEE: enamel below it, matt paint above. */
const coatRange = (k: { lo: number; hi: number }, knee: number) =>
  `( surfRMap < ${num3(COAT_KNEE.at)} ? mix( ${num3(k.lo)}, ${num3(knee)}, surfRMap / ${num3(COAT_KNEE.at)} )
      : mix( ${num3(knee)}, ${num3(k.hi)}, ( surfRMap - ${num3(COAT_KNEE.at)} ) / ${num3(1 - COAT_KNEE.at)} ) )`;
/** Inside the FINISH branch: the class roughness and grazing rise. */
const SHEEN_FINISH_GLSL = /* glsl */ `
    if ( surfShK > 0.0 ) {
      float surfClsPaint = surfClsPlain - surfClsMineral;
      float surfClsTarget = surfClsMetal * ${sheenRange(C.metal)}
        + surfClsRubber * ${sheenRange(C.rubber)}
        + surfClsTimber * ${sheenRange(C.timber)}
        + surfClsCoat * mix( ${coatRange(C.coat, COAT_KNEE.roughness)},
          ${coatRange(C.plastic, 0.56)}, uSurfClass.y )
        + surfClsMineral * ${sheenRange(C.mineral)}
        + surfClsPaint * clamp( surfRMap, ${num3(C.paint.lo)}, ${num3(C.paint.hi)} );
      float surfClsVar = ( surfMesoRaw - 0.5 ) * surfNear * ( 0.06 + 0.06 * surfClsCoat + 0.12 * surfClsMetal )
        + surfMacro * uSurfFinish.y;
      float surfClsGloss = surfClsCoat * uSurfFinish.z * ( 1.0 - surfDose ) * surfFinOpen;
      float surfClsR = surfRoughPre - surfRMap + surfClsTarget * ( 1.0 - surfClsGloss ) + 0.2 * surfChalk + surfClsVar;
      roughnessFactor = mix( roughnessFactor, clamp( surfClsR, 0.06, 1.0 ), surfShK );
      // Paint and plastic are metalness 0 (F0 0.04): the 0.02-0.08 authored on
      // tanks, the bin and the jack put F0 near 0.1 and tinted their sheen.
      metalnessFactor *= 1.0 - surfShK * ( 1.0 - surfClsMetal );
      surfSpecF90 = mix( 1.0, surfClsMineral * ${num3(C.mineral.f90)} + surfClsRubber * ${num3(C.rubber.f90)}
        + surfClsTimber * ${num3(C.timber.f90)} + surfClsMetal + surfClsCoat + surfClsPaint, surfShK );
    }
`;
const FRAGMENT_BODY = /* glsl */ `
  float surfKill = clamp( uSurfStrength, 0.0, 1.0 );
${SHEEN_CLASS_GLSL}
  vec3 surfField = surfBasis * mix( vSurfWorld, vSurfObject, uSurfSpan.w );
  float surfViewDist = length( vViewPosition );

  float surfMacro = surfNoise( surfField * uSurfSpan.z ) - 0.5;
  float surfNear = 1.0 - smoothstep( uSurfDetail.w * 0.45, uSurfDetail.w, surfViewDist );
  float surfMesoRaw = surfFbm( surfField * uSurfDetail.y );
  // A grazing road or a distant roof can cover several noise cells per
  // pixel even while the camera is inside the distance fade.
  vec3 surfFoot = fwidth( surfField ) * uSurfDetail.y;
  surfNear *= 1.0 - smoothstep( 0.16, 0.54, max( surfFoot.x, max( surfFoot.y, surfFoot.z ) ) );
  float surfMeso = ( surfMesoRaw - 0.5 ) * surfNear;
  vec2 surfWeaveSlope = vec2( 0.0 );
  if ( uSurfFibre.x > 0.0 && uArtA12.y > 0.5 ) {
${CLOTH_WEAVE_GLSL}
  } else if ( uSurfFibre.x > 0.0 ) {
    // ART A12: this branch goes when A12 is on for good.
    // Workwear twill on the rest pose. Fade the diagonal before the
    // threads become a pixel wide, including on foreshortened sleeves.
    float yarn = dot( vSurfObject, vec3( 64.0, 83.0, -58.0 ) ) + surfMesoRaw;
    float resolved = 1.0 - smoothstep( 0.13, 0.36, fwidth( yarn ) );
    float fibre = cos( yarn * 6.2831853 );
    surfWeaveSlope = vec2( dFdx( fibre ), dFdy( fibre ) ) * resolved * surfNear;
    surfMeso += 0.14 * fibre * resolved * surfNear;
  }

  // How much this fragment faces the sky, and how much it faces sideways. The
  // two soiling terms are geometric OPPOSITES and were originally allowed to
  // stack, which is what turned the 60 m truck apron into a sand beach on the
  // first capture: a ground-level horizontal surface saturated BOTH the
  // splash-from-the-floor gradient and the settled-dust mask at once, replacing
  // about half its albedo with dirt colours and flattening its local contrast
  // (measured: receiving lost 8% of its contrast while 44% of the frame moved).
  float surfUp = clamp( vSurfNormalW.y, 0.0, 1.0 );
  surfUp *= surfUp;
  float surfSide = 1.0 - surfUp;

  // GRIME is splash thrown UP A WALL, so it belongs on the vertical component.
  // A floor does not collect a gradient of its own dirt; it is the source of it.
  float surfHeight = vSurfWorld.y - uSurfSpan.x;
  float surfGround = 1.0 - smoothstep( 0.0, uSurfSpan.y, surfHeight );
  surfGround *= surfGround * surfSide;
  float surfGrime = clamp( surfGround * uSurfMask.x * ( 0.55 + 0.9 * surfMesoRaw ), 0.0, 1.0 ) * surfKill;

  // DUST settles on LEDGES, so it is gated off the ground plane itself and
  // rises to full over the first metre. That keeps it working at any height -
  // sills, crate lids, walkway decks, the factory roof - which is the whole
  // reason it is the datum-free term, while leaving the yard surface to be
  // varied by the macro and meso fields rather than repainted by dirt.
  float surfLedge = smoothstep( 0.12, 1.0, surfHeight );
  float surfDust = clamp( surfUp * surfLedge * uSurfMask.y * ( 0.5 + surfMesoRaw ), 0.0, 1.0 ) * surfKill;

  float surfFacing = min( abs( dot( normalize( vViewPosition ), normal ) ), 1.0 );
  float surfEdge = pow( 1.0 - surfFacing, 4.0 ) * uSurfMask.z * surfKill;

  float surfTone = ( surfMacro * uSurfMask.w + surfMeso * uSurfDetail.x ) * 2.0 * surfKill;
  diffuseColor.rgb *= clamp( 1.0 + surfTone, 0.3, 1.7 );
  diffuseColor.rgb = mix( diffuseColor.rgb, uSurfGrime, surfGrime );
  diffuseColor.rgb = mix( diffuseColor.rgb, uSurfDust, surfDust );
  diffuseColor.rgb = mix( diffuseColor.rgb, uSurfBare, surfEdge );
  // KERB PAINT WEAR (matClassTone, see CLASS_TONE): chipped through to the
  // concrete in ragged flakes, most on the trodden top. Branches on the kerb
  // weight, so the yard ground and every other surface skip the extra noise.
  float surfCtK = surfKill * clamp( uMatClassTone, 0.0, 1.0 ) * uSurfClass.w * surfClsKerb * surfNear
    * ( 1.0 - smoothstep( ${num3(CLASS_TONE.kerbHeight)}, ${num3(CLASS_TONE.kerbHeight + 0.3)}, surfHeight ) );
  if ( surfCtK > 0.0 ) {
    float surfChipN = surfNoise( surfField * uSurfDetail.y * ${num3(CLASS_TONE.chipScale)} );
    float surfChip = smoothstep( ${num3(CLASS_TONE.wornFrom)}, ${num3(CLASS_TONE.wornTo)},
      surfMesoRaw * 0.55 + surfChipN * 0.45 + ${num3(CLASS_TONE.topBias)} * surfUp );
    diffuseColor.rgb = mix( diffuseColor.rgb, uSurfBare, surfCtK * surfChip );
  }

  // Poured hardstanding only (concreteSlab.ts). A UNIFORM branch, so the
  // derivatives inside it are defined; every other profile skips it whole.
  float surfHardHeight = 0.0;
  float surfHardRough = 0.0;
  if ( uSurfSlab.x > 0.0 ) {
    // World XZ for the yards (their joints meet the terrain's), object rest
    // space for a profile that asks for it (a pad's joints from its centre).
    vec2 surfSlabXZ = mix( vSurfWorld, vSurfObject, uSurfSpan.w ).xz;
    vec4 surfSlab = millosConcreteSlab( surfSlabXZ, uSurfSlab.x, uSurfSlab.w );
    float surfSlabTone = surfSlab.y * uSurfSlab.z + surfSlab.w * uSurfSlab.z * 1.4;
    float surfSlabDark = max( surfSlab.x * uSurfSlab.y, surfSlab.z * 0.08 );
    diffuseColor.rgb *= 1.0 + ( surfSlabTone - surfSlabDark * surfUp ) * surfKill;
    // The worked surface (matHardstanding): oil, repairs, cracks, chips,
    // gullies, per-pour roughness, and the joint cut as a groove the raking
    // sun can find.
    vec3 surfHardTint;
    millosHardstandingWear( surfSlabXZ, uSurfSlab.x, surfHardTint, surfHardRough, surfHardHeight );
    float surfHardK = surfKill * clamp( uMatHardstanding, 0.0, 1.0 ) * surfUp;
    diffuseColor.rgb *= mix( vec3( 1.0 ), surfHardTint, surfHardK );
    surfHardRough *= surfHardK;
    surfHardHeight = ( surfHardHeight - surfSlab.x * 0.006 ) * surfHardK;
  }

  // Ribs: deck profile or plough furrows (uniform branch, as above). A trapezoid: crown
  // over the middle of each pitch, steep webs, flat trough. The relief joins
  // the meso bump below; the trough also takes a cavity tone, because under
  // the hall's soft fill a normal alone barely shades. Faded by the pixel
  // footprint before the pitch can alias.
  float surfRibHeight = 0.0;
  if ( uSurfDeck.x > 0.0 && uSurfRib.y > 0.5 ) {
    // Box-filtered (opt-in, a uniform branch): the trapezoid's exact mean over
    // the pixel footprint, in pitches. Full profile while a pitch spans pixels,
    // its mean once it does not; the tone swings about that mean, so distance
    // never shifts the surface's average albedo.
    //
    // A box filter is not a low-pass, though: past ~2.5 px a pitch what it
    // leaves still aliases (RIB_NYQUIST_FADE), so the swing about the mean is
    // faded out before Nyquist. uSurfRib.z > 0 swaps the trapezoid for a thin
    // seam that many pitches wide (a membrane lap), filtered the same way.
    float surfRibU = mix( vSurfWorld.x, vSurfWorld.z, uSurfDeck.z ) / uSurfDeck.x;
    float surfRibW = max( fwidth( surfRibU ), 1e-4 );
    float surfRib;
    float surfRibMean;
    float surfRibFrom = ${RIB_NYQUIST_FADE.from.toFixed(2)};
    float surfRibTo = ${RIB_NYQUIST_FADE.to.toFixed(2)};
    if ( uSurfRib.z > 0.0 ) {
      surfRib = ( surfSeamIntegral( surfRibU + 0.5 * surfRibW, uSurfRib.z )
        - surfSeamIntegral( surfRibU - 0.5 * surfRibW, uSurfRib.z ) ) / surfRibW;
      surfRibMean = 1.0 - uSurfRib.z;
      surfRibFrom = ${SEAM_NYQUIST_FADE.from.toFixed(2)};
      surfRibTo = ${SEAM_NYQUIST_FADE.to.toFixed(2)};
    } else {
      surfRib = ( surfRibIntegral( surfRibU + 0.5 * surfRibW )
        - surfRibIntegral( surfRibU - 0.5 * surfRibW ) ) / surfRibW;
      surfRibMean = ${RIB_PROFILE_MEAN.toFixed(2)};
    }
    float surfRibKeep = 1.0 - smoothstep( surfRibFrom, surfRibTo, surfRibW ) * uSurfRibNyquist;
    float surfRibDev = ( surfRib - surfRibMean ) * surfRibKeep;
    surfRibHeight = ( surfRibMean + surfRibDev ) * uSurfDeck.y * surfKill;
    diffuseColor.rgb *= 1.0 + surfRibDev * uSurfRib.x * surfKill;
  } else if ( uSurfDeck.x > 0.0 ) {
    float surfRibCoord = mix( vSurfWorld.x, vSurfWorld.z, uSurfDeck.z );
    float surfRibT = fract( surfRibCoord / uSurfDeck.x );
    float surfRib = smoothstep( 0.1, 0.24, surfRibT ) - smoothstep( 0.56, 0.7, surfRibT );
    float surfRibFade = 1.0 - smoothstep( uSurfDeck.x * 0.12, uSurfDeck.x * 0.35, fwidth( surfRibCoord ) );
    if ( uSurfFibre.z > 0.0 ) {
      // Colour the clods without rounding off the steep sides of each rut.
      diffuseColor.rgb *= 1.0 + ( vec3( 0.16, 0.115, 0.075 ) * ( surfRib - 0.5 )
        + vec3( 0.42, 0.38, 0.30 ) * surfMeso ) * surfRibFade * surfKill;
    }
    surfRibHeight = surfRib * uSurfDeck.y * surfRibFade * surfKill;
    diffuseColor.rgb *= 1.0 - ( 1.0 - surfRib ) * 0.14 * surfRibFade * surfKill;
  }

  // Capped below 1. Whatever the profile asks for, a surface never loses ALL of
  // its authored albedo and roughness to dirt: at 1.0 the material stops being
  // the material and the tonal design of the scene goes with it.
  float surfSoiled = min( surfGrime + surfDust, 0.55 );
  roughnessFactor = clamp(
    roughnessFactor + surfMeso * uSurfDetail.x * 1.4 * surfKill + surfHardRough,
    0.04,
    1.0
  );
  roughnessFactor = mix( roughnessFactor, 0.95, surfSoiled );
  // Only hard substrates expose polished edges. The previous shared
  // Fresnel path was turning wool and skin into conductors at grazing angles.
  float surfHardEdge = surfEdge * ( 1.0 - min( uSurfFibre.x, 1.0 ) - uSurfFibre.y - uSurfRib.w );
  roughnessFactor = clamp( mix( roughnessFactor, 0.32, surfHardEdge * surfClsRim ), 0.04, 1.0 );
  metalnessFactor = clamp( mix( metalnessFactor, 1.0, surfHardEdge * 0.5 * surfClsRimMetal ), 0.0, 1.0 );
${AGEING_BODY_GLSL}
  float surfRoughPre = roughnessFactor;

  // FINISH (matFinish): what sun and shelter do to a coat, and a highlight
  // that breaks up. See WorldSurfaceProfile.bleach. A uniform branch.
  if ( dot( uSurfFinish, vec4( 1.0 ) ) > 0.0 ) {
    float surfFinK = surfKill * clamp( uMatFinish, 0.0, 1.0 );
    // PAINT, read from the albedo this fragment actually has. The batcher's
    // profile is colour-blind and roughness-led, so a navy dock platform
    // authored at 0.8 arrives as 'masonry' beside the concrete it stands on.
    // The merged tint rides the vertex colour, so per fragment the two are
    // told apart here: concrete, render, tarmac and steel greys are near
    // neutral; a coat is saturated. Earth tones (dark, red over green over
    // blue: timber, brick, terracotta, rust) and foliage greens are left
    // alone, so only a coat takes the semi-gloss enamel finish.
    vec3 surfCoat = diffuseColor.rgb;
    float surfCoatMax = max( max( surfCoat.r, surfCoat.g ), surfCoat.b );
    float surfCoatSat = ( surfCoatMax - min( min( surfCoat.r, surfCoat.g ), surfCoat.b ) )
      / max( surfCoatMax, 1e-4 );
    float surfCoatLuma = dot( surfCoat, vec3( 0.2126, 0.7152, 0.0722 ) );
    float surfEarthy = step( surfCoat.g, surfCoat.r ) * step( surfCoat.b, surfCoat.g )
      * ( 1.0 - smoothstep( 0.12, 0.3, surfCoatLuma ) );
    float surfLeafy = step( surfCoat.r * 1.25, surfCoat.g ) * step( surfCoat.b, surfCoat.g );
    // Pale pastels are limewash and masonry paint (the village's render),
    // which stay matte; a pale coat keeps the enamel only when it is as
    // saturated as safety yellow.
    float surfPastel = smoothstep( 0.3, 0.45, surfCoatLuma ) * ( 1.0 - smoothstep( 0.75, 0.9, surfCoatSat ) );
    float surfPaint = smoothstep( 0.25, 0.5, surfCoatSat ) * ( 1.0 - surfEarthy ) * ( 1.0 - surfLeafy )
      * ( 1.0 - surfPastel );
    roughnessFactor = mix(
      roughnessFactor,
      min( roughnessFactor, 0.4 + 0.14 * surfMesoRaw ),
      surfPaint * uSurfFinish.w * surfFinK
    );
    float surfFinOpen = surfRainSheltered( vSurfWorld + vSurfNormalW * 0.35 ) ? 0.0 : 1.0;
    // Sun dose: up faces most, then faces turned to site south (+Z, 20 deg).
    float surfSouth = clamp( dot( vSurfNormalW, vec3( 0.342, 0.0, 0.94 ) ), 0.0, 1.0 );
    float surfDose = clamp( 0.6 * surfUp + 0.5 * surfSouth, 0.0, 1.0 ) * surfFinOpen;
    // Chalking is patchy: the meso field decides where the coat went first.
    float surfChalk = surfDose * uSurfFinish.x * ( 0.55 + 0.9 * surfMesoRaw ) * surfFinK;
    float surfLuma = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
    vec3 surfFaded = mix( vec3( surfLuma ), diffuseColor.rgb, 0.55 ) * 1.12 + 0.012;
    // Capped under the white-paint ceiling (#d6d6d1, linear ~0.67, D-124):
    // a chalked coat is never brighter than the best white the handbook allows.
    diffuseColor.rgb = mix( diffuseColor.rgb, min( surfFaded, vec3( 0.64 ) ), clamp( surfChalk, 0.0, 0.7 ) );
    // A sheltered coat keeps its gloss; an exposed one goes chalky.
    roughnessFactor *= 1.0 - uSurfFinish.z * ( 1.0 - surfDose ) * surfFinK;
    roughnessFactor += 0.2 * surfChalk;
    // Highlights break up over metres (patch repaints, polish, wash) and
    // over the meso scale (orange peel, rubbing), so a broad sheen is never
    // one flat value across a wall.
    roughnessFactor += ( surfMacro * 1.0 + ( surfMesoRaw - 0.5 ) * 0.5 * surfNear )
      * uSurfFinish.y * surfFinK;
    roughnessFactor = clamp( roughnessFactor, 0.06, 1.0 );
${SHEEN_FINISH_GLSL}
  }

${EDGE_BODY_GLSL}

  // uSurfDetail.z is METRES of bump amplitude, not a 0-1 strength: dHdxy has to
  // arrive in the same length units as surfPerturbNormal's surf_pos, which is
  // view-space metres. See WorldSurfaceProfile.reliefMetres for the frame that
  // proved it.
  vec2 surfDh = vec2( dFdx( surfMesoRaw ), dFdy( surfMesoRaw ) )
    * ( uSurfDetail.z * surfNear * surfKill )
    * ( 1.0 + 0.38 * uSurfDepth * ( 1.0 - smoothstep( 0.074, 0.105, uSurfDetail.z * uSurfDetail.y ) ) )
    + vec2( dFdx( surfRibHeight ), dFdy( surfRibHeight ) )
    + vec2( dFdx( surfHardHeight ), dFdy( surfHardHeight ) )
    + vec2( dFdx( surfEdgeHeight ), dFdy( surfEdgeHeight ) );

  surfDh += surfWeaveSlope * ( 0.00014 * surfKill );
  // Dust settles in the shallow troughs of the same metre-scale field.
  // The normal and the cavity fade out together below pixel resolution.
  float cavity = uSurfDepth * surfNear * surfKill * ( 1.0 - smoothstep( 0.25, 0.5, surfMesoRaw ) );
  diffuseColor.rgb *= 1.0 - 0.095 * cavity;
  roughnessFactor = mix( roughnessFactor, 1.0, 0.085 * cavity );
  normal = surfPerturbNormal( -vViewPosition, normal, surfDh );
  // ART D13: chips and pores by your feet (groundGrain.ts), where a pixel can hold them.
  float surfGrainPx = max( surfFoot.x, max( surfFoot.y, surfFoot.z ) ) / uSurfDetail.y;
  if ( uGroundGrain > 0.0 && uSurfFibre.z > 1.5 && surfUp > 0.8 && surfGrainPx < 0.014 ) {
    vec3 surfGrainTint;
    float surfGrainRough;
    vec2 surfGrainSlope;
    millosGroundGrain( vSurfWorld.xz, uSurfFibre.z, surfGrainPx, surfGrainTint, surfGrainRough, surfGrainSlope );
    diffuseColor.rgb *= mix( vec3( 1.0 ), surfGrainTint, uGroundGrain );
    roughnessFactor = clamp( roughnessFactor + surfGrainRough * uGroundGrain, 0.04, 1.0 );
    surfGrainSlope *= uGroundGrain;
    normal = normalize( normal - mat3( viewMatrix ) * vec3( surfGrainSlope.x, 0.0, surfGrainSlope.y ) );
  }
  // Independent of the static finish kill switch and evaluated in world space.
  float surfPuddleMask = 0.0;
  float surfWetFilm = 0.0;
  float surfWetFoot = 0.0;
  #if defined( SURF_RAINED ) && SURF_RAINED > 1
  // Derivatives need uniform control flow, so the pixel's size is taken here.
  if ( uWetLook > 0.5 && uSurfWeatherWetness > 0.0 ) {
    vec2 surfWetFw = fwidth( vSurfWorld.xz );
    surfWetFoot = max( surfWetFw.x, surfWetFw.y );
  }
  #endif
  if ( uSurfWeatherStrength > 0.0 && uSurfWeatherWetness > 0.0 && !surfRainSheltered( vSurfWorld ) ) {
    vec3 surfDryAlbedo = diffuseColor.rgb;
    float surfDryRough = roughnessFactor;
    surfWetGround( diffuseColor.rgb, roughnessFactor );
    float surfWetFlat = smoothstep( 0.72, 0.94, vSurfNormalW.y );
    if ( uWetLook > 0.5 ) {
      // Rain as wetGround.ts has it. Level stone and concrete soak and wear a
      // thin film; ground that keeps water (uSurfBevel.w) also pools it.
      #ifdef SURF_RAINED
      #if SURF_RAINED > 1
      if ( surfWetFlat * uSurfClass.x > 0.0 ) {
        surfWetFilm = surfWetFlat * uSurfClass.x * smoothstep( 0.15, 0.78, uSurfWeatherWetness );
        millosWetSoak( surfDryAlbedo, 1.0, 0.0, uSurfWeatherWetness );
        diffuseColor.rgb = mix( diffuseColor.rgb, surfDryAlbedo, surfWetFlat * uSurfClass.x );
        float surfWetHold = uSurfBevel.w * ( 1.0 - uSurfSpan.w );
        float surfWetSlab = step( 0.001, uSurfSlab.x );
        float surfWetSunk = millosWetUneven( surfWetHold, surfWetSlab );
        float surfWetLoose = step( 0.7, surfWetHold ) * step( surfWetHold, 0.85 ) * ( 1.0 - surfWetSlab );
        vec2 surfPools = millosWetPools( vSurfWorld.xz, surfWetFoot, uSurfWeatherWetness,
          surfWetHold, surfWetSlab );
${
  RAINED_WALLS
    ? `        if ( abs( uSurfBevel.w - ${WET_FLAGS.hold.toFixed(2)} ) < 0.004 && vSurfFlag.x > 3.5 ) {
          surfPools = millosWetFlags( vSurfWorld.xz, vSurfFlag, surfWetFoot, uSurfWeatherWetness );
          diffuseColor.rgb *= millosWetFlagKeep( vSurfFlag.x, surfPools.y, uSurfWeatherWetness );
        }`
    : ''
}
        surfPuddleMask = surfPools.x * surfWetFlat;
        surfDryRough *= mix( 1.0, mix( WET_FILM_ROUGHNESS, WET_FLAG_ROUGHNESS,
          surfWetSunk * ( 1.0 - surfWetLoose ) ), surfWetFilm );
        surfDryRough = mix( surfDryRough, min( surfDryRough, WET_MARGIN_ROUGHNESS ), surfPools.y );
        // Gravel and cobble (0.8 in markWetGround) drain, so no sheet lies over them to shine.
        // Flags shed most of it down their joints.
        surfWetFilm *= ( 1.0 - ${RAINED_WALLS ? '0.20' : '0.45'} * surfWetSunk ) * ( 1.0 - 0.9 * surfWetLoose );
        roughnessFactor = mix( roughnessFactor, surfDryRough, surfWetFlat * uSurfClass.x );
        diffuseColor.rgb *= 1.0 - WET_BED_SHADE * surfPuddleMask;
        roughnessFactor = mix( roughnessFactor, 0.05, surfPuddleMask );
        normal = normalize( mix( normal, nonPerturbedNormal, surfPuddleMask ) );
      } else
      #endif
      if ( uSurfRib.w > 0.0 ) {
        // Long grass wets as the sward under it does: darker, never varnished.
        millosWetSoak( surfDryAlbedo, 1.0, 1.0, uSurfWeatherWetness );
        diffuseColor.rgb = surfDryAlbedo;
        roughnessFactor = surfDryRough;
      }${WET_STEEP_GLSL}
${
  RAINED_WALLS
    ? `      #else
      // Walls, roofs, boards: rainCoat.ts.
      diffuseColor.rgb = surfDryAlbedo;
      roughnessFactor = surfDryRough;
      millosRainCoat( diffuseColor.rgb, roughnessFactor, vSurfWorld, vSurfNormalW, uSurfWeatherWetness );`
    : ''
}
      #endif
    } else {
    // ART A8: this branch goes when A8 is on for good.
    // Horizontal rain-puddle pooling & wet-film sheen: upward-facing aprons,
    // paving, cobbles, and flat roofs collect smooth specular puddles that
    // flatten micro-relief and catch elongated golden lamp, Mill curtain-wall,
    // and midnight-storm sky reflections.
    float surfPuddleFlat = smoothstep( 0.72, 0.94, vSurfNormalW.y );
    if ( surfPuddleFlat > 0.0 ) {
      surfWetFilm = surfPuddleFlat * smoothstep( 0.15, 0.78, uSurfWeatherWetness );
      float surfPuddleField = surfNoise( vSurfWorld * 0.12 + vec3( 4.2, 0.0, 9.7 ) ) * 0.55
        + surfNoise( vSurfWorld * 0.32 + vec3( 13.1, 0.0, 2.8 ) ) * 0.30
        + surfNoise( vSurfWorld * 0.85 + vec3( 7.4, 0.0, 19.3 ) ) * 0.15;
      float surfPuddle = smoothstep( 0.42 - 0.14 * uSurfWeatherWetness, 0.74 - 0.08 * uSurfWeatherWetness, surfPuddleField )
        * surfPuddleFlat * smoothstep( 0.20, 0.82, uSurfWeatherWetness );
      surfPuddleMask = surfPuddle;
      diffuseColor.rgb *= 1.0 - 0.34 * surfPuddle;
      roughnessFactor = mix( roughnessFactor, 0.05, surfPuddle );
      normal = normalize( mix( normal, nonPerturbedNormal, surfPuddle * 0.90 ) );
    }
    }
  }
${SEASON_ROOFS}`;

const FRAGMENT_ANCHOR = '#include <normal_fragment_maps>';

/**
 * Indoor bounce (`indoorBounce`), after `<lights_fragment_end>`, where the
 * indirect diffuse is complete and still separate from the direct light.
 *
 * NEUTRALISE THE LIGHT, NOT THE PAINT. `reflectedLight.indirectDiffuse` is the
 * fill irradiance TIMES the albedo. The first version mixed that product toward
 * its own luma, which greyed the surface's own colour as well as the grass in
 * the fill: a yellow upstand lit only by fill turned to a dim neutral grey. At
 * 22:00 that grey sat under the display toe (Khronos PBR Neutral, not AgX, and
 * the grade's +0.06 contrast) and the milling camera's aisle barrier rendered
 * (0.3, 0, 0) beside a plain-material band lit at (36, 26, 3) on the same
 * face (r4floor2-med-22).
 * Patched at runtime to the form below, the face read (19.5, 12.2, 0).
 *
 * So the albedo is divided out, the fill alone is pulled toward its
 * luminance, and the albedo goes back on. A neutral fill is left exactly as it
 * was. Every term three adds to `indirectDiffuse` is linear in
 * `material.diffuseContribution` (the Lambert irradiance term and the
 * multiscatter compensation), so the division is exact; the floor on the
 * divisor only guards a black channel, whose product is zero either way.
 * `indoorBounceDiffuse` is the TypeScript mirror.
 */
export function indoorBounceDiffuse(
  reflected: readonly number[],
  albedo: readonly number[],
  weight: number
): number[] {
  const safe = albedo.map((a) => Math.max(a, 1e-4));
  const fill = reflected.map((v, i) => v / safe[i]);
  const luma = 0.2126 * fill[0] + 0.7152 * fill[1] + 0.0722 * fill[2];
  return fill.map((v, i) => (v + (luma - v) * weight) * safe[i]);
}

const BOUNCE_ANCHOR = '#include <lights_fragment_end>';
const BOUNCE_BODY = /* glsl */ `
  if ( uSurfDeck.w > 0.0 ) {
    vec3 surfAlbedo = max( material.diffuseContribution, vec3( 1e-4 ) );
    vec3 surfFill = reflectedLight.indirectDiffuse / surfAlbedo;
    float surfFillLuma = dot( surfFill, vec3( 0.2126, 0.7152, 0.0722 ) );
    reflectedLight.indirectDiffuse = mix(
      surfFill,
      vec3( surfFillLuma ),
      uSurfDeck.w * clamp( uSurfStrength, 0.0, 1.0 )
    ) * surfAlbedo;
  }
  if ( uSurfRib.w > 0.0 ) {
    float surfFoliage = uSurfRib.w * clamp( uSurfStrength, 0.0, 1.0 );
    float surfSunLit = clamp( dot( reflectedLight.directDiffuse, vec3( 0.2126, 0.7152, 0.0722 ) ) * 3.4, 0.0, 1.0 );
    float surfCrownUp = smoothstep( -0.15, 0.78, vSurfNormalW.y );
    float surfLeafRim = pow( 1.0 - clamp( dot( normal, geometryViewDir ), 0.0, 1.0 ), 2.2 );
    reflectedLight.directDiffuse += material.diffuseContribution * vec3( 0.44, 0.50, 0.08 )
      * surfSunLit * ( 0.32 * surfCrownUp + 0.38 * surfLeafRim ) * surfFoliage;
    // The thin edges of bent leaves admit sky even on the unlit face.
    // Preserve the incoming light level: no glow in dark fields.
    vec3 leafScatter = vec3( 0.55, 0.56, 0.23 ) * surfLeafRim * (1.0 - surfSunLit);
    reflectedLight.indirectDiffuse *= 1.0 + surfFoliage
      * (mix( -0.22, 0.13, surfCrownUp ) + leafScatter);
  }
  if ( uSurfFibre.y > 0.0 ) {
    // Diffuse sky return at the terminator. Modulate incident fill, so
    // unlit faces stay dark and the specular eye catches stay crisp.
    float wrap = 1.0 - smoothstep( 0.0, 0.32, dot( reflectedLight.directDiffuse, vec3( 0.2126, 0.7152, 0.0722 ) ) );
    // Diffusion favours the cheek planes; a narrower warm return catches
    // ears and the profile of the nose. The underside stays in shadow.
    float plane = smoothstep( -0.86, 0.36, vSurfNormalW.y );
    float profile = 1.0 - clamp( surfFacing, 0.0, 1.0 );
    vec3 warmth = mix( vec3(0.27, 0.10, 0.06), vec3(0.93, 0.79, 0.71), plane );
    warmth += vec3(0.68, 0.22, 0.13) * profile * profile;
    reflectedLight.indirectDiffuse *= 1.0 + warmth * wrap * surfKill;
  } else if ( uSurfFibre.x > 0.0 ) {
    // Soft fibre sheen from grazing sky, kept separate from the metallic
    // edge wear of railings and from the weave's near-field relief.
    float nap = 1.0 - clamp( surfFacing, 0.0, 1.0 );
    float hem = smoothstep( -0.64, 0.60, vSurfNormalW.y );
    reflectedLight.indirectDiffuse *= 1.0 + surfKill *
      (vec3(0.34,0.41,0.50) * nap * nap + vec3(0.27) * hem);
  }
  if ( uWetLook > 0.5 ) {
    #if defined( SURF_RAINED ) && SURF_RAINED > 1
    if ( surfWetFilm > 0.0 ) {
      // three has already laid the sky on this fragment; what stands in front of it goes over that.
      #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
        vec3 surfWetSky = radiance;
      #elif defined( USE_FOG )
        vec3 surfWetSky = fogColor;
      #else
        vec3 surfWetSky = vec3( 0.032, 0.048, 0.072 );
      #endif
      millosWetMirror(
        vSurfWorld, vec3( 0.0, 1.0, 0.0 ), normalize( geometryViewDir * mat3( viewMatrix ) ),
        surfPuddleMask, surfWetFilm, surfWetFoot, surfWetSky, reflectedLight.indirectSpecular
      );
    }
    #endif${WET_CLOSED_SKY_GLSL && `\n    if ( uSurfWeatherStrength > 0.0 ) ${WET_CLOSED_SKY_GLSL}`}
  } else if ( surfWetFilm > 0.0 || surfPuddleMask > 0.0 ) {
    // ART A8: this branch goes when A8 is on for good.
    #ifdef USE_FOG
      vec3 surfPuddleRaw = max( fogColor, vec3( 0.028, 0.044, 0.068 ) );
    #else
      vec3 surfPuddleRaw = vec3( 0.032, 0.048, 0.072 );
    #endif
    millosWetPuddleReflection(
      vSurfWorld, vSurfNormalW, normal, geometryViewDir,
      surfPuddleMask, surfWetFilm, surfPuddleRaw,
      reflectedLight.directSpecular, reflectedLight.indirectSpecular
    );
  }
`;

/**
 * Dirt has to kill the coat, or it is invisible.
 *
 * A grime tint mixed into `diffuseColor` sits UNDER a clearcoat's specular, so
 * on a coated surface - forklift paint, a moulded hard hat - the surface still
 * reads as showroom-fresh however much dirt is in its albedo.
 * `vehicleSurface.ts` found this on the trucks and reaches into
 * `material.clearcoat` for the same reason; this is that fix, generalised.
 *
 * Injected after `<lights_physical_fragment>`, which is where `material` exists
 * as a `PhysicalMaterial` struct with its clearcoat fields populated. Guarded by
 * USE_CLEARCOAT so the same source compiles on a plain standard material.
 */
const CLEARCOAT_ANCHOR = '#include <lights_physical_fragment>';
const CLEARCOAT_BODY = /* glsl */ `
  // Only where the surface ends up rough: fresh oil, a gully frame and a wet
  // film keep their full Fresnel on a mineral slab.
  float surfSpecMatte = smoothstep( 0.45, 0.75, material.roughness );
  material.specularF90 *= mix( 1.0, surfSpecF90, surfSpecMatte );
  #ifdef USE_CLEARCOAT
    material.clearcoat = mix( material.clearcoat, 0.08, surfSoiled );
    material.clearcoatRoughness = clamp(
      mix( material.clearcoatRoughness, 0.6, surfSoiled ),
      0.0525,
      1.0
    );
  #endif
`;

/**
 * Materials this module can be attached to.
 *
 * `roughnessFactor` and `metalnessFactor` do not exist in `meshbasic_frag` or
 * `meshlambert_frag`, and `<normal_fragment_maps>` is not in the basic shader at
 * all - so on an unlit material the fragment anchor would silently match
 * nothing while the vertex half compiled, giving exactly the inert-with-a-
 * confident-comment outcome this repo keeps paying for. Guarded here instead.
 */
export function canApplyWorldSurface(material: THREE.Material | null | undefined): boolean {
  return Boolean(
    material &&
    (material instanceof THREE.MeshStandardMaterial ||
      material instanceof THREE.MeshPhysicalMaterial)
  );
}

/** The uniform block a profile expands into. Shared by both attachment paths. */
function buildWorldSurfaceUniforms(
  profile: WorldSurfaceProfileName,
  overrides: WorldSurfaceOverrides
): WorldSurfaceUniforms {
  const settings: WorldSurfaceProfile = { ...WORLD_SURFACE_PROFILES[profile], ...overrides };
  // No profile sets `indoorBounce`, so `=== 0` is never true and `weatherWet` alone
  // has never reached a pixel. A8 brings it to the ground and the long grass; the
  // walls and roofs that ask for it stay dry until somebody has looked at them wet.
  // finSky has: `rainCoat.ts`.
  const rained =
    overrides.weatherWet === true &&
    SURFACE_WETNESS.look.value > 0.5 &&
    (overrides.wetPools !== undefined || profile === 'vegetation');
  const coated =
    !rained && RAINED_WALLS && overrides.weatherWet === true && profile !== 'exteriorSlab';
  const weatherWet =
    rained ||
    coated ||
    profile === 'exteriorSlab' ||
    (overrides.weatherWet === true && settings.indoorBounce === 0);
  return {
    uSurfWeatherWetness: rained
      ? RAINED_GROUND
      : coated
        ? RAINED_WORK
        : weatherWet
          ? SURFACE_WETNESS
          : DRY_SURFACE_WEATHER,
    uSurfWeatherStrength: weatherWet ? WORLD_SURFACE_WEATHER_STRENGTH : DRY_SURFACE_WEATHER,
    uSurfDepth: SURFACE_DEPTH,
    uSurfStrength: WORLD_SURFACE_STRENGTH,
    uSurfMask: {
      value: new THREE.Vector4(settings.grime, settings.dust, settings.edge, settings.macro),
    },
    uSurfFibre: {
      value: new THREE.Vector3(
        profile === 'fabric' ? 1 : 0,
        profile === 'skin' ? 1 : 0,
        settings.tilled ? 1 : 0
      ),
      // Whoever sent a still thing out in the rain has said that it stands out of doors.
      outdoors:
        !SEASONS || settings.objectSpace !== 0
          ? 0
          : overrides.snows === 'soil'
            ? 2
            : Number(overrides.weatherWet === true || overrides.snows === true),
    },
    uSurfDetail: {
      value: new THREE.Vector4(
        settings.meso,
        1 / Math.max(1e-4, settings.mesoPeriod),
        settings.reliefMetres,
        Math.max(1, settings.mesoFadeMetres)
      ),
    },
    uSurfSpan: {
      value: new THREE.Vector4(
        settings.datum,
        Math.max(1e-3, settings.grimeHeight),
        1 / Math.max(1e-4, settings.macroPeriod),
        settings.objectSpace
      ),
    },
    uSurfGrime: { value: new THREE.Color(settings.grimeColor) },
    uSurfDust: { value: new THREE.Color(settings.dustColor) },
    uSurfBare: { value: new THREE.Color(settings.bareColor) },
    uSurfSlab: {
      value: new THREE.Vector4(
        settings.slabPitch ?? 0,
        settings.slabJoint ?? 0,
        settings.slabTone ?? 0,
        SLAB_JOINT_WIDTH
      ),
    },
    uSurfDeck: {
      value: new THREE.Vector4(
        settings.ribPeriod ?? 0,
        settings.ribDepth ?? 0,
        settings.ribAxis ?? 0,
        settings.indoorBounce ?? 0
      ),
    },
    uSurfRib: {
      value: new THREE.Vector4(
        settings.ribFilteredTone ?? 0.14,
        settings.ribFilteredTone === undefined ? 0 : 1,
        settings.ribSeamWidth ?? 0,
        settings.foliageTranslucency ?? 0
      ),
    },
    uSurfRibNyquist: RIB_NYQUIST_STRENGTH,
    uSurfAgeing: WORLD_SURFACE_AGEING_STRENGTH,
    uMatHardstanding: HARDSTANDING_STRENGTH,
    uSurfFinish: {
      value: new THREE.Vector4(
        settings.bleach ?? 0,
        settings.roughBreakup ?? 0,
        settings.shelterGloss ?? 0,
        settings.enamel ?? 0
      ),
    },
    uMatFinish: WORLD_SURFACE_FINISH_STRENGTH,
    uSurfBevel: {
      value: new THREE.Vector4(
        settings.edgeRadius ?? 0,
        settings.edgeWearTint ?? 0,
        settings.edgeWearRough ?? 0,
        overrides.wetPools ?? (profile === 'exteriorSlab' ? 1 : 0)
      ),
    },
    uMatEdge: WORLD_SURFACE_EDGE_STRENGTH,
    uSurfClass: {
      value: new THREE.Vector4(
        settings.substrate === 'mineral' ? 1 : 0,
        settings.substrate === 'plastic' ? 1 : 0,
        settings.substrate === 'paint' ? 1 : 0,
        (settings.bleach ?? 0) +
          (settings.roughBreakup ?? 0) +
          (settings.shelterGloss ?? 0) +
          (settings.enamel ?? 0) >
          0
          ? 1
          : 0
      ),
    },
    uMatSheen: WORLD_SURFACE_SHEEN_STRENGTH,
    uMatClassTone: WORLD_SURFACE_CLASS_TONE_STRENGTH,
    uSurfAge: {
      value: new THREE.Vector4(
        settings.streak ?? 0,
        settings.damp ?? 0,
        settings.lichen ?? 0,
        settings.corrosion ?? 0
      ),
    },
    uSurfAgeSpan: {
      value: new THREE.Vector4(
        Math.max(0.1, settings.streakPitch ?? AGEING_SPAN_DEFAULTS.streakPitch),
        Math.max(0.05, settings.dampHeight ?? AGEING_SPAN_DEFAULTS.dampHeight),
        Math.max(0.1, settings.lichenPeriod ?? AGEING_SPAN_DEFAULTS.lichenPeriod),
        Math.max(0.1, settings.corrosionPeriod ?? AGEING_SPAN_DEFAULTS.corrosionPeriod)
      ),
    },
  };
}

/** Give what rain reaches the text that wets it (A8). Nothing with A8 off. */
function defineRained(material: THREE.Material, uniforms: WorldSurfaceUniforms): void {
  if (SURFACE_WETNESS.look.value < 0.5 || uniforms.uSurfWeatherStrength === DRY_SURFACE_WEATHER)
    return;
  // What stands takes its short text without a define, so no program is new.
  if (uniforms.uSurfWeatherWetness === RAINED_WORK) return;
  const grass = uniforms.uSurfClass.value.x === 0;
  material.defines = { ...material.defines, SURF_RAINED: grass ? 1 : 2 };
}

/** The GLSL edit, applied to a shader three is about to compile. */
function injectWorldSurface(
  shader: THREE.WebGLProgramParametersWithUniforms,
  uniforms: WorldSurfaceUniforms,
  worldRest: boolean
): void {
  Object.assign(shader.uniforms, uniforms);
  shader.uniforms.millSurfaceRows = surfaceRows(uniforms);
  shader.uniforms.uWetLook = SURFACE_WETNESS.look;
  shader.uniforms.uGroundGrain = GROUND_GRAIN_STRENGTH;
  bindSeason(shader.uniforms);
  injectCloudShadow(shader);
  const body = worldRest ? VERTEX_BODY_REST : VERTEX_BODY;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
    .replace(VERTEX_ANCHOR, `${VERTEX_ANCHOR}\n${body}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
    .replace(FRAGMENT_ANCHOR, `${FRAGMENT_ANCHOR}\n${FRAGMENT_BODY}`)
    .replace(CLEARCOAT_ANCHOR, `${CLEARCOAT_ANCHOR}\n${CLEARCOAT_BODY}`)
    .replace(BOUNCE_ANCHOR, `${BOUNCE_ANCHOR}\n${BOUNCE_BODY}`);
}

/**
 * Attach the treatment. Returns the same material so it can be used inline.
 *
 * Idempotent: a material that already carries the injection is returned
 * untouched rather than double-wrapped, because the batcher can be asked to
 * re-run over a tree whose materials it already treated.
 */
export function applyWorldSurface<T extends THREE.Material>(
  material: T,
  profile: WorldSurfaceProfileName,
  overrides: WorldSurfaceOverrides = {}
): T {
  if (!canApplyWorldSurface(material)) return material;
  const surfaceMaterial = material as unknown as WorldSurfaceMaterial;
  // Identity, not mere presence. `THREE.Material.copy()` deep-copies userData
  // through `JSON.parse( JSON.stringify( source.userData ) )` while NOT copying
  // `onBeforeCompile` or `customProgramCacheKey`, so a clone of a treated
  // material arrives carrying a JSON GHOST of these uniforms - Colors flattened
  // to `{r,g,b}`, Vector4s to `{x,y,z,w}`, and a detached `{value:1}` where the
  // shared strength object was - and no shader at all. A presence check would
  // read that ghost as "already treated" and leave the clone unfinished and
  // permanently deaf to the A/B toggle. Checking that the recorded strength IS
  // the shared object is the one test a JSON round-trip cannot pass.
  if (surfaceMaterial.userData.millosWorldSurface?.uSurfStrength === WORLD_SURFACE_STRENGTH) {
    // Materials spread from one shared definition also share its `userData`, so a
    // finished sibling's record is not this one's: without the hook, take a copy.
    if (SURFACE_WETNESS.look.value < 0.5 || Object.hasOwn(material, 'onBeforeCompile')) {
      return material;
    }
    material.userData = { ...material.userData };
  }
  // NEVER overwrite someone else's injection. `onBeforeCompile` is a single
  // slot: assigning here would silently delete the floor's expansion-joint
  // relief, the terrain's splat blend, the trailers' ribs or the machines' wear,
  // and every one of those would still report `shaderInjected: true` to the
  // audit afterwards - a swap that no gate in this repo can see. Recorded on
  // userData rather than dropped quietly, so a skip is findable.
  if (
    Object.hasOwn(material, 'onBeforeCompile') ||
    Object.hasOwn(material, 'customProgramCacheKey')
  ) {
    surfaceMaterial.userData.millosWorldSurfaceSkipped = 'already-injected';
    return material;
  }

  const uniforms = buildWorldSurfaceUniforms(profile, overrides);
  uniforms.uSurfFibre.value.z ||= groundGrainKind(material, profile);
  defineRained(material, uniforms);
  material.onBeforeCompile = (shader) => injectWorldSurface(shader, uniforms, false);
  material.customProgramCacheKey = () => WORLD_SURFACE_CACHE_KEY;
  material.needsUpdate = true;
  surfaceMaterial.userData.millosWorldSurface = uniforms;
  surfaceMaterial.userData.millosWorldSurfaceProfile = profile;
  if (uniforms.uSurfWeatherWetness === RAINED_WORK) material.userData[RAINED_KEY] = true;
  return material;
}

/**
 * Keep the cloth finish but weave it only below `height` metres at rest, or
 * nowhere: hair, leather and tape are not woven (A12). One value in the `x` of
 * `uSurfFibre`, which reads 1 for cloth that is woven all over.
 */
export function weaveOnlyBelow<T extends THREE.Material>(material: T, height = 0): T {
  const uniforms = (material as unknown as WorldSurfaceMaterial).userData.millosWorldSurface;
  if (uniforms && uniforms.uSurfFibre.value.x > 0) uniforms.uSurfFibre.value.x = 2 + height;
  return material;
}

/** Options for {@link composeWorldSurface}. */
export interface WorldSurfaceCompositionOptions {
  /**
   * CONSTANT literal, unique to this composed variant. REQUIRED, and it must
   * not be the host injection's own key.
   *
   * three keys its program cache on `customProgramCacheKey` plus the parameter
   * defines. Leaving the host's key in place after adding GLSL to the same
   * shader hands back the program that was compiled WITHOUT these terms - a
   * treatment that is inert with every gate green, which is the failure this
   * repo keeps paying for. Never derive it from `Date.now()` or `Math.random()`.
   */
  readonly cacheKey: string;
  /** Per-site profile overrides, as for `applyWorldSurface`. */
  readonly overrides?: WorldSurfaceOverrides;
  /**
   * Sample the WORLD field at the rest vertex. Set this whenever the host
   * injection moves `transformed` - wind sway, vertex displacement - or the
   * field is nailed to the world while the geometry swings through it and the
   * detail crawls. See `vertexBody`.
   */
  readonly worldRest?: boolean;
}

/**
 * Attach the treatment ON TOP OF an injection the material already owns.
 *
 * `applyWorldSurface` refuses this case on purpose: `onBeforeCompile` is a
 * single slot, so assigning over a host injection silently deletes it while
 * still reporting `shaderInjected: true` to every gate. This is the deliberate
 * version of the same operation - the host's callback is CALLED FIRST and its
 * edits are preserved, and the caller has to name a new cache key to prove they
 * know a new program is being compiled.
 *
 * It exists because the whole vegetation branch is out of reach without it.
 * Every leaf, tuft and stalk material in this repo carries `applyWindShader`,
 * so `applyWorldSurface` declined all of them and `WORLD_SURFACE_PROFILES.
 * vegetation` was authored, tested and applied to nothing - measured by a blind
 * A/B judge as exactly 0.000 change on the grass in `overview` and `yard`.
 *
 * The composed material still shares `WORLD_SURFACE_STRENGTH` by reference, so
 * `SurfaceTreatmentIsolation` and `measure:surfaces` see it like any other
 * treated surface. It is marked composed so `StaticMeshBatch` can keep refusing
 * to merge it: the batcher merges into a CLONE, and `Material.copy()` does not
 * copy `onBeforeCompile`, so merging a composed material would silently drop
 * the host injection - the wind - from whatever it swallowed.
 */
export function composeWorldSurface<T extends THREE.Material>(
  material: T,
  profile: WorldSurfaceProfileName,
  options: WorldSurfaceCompositionOptions
): T {
  if (!canApplyWorldSurface(material)) return material;
  const surfaceMaterial = material as unknown as WorldSurfaceMaterial;
  // Same identity check as `applyWorldSurface`, and for the same reason: a
  // JSON ghost of these uniforms survives `Material.copy()` while the shader
  // does not, and only the shared-object comparison can tell the two apart.
  if (surfaceMaterial.userData.millosWorldSurface?.uSurfStrength === WORLD_SURFACE_STRENGTH) {
    return material;
  }

  const host = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const uniforms = buildWorldSurfaceUniforms(profile, options.overrides ?? {});
  defineRained(material, uniforms);
  material.onBeforeCompile = (shader, renderer) => {
    host?.call(material, shader, renderer);
    injectWorldSurface(shader, uniforms, options.worldRest ?? false);
  };
  material.customProgramCacheKey = () => `${options.cacheKey}_${WORLD_SURFACE_CACHE_KEY}`;
  material.needsUpdate = true;
  surfaceMaterial.userData.millosWorldSurface = uniforms;
  surfaceMaterial.userData.millosWorldSurfaceProfile = profile;
  surfaceMaterial.userData.millosWorldSurfaceComposed = true;
  return material;
}

/**
 * True when this material's shader injection is THIS module's.
 *
 * `StaticMeshBatch.isSupportedMaterial` rejects every material carrying an own
 * `onBeforeCompile`, because it cannot merge two different injected programs and
 * has no way to tell them apart. It can tell THIS one apart: every profile
 * shares one program cache key and differs only in uniform values, and the
 * uniforms are recoverable from `userData`. Without this, finishing a mesh the
 * batcher declined to batch would permanently evict it from ever being batched
 * again - the exact trap `FactoryExterior.tsx` and `FarmArea.tsx` both warn
 * about.
 */
export function hasWorldSurface(material: THREE.Material | null | undefined): boolean {
  const surfaceMaterial = material as WorldSurfaceMaterial | null | undefined;
  return surfaceMaterial?.userData?.millosWorldSurface?.uSurfStrength === WORLD_SURFACE_STRENGTH;
}

/**
 * True when this material's ONLY shader injection is this module's.
 *
 * This, not `hasWorldSurface`, is what the batcher's exemption may safely test.
 * The exemption is sound because a merged batch re-applies the treatment to the
 * clone it produces, so nothing is lost by merging - which stops being true the
 * moment a HOST injection is riding along underneath, because
 * `Material.copy()` does not carry `onBeforeCompile` and the batcher has no way
 * to re-apply someone else's shader.
 */
export function ownsOnlyWorldSurface(material: THREE.Material | null | undefined): boolean {
  const surfaceMaterial = material as WorldSurfaceMaterial | null | undefined;
  return hasWorldSurface(material) && !surfaceMaterial?.userData?.millosWorldSurfaceComposed;
}

/** `Texture.userData` key a tiled substrate map uses to opt its surfaces in. */
const SUBSTRATE_OPT_IN_KEY = 'millosWorldSurfaceSubstrate';

/**
 * Opt every surface that samples this map as its albedo into a profile.
 *
 * The automatic paths decline mapped materials, rightly for atlases (see
 * `isOutOfSurfaceScope`), but a small TILED map is the opposite case: it is
 * correct within its tile and cannot vary above it. Marking the texture rather
 * than a material is what makes this reach the call sites: `Texture.copy()`
 * deep-copies `userData`, so every `.clone()` tiling made after the mark
 * inherits it, and the batcher's clones of the materials keep the same map.
 * Mark the source before any clone is taken.
 */
export function markSurfaceSubstrate<T extends THREE.Texture>(
  texture: T,
  profile: WorldSurfaceProfileName
): T {
  texture.userData[SUBSTRATE_OPT_IN_KEY] = profile;
  return texture;
}

/** `Material.userData` key a material uses to pin its own profile. */
export const PINNED_PROFILE_KEY = 'millosWorldSurfacePinned';

/**
 * Pin `profile` to this material through every automatic path.
 *
 * `resolveBatchSurfaceProfile` is colour-blind by construction and answers
 * from roughness alone, so a surface the owning branch finished with a
 * dedicated profile came back from the batcher as `painted`: the per-mesh
 * profile channel the batch path did not have. The pin lives in `userData`,
 * which `Material.copy()` deep-copies, so every clone the batcher merges into
 * carries it; `StaticMeshBatch` also keys merge groups on it, so a pinned
 * surface never shares a group, and therefore a profile, with an unpinned one.
 */
export function pinSurfaceProfile<T extends THREE.Material>(
  material: T,
  profile: WorldSurfaceProfileName
): T {
  material.userData[PINNED_PROFILE_KEY] = profile;
  return material;
}

/** The profile pinned to a material, if any. */
export function pinnedSurfaceProfile(
  material: THREE.Material | null | undefined
): WorldSurfaceProfileName | null {
  const value = material?.userData?.[PINNED_PROFILE_KEY];
  return typeof value === 'string' && Object.hasOwn(WORLD_SURFACE_PROFILES, value)
    ? (value as WorldSurfaceProfileName)
    : null;
}

/** The profile a material's albedo map opted it into, if any. */
function substrateOptIn(
  material: THREE.Material | null | undefined
): WorldSurfaceProfileName | null {
  const value = (material as THREE.MeshStandardMaterial | null | undefined)?.map?.userData?.[
    SUBSTRATE_OPT_IN_KEY
  ];
  return typeof value === 'string' && Object.hasOwn(WORLD_SURFACE_PROFILES, value)
    ? (value as WorldSurfaceProfileName)
    : null;
}

/** Linear luminance of a colour, for the substrate heuristics below. */
const luminanceOf = (color: THREE.Color): number =>
  0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;

/**
 * Reasons a material gets no treatment at all. Shared by both resolvers so the
 * two can never disagree about what is out of scope.
 *
 *   - UNLIT and UNSHADED materials. Basic and Lambert have no roughness or
 *     metalness to modulate; see `canApplyWorldSurface`.
 *   - EMISSIVE surfaces. A lamp lens, a screen or a lit sign is emitting, not
 *     reflecting, and weathering its diffuse does nothing visible while
 *     weathering its roughness is meaningless.
 *   - TEXTURED substrates already carry authored albedo/relief/PBR response.
 *     Automatic finishing preserves those maps; explicit applyWorldSurface or
 *     composeWorldSurface opt-ins remain authoritative.
 *   - TRANSPARENT surfaces. Glass and painted floor markings are flat BY
 *     CONSTRUCTION - `world-factory-infrastructure` records this for
 *     `factory-glazing` and `factory-walkway-paint` and it is still right.
 *     They also never reach the merge path at all: `getInstanceColor` returns
 *     null for anything with `transparent` or `opacity < 1`.
 */
function isOutOfSurfaceScope(
  material: THREE.Material | null | undefined,
  allowMapped = false
): boolean {
  if (!canApplyWorldSurface(material)) return true;
  const standard = material as THREE.MeshStandardMaterial;
  if (standard.transparent || standard.opacity < 1) return true;
  // Atlas/PBR maps already describe the substrate. Automatic masonry relief
  // over the farmhouse atlas produced metre-wide plaster blobs, even with its
  // normal map disabled. Working if fresh mapped bodies retain their atlas
  // without this injection, while explicit opt-ins and plain primitives keep it.
  const hasSubstrateMaps =
    standard.map ||
    standard.normalMap ||
    standard.bumpMap ||
    standard.roughnessMap ||
    standard.metalnessMap ||
    standard.aoMap ||
    standard.displacementMap;
  if (
    hasSubstrateMaps &&
    !allowMapped &&
    !hasWorldSurface(material) &&
    substrateOptIn(material) === null
  ) {
    return true;
  }
  return luminanceOf(standard.emissive) * standard.emissiveIntensity > 0.02;
}

/**
 * Choose a profile from a material's own description, colour included.
 *
 * For SINGLE-MATERIAL application sites, where the colour on the material is
 * the colour of the surface: `factory-trim`, the worker fabrics, a named
 * building material. Do NOT use it on a batch output - see
 * `resolveBatchSurfaceProfile` for why the colour is not usable there.
 * `allowMapped` is an explicit substrate-owner opt-in, never an automatic sweep.
 */
export function resolveSurfaceProfile(
  material: THREE.Material | null | undefined,
  allowMapped = false
): WorldSurfaceProfileName | null {
  if (isOutOfSurfaceScope(material, allowMapped)) return null;
  const pinned = pinnedSurfaceProfile(material);
  if (pinned) return pinned;
  // An explicit treatment, or an explicit `allowMapped` request, keeps deciding
  // for itself exactly as it did before opt-ins existed.
  const optIn = hasWorldSurface(material) || allowMapped ? null : substrateOptIn(material);
  if (optIn) return optIn;
  const standard = material as THREE.MeshStandardMaterial;
  if ((standard.metalness ?? 0) >= 0.55) return 'metal';

  const color = standard.color ?? new THREE.Color(0xffffff);
  // Hue-and-saturation classification on the LINEAR values three actually
  // shades with. A green that is genuinely foliage is both saturated and
  // green-dominant; the mill's painted greens are neither.
  const maxChannel = Math.max(color.r, color.g, color.b);
  const minChannel = Math.min(color.r, color.g, color.b);
  const saturation = maxChannel > 0 ? (maxChannel - minChannel) / maxChannel : 0;
  if (saturation > 0.45 && color.g === maxChannel && color.g > color.r * 1.25) {
    return 'vegetation';
  }
  // Saturated, bright and not green: hi-viz, chevrons, painted signage. These
  // are meant to stay legible.
  if (saturation > 0.5 && luminanceOf(color) > 0.15) return 'signage';
  // A rough, unsaturated surface is the mill's concrete, render and tarmac.
  if ((standard.roughness ?? 1) >= 0.8 && saturation < 0.2) return 'masonry';
  return 'painted';
}

/**
 * Choose a profile for a STATIC BATCH OUTPUT, deliberately blind to colour.
 *
 * This is what makes a blanket treatment at the batcher defensible rather than
 * indiscriminate - and the blindness is the load-bearing part.
 * `StaticMeshBatch` groups by `mergeMaterialSignature`, which is built with
 * `includeColor: false` precisely BECAUSE the members' colours differ and ride a
 * per-vertex `color` attribute instead. One merge group can legitimately hold a
 * green hedge and a red postbox. So the representative's `color` describes one
 * arbitrary member, and classifying the group by it would give a whole batch the
 * profile of whichever mesh the traversal happened to reach first.
 *
 * Every property read here is one the merge key already pinned: type, opacity,
 * emissive, and roughness/metalness rounded to the nearest quarter. That is the
 * exact set on which the representative genuinely does speak for the group.
 *
 * The cost of the blindness is that `vegetation` and `signage` can never be
 * chosen here. Both are almost entirely out of the batcher's reach anyway -
 * foliage is `InstancedMesh` or transparent, and the mill's signage is unlit
 * `MeshBasicMaterial` - and all three are excluded from batching by
 * construction. Where a batched surface genuinely wants one of those profiles,
 * the owning branch should apply it at the material instead of hoping the
 * batcher guesses.
 */
export function resolveBatchSurfaceProfile(
  material: THREE.Material | null | undefined
): WorldSurfaceProfileName | null {
  if (isOutOfSurfaceScope(material)) return null;
  // The pin is part of the merge key too (StaticMeshBatch), so it speaks for
  // the whole group.
  const pinned = pinnedSurfaceProfile(material);
  if (pinned) return pinned;
  // The map is part of the merge key, so unlike the colour it DOES speak for
  // every member of the group. An explicitly treated source keeps the
  // roughness-based answer it got before opt-ins existed.
  const optIn = hasWorldSurface(material) ? null : substrateOptIn(material);
  if (optIn) return optIn;
  const standard = material as THREE.MeshStandardMaterial;
  if ((standard.metalness ?? 0) >= 0.55) return 'metal';
  if ((standard.roughness ?? 1) >= 0.8) return 'masonry';
  return 'painted';
}

/**
 * Finish a mesh the batcher DECLINED, in place.
 *
 * `applyBatchWorldSurface` reaches only the materials `StaticMeshBatch`
 * PRODUCES. Everything it excluded - `InstancedMesh`, and anything under a
 * dynamic or interactive ancestor - keeps its own material and, until this
 * existed, kept no finish either. `test-results/pass7/unfinished-models.mjs`
 * measures that gap at roughly 200 m spread across `authored-factory-exterior`,
 * `authored-truck-yard`, `authored-village-site` and `authored-farm-site`, in
 * hundreds of inline JSX `meshStandardMaterial` elements that no per-site edit
 * could reach at a sensible cost.
 *
 * THE COLOUR-AWARE RESOLVER IS THE RIGHT ONE HERE, and that is the whole
 * difference from the batch path. `resolveBatchSurfaceProfile` is deliberately
 * blind to colour because a merge group's representative speaks for a group
 * whose members' colours differ and ride a vertex attribute. A declined mesh is
 * a SINGLE-MATERIAL SITE: its `color` is the colour of its surface, which is
 * exactly the case `resolveSurfaceProfile` documents itself for. So a hedge
 * gets `vegetation` and a chevron gets `signage` here, neither of which the
 * batcher can ever choose.
 *
 * Every existing guard still applies and none is duplicated: transparent,
 * sub-unit-opacity, emissive and unlit materials are declined by
 * `isOutOfSurfaceScope`, and anything already carrying an injection - its own
 * or this module's - is declined by `applyWorldSurface`. Returns the profile it
 * applied, or null, so the caller can tally what it actually reached.
 */
export function applyDeclinedWorldSurface(material: THREE.Material): string | null {
  const profile = resolveSurfaceProfile(material);
  const pools = wetGroundPools(material);
  if (pools !== null && !hasWorldSurface(material)) {
    const applied = applyWetGround(material, profile, pools);
    return hasWorldSurface(material) ? applied : null;
  }
  if (!profile) return null;
  if (hasWorldSurface(material)) return null;
  applyWorldSurface(material, profile, standsInRain(material) ? { weatherWet: true } : {});
  // `applyWorldSurface` silently declines a material that already owns someone
  // else's injection, so confirm rather than assume - a tally that counts
  // declines as successes is the shape of bug this repo keeps paying for.
  return hasWorldSurface(material) ? profile : null;
}

/**
 * The `surface` callback `StaticMeshBatch` calls on every material it produces.
 *
 * Lives here rather than in `StaticMeshBatch` so that the batcher stays a
 * draw-call utility with no opinion about how a surface should look, and so the
 * decision - which profile, and why - is readable next to the profiles
 * themselves. `target` is the batcher's clone (its `color` has been forced to
 * white and its tint moved to a vertex attribute); `source` is the group's
 * representative, which still carries the roughness and metalness the merge key
 * agreed on.
 *
 * Returns the profile name it applied, or null, so the batcher can tally what it
 * actually did into `userData.staticBatchStats` - a treatment that silently
 * reached nothing is the failure mode worth being able to see.
 */
export function applyBatchWorldSurface(
  target: THREE.Material,
  source: THREE.Material
): string | null {
  const profile = resolveBatchSurfaceProfile(source);
  const pools = wetGroundPools(source);
  if (pools !== null) return applyWetGround(target, profile, pools);
  if (!profile) {
    // finSky: a photographed board keeps its own finish, and still gets wet.
    if (standsInRain(source)) applyRainCoat(target);
    return null;
  }
  const owned = (source as unknown as WorldSurfaceMaterial).userData.millosWorldSurface;
  applyWorldSurface(target, profile, {
    ...(standsInRain(source) ? { weatherWet: true } : null),
    // A merge keeps only the profile, so ask the owner's uniforms (E17).
    ...(owned?.uSurfFibre.outdoors ? { snows: true } : null),
  });
  return profile;
}
