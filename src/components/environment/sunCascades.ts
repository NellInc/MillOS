import * as THREE from 'three';
import {
  CASCADE_TILE_INSET_TEXELS,
  encodeShadowMode,
  SHADOW_STASH,
} from '../../shaders/sunShadowChunks';
import { slantShadowRows } from '../../shaders/shadowEdge';

/**
 * Two shadow cascades from the ONE sun light (D-014), as a 2 x 1 atlas.
 *
 * three r186 already renders any `LightShadow` with several viewports into one
 * atlas (`getViewportCount`, `getCamera(i)`, `getFrustum(i)`, `getViewport(i)`):
 * that is how its `SunLight` example builds cascades. A `DirectionalLight`'s
 * shader path, though, reads exactly one matrix. So the sun's ordinary
 * `DirectionalLightShadow` is given instance-level overrides here: tile 0 keeps
 * the outer box `SunShadowRig` has always fitted (and `shadow.camera`, which the
 * rig drives), tile 1 gets an inner box around what the camera is looking at,
 * and `shadow.matrix` is the outer matrix with the inner cascade's affine
 * relation stashed in its fourth row (`sunShadowChunks.ts` explains why there).
 *
 * The shadow pass draws casters once per tile. The inner tile's frustum is a
 * fraction of the outer's, so it culls most of them; both tiles are drawn only
 * on the rig's refit frames, as before.
 */

/** Inner cascade fit, in world metres. */
export const INNER_CASCADE = {
  /** Half extent from the horizontal distance to where the view ray meets the ground. */
  groundFraction: 0.55,
  base: 10,
  min: 14,
  max: 40,
  /** Used when the view ray never meets the ground (a level, first-person gaze). */
  levelGaze: 24,
  /** Fraction of the ground distance the box is pushed ahead of the camera. */
  leadFraction: 0.5,
  /** The camera stays this far inside the inner box. */
  cameraMargin: 3,
  /** Height band the box covers: people, vehicles, racking, machine bodies. */
  centreY: 5,
  halfY: 7,
  /** Half extents round up to this, so the inner texel grid is stable. */
  quantum: 2,
} as const;

/** Half extent of the inner box for a ground distance (negative: no ground hit). */
export function innerCascadeHalfExtent(groundDistance: number): number {
  if (!Number.isFinite(groundDistance) || groundDistance < 0) return INNER_CASCADE.levelGaze;
  const fitted = INNER_CASCADE.groundFraction * groundDistance + INNER_CASCADE.base;
  return Math.min(INNER_CASCADE.max, Math.max(INNER_CASCADE.min, fitted));
}

/** How far ahead of the camera the inner box is centred. */
export function innerCascadeLead(groundDistance: number, halfExtent: number): number {
  const limit = Math.max(0, halfExtent - INNER_CASCADE.cameraMargin);
  if (!Number.isFinite(groundDistance) || groundDistance < 0)
    return Math.min(limit, 0.6 * halfExtent);
  return Math.min(limit, Math.max(0, INNER_CASCADE.leadFraction * groundDistance));
}

/** What `SunShadowRig` hands the shadow on every refit. */
export interface SunCascadeState {
  /** `shdCascade`: two tiles when true, the single box of old when false. */
  enabled: boolean;
  /** `shdFilter`: the smooth 4-tap kernel when true, three's stock 5-tap when false. */
  smoothFilter: boolean;
  /** `shdEdge`: strength of the penumbra remap on the smooth kernel, 0 to 1. */
  edge: number;
  /** Inner box centre (world), sharing the outer centre's light-space depth. */
  innerCentre: THREE.Vector3;
  /** Inner box half extent in light space, world metres. */
  innerHalf: number;
  /** Light-space distance from a centre to the light position (same for both). */
  distance: number;
  /** Unit vector toward the sun. */
  sunDirection: THREE.Vector3;
  /** Slant of both maps' rows (`shadowEdge.ts`), 0 for square. */
  slant: number;
}

export function createSunCascadeState(): SunCascadeState {
  return {
    enabled: true,
    smoothFilter: true,
    edge: 1,
    innerCentre: new THREE.Vector3(),
    innerHalf: 0,
    distance: 0,
    sunDirection: new THREE.Vector3(0, 1, 0),
    slant: 0,
  };
}

/** Element 15 of the shadow matrix: 1 plus half the edge strength, or 3 for the stock filter. */
export function shadowModeValue(state: Pick<SunCascadeState, 'smoothFilter' | 'edge'>): number {
  return encodeShadowMode(state.smoothFilter, state.edge);
}

/** The viewport of tile `index` (0 outer, 1 inner) in tile units, inset for the filter. */
export function cascadeViewport(
  index: number,
  tileSize: number,
  target: THREE.Vector4
): THREE.Vector4 {
  const inset = Math.min(0.25, CASCADE_TILE_INSET_TEXELS / Math.max(1, tileSize));
  return target.set(index + inset, inset, 1 - 2 * inset, 1 - 2 * inset);
}

/**
 * Texels across one cascade's box. With the atlas on, each tile's viewport is
 * inset on both sides, so the box spans fewer texels than the tile, and a
 * centre snapped to `2 * half / tileSize` would move the grid by 0.994 of a
 * texel: the crawl the snap exists to stop.
 */
export function cascadeBoxTexels(tileSize: number, atlas: boolean): number {
  const size = Math.max(1, tileSize);
  if (!atlas) return size;
  const inset = Math.min(0.25, CASCADE_TILE_INSET_TEXELS / size);
  return size * (1 - 2 * inset);
}

interface ShadowInternals {
  _frustum: THREE.Frustum;
  /** Read by `_updateMatrix` to place a viewport in the atlas. */
  _frameExtents: THREE.Vector2;
  _updateMatrix(
    camera: THREE.Camera,
    matrix: THREE.Matrix4,
    frustum: THREE.Frustum,
    viewport?: THREE.Vector4
  ): void;
}

interface CascadeOverrides {
  getFrameExtents(): THREE.Vector2;
  getViewportCount(): number;
  getViewport(index: number): THREE.Vector4;
  getCamera(index?: number): THREE.Camera;
  getFrustum(index?: number): THREE.Frustum;
  updateMatrices(light: THREE.Light, viewCamera?: THREE.Camera): void;
}

const OVERRIDDEN: (keyof CascadeOverrides)[] = [
  'getFrameExtents',
  'getViewportCount',
  'getViewport',
  'getCamera',
  'getFrustum',
  'updateMatrices',
];

const SINGLE_EXTENTS = new THREE.Vector2(1, 1);
const ATLAS_EXTENTS = new THREE.Vector2(2, 1);
const FULL_VIEWPORT = new THREE.Vector4(0, 0, 1, 1);
const _probe = new THREE.Vector3();
const _outerProbe = new THREE.Vector3();
const _innerProbe = new THREE.Vector3();
const _lightPosition = new THREE.Vector3();

/**
 * Write the inner cascade's relation to the outer into row 3 of `outer`.
 * `inner = outer * s + b` in XY because both share orientation and depth.
 */
export function writeCascadeStash(
  outer: THREE.Matrix4,
  inner: THREE.Matrix4 | null,
  scale: number,
  probe: THREE.Vector3,
  mode: number
): void {
  const e = outer.elements;
  e[SHADOW_STASH.mode] = mode;
  if (!inner || !(scale > 0) || !Number.isFinite(scale)) {
    e[SHADOW_STASH.scale] = 0;
    e[SHADOW_STASH.offsetU] = 0;
    e[SHADOW_STASH.offsetV] = 0;
    return;
  }
  // Evaluate both matrices on one point with the stash cleared from the outer.
  e[SHADOW_STASH.scale] = 0;
  e[SHADOW_STASH.offsetU] = 0;
  e[SHADOW_STASH.offsetV] = 0;
  _outerProbe.copy(probe).applyMatrix4(outer);
  _innerProbe.copy(probe).applyMatrix4(inner);
  // applyMatrix4 divides by w; with row 3 = (0, 0, 0, mode) it divided by mode.
  _outerProbe.multiplyScalar(mode);
  e[SHADOW_STASH.scale] = scale;
  e[SHADOW_STASH.offsetU] = _innerProbe.x - scale * _outerProbe.x;
  e[SHADOW_STASH.offsetV] = _innerProbe.y - scale * _outerProbe.y;
}

/**
 * Give the sun's shadow its two-tile behaviour. Returns the uninstall, which
 * restores three's prototype methods.
 */
export function installSunCascades(
  shadow: THREE.DirectionalLightShadow,
  state: SunCascadeState
): () => void {
  const internals = shadow as unknown as ShadowInternals;
  const innerCamera = new THREE.OrthographicCamera();
  const innerMatrix = new THREE.Matrix4();
  const innerFrustum = new THREE.Frustum();
  const viewports = [new THREE.Vector4(), new THREE.Vector4()];
  const prototype = Object.getPrototypeOf(shadow) as CascadeOverrides;

  // Until the rig's first refit there is no inner box: behave as one map.
  const active = () => state.enabled && state.innerHalf > 0;
  const overrides: CascadeOverrides = {
    getFrameExtents: () => (active() ? ATLAS_EXTENTS : SINGLE_EXTENTS),
    getViewportCount: () => (active() ? 2 : 1),
    getViewport: (index: number) => (active() ? viewports[index] : FULL_VIEWPORT),
    getCamera: (index = 0) => (active() && index === 1 ? innerCamera : shadow.camera),
    getFrustum: (index = 0) => (active() && index === 1 ? innerFrustum : internals._frustum),
    updateMatrices: (light: THREE.Light) => {
      const mode = shadowModeValue(state);
      if (!active()) {
        internals._frameExtents.copy(SINGLE_EXTENTS);
        prototype.updateMatrices.call(shadow, light);
        writeCascadeStash(shadow.matrix, null, 0, _probe, mode);
        return;
      }
      internals._frameExtents.copy(ATLAS_EXTENTS);
      cascadeViewport(0, shadow.mapSize.x, viewports[0]);
      cascadeViewport(1, shadow.mapSize.x, viewports[1]);

      // Outer: exactly what three's own DirectionalLightShadow does, in tile 0.
      const camera = shadow.camera;
      const directional = light as THREE.DirectionalLight;
      _lightPosition.setFromMatrixPosition(light.matrixWorld);
      camera.position.copy(_lightPosition);
      _probe.setFromMatrixPosition(directional.target.matrixWorld);
      camera.lookAt(_probe);
      camera.updateMatrixWorld();
      internals._updateMatrix(camera, shadow.matrix, internals._frustum, viewports[0]);

      // Inner: same orientation and depth range, smaller box, tile 1.
      innerCamera.position
        .copy(state.innerCentre)
        .addScaledVector(state.sunDirection, state.distance);
      innerCamera.quaternion.copy(camera.quaternion);
      innerCamera.left = -state.innerHalf;
      innerCamera.right = state.innerHalf;
      innerCamera.top = state.innerHalf;
      innerCamera.bottom = -state.innerHalf;
      innerCamera.near = camera.near;
      innerCamera.far = camera.far;
      innerCamera.updateProjectionMatrix();
      slantShadowRows(innerCamera, state.slant);
      innerCamera.updateMatrixWorld();
      internals._updateMatrix(innerCamera, innerMatrix, innerFrustum, viewports[1]);

      const outerHalf = Math.max(1e-6, camera.right);
      writeCascadeStash(shadow.matrix, innerMatrix, outerHalf / state.innerHalf, _probe, mode);
    },
  };

  const target = shadow as unknown as Record<string, unknown>;
  for (const key of OVERRIDDEN) target[key] = overrides[key];

  return () => {
    for (const key of OVERRIDDEN) delete target[key];
    internals._frameExtents.copy(SINGLE_EXTENTS);
    writeCascadeStash(shadow.matrix, null, 0, _probe, 1);
  };
}
