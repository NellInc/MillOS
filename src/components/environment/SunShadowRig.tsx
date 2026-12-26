import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { SHADOW_CONFIG } from '../../constants/renderLayers';
import { shadowRowSlant, slantShadowRows } from '../../shaders/shadowEdge';
import { installSunShadowChunks, SHADOW_STASH } from '../../shaders/sunShadowChunks';
import { artOn } from '../../runtime/artSwitches';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import { useContactOcclusionBake } from './ContactOcclusionBake';
import { useGraphicsStore } from '../../stores/graphicsStore';
import {
  cascadeBoxTexels,
  createSunCascadeState,
  INNER_CASCADE,
  innerCascadeHalfExtent,
  innerCascadeLead,
  installSunCascades,
  shadowModeValue,
} from './sunCascades';

// Before any shadow-receiving program compiles: this module is evaluated when
// the scene chunk loads, ahead of the scene's first render. Called, not left as
// an import side effect, which a bundler may drop.
installSunShadowChunks();

// HELD OFF (2026-12-11, `d1`): squared to the sun the box lost the corners the
// world-aligned square's light window had covered by luck, and `shipping` lit
// the office facade and the hall interior behind the glazing (5.4% of the frame
// brighter, up to 86 levels). Coverage there is the camera's frustum, not a
// square; until the fit follows the frustum this stays off.
visualTerm('shdBoxAlign').value = 0;

// HELD OFF (2026-12-11): `shdFrustumFit` sharpened the dusk stripes in held
// frames (`g3`), but its window follows the camera's yaw and pitch, so the
// quantised extents step 40-86 times in a full turn on the shipping, yard and
// logistics cameras (offline sweep; the box steps 0 times) and each step
// re-grids every shadow edge on screen: the crawl rule 2 of the rig header
// exists to stop. Lever: a window ladder that changes with yaw only past a
// hysteresis, or extents that do not depend on yaw at all.
visualTerm('shdFrustumFit').value = 0;

/**
 * Sun shadow rig.
 *
 * The scene has exactly one shadow-casting light (`sun-key-light`, owned by
 * `OptimizedSkySystem`) and exactly one shadow cascade. This component decides,
 * every third frame, where that single cascade should sit.
 *
 * THREE THINGS IT HAS TO GET RIGHT, IN ORDER OF HOW BADLY THEY LOOK WHEN WRONG:
 *
 * 1. COVERAGE. Outside the orthographic box, three's shadow lookup fails its
 *    frustum test and returns *lit*. Indoors that is catastrophic rather than
 *    merely missing: the roof is two solid 60 x 100 slabs with `castShadow`, so
 *    the interior is one continuous roof shadow, and any part of the floor that
 *    falls outside the box turns into a hard-edged patch of full sunlight in the
 *    middle of a covered building. The interior box is therefore fitted to the
 *    whole envelope and pinned to the site centre, not to the camera.
 *
 * 2. TEXEL SNAPPING. A box that follows the camera re-samples the same world
 *    surface at a different sub-texel offset every frame, so every shadow edge
 *    crawls. The fix is to quantise the box centre, in light space, to whole
 *    shadow-map texels. Without it a moving camera looks worse than no shadow.
 *
 * 3. BIAS. The correct normal offset is a function of the world size of one
 *    texel, and this rig spans 90 to 220 world units on a map that may be 1024
 *    or 4096 - a 10x range. A constant `normalBias` is either acne at the wide
 *    end or peter-panning at the tight end, so it is recomputed from the fit.
 *
 * ORDERING: this component must run its `useFrame` AFTER `OptimizedSkySystem`,
 * which writes `sun-key-light.position` every frame from the solar direction.
 * It does that by being mounted after `<OptimizedSkySystem />` in
 * `OptimizedFactoryEnvironment` - R3F sorts subscribers by priority with a
 * stable sort, so equal priorities keep subscription (mount) order. A render
 * priority above 0 is NOT an option: R3F treats any non-zero priority as "the
 * app renders manually" and stops calling `gl.render` entirely.
 */

const SUN_LIGHT_NAME = 'sun-key-light';
const WALL_ENVELOPE_NAME = 'persistent-factory-wall-envelope';

/**
 * Transparent envelope materials that still cast (`shdWireCast`). The glazing's
 * 80 mm mullions and transoms moved to a wire material that is transparent only
 * for its sub-pixel coverage (`halThinWire`), so the skip below stopped them
 * casting and the dusk floor in `milling` lost every other bar of its stripes.
 * The shadow pass draws them at their true width.
 */
export const WIRE_CASTER_MATERIALS: ReadonlySet<string> = new Set(['factory-glazing-mullion']);

/** Interior receiver coverage retains its texel density after bins move outdoors. */
export const FACTORY_SHADOW_VOLUME = {
  centre: [0, (SITE_LAYOUT.factory.bounds.maxY + 1) / 2, 0] as const,
  half: [62, (SITE_LAYOUT.factory.bounds.maxY + 5) / 2, 52] as const,
};

/**
 * An exterior caster only needs extra DEPTH in an interior shadow map. Its
 * shadow shares the receiver's light-space XY, so widening the map wastes
 * floor resolution. Working if external silos cast into the hall while the
 * receiver texel budget remains unchanged.
 */
export function factoryOccluderDepth(x: number, y: number, z: number): number {
  const [cx, cy, cz] = FACTORY_SHADOW_VOLUME.centre;
  let depth = projectedHalfExtent(x, y, z, ...FACTORY_SHADOW_VOLUME.half);
  const include = (px: number, py: number, pz: number, hx: number, hy: number, hz: number) => {
    depth = Math.max(
      depth,
      Math.abs(x * (px - cx) + y * (py - cy) + z * (pz - cz)) +
        projectedHalfExtent(x, y, z, hx, hy, hz)
    );
  };
  const size = SITE_LAYOUT.machineDimensions.silo;
  for (const {
    position: [px, py, pz],
  } of SITE_LAYOUT.machines.silos) {
    include(px, py + size[1] / 2, pz, size[0] / 2 + 1, size[1] / 2 + 1, size[2] / 2 + 1);
  }
  const tower = SITE_LAYOUT.bulkStorage.elevator;
  include(
    tower.position[0],
    tower.position[1] + tower.height / 2,
    tower.position[2],
    tower.footprint[0] / 2 + 1,
    tower.height / 2 + 1,
    tower.footprint[1] / 2 + 1
  );
  return depth;
}

/**
 * World box the cascade covers while the camera is outside the building.
 *
 * `halfExtent` is the ceiling, not the working value: the box is sized to how
 * far the camera is actually looking. A fixed 110 spends the same 1024 texels
 * on a 220-unit box whether the shot is the site-wide `overview` (which needs
 * every unit of it) or `water`, whose subject is 55 units away. On the close
 * cameras that was both a quarter of the shadow-map resolution thrown away and
 * a shadow pass re-submitting the village and the tree line for nothing.
 */
export const EXTERIOR_SHADOW_VOLUME = {
  minHalfExtent: 70,
  halfExtent: 110,
  centreY: 20,
  halfY: 25,
};

/** How the exterior box grows with view distance, before clamping. */
export const EXTENT_GROUND_FRACTION = 0.65;
export const EXTENT_BASE = 30;

/**
 * How far ahead of the camera the exterior box is centred, as a fraction of its
 * half extent.
 *
 * DELIBERATE GENERALISATION of a flat 0.35. The lead is derived from where the
 * view ray meets the ground and then clamped into this band, because a fixed
 * fraction is wrong at both ends. The `overview` camera sits at [112, 74, 112]
 * looking at [0, 7, 2]: its view ray meets y=0 at about (-12, 0, -10), so a flat
 * 0.35 * 110 = 38.5 lead centres the box at (84, 84) and clips the factory - the
 * subject of that shot - from x = -60 back to x = -25. Half the ground distance
 * centres it at (50, 51) and covers the whole envelope. The upper clamp keeps a
 * near-horizontal view (first person, level gaze) from pushing the box so far
 * forward that the player leaves it.
 */
export const LEAD_MIN_FRACTION = 0.2;
export const LEAD_MAX_FRACTION = 0.85;
export const LEAD_GROUND_FRACTION = 0.5;

/**
 * Half extents are rounded up to this many world units.
 *
 * The fitted extent is a continuous function of the solar direction, and the
 * texel size is derived from it, so an unquantised extent changes the texel grid
 * every tick and defeats the snapping in point 2 above. Quantising means the
 * grid is stable for minutes of simulated time at a stretch.
 */
export const EXTENT_QUANTUM = 4;

/** `normalBias`, in world-space texels of the current fit. */
export const NORMAL_BIAS_TEXELS = 1.06;

/** Clamp for the derived normal bias, in world units. */
export const NORMAL_BIAS_RANGE = { min: 0.02, max: 0.28 };

/** World units of slack between the shadow camera's near plane and the box. */
export const SHADOW_DEPTH_MARGIN = 25;

/**
 * UP-SUN CASTERS NEED DEPTH, NOT WIDTH.
 *
 * A directional shadow and the thing casting it share light-space XY, so any
 * caster whose shadow lands inside the fitted box is already inside the shadow
 * camera's XY window, wherever it stands. What can cut it is the NEAR plane,
 * which used to sit exactly on the box's up-sun face. A caster of height h whose
 * shadow reaches a receiver on the ground is h / sin(elevation) up the light
 * ray from it, so a low sun pushes tall casters past that face and their
 * shadows vanish inside the frame. The site-latitude orbit keeps the sun below
 * 30 degrees before about 09:30 and after 14:30, which is where this showed.
 *
 * The near side is therefore extended by that reach for the tallest structure
 * on the site. It costs no texels (the XY window is unchanged), only depth range
 * (a FloatType depth texture, so precision is not the limit) and whatever extra
 * casters the longer volume takes into the 1-in-3 shadow pass, which are
 * exactly the ones whose shadows were missing.
 */
export const SHADOW_CASTER_CEILING = SITE_LAYOUT.bulkStorage.elevator.height;

/**
 * Cap on the up-sun reach, in world units. Holds the elevator's full shadow
 * down to about 10.6 degrees of sun; lower than that the key is the dim golden
 * sliver of dawn or dusk and anything farther up-sun is off-site scenery.
 */
export const SHADOW_CASTER_REACH_MAX = 300;

/** Extra up-sun depth for the tallest caster at a given sin(elevation). */
export function upSunCasterReach(sinElevation: number): number {
  if (!Number.isFinite(sinElevation) || sinElevation <= 0) return SHADOW_CASTER_REACH_MAX;
  return Math.min(SHADOW_CASTER_REACH_MAX, SHADOW_CASTER_CEILING / sinElevation);
}

/**
 * `shadow.bias` is added to the NORMALISED depth, so its world size is
 * bias x (far - near). Lengthening the range would otherwise grow the offset
 * and detach every contact shadow. This holds the world-space bias at what the
 * box-only range (2 x the box's light-depth half extent) has always produced.
 */
export function rangeCompensatedBias(boxDepthHalf: number, reach: number): number {
  const box = 2 * Math.max(0, boxDepthHalf);
  if (!(box > 0) || !(reach > 0)) return SHADOW_CONFIG.bias;
  const range = box + reach;
  return (SHADOW_CONFIG.bias * box) / range;
}

/**
 * THE FRUSTUM FIT (`shdFrustumFit`, medium; held off, see the module head). The exterior box is a square round
 * a lead point, and its light window covers ground the camera cannot see: on
 * the shipping, yard and logistics cameras the visible frustum, cut by the
 * receiver slab (y -5 to 45) and by the farthest point the box could reach,
 * spans 0.5-0.9 of that window on one light axis or both, more so at a low sun
 * along the ray, where the dusk shadows stepped. The window is the
 * INTERSECTION of the two, so it never covers less than the box did of what
 * is on screen, never more of what is not, and draws the same casters.
 */
export const FRUSTUM_FIT = {
  /** Vertical slack on the reach: the camera stands up to 74 m above the slab. */
  verticalMargin: 60,
  /** A window narrower than this falls back to the box (a degenerate view). */
  minSpan: 8,
} as const;

/** Frames between full refits. Repositioning still happens every frame. */
export const SHADOW_REFIT_INTERVAL = 3;

/**
 * Key-light intensity below which the shadow map is not redrawn. Below this the
 * key contributes nothing visible, so its shadow cannot be seen either.
 */
export const SHADOW_MIN_INTENSITY = 0.08;

/**
 * Refit ticks spent looking for the wall envelope before giving up.
 *
 * `getObjectByName` walks the whole graph. The envelope mounts with the scene,
 * so this only ever covers a few startup frames - the cap exists so a renamed
 * or removed group degrades into "no wall casters" rather than a scene traverse
 * on every third frame for the rest of the session.
 */
export const CASTER_PATCH_ATTEMPTS = 240;

/**
 * Above this |sunDir.y| the default up vector is degenerate.
 *
 * The solar orbit used to pass through (0, 1, 0) at noon. Since the site-latitude
 * orbit (`SITE_LATITUDE_DEG` in `atmosphere.ts`) the sun peaks at 38.5 degrees,
 * so this band is no longer reached in normal play; it stays as a guard for any
 * key that is ever aimed straight down. `Matrix4.lookAt` perturbs its way out of the zero cross
 * product rather than producing NaN, but the basis it lands on flips
 * discontinuously as the sun crosses vertical, which rotates the texel grid and
 * pops every shadow edge. Switching the up vector to +Z through the degenerate
 * band keeps the basis continuous where it matters.
 */
export const VERTICAL_SUN_THRESHOLD = 0.99;

const ORIGIN = new THREE.Vector3(0, 0, 0);
const UP_Y = new THREE.Vector3(0, 1, 0);
const UP_Z = new THREE.Vector3(0, 0, 1);

// Scratch. Nothing in this module allocates inside useFrame.
const _sunDirection = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _volumeCentre = new THREE.Vector3();
const _lightSpaceCentre = new THREE.Vector3();
const _lightPosition = new THREE.Vector3();
const _worldFromLight = new THREE.Matrix4();
const _lightFromWorld = new THREE.Matrix4();
const _innerCentre = new THREE.Vector3();
const _frustumCorners = new Float64Array(24);
const _frustumBounds = [0, 0, 0, 0];
const _cameraRight = new THREE.Vector3();
const _cameraUp = new THREE.Vector3();
const _lightAxisX = new THREE.Vector3();
const _lightAxisY = new THREE.Vector3();
/** Corner pairs of the frustum's twelve edges (corner i: bit 0 x, bit 1 y, bit 2 far). */
const FRUSTUM_EDGES = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];

/**
 * Half extent of an axis-aligned world box, measured along an arbitrary axis.
 *
 * The support function of a box: the projection of its half-diagonal onto the
 * axis is the sum of the per-axis half sizes weighted by |component|. Three
 * absolute values and three multiplies replaces transforming eight corners.
 */
export function projectedHalfExtent(
  axisX: number,
  axisY: number,
  axisZ: number,
  halfX: number,
  halfY: number,
  halfZ: number
): number {
  return Math.abs(axisX) * halfX + Math.abs(axisY) * halfY + Math.abs(axisZ) * halfZ;
}

/**
 * {@link projectedHalfExtent} of a box whose horizontal axes are turned to a
 * unit azimuth (ax, az): its first axis along (ax, 0, az), its third along
 * (-az, 0, ax). (1, 0) is the world-aligned box.
 *
 * WHY THE EXTERIOR BOX FACES THE SUN. The exterior box stands for "about this
 * far round the lead point", which has no preferred axis, and a square read
 * along the world axes spends up to 1.41 times its side on the light's
 * horizontal axis when the sun stands diagonal to the site (|cos| + |sin| of
 * the azimuth). Squared to the sun's azimuth, the light's x axis meets exactly
 * one side, and its y axis one side times sin(elevation): every texel is as
 * fine as that azimuth allows, for the same coverage and no draw cost.
 */
export function alignedHalfExtent(
  axisX: number,
  axisY: number,
  axisZ: number,
  ax: number,
  az: number,
  halfX: number,
  halfY: number,
  halfZ: number
): number {
  return projectedHalfExtent(
    axisX * ax + axisZ * az,
    axisY,
    -axisX * az + axisZ * ax,
    halfX,
    halfY,
    halfZ
  );
}

/**
 * Strength of the penumbra remap (`shdEdge`) for a sun at sin(elevation) `y`.
 *
 * Narrowing the tent suits a high sun, whose texels lie square on the ground.
 * A low sun stretches every texel along the shadow by 1 / sin(elevation), 28 cm
 * at the 7 degrees of 17.25, and the remap sharpened the tent's contour onto
 * that grid: the long lattice shadows in `yard` at dusk read as rows of
 * scallops (`d2`). Full above about 27 degrees, none below about 10.
 */
export const EDGE_ELEVATION = [0.17, 0.45] as const;

export function edgeForElevation(sinElevation: number): number {
  if (!Number.isFinite(sinElevation)) return 0;
  const t = THREE.MathUtils.clamp(
    (sinElevation - EDGE_ELEVATION[0]) / (EDGE_ELEVATION[1] - EDGE_ELEVATION[0]),
    0,
    1
  );
  return t * t * (3 - 2 * t);
}

/**
 * endShadow: what clouds leave of the remap. All of it under broken cloud, nothing in
 * rain or storm, where the whole sky is the lamp and an edge is as soft as the tent.
 * `overcast` is `getOvercastWeight`, which the sky writes on the light: 0.07 for
 * cloudy, 0.71 for rain.
 */
export function edgeUnderCloud(overcast: unknown): number {
  // ART endShadow: the 1 goes when the entry is on for good.
  if (!artOn('endShadow') || typeof overcast !== 'number') return 1;
  return 1 - THREE.MathUtils.smoothstep(overcast, 0.1, 0.6);
}

/**
 * Light-space bounds of what the camera can see within `far` and between
 * `yMin` and `yMax`: the frustum cut by the receiver slab, from its corners
 * inside the slab and its twelve edges' crossings of the two planes. Writes
 * [minX, maxX, minY, maxY] along `axisX` and `axisY` (the light's x and y in
 * world coordinates) into `out` and returns false when nothing is in the slab.
 */
export function frustumSlabBounds(
  position: THREE.Vector3,
  forward: THREE.Vector3,
  right: THREE.Vector3,
  up: THREE.Vector3,
  tanX: number,
  tanY: number,
  near: number,
  far: number,
  yMin: number,
  yMax: number,
  axisX: THREE.Vector3,
  axisY: THREE.Vector3,
  out: number[]
): boolean {
  for (let i = 0; i < 8; i += 1) {
    const depth = i & 4 ? far : near;
    const sx = i & 1 ? 1 : -1;
    const sy = i & 2 ? 1 : -1;
    for (let k = 0; k < 3; k += 1) {
      const p = position.getComponent(k);
      const direction =
        forward.getComponent(k) +
        sx * tanX * right.getComponent(k) +
        sy * tanY * up.getComponent(k);
      _frustumCorners[i * 3 + k] = p + depth * direction;
    }
  }
  out[0] = Infinity;
  out[1] = -Infinity;
  out[2] = Infinity;
  out[3] = -Infinity;
  const c = _frustumCorners;
  for (let i = 0; i < 8; i += 1) {
    const y = c[i * 3 + 1];
    if (y >= yMin && y <= yMax) takeLightBound(c[i * 3], y, c[i * 3 + 2], axisX, axisY, out);
  }
  for (let e = 0; e < FRUSTUM_EDGES.length; e += 2) {
    const a = FRUSTUM_EDGES[e] * 3;
    const b = FRUSTUM_EDGES[e + 1] * 3;
    for (let side = 0; side < 2; side += 1) {
      const plane = side === 0 ? yMin : yMax;
      const da = c[a + 1] - plane;
      const db = c[b + 1] - plane;
      if (da * db >= 0) continue;
      const t = da / (da - db);
      takeLightBound(
        c[a] + (c[b] - c[a]) * t,
        plane,
        c[a + 2] + (c[b + 2] - c[a + 2]) * t,
        axisX,
        axisY,
        out
      );
    }
  }
  return out[0] <= out[1];
}

function takeLightBound(
  x: number,
  y: number,
  z: number,
  axisX: THREE.Vector3,
  axisY: THREE.Vector3,
  out: number[]
): void {
  const lx = x * axisX.x + y * axisX.y + z * axisX.z;
  const ly = x * axisY.x + y * axisY.y + z * axisY.z;
  out[0] = Math.min(out[0], lx);
  out[1] = Math.max(out[1], lx);
  out[2] = Math.min(out[2], ly);
  out[3] = Math.max(out[3], ly);
}

/** Round a fitted half extent up to the quantisation grid. */
export function quantiseExtent(value: number, quantum: number = EXTENT_QUANTUM): number {
  if (!Number.isFinite(value) || value <= 0) return quantum;
  return Math.ceil(value / quantum) * quantum;
}

/** Quantise a light-space coordinate to whole shadow-map texels. */
export function snapToTexel(value: number, texel: number): number {
  if (!Number.isFinite(value)) return 0;
  if (!Number.isFinite(texel) || texel <= 0) return value;
  return Math.round(value / texel) * texel;
}

/**
 * Snap a shadow box's centre to whole texels of a map whose rows are slanted
 * (`shadowEdge.ts`). `centre.y` comes in measured along the rows, light-space y plus
 * `slant` times x, and goes out as plain light-space y. A slant of 0 is a square map.
 */
export function snapShadowCentre(
  centre: THREE.Vector3,
  slant: number,
  texelX: number,
  texelY: number
): void {
  centre.x = snapToTexel(centre.x, texelX);
  centre.y = snapToTexel(centre.y, texelY) - slant * centre.x;
}

/** Normal offset for a fit, in world units. */
export function normalBiasForTexel(texel: number): number {
  const raw = NORMAL_BIAS_TEXELS * texel;
  if (!Number.isFinite(raw)) return NORMAL_BIAS_RANGE.min;
  return Math.min(NORMAL_BIAS_RANGE.max, Math.max(NORMAL_BIAS_RANGE.min, raw));
}

/** True when the camera's ground position is inside the factory footprint. */
export function isInsideFactoryFootprint(x: number, z: number): boolean {
  const bounds = SITE_LAYOUT.factory.bounds;
  return x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ;
}

/**
 * Half extent of the exterior box for a given view distance.
 *
 * `groundDistance` is the horizontal distance from the camera to where its view
 * ray meets y=0; a negative value (level or upward gaze, so no intersection)
 * asks for the maximum.
 */
export function exteriorHalfExtent(groundDistance: number): number {
  const { minHalfExtent, halfExtent } = EXTERIOR_SHADOW_VOLUME;
  if (!Number.isFinite(groundDistance) || groundDistance < 0) return halfExtent;
  const fitted = EXTENT_GROUND_FRACTION * groundDistance + EXTENT_BASE;
  return Math.min(halfExtent, Math.max(minHalfExtent, fitted));
}

/**
 * How far ahead of the camera to centre the exterior box, in world units.
 *
 * Same `groundDistance` convention as {@link exteriorHalfExtent}.
 */
export function exteriorLeadDistance(
  groundDistance: number,
  halfExtent: number,
  planarMaxComponent = 1
): number {
  const minimum = LEAD_MIN_FRACTION * halfExtent;
  const maximum = LEAD_MAX_FRACTION * halfExtent;
  if (!Number.isFinite(groundDistance) || groundDistance < 0) return maximum;
  const preferred = Math.min(maximum, Math.max(minimum, LEAD_GROUND_FRACTION * groundDistance));
  // A shallow overview can saturate the extent before half-distance lead
  // leaves space for up-sun casters. Move the same box toward its receiver.
  // One metre covers the final texel snap; two metres keep the camera inside.
  // Working if every authored exterior view retains the 30-degree caster
  // margin without enlarging the shadow map's world extent or its texels.
  const axis = Number.isFinite(planarMaxComponent)
    ? THREE.MathUtils.clamp(planarMaxComponent, Math.SQRT1_2, 1)
    : 1;
  const casterMargin = EXTERIOR_SHADOW_VOLUME.halfY / Math.tan(Math.PI / 6) + 1;
  const receiverLead = groundDistance - (halfExtent - casterMargin) / axis;
  const cameraLimit = (halfExtent - 2) / axis;
  return Math.min(cameraLimit, Math.max(preferred, receiverLead));
}

export function SunShadowRig(): null {
  const scene = useThree((state) => state.scene);
  // Contact occlusion is baked where the sun casts shadows (`shdContact`).
  useContactOcclusionBake();
  const lightRef = useRef<THREE.DirectionalLight | null>(null);
  const distanceRef = useRef(SHADOW_DEPTH_MARGIN + EXTERIOR_SHADOW_VOLUME.halfExtent);
  const centreRef = useRef(new THREE.Vector3());
  const frameRef = useRef(0);
  const castersPatchedRef = useRef<THREE.Object3D[]>([]);
  const wireCastersRef = useRef<THREE.Object3D[]>([]);
  const wireCastRef = useRef(true);
  const casterAttemptsRef = useRef(0);
  const cascadeRef = useRef(createSunCascadeState());
  const uninstallCascadesRef = useRef<(() => void) | null>(null);

  // `shdCascade` and `shdFilter`: one page, one variable. Both take effect on
  // the next shadow draw, which the listener requests directly so a held frame
  // (or a dark key at night, which otherwise skips the redraw) still shows it.
  // The near cascade redraws the casters in its box a second time on every
  // refit: measured on medium it added 70-82 draw calls and about 420 thousand
  // shadow triangles, and medium is the tier that holds the frame budget. So it
  // runs on high and ultra; medium keeps one 2048 map (half the old texel).
  const quality = useGraphicsStore((state) => state.graphics.quality);
  const cascadeTier = quality === 'high' || quality === 'ultra';
  const cascadeTermRef = useRef(true);
  const boxFitRef = useRef(true);
  const boxAlignRef = useRef(false);
  const frustumFitRef = useRef(false);
  const sunShadowRef = useRef(1);
  const edgeTermRef = useRef(1);
  const cascadeTierRef = useRef(cascadeTier);
  useEffect(() => {
    const state = cascadeRef.current;
    cascadeTierRef.current = cascadeTier;
    state.enabled = cascadeTermRef.current && cascadeTier;
    const light = lightRef.current;
    if (light) {
      light.shadow.matrix.elements[SHADOW_STASH.mode] = shadowModeValue(state);
      light.shadow.needsUpdate = true;
    }
  }, [cascadeTier]);

  useEffect(() => {
    const state = cascadeRef.current;
    const redraw = () => {
      const light = lightRef.current;
      if (!light) return;
      light.shadow.matrix.elements[SHADOW_STASH.mode] = shadowModeValue(state);
      light.shadow.needsUpdate = true;
    };
    const stopCascade = onVisualTerm('shdCascade', (value) => {
      cascadeTermRef.current = value >= 0.5;
      state.enabled = cascadeTermRef.current && cascadeTierRef.current;
      redraw();
    });
    const stopFilter = onVisualTerm('shdFilter', (value) => {
      state.smoothFilter = value >= 0.5;
      redraw();
    });
    // `shdBoxFit`: the single map's box fitted per axis (on) or square (off).
    // The box is refitted on the next refit frame, which a held frame redraws.
    const stopBoxFit = onVisualTerm('shdBoxFit', (value) => {
      boxFitRef.current = value >= 0.5;
      frameRef.current = 0;
      redraw();
    });
    // `shdEdge`: the tent's penumbra remap (`SHADOW_EDGE`), carried in the stash.
    const stopEdge = onVisualTerm('shdEdge', (value) => {
      edgeTermRef.current = value;
      state.edge =
        value *
        edgeForElevation(_sunDirection.y) *
        edgeUnderCloud(lightRef.current?.userData.overcast);
      redraw();
    });
    // `shdBoxAlign`: the exterior box squared to the sun's azimuth, not the world axes.
    const stopBoxAlign = onVisualTerm('shdBoxAlign', (value) => {
      boxAlignRef.current = value >= 0.5;
      frameRef.current = 0;
      redraw();
    });
    // `shdSunShadow`: an instrument, not a look. The whole sun (or moon) shadow
    // as `shadow.intensity`, a uniform, so a held frame can bound what the
    // shadow map contributes to a dark frame without a recompile.
    const stopSunShadow = onVisualTerm('shdSunShadow', (value) => {
      sunShadowRef.current = Math.min(1, Math.max(0, value));
      const light = lightRef.current;
      if (light) light.shadow.intensity = sunShadowRef.current;
    });
    // `shdFrustumFit`: the single map's window cut to the visible frustum.
    const stopFrustumFit = onVisualTerm('shdFrustumFit', (value) => {
      frustumFitRef.current = value >= 0.5;
      frameRef.current = 0;
      redraw();
    });
    // `shdWireCast`: the glazing's wire-drawn bars cast (WIRE_CASTER_MATERIALS).
    const stopWireCast = onVisualTerm('shdWireCast', (value) => {
      wireCastRef.current = value >= 0.5;
      for (const mesh of wireCastersRef.current) mesh.castShadow = wireCastRef.current;
      redraw();
    });
    return () => {
      stopWireCast();
      stopFrustumFit();
      stopCascade();
      stopFilter();
      stopBoxFit();
      stopEdge();
      stopBoxAlign();
      stopSunShadow();
    };
  }, []);

  // The light lives in a sibling component, so it cannot be handed over as a
  // prop without either lifting it or threading a context through
  // `OptimizedFactoryEnvironment`. Resolve it by name and release the target on
  // unmount.
  useEffect(() => {
    return () => {
      const light = lightRef.current;
      if (light && light.target.parent === scene) scene.remove(light.target);
      // Hand the light back the way it was found. The refit below latches
      // `shadow.autoUpdate` off and drives `needsUpdate` by hand; leaving it
      // off on a light this rig no longer drives freezes the shadow map at
      // whatever it last contained, which is what an HMR swap or a StrictMode
      // remount would otherwise produce.
      uninstallCascadesRef.current?.();
      uninstallCascadesRef.current = null;
      if (light) {
        light.shadow.autoUpdate = true;
        light.shadow.bias = SHADOW_CONFIG.bias;
        light.shadow.intensity = 1;
        light.shadow.needsUpdate = true;
      }
      lightRef.current = null;
      for (const object of castersPatchedRef.current) object.castShadow = false;
      castersPatchedRef.current = [];
      wireCastersRef.current = [];
    };
  }, [scene]);

  useFrame((state) => {
    let light = lightRef.current;
    if (!light || !light.parent) {
      const found = scene.getObjectByName(SUN_LIGHT_NAME);
      if (!(found instanceof THREE.DirectionalLight)) return;
      light = found;
      lightRef.current = light;
      uninstallCascadesRef.current?.();
      uninstallCascadesRef.current = installSunCascades(light.shadow, cascadeRef.current);
      light.shadow.intensity = sunShadowRef.current;
      // R3F's `<directionalLight>` leaves `light.target` as a detached
      // Object3D. Its `matrixWorld` is never updated by the render loop, so
      // writing `target.position` on a detached target moves nothing at all and
      // the shadow silently keeps aiming at the world origin.
      if (light.target.parent !== scene) scene.add(light.target);
    }
    if (!light.castShadow) return;

    const camera = state.camera;
    // A held frame (`holdFrame`: the clock stopped) refits and redraws on every
    // advance. One in three left a term flipped under the hold drawn over the
    // previous map: hiding the west-apron trailers read exactly 0 in `tg6-dusk`
    // while the floor they shaded stayed dark. Held frames are probes, so the
    // extra caster pass costs nothing a player sees.
    const shouldRefit = !state.clock.running || frameRef.current % SHADOW_REFIT_INTERVAL === 0;
    frameRef.current += 1;

    // THE WALL ENVELOPE MUST CAST, OR SUN POURS THROUGH SOLID WALLS.
    //
    // `OptimizedFactoryInfrastructure` marks the roof slabs and the columns
    // `castShadow` but leaves the wall segments `receiveShadow` only. That was
    // invisible while the shadow pass was off. With it on it is a hard bug: at
    // the app's default 10:00 the sun then sat at 60 degrees (33 since the
    // site-latitude orbit, which displaces the roof shadow further), the roof's
    // shadow is displaced downsun, and a band of interior floor along the
    // upsun wall gets lit straight through a solid wall.
    //
    // Patched here rather than in that file both because this rig owns scene
    // shadow configuration and because the file is out of scope. Transparent
    // materials are skipped on purpose: that leaves the glazing non-casting, so
    // the clerestory bays now throw real bands of sunlight onto the interior
    // floor - the effect the change is actually for.
    if (
      shouldRefit &&
      castersPatchedRef.current.length === 0 &&
      casterAttemptsRef.current < CASTER_PATCH_ATTEMPTS
    ) {
      casterAttemptsRef.current += 1;
      const envelope = scene.getObjectByName(WALL_ENVELOPE_NAME);
      envelope?.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh || mesh.castShadow) return;
        const material = mesh.material;
        const transparent = Array.isArray(material)
          ? material.some((entry) => entry.transparent)
          : Boolean(material?.transparent);
        const wire = !Array.isArray(material) && WIRE_CASTER_MATERIALS.has(material?.name ?? '');
        if (transparent && !wire) return;
        mesh.castShadow = !wire || wireCastRef.current;
        castersPatchedRef.current.push(mesh);
        if (wire) wireCastersRef.current.push(mesh);
      });
    }

    // `OptimizedSkySystem` writes this position from the solar direction every
    // frame, so reading it back is how the rig stays in step with the sky
    // without reaching into that component's clock.
    _sunDirection.copy(light.position);
    if (_sunDirection.lengthSq() < 1e-6) return;
    _sunDirection.normalize();

    if (shouldRefit) {
      const inside = isInsideFactoryFootprint(camera.position.x, camera.position.z);
      let halfX: number;
      let halfY: number;
      let halfZ: number;
      // How far the frustum fit looks: the farthest the old box could reach.
      let farReach = 0;

      camera.getWorldDirection(_forward);
      // Where the view ray meets the ground, expressed as a horizontal
      // distance. A ray that never descends yields -1, which the helpers read
      // as "use the maximum".
      const groundDistance =
        _forward.y < -0.05 && camera.position.y > 0
          ? (-camera.position.y / _forward.y) * Math.hypot(_forward.x, _forward.z)
          : -1;
      const planar = Math.hypot(_forward.x, _forward.z);

      // The exterior box's horizontal frame (`shdBoxAlign`): the sun's azimuth,
      // or the world axes indoors (the envelope is an axis-aligned box) and
      // for a sun too near vertical to have an azimuth.
      const sunPlanar = Math.hypot(_sunDirection.x, _sunDirection.z);
      const aligned = !inside && boxAlignRef.current && sunPlanar > 1e-3;
      const frameX = aligned ? _sunDirection.x / sunPlanar : 1;
      const frameZ = aligned ? _sunDirection.z / sunPlanar : 0;

      if (inside) {
        _volumeCentre.set(
          FACTORY_SHADOW_VOLUME.centre[0],
          FACTORY_SHADOW_VOLUME.centre[1],
          FACTORY_SHADOW_VOLUME.centre[2]
        );
        halfX = FACTORY_SHADOW_VOLUME.half[0];
        halfY = FACTORY_SHADOW_VOLUME.half[1];
        halfZ = FACTORY_SHADOW_VOLUME.half[2];
      } else {
        halfX = exteriorHalfExtent(groundDistance);
        halfY = EXTERIOR_SHADOW_VOLUME.halfY;
        halfZ = halfX;
        // The box's reach along the view, in its own frame.
        const axis =
          planar > 1e-4
            ? Math.max(
                Math.abs(_forward.x * frameX + _forward.z * frameZ),
                Math.abs(-_forward.x * frameZ + _forward.z * frameX)
              ) / planar
            : 1;
        const lead = exteriorLeadDistance(groundDistance, halfX, axis);
        farReach = Math.abs(lead) + halfX * Math.SQRT2 + FRUSTUM_FIT.verticalMargin;
        const leadX = planar > 1e-4 ? (_forward.x / planar) * lead : 0;
        const leadZ = planar > 1e-4 ? (_forward.z / planar) * lead : 0;
        _volumeCentre.set(
          camera.position.x + leadX,
          EXTERIOR_SHADOW_VOLUME.centreY,
          camera.position.z + leadZ
        );
      }

      // Basis three itself will use. `DirectionalLightShadow.updateMatrices`
      // aims the shadow camera with `Object3D.lookAt`, which reads
      // `shadow.camera.up` - so the up vector is assigned here as well, or the
      // snap below would be computed in a basis the renderer does not share and
      // would quietly do nothing.
      const up = Math.abs(_sunDirection.y) > VERTICAL_SUN_THRESHOLD ? UP_Z : UP_Y;
      light.shadow.camera.up.copy(up);
      _worldFromLight.lookAt(_sunDirection, ORIGIN, up);
      _lightFromWorld.copy(_worldFromLight).invert();

      // Columns of the world-from-light basis are the light-space axes in world
      // coordinates.
      const basis = _worldFromLight.elements;
      const extentX = alignedHalfExtent(
        basis[0],
        basis[1],
        basis[2],
        frameX,
        frameZ,
        halfX,
        halfY,
        halfZ
      );
      // E14: the map's rows run along the walls' level edges (`shadowEdge.ts`), so
      // its y is light-space y plus `slant` times x, here and below. 0 when off.
      const slant = shadowRowSlant(basis[0], basis[2], basis[4], basis[6]);
      const rowX = basis[4] + slant * basis[0];
      const rowY = basis[5] + slant * basis[1];
      const rowZ = basis[6] + slant * basis[2];
      const extentY = alignedHalfExtent(rowX, rowY, rowZ, frameX, frameZ, halfX, halfY, halfZ);
      const extentZ = inside
        ? factoryOccluderDepth(basis[8], basis[9], basis[10])
        : alignedHalfExtent(basis[8], basis[9], basis[10], frameX, frameZ, halfX, halfY, halfZ);

      // With one cascade the box fits each light-space axis on its own. Light
      // space y runs up the sun's ray, so a low sun stretches its texels along
      // the ground by 1 / sin(elevation); at 7 degrees (17.25) the square box
      // spent 110 m of y on a volume about 38 m deep in y and the long shadows'
      // edges stepped every 70 cm. Fitted, y texels are about three times finer
      // there for no draw cost. The atlas keeps a square outer box: the stash
      // carries one inner scale for both axes.
      const cascade = cascadeRef.current;
      _lightSpaceCentre.copy(_volumeCentre).applyMatrix4(_lightFromWorld);
      _lightSpaceCentre.y += slant * _lightSpaceCentre.x;
      let fitX = extentX;
      let fitY = extentY;
      // `shdFrustumFit`: the box's light window cut to what the camera can see
      // (see FRUSTUM_FIT). Medium only: the atlas keeps one square outer box.
      const perspective = camera as THREE.PerspectiveCamera;
      if (
        frustumFitRef.current &&
        !inside &&
        !cascade.enabled &&
        boxFitRef.current &&
        perspective.isPerspectiveCamera &&
        farReach > 0
      ) {
        _lightAxisX.set(basis[0], basis[1], basis[2]);
        _lightAxisY.set(rowX, rowY, rowZ);
        _cameraRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
        _cameraUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
        const tanY = Math.tan(THREE.MathUtils.degToRad(perspective.fov) / 2) / perspective.zoom;
        const seen = frustumSlabBounds(
          camera.position,
          _forward,
          _cameraRight,
          _cameraUp,
          tanY * perspective.aspect,
          tanY,
          perspective.near,
          farReach,
          EXTERIOR_SHADOW_VOLUME.centreY - EXTERIOR_SHADOW_VOLUME.halfY,
          EXTERIOR_SHADOW_VOLUME.centreY + EXTERIOR_SHADOW_VOLUME.halfY,
          _lightAxisX,
          _lightAxisY,
          _frustumBounds
        );
        const minX = Math.max(_lightSpaceCentre.x - extentX, _frustumBounds[0]);
        const maxX = Math.min(_lightSpaceCentre.x + extentX, _frustumBounds[1]);
        const minY = Math.max(_lightSpaceCentre.y - extentY, _frustumBounds[2]);
        const maxY = Math.min(_lightSpaceCentre.y + extentY, _frustumBounds[3]);
        if (seen && maxX - minX > FRUSTUM_FIT.minSpan && maxY - minY > FRUSTUM_FIT.minSpan) {
          fitX = (maxX - minX) / 2;
          fitY = (maxY - minY) / 2;
          _lightSpaceCentre.setX((minX + maxX) / 2);
          _lightSpaceCentre.setY((minY + maxY) / 2);
        }
      }
      const halfExtent = quantiseExtent(Math.max(extentX, extentY));
      const fitted = !cascade.enabled && boxFitRef.current;
      const halfExtentX = fitted ? quantiseExtent(fitX) : halfExtent;
      const halfExtentY = fitted ? quantiseExtent(fitY) : halfExtent;
      const boxTexels = cascadeBoxTexels(light.shadow.mapSize.x, cascade.enabled);
      const texelX = (2 * halfExtentX) / boxTexels;
      const texelY = (2 * halfExtentY) / boxTexels;
      const texel = Math.max(texelX, texelY);

      snapShadowCentre(_lightSpaceCentre, slant, texelX, texelY);
      centreRef.current.copy(_lightSpaceCentre).applyMatrix4(_worldFromLight);

      // The light sits `reach` farther up-sun, so the near plane clears the
      // tallest up-sun caster; the down-sun face is where it always was.
      const reach = upSunCasterReach(_sunDirection.y);
      const distance = extentZ + reach + SHADOW_DEPTH_MARGIN;
      distanceRef.current = distance;

      const shadowCamera = light.shadow.camera;
      shadowCamera.left = -halfExtentX;
      shadowCamera.right = halfExtentX;
      shadowCamera.top = halfExtentY;
      shadowCamera.bottom = -halfExtentY;
      shadowCamera.near = SHADOW_DEPTH_MARGIN;
      shadowCamera.far = distance + extentZ;
      shadowCamera.updateProjectionMatrix();
      slantShadowRows(shadowCamera, slant);

      // INNER CASCADE: a smaller box around what the camera is looking at, in
      // the same light-space depth as the outer so the two tiles share one
      // depth range (and one depth bias). Snapped to its own texel grid.
      const innerWorldHalf = innerCascadeHalfExtent(groundDistance);
      const innerLead = innerCascadeLead(groundDistance, innerWorldHalf);
      _innerCentre.set(
        camera.position.x + (planar > 1e-4 ? (_forward.x / planar) * innerLead : 0),
        INNER_CASCADE.centreY,
        camera.position.z + (planar > 1e-4 ? (_forward.z / planar) * innerLead : 0)
      );
      const innerHalf = Math.min(
        halfExtent,
        quantiseExtent(
          Math.max(
            projectedHalfExtent(
              basis[0],
              basis[1],
              basis[2],
              innerWorldHalf,
              INNER_CASCADE.halfY,
              innerWorldHalf
            ),
            projectedHalfExtent(
              rowX,
              rowY,
              rowZ,
              innerWorldHalf,
              INNER_CASCADE.halfY,
              innerWorldHalf
            )
          ),
          INNER_CASCADE.quantum
        )
      );
      const innerTexel = (2 * innerHalf) / boxTexels;
      _innerCentre.applyMatrix4(_lightFromWorld);
      _innerCentre.y += slant * _innerCentre.x;
      snapShadowCentre(_innerCentre, slant, innerTexel, innerTexel);
      _innerCentre.z = _lightSpaceCentre.z;
      cascade.slant = slant;
      cascade.innerCentre.copy(_innerCentre).applyMatrix4(_worldFromLight);
      cascade.innerHalf = innerHalf;
      cascade.distance = distance;
      cascade.sunDirection.copy(_sunDirection);

      // The normal offset is authored for the finer tile; the shader scales it
      // by the outer/inner ratio for the outer tile (`shdOuterScale`).
      cascade.edge =
        edgeTermRef.current *
        edgeForElevation(_sunDirection.y) *
        edgeUnderCloud(light.userData.overcast);
      light.shadow.normalBias = normalBiasForTexel(cascade.enabled ? innerTexel : texel);
      light.shadow.bias = rangeCompensatedBias(extentZ, reach);

      // THE SHADOW MAP IS RE-RENDERED ON REFIT FRAMES ONLY.
      //
      // A shadow pass is a second submission of every caster in the box, and
      // the exterior box is 220 units across - it holds the yard, the terrain,
      // the village edge and the tree line. Measured at 1280x720 DPR 1.2 on the
      // medium preset, refreshing it every frame put `water` at 53.9 fps and
      // `farm` at 54.6 against a 55 floor. At one in three it is the same image
      // for two thirds less cost.
      //
      // What this trades: casters that move are up to two frames stale in the
      // shadow map. At the measured frame rates that is under 40 ms - about 5 cm
      // for the inspection camera and 17 cm for a forklift at full speed, against a
      // shadow whose own texel is 12 to 22 cm wide. The error is smaller than
      // the sampling grid it lands on.
      //
      // Safe because `WebGLShadowMap` skips `shadow.updateMatrices` on the
      // frames it skips the render, so `shadow.matrix` stays in step with the
      // map that was actually drawn. A stale matrix over a fresh map - which is
      // what refitting without redrawing would produce - is what makes shadows
      // slide off their casters.
      //
      // Refit but do not redraw while the key is dark: at night the sun damps
      // to zero and a full caster pass would be spent on a light that
      // contributes nothing. The stale map stays paired with its own matrix, and
      // the first refit above the threshold at dawn redraws it. A map that has
      // never been drawn (a session that starts at night) is drawn once.
      light.shadow.autoUpdate = false;
      if (light.intensity > SHADOW_MIN_INTENSITY || light.shadow.map === null) {
        light.shadow.needsUpdate = true;
      }
    }

    // Every frame, not only on a refit: the sky rewrites `light.position` from
    // the solar direction on the two frames in between, and leaving that stand
    // would point the light at the world origin instead of the fitted centre -
    // rotating the whole cascade twice out of every three frames.
    _lightPosition.copy(centreRef.current).addScaledVector(_sunDirection, distanceRef.current);
    light.position.copy(_lightPosition);
    light.target.position.copy(centreRef.current);
    light.target.updateMatrixWorld();
  });

  return null;
}
