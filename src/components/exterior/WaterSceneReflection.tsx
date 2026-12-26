import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { artOn } from '../../runtime/artSwitches';
import { getRiverCenterZ, MILLOS_RIVER_CONFIG } from '../terrain/splatMapGenerator';
import { CANAL_OUTLET, CANAL_WEIR_IMPACT } from './canalOutletGeometry';
import { makePictureSolid } from './solidPicture';

export const WATER_SCENE_REFLECTION = {
  texture: { value: null as THREE.Texture | null },
  matrix: { value: new THREE.Matrix4() },
  ready: { value: 0 },
  gain: { value: 1 },
};
const CAPTURE_LAYER = 29;
const MAX_DRAWS = 96;
const MAX_TRIANGLES = 180000;
const centre = new THREE.Vector3(
  CANAL_WEIR_IMPACT.position[0],
  CANAL_OUTLET.lowerLevel,
  CANAL_WEIR_IMPACT.position[1]
);
/** ART E5: the picture follows the viewer along the river, a little wider than the view. */
export const RIVER_MIRROR = {
  widen: 1.32,
  width: 768,
  height: 384,
  ahead: 34,
  reach: 120,
} as const;
const _look = new THREE.Vector3();
/** The place on the river the picture is made for: where the viewer looks at the water. */
export function riverMirrorCentre(camera: THREE.Camera, out: THREE.Vector3): THREE.Vector3 {
  camera.getWorldDirection(_look);
  const drop = camera.position.y - CANAL_OUTLET.lowerLevel;
  const steps = _look.y < -0.02 ? drop / -_look.y : Infinity;
  const flat = Math.max(1e-3, Math.hypot(_look.x, _look.z));
  const ahead = Math.min(RIVER_MIRROR.ahead, steps * flat);
  const half = MILLOS_RIVER_CONFIG.length / 2,
    middle = MILLOS_RIVER_CONFIG.position[0];
  const x = THREE.MathUtils.clamp(
    camera.position.x + (_look.x / flat) * ahead,
    middle - half,
    middle + half
  );
  return out.set(x, CANAL_OUTLET.lowerLevel, getRiverCenterZ(x, MILLOS_RIVER_CONFIG));
}

const { position: river, length, meander, bankWidth, waterLevel } = MILLOS_RIVER_CONFIG;
const RIVER_BOX = new THREE.Box3(
  new THREE.Vector3(
    river[0] - length / 2 - bankWidth,
    waterLevel - 1,
    river[1] - meander - bankWidth
  ),
  new THREE.Vector3(
    river[0] + length / 2 + bankWidth,
    waterLevel + 1,
    river[1] + meander + bankWidth
  )
);
const _clip = new THREE.Matrix4(),
  _frustum = new THREE.Frustum();
/** Whether any of the river may be in view. That it is submitted says nothing: its sphere is
 * 163 m round, so three draws it whichever way somebody near it looks. */
function riverInView(camera: THREE.Camera): boolean {
  _clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  return _frustum
    .setFromProjectionMatrix(_clip, camera.coordinateSystem, camera.reversedDepth)
    .intersectsBox(RIVER_BOX);
}

/** The viewer's own place with a wider lens. Reflector clones this camera for its own, so it
 * must go on working out its matrices: with that off, the mirrored camera never moves. */
export function widenRiverView(camera: THREE.PerspectiveCamera, wide: THREE.PerspectiveCamera) {
  wide.copy(camera, false);
  wide.clearViewOffset();
  wide.fov =
    2 *
    THREE.MathUtils.radToDeg(
      Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * RIVER_MIRROR.widen)
    );
  wide.updateProjectionMatrix();
  wide.matrixAutoUpdate = wide.matrixWorldAutoUpdate = true;
  wide.matrixWorld.copy(camera.matrixWorld);
  wide.matrixWorldInverse.copy(camera.matrixWorldInverse);
}

type Request = (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => void;
let request: Request | null = null;
export function captureWaterScene(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera
) {
  request?.(renderer, scene, camera);
}

/** ART E5: what goes into the river's picture first, inside the same allowance as before.
 * The ground of both banks (one draw of 33,000 triangles): without it the tufts, stones and
 * trees that stand on it hang in the water as loose blots with sky between them. Then the
 * trees, which make the outline, the lightest lists first and never more than their share.
 * Then what is built, by nearness; and small planting only with what is left. */
const RIVER_GROUND = new Set([
  'world-terrain',
  'terrain-fitted-river-shore',
  'river-culvert-bank',
  'road-tunnel-hill',
]);
const TREE_SHARE = 90000;
const enum Rank {
  ground,
  tree,
  built,
  planted,
}
function riverRank(mesh: THREE.Mesh): Rank {
  if (RIVER_GROUND.has(mesh.name) || RIVER_GROUND.has(mesh.parent?.name ?? '')) return Rank.ground;
  if (mesh.name.startsWith('valley-tree-')) return Rank.tree;
  return (mesh as THREE.InstancedMesh).isInstancedMesh ? Rank.planted : Rank.built;
}

function excludeMaterial(material: THREE.Material): boolean {
  return (
    material instanceof THREE.ShaderMaterial ||
    material.transparent ||
    (material as THREE.MeshPhysicalMaterial).transmission > 0
  );
}

/** Select final visible geometry, including final static batches. Borrow only;
 * sources, materials, transforms and cached textures never change ownership.
 */
export function selectWaterReflectionObjects(
  scene: THREE.Scene,
  layers?: THREE.Layers,
  about: THREE.Vector3 = centre,
  ranked = false
) {
  const candidates: { mesh: THREE.Mesh; distance: number; triangles: number; rank: number }[] = [];
  const lights: THREE.Light[] = [];
  const point = new THREE.Vector3();
  scene.traverseVisible((object) => {
    // A fresh list each capture respects hidden parents and changing camera layers.
    // Lights share the walk, but never the geometry distance or budget limits.
    if ((object as THREE.Light).isLight && (!layers || object.layers.test(layers))) {
      lights.push(object as THREE.Light);
    }
    const mesh = object as THREE.Mesh;
    if (
      !mesh.isMesh ||
      (mesh as THREE.SkinnedMesh).isSkinnedMesh ||
      (layers && !mesh.layers.test(layers))
    )
      return;
    const material = mesh.material;
    if (Array.isArray(material) ? material.some(excludeMaterial) : excludeMaterial(material))
      return;
    const instanced = mesh as THREE.InstancedMesh;
    const triangles =
      ((mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3) *
      (instanced.isInstancedMesh ? instanced.count : 1);
    if (triangles > MAX_TRIANGLES) return;
    const rank = ranked ? riverRank(mesh) : Rank.built;
    if (rank === Rank.ground || rank === Rank.tree) {
      // Both lie all over the valley, so a middle and a radius say nothing about them.
      if (triangles > 0) candidates.push({ mesh, distance: triangles, triangles, rank });
      return;
    }
    const sphere = instanced.isInstancedMesh
      ? instanced.boundingSphere
      : mesh.geometry.boundingSphere;
    if (!sphere) return;
    point.copy(sphere.center).applyMatrix4(mesh.matrixWorld);
    const distance = point.distanceTo(about),
      radius = sphere.radius * mesh.matrixWorld.getMaxScaleOnAxis();
    if (distance - radius > 75) return;
    candidates.push({ mesh, distance, triangles, rank });
  });
  candidates.sort((a, b) => a.rank - b.rank || a.distance - b.distance);
  const selected: THREE.Mesh[] = [];
  let triangles = 0;
  let draws = 0;
  let trees = 0;
  for (const candidate of candidates) {
    if (draws >= MAX_DRAWS) break;
    const cost = Array.isArray(candidate.mesh.material)
      ? Math.max(1, candidate.mesh.geometry.groups.length)
      : 1;
    if (triangles + candidate.triangles > MAX_TRIANGLES || draws + cost > MAX_DRAWS) continue;
    if (candidate.rank === Rank.tree && (trees += candidate.triangles) > TREE_SHARE) continue;
    selected.push(candidate.mesh);
    draws += cost;
    triangles += candidate.triangles;
  }
  return { selected, triangles, draws, lights };
}

/** One regional reflected plane, at the river's actual -2m datum. No composer
 * takeover; the receiving water requests a due capture at its final camera pose.
 * Working if High/Ultra gets recognizable borrowed scenery, other tiers retain
 * analytic water, and capture failure/unmount restores every borrowed state.
 */
export function WaterSceneReflection() {
  const { gl, scene, camera } = useThree();
  const marker = useRef<THREE.Group>(null);
  const data = useRef({ noStaticBatch: true });
  useEffect(() => {
    let reflector: Reflector | null = null,
      active = false,
      failed = false,
      lastAttempt = -Infinity;
    const lastPosition = new THREE.Vector3(),
      lastRotation = new THREE.Quaternion();
    const viewport = new THREE.Vector4(),
      scissor = new THREE.Vector4(),
      clear = new THREE.Color();
    const inverse = new THREE.Matrix4(),
      projected = new THREE.Vector3(),
      captureGroup = new THREE.Group();
    const follows = artOn('E5');
    const about = follows ? new THREE.Vector3() : centre;
    const wide = new THREE.PerspectiveCamera();
    const savedLayers: { object: THREE.Object3D; mask: number }[] = [];
    const reset = () => {
      WATER_SCENE_REFLECTION.ready.value = 0;
      WATER_SCENE_REFLECTION.texture.value = null;
      reflector?.dispose();
      reflector?.geometry.dispose();
      reflector = null;
      failed = false;
      lastAttempt = -Infinity;
    };
    const capture: Request = (renderer, world, view) => {
      const quality = useGraphicsStore.getState().graphics.quality;
      if (quality !== 'high' && quality !== 'ultra') {
        WATER_SCENE_REFLECTION.ready.value = 0;
        return;
      }
      if (
        active ||
        failed ||
        renderer !== gl ||
        world !== scene ||
        view !== camera ||
        scene.overrideMaterial ||
        !useGameSimulationStore.getState().isTabVisible
      )
        return;
      if (document.documentElement.dataset.millosStartupReady !== 'true') return;
      if (follows) {
        // The picture that is there stays good for the look back.
        if (!riverInView(camera)) return;
        riverMirrorCentre(camera, about);
      }
      if (
        camera.position.y < CANAL_OUTLET.lowerLevel + 0.25 ||
        camera.position.distanceTo(about) > RIVER_MIRROR.reach
      ) {
        WATER_SCENE_REFLECTION.ready.value = 0;
        return;
      }
      projected.copy(about).project(camera);
      if (
        !follows &&
        (Math.abs(projected.x) > 1.6 ||
          Math.abs(projected.y) > 1.6 ||
          projected.z < 0 ||
          projected.z > 1)
      ) {
        WATER_SCENE_REFLECTION.ready.value = 0;
        return;
      }
      const now = performance.now();
      const cameraMoved =
        lastPosition.distanceToSquared(camera.position) > 0.25 ||
        lastRotation.angleTo(camera.quaternion) > 0.025;
      if (
        WATER_SCENE_REFLECTION.ready.value &&
        // The picture keeps its own projector and fades at its edges: turning only
        // uncovers its rim, and a few steps shift it by less than the ripples do.
        (lastPosition.distanceToSquared(camera.position) > (follows ? 64 : 4) ||
          lastRotation.angleTo(camera.quaternion) > (follows ? 0.9 : 0.1))
      )
        WATER_SCENE_REFLECTION.ready.value = 0;
      const minIntervalMs = WATER_SCENE_REFLECTION.ready.value && !cameraMoved ? 2000 : 250;
      if (now - lastAttempt < minIntervalMs) return;
      lastAttempt = now;
      const selectionStarted = performance.now();
      const { selected, triangles, lights } = selectWaterReflectionObjects(
        scene,
        camera.layers,
        about,
        follows
      );
      const selectionCpuMs = performance.now() - selectionStarted;
      if (!selected.length) return;
      if (!reflector) {
        reflector = new Reflector(new THREE.PlaneGeometry(1, 1), {
          textureWidth: follows ? RIVER_MIRROR.width : 512,
          textureHeight: follows ? RIVER_MIRROR.height : 256,
          multisample: 0,
          clipBias: 0.003,
        });
        reflector.rotation.x = -Math.PI / 2;
        reflector.position.y = CANAL_OUTLET.lowerLevel;
        reflector.updateMatrixWorld(true);
        reflector.getRenderTarget().texture.name =
          'MillOS junction reflection, linear borrowed scenery';
        reflector.getRenderTarget().texture.colorSpace = THREE.LinearSRGBColorSpace;
      }
      // All actual lights participate on the private capture layer, preserving
      // the existing NUM_LIGHTS shader configuration and borrowed shadow maps.
      savedLayers.length = 0;
      const save = (object: THREE.Object3D) => {
        savedLayers.push({ object, mask: object.layers.mask });
        object.layers.enable(CAPTURE_LAYER);
      };
      for (const mesh of selected) save(mesh);
      for (const light of lights) save(light);
      let viewer: THREE.Camera = camera;
      if (follows && camera instanceof THREE.PerspectiveCamera) {
        widenRiverView(camera, wide);
        wide.layers.set(CAPTURE_LAYER);
        viewer = wide;
      }
      const target = renderer.getRenderTarget(),
        face = renderer.getActiveCubeFace(),
        mip = renderer.getActiveMipmapLevel();
      const xr = renderer.xr.enabled,
        shadowAuto = renderer.shadowMap.autoUpdate,
        shadowNeeds = renderer.shadowMap.needsUpdate;
      const scissorTest = renderer.getScissorTest(),
        alpha = renderer.getClearAlpha(),
        background = scene.background,
        mask = camera.layers.mask;
      renderer.getViewport(viewport);
      renderer.getScissor(scissor);
      renderer.getClearColor(clear);
      const beforeStats = { ...renderer.info.render };
      const autoReset = renderer.info.autoReset;
      const started = performance.now();
      active = true;
      try {
        renderer.info.autoReset = false;
        camera.layers.set(CAPTURE_LAYER);
        scene.background = null;
        renderer.setClearColor(0, 0);
        renderer.setScissorTest(false);
        renderer.shadowMap.needsUpdate = false;
        reflector.onBeforeRender(
          renderer,
          scene,
          viewer as THREE.PerspectiveCamera,
          reflector.geometry,
          reflector.material as THREE.ShaderMaterial,
          captureGroup
        );
        if (follows) makePictureSolid(renderer, reflector.getRenderTarget());
        // The projector belongs to this successful image, never a newer camera.
        inverse.copy(reflector.matrixWorld).invert();
        WATER_SCENE_REFLECTION.matrix.value
          .copy((reflector.material as THREE.ShaderMaterial).uniforms.textureMatrix.value)
          .multiply(inverse);
        WATER_SCENE_REFLECTION.texture.value = reflector.getRenderTarget().texture;
        WATER_SCENE_REFLECTION.ready.value = 1;
        lastPosition.copy(camera.position);
        lastRotation.copy(camera.quaternion);
        if (marker.current)
          Object.assign(marker.current.userData, {
            captures: (marker.current.userData.captures ?? 0) + 1,
            firstCpuMs: marker.current.userData.firstCpuMs ?? performance.now() - started,
            lastCpuMs: performance.now() - started,
            selectionCpuMs,
            submittedCalls: renderer.info.render.calls - beforeStats.calls,
            draws: selected.length,
            triangles,
            plane: CANAL_OUTLET.lowerLevel,
            lastCaptureSuccessful: true,
          });
      } catch (error) {
        failed = true;
        WATER_SCENE_REFLECTION.ready.value = 0;
        if (marker.current) marker.current.userData.error = String(error);
        console.error('MillOS junction reflection failed', error);
      } finally {
        // Keep nested submissions in the frame total. Three's render-call
        // frame counter stays monotonic; startup owns a separate draw serial.
        renderer.info.autoReset = autoReset;
        camera.layers.mask = mask;
        scene.background = background;
        for (const saved of savedLayers) saved.object.layers.mask = saved.mask;
        renderer.xr.enabled = xr;
        renderer.shadowMap.autoUpdate = shadowAuto;
        renderer.shadowMap.needsUpdate = shadowNeeds;
        renderer.setRenderTarget(target, face, mip);
        renderer.setViewport(viewport);
        renderer.setScissor(scissor);
        renderer.setScissorTest(scissorTest);
        renderer.setClearColor(clear, alpha);
        active = false;
      }
    };
    const unsubscribe = useGraphicsStore.subscribe((state, previous) => {
      if (state.graphics.quality !== previous.graphics.quality) reset();
    });
    request = capture;
    gl.domElement.addEventListener('webglcontextlost', reset);
    gl.domElement.addEventListener('webglcontextrestored', reset);
    window.addEventListener('resize', reset);
    return () => {
      unsubscribe();
      if (request === capture) request = null;
      gl.domElement.removeEventListener('webglcontextlost', reset);
      gl.domElement.removeEventListener('webglcontextrestored', reset);
      window.removeEventListener('resize', reset);
      reset();
    };
  }, [gl, scene, camera]);
  return <group ref={marker} name="junction-reflection-capture" userData={data.current} />;
}
