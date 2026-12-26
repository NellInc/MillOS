import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type * as THREE from 'three';
import { DoubleSide, Frustum, Material, Matrix4 } from 'three';
import {
  beginStartupTask,
  drawStartupFrame,
  getStartupDrawSerial,
  getStartupSnapshot,
  markStartupPrepared,
  markStartupReady,
  registerStartupDrawOwner,
  setStartupDeferredShaders,
  setStartupSettleFrames,
  setStartupShaderProgress,
  StartupFrameWindow,
  subscribeStartup,
} from '../utils/startupReadiness';
import { createStartupFirstDraws, type StartupFirstDraws } from '../utils/startupFirstDraws';
import { getRuntimeMode } from '../runtime/runtimeMode';
import { isPostProcessingActive, useGraphicsStore } from '../stores/graphicsStore';
import { leftOutOf, onlyShown, prepareLeftOut } from './startupHidden';

/** Visible time one truck prewarm attempt may hold the cover before it is deferred. */
const TRUCK_PREPARATION_WINDOW_MS = 15000;
/** Per-tick CPU budget for shader uniform/attribute metadata inspection so the cover stays responsive. */
const SHADER_POLL_BUDGET_MS = 12;
// A small recompile can finish synchronously without a second queue.
const WORLD_LINK_BATCH = 16;
/**
 * Between two looks at the world's links: the more there are to ask after, the longer. The driver
 * finishes a handful a second on a slow Mac, and asking after 400 of them every 10 ms kept a quarter
 * of a processor busy. The last few are still asked after every 10 ms.
 */
const linkPollMs = (pending: number): number => Math.min(50, 10 + pending / 8);
/**
 * How many of the prepared materials one look asks after; the next look goes on from there. There
 * are two looks a frame, and with all 3,600 materials in each they took 5 ms of the 33 a slow Mac
 * has, while the frames were being timed. All of them are asked when a preparation is done, right
 * before readiness is certified and when a slow scene is opened.
 * Working if a material changed anywhere in the world never certifies.
 */
const MATERIALS_A_LOOK = 512;

/** CPU ticks remain live while the actual callers withhold unfinished world draws. */
export function StartupReadiness(): null {
  const windowRef = useRef(new StartupFrameWindow());
  const lastDrawRef = useRef(getStartupDrawSerial());
  const preparationGuardRef = useRef<(whole?: boolean) => boolean>(() => false);
  // Strict readiness certifies prepared trucks; a deferred prewarm admits only
  // the explicit slow-device open. Working if a deferred truck never marks ready.
  const trucksPreparedRef = useRef<() => boolean>(() => false);
  const retireObserversRef = useRef<() => void>(() => {});
  const openedRef = useRef<() => void>(() => {});
  const ready = useSyncExternalStore(subscribeStartup, () => getStartupSnapshot().ready);
  const { gl: renderer, scene, camera: mainCamera } = useThree();
  useEffect(() => {
    let cancelled = false;
    let failed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A series of nested setTimeout(0) calls adds a browser timer clamp
    // between every metadata slice. Use a task queue only while making progress;
    // pending links still back off, and every slice rechecks the full stamp.
    const channel =
      typeof window.MessageChannel === 'function' ? new window.MessageChannel() : null;
    let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
    let release: ReturnType<typeof beginStartupTask> | undefined;
    let ownedRevisions = 0;
    const resourceRevision = () => getStartupSnapshot().revision - ownedRevisions;
    const beginTask = () => {
      if (!release) {
        release = beginStartupTask();
        ownedRevisions++;
      }
    };
    const previousTelemetry = scene.userData.startupPreparation;
    const telemetry = {
      worldMaterials: 0,
      worldPrograms: 0,
      worldSubmittedAt: 0,
      worldCompletedAt: 0,
      worldMetadataMilliseconds: 0,
      truckMetadataMilliseconds: 0,
      stagedMaps: 0,
      stagingMilliseconds: 0,
      firstDraws: 0,
      firstDrawsLeft: 0,
      leftOut: 0,
      leftOutCompletedAt: 0,
    };
    scene.userData.startupPreparation = telemetry;
    let target: THREE.WebGLRenderTarget | null = null;
    type PreparedProgram = {
      program?: WebGLProgram;
      diagnostics?: { runnable: boolean };
      isReady: () => boolean;
      getUniforms: () => unknown;
      getAttributes: () => unknown;
    };
    // The stock key stringifies onBeforeCompile. Retain its exact inputs
    // instead of stringifying thousands of identical functions twice per frame.
    // Dynamic key providers must still run, even at the same material version.
    const stockKey = Material.prototype.customProgramCacheKey;
    const stockHook = Material.prototype.onBeforeCompile;
    type Stamp = { version: number; key: string; material: THREE.Material; stock: boolean };
    type Configuration = {
      checks: Stamp[];
      resourceRevision: number;
      environment: THREE.Scene['environment'];
      quality: string;
      target: THREE.WebGLRenderTarget | null;
      targetColourSpace: string;
      toneMapping: THREE.ToneMapping;
      materials: Map<THREE.Material, Stamp>;
      programs: Set<PreparedProgram>;
      /** Where in `checks` the next look begins. */
      nextCheck: number;
      ready: boolean;
      /** Outlived its window: released the cover's barrier, still polled. */
      deferred?: boolean;
    };
    let world: Configuration | undefined;
    let trucks: Configuration | undefined;
    // A benchmark page has everything compiled before its frames are measured (D-145).
    const { benchmark, operationalCapture } = getRuntimeMode();
    const coverWaitsForAll = benchmark && !operationalCapture;
    const shown = coverWaitsForAll ? scene : onlyShown(scene);
    let leftOut: THREE.Object3D[] = [];
    let endLeftOut: (() => void) | undefined;
    // Called every frame once the cover is off, strictly ready or opened by hand.
    openedRef.current = () => {
      if (!leftOut.length || !world?.ready || cancelled || failed) return;
      const objects = leftOut;
      leftOut = [];
      endLeftOut?.();
      endLeftOut = prepareLeftOut({
        renderer,
        scene,
        camera: mainCamera,
        objects,
        // What it shares with the world is the compiler's own change, as with the trucks.
        compiled: (materials) => {
          for (const material of materials) {
            const stamp = world?.materials.get(material);
            if (!stamp) continue;
            stamp.version = material.version;
            stamp.key = material.customProgramCacheKey();
          }
        },
        done: () => {
          telemetry.leftOutCompletedAt = performance.now();
        },
      });
    };
    let stagingTimer: ReturnType<typeof setTimeout> | undefined;
    let firstDraws: StartupFirstDraws | undefined;
    const endFirstDraws = () => {
      firstDraws?.dispose();
      firstDraws = undefined;
    };
    const finishTask = (error = false) => {
      if (release) {
        release(error);
        ownedRevisions++;
        release = undefined;
      }
    };
    const fail = (error: unknown) => {
      if (cancelled || failed) return;
      failed = true;
      clearTimeout(stagingTimer);
      clearTimeout(timer);
      endFirstDraws();
      clearTimeout(deadlineTimer);
      showDeferred(false);
      beginTask();
      finishTask(true);
      console.error('Startup shader preparation failed', error);
    };
    // The truck window measures the current attempt in visible time: it is
    // re-armed for every attempt, dropped on invalidation and while the tab is
    // hidden, and on expiry the attempt is deferred, never failed. Deferral
    // releases the cover's barrier so the loaded scene can be opened; the
    // compile keeps being polled and a late finish still certifies readiness.
    // Working if a slow compile ends with "Open loaded scene", never Reload.
    let deferredShown = false;
    const showDeferred = (deferred: boolean) => {
      if (deferredShown === deferred) return;
      deferredShown = deferred;
      setStartupDeferredShaders(deferred);
    };
    const disarmTruckWindow = () => {
      clearTimeout(deadlineTimer);
      deadlineTimer = undefined;
    };
    const deferTrucks = () => {
      deadlineTimer = undefined;
      if (cancelled || failed || !trucks || trucks.ready || trucks.deferred) return;
      trucks.deferred = true;
      finishTask();
      showDeferred(true);
      console.warn('Truck shader preparation is slow; the loaded scene can be opened');
    };
    const armTruckWindow = () => {
      disarmTruckWindow();
      if (document.visibilityState === 'hidden') return;
      deadlineTimer = setTimeout(deferTrucks, TRUCK_PREPARATION_WINDOW_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') disarmTruckWindow();
      else if (trucks && !trucks.ready && !trucks.deferred) armTruckWindow();
    };
    document.addEventListener('visibilitychange', onVisibility);
    const colourSpace = () => target?.texture.colorSpace ?? renderer.outputColorSpace;
    const current = (configuration: Configuration, whole: boolean): boolean => {
      if (renderer.getContext().isContextLost())
        throw new Error('Shader context was lost during preparation');
      // Camera movement after an explicit slow open can retire a material
      // before the strict window closes. Recompile only detached variants.
      // A dead program still owned by a material is a terminal rendering fault.
      let retired = false;
      for (const program of configuration.programs) {
        if (program.program) continue;
        for (const material of configuration.materials.keys()) {
          const { programs } = renderer.properties.get(material) as {
            programs?: Map<string, PreparedProgram>;
          };
          if (!programs) continue;
          for (const live of programs.values())
            if (live === program) throw new Error('Shader was disposed during preparation');
        }
        retired = true;
      }
      if (retired) return false;
      if (
        resourceRevision() !== configuration.resourceRevision ||
        scene.environment !== configuration.environment ||
        useGraphicsStore.getState().graphics.quality !== configuration.quality ||
        target !== configuration.target ||
        colourSpace() !== configuration.targetColourSpace ||
        renderer.toneMapping !== configuration.toneMapping
      )
        return false;
      // Check the live materials without copying the entire assembly on
      // each poll and each draw in the stable-frame window.
      const { checks } = configuration;
      const looks = whole ? checks.length : Math.min(checks.length, MATERIALS_A_LOOK);
      for (let i = 0; i < looks; i++) {
        if (configuration.nextCheck >= checks.length) configuration.nextCheck = 0;
        const config = checks[configuration.nextCheck++];
        const material = config.material;
        if (material.version !== config.version) return false;
        if (
          config.stock &&
          material.customProgramCacheKey === stockKey &&
          material.onBeforeCompile === stockHook &&
          material.onBeforeCompile.toString === Function.prototype.toString
        )
          continue;
        if (material.customProgramCacheKey() !== config.key) return false;
      }
      return true;
    };
    const invalidate = () => {
      clearTimeout(stagingTimer);
      clearTimeout(timer);
      endFirstDraws();
      disarmTruckWindow();
      showDeferred(false);
      world = undefined;
      trucks = undefined;
      setStartupShaderProgress(0, 0);
      beginTask();
    };
    const valid = (whole = false): boolean => {
      if (cancelled || failed) return false;
      // Nothing is admitted while the world links, and its poll checks it until then.
      if (world && !world.ready) return false;
      try {
        if ((world && !current(world, whole)) || (trucks && !current(trucks, whole))) {
          invalidate();
          return false;
        }
        return !!world?.ready && (!!trucks?.ready || !!trucks?.deferred);
      } catch (error) {
        fail(error);
        return false;
      }
    };
    preparationGuardRef.current = valid;
    trucksPreparedRef.current = () => !!trucks?.ready;
    const compile = (objects: THREE.Object3D[]): Configuration => {
      const previousTarget = renderer.getRenderTarget();
      const cubeFace = renderer.getActiveCubeFace();
      const mipLevel = renderer.getActiveMipmapLevel();
      const materials = new Map<THREE.Material, Stamp>();
      const programs = new Set<PreparedProgram>();
      try {
        renderer.setRenderTarget(target);
        scene.updateMatrixWorld();
        mainCamera.updateMatrixWorld();
        for (const object of objects) {
          const submitted =
            object === scene
              ? renderer.compile(object, mainCamera)
              : renderer.compile(object, mainCamera, scene);
          for (const material of submitted) {
            const { programs: variants } = renderer.properties.get(material) as {
              programs?: Map<string, PreparedProgram>;
            };
            if (!(variants instanceof Map) || variants.size === 0)
              throw new Error('Compiled material has no shader variants');
            for (const program of variants.values()) programs.add(program);
            // Double-sided preparation can increment version. Capture AFTER submission.
            materials.set(material, {
              material,
              stock:
                material.customProgramCacheKey === stockKey &&
                material.onBeforeCompile === stockHook &&
                material.onBeforeCompile.toString === Function.prototype.toString,
              version: material.version,
              key: material.customProgramCacheKey(),
            });
          }
        }
      } finally {
        renderer.setRenderTarget(previousTarget, cubeFace, mipLevel);
      }
      return {
        resourceRevision: resourceRevision(),
        environment: scene.environment,
        quality: useGraphicsStore.getState().graphics.quality,
        target,
        targetColourSpace: colourSpace(),
        toneMapping: renderer.toneMapping,
        materials,
        checks: Array.from(materials.values()),
        programs,
        nextCheck: 0,
        ready: false,
      };
    };
    // Three's two-sided transparent draw increments version twice. Observe the
    // actual object pass; accept exactly those two increments, never a blind
    // post-draw restamp that could conceal a genuine material change.
    // Working if DoubleSide draws settle while authored needsUpdate still invalidates.
    const observers = new Map<THREE.Object3D, () => void>();
    let observedWorld: Configuration | undefined;
    const retireObservers = () => {
      for (const restore of observers.values()) restore();
      observers.clear();
      observedWorld = undefined;
    };
    retireObserversRef.current = retireObservers;
    const twoPass = (material: THREE.Material) =>
      material?.transparent && material.side === DoubleSide && !material.forceSinglePass;
    const observeDoubleSideDraws = () => {
      if (world === observedWorld) return;
      observedWorld = world;
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh || observers.has(object)) return;
        const material = mesh.material;
        if (!(Array.isArray(material) ? material.some(twoPass) : twoPass(material))) return;
        const oldBefore = object.onBeforeRender,
          oldAfter = object.onAfterRender;
        let observed: THREE.Material | undefined;
        let expected: Stamp | undefined;
        let version = -1;
        const before: THREE.Object3D['onBeforeRender'] = function (this: THREE.Object3D, ...args) {
          oldBefore.apply(this, args);
          const material = args[4];
          expected = world?.materials.get(material);
          observed =
            material.transparent &&
            material.side === DoubleSide &&
            !material.forceSinglePass &&
            material.version === expected?.version
              ? material
              : undefined;
          version = material.version;
        };
        const after: THREE.Object3D['onAfterRender'] = function (this: THREE.Object3D, ...args) {
          oldAfter.apply(this, args);
          const material = args[4];
          if (
            !cancelled &&
            material === observed &&
            expected &&
            world?.materials.get(material) === expected &&
            material.transparent &&
            material.side === DoubleSide &&
            !material.forceSinglePass &&
            material.version === version + 2 &&
            material.customProgramCacheKey() === expected.key
          )
            expected.version = material.version;
          observed = undefined;
        };
        object.onBeforeRender = before;
        object.onAfterRender = after;
        observers.set(object, () => {
          if (object.onBeforeRender === before) object.onBeforeRender = oldBefore;
          if (object.onAfterRender === after) object.onAfterRender = oldAfter;
        });
      });
    };
    // Submit resident CPU maps while the driver links the world. Never wait
    // for staging: the first beauty draw handles all remaining uploads. Only
    // prime generated 2D maps used in the opening frustum, never video,
    // dynamic canvases, render targets or unloaded image assets.
    const stageMaps = (configuration: Configuration) => {
      if (configuration.ready || failed || !renderer.initTexture) return;
      const frustum = new Frustum().setFromProjectionMatrix(
        new Matrix4().multiplyMatrices(mainCamera.projectionMatrix, mainCamera.matrixWorldInverse)
      );
      const maps = new Set<THREE.DataTexture>();
      const seen = new Set<THREE.Material>();
      const collect = (source: THREE.Material) => {
        const material = source as THREE.MeshStandardMaterial;
        if (!material.visible || seen.has(material)) return;
        seen.add(material);
        for (const map of [
          material.map,
          material.normalMap,
          material.roughnessMap,
          material.metalnessMap,
          material.aoMap,
        ]) {
          const data = map as THREE.DataTexture | null;
          if (
            data?.isDataTexture &&
            !data.isRenderTargetTexture &&
            data.image?.data &&
            data.version > 0
          )
            maps.add(data);
        }
      };
      scene.traverseVisible((object) => {
        const mesh = object as THREE.Mesh;
        if (
          !mesh.isMesh ||
          !mesh.layers.test(mainCamera.layers) ||
          (mesh.frustumCulled && !frustum.intersectsObject(mesh))
        )
          return;
        if (Array.isArray(mesh.material)) mesh.material.forEach(collect);
        else collect(mesh.material);
      });
      const pending = maps.values();
      const stage = () => {
        if (
          cancelled ||
          failed ||
          configuration !== world ||
          configuration.ready ||
          document.visibilityState === 'hidden'
        )
          return;
        const start = performance.now();
        try {
          do {
            const next = pending.next();
            if (next.done) return;
            renderer.initTexture(next.value);
            telemetry.stagedMaps++;
          } while (performance.now() - start < 3);
          stagingTimer = setTimeout(stage, 0);
        } catch (error) {
          fail(error);
        } finally {
          telemetry.stagingMilliseconds += performance.now() - start;
        }
      };
      if (maps.size) stagingTimer = setTimeout(stage, 0);
    };
    // Loading-bar counts: programs linked of those submitted, world then trucks.
    // A re-submission abandons the old configuration. The loading bar must
    // not keep its materials and linked programs alive for the whole visit.
    // Working if the count climbs while the links finish, not only once the
    // last one has: it stood at 0 for the world's whole link otherwise.
    const unlinkedBy = new WeakMap<Configuration, Set<PreparedProgram>>();
    const reportShaders = () => {
      let total = 0;
      let linked = 0;
      for (const configuration of [world, trucks]) {
        if (!configuration) continue;
        total += configuration.programs.size;
        linked +=
          configuration.programs.size -
          (configuration.ready ? 0 : (unlinkedBy.get(configuration)?.size ?? 0));
      }
      setStartupShaderProgress(linked, total);
    };
    const poll = (configuration: Configuration, truck: boolean) => {
      const remaining = new Set(configuration.programs);
      // Three's first getUniforms() queries the driver for the link log.
      // Reading it while hundreds of other links are queued can synchronise
      // the browser with the GPU process. Drain the world completion queries
      // first, then inspect metadata in a separate task. Trucks are independent
      // and retain their per-program progress and visible-time deadline.
      const linking = !truck && remaining.size >= WORLD_LINK_BATCH ? new Set(remaining) : null;
      unlinkedBy.set(configuration, linking ?? remaining);
      // Keep the cursor across slices. A pending KHR link query itself can
      // exhaust a slice on High. Restarting at the first entry each time
      // would starve later programs, even those that have already linked.
      let cursor = (linking ?? remaining).values();
      const check = () => {
        if (cancelled || failed || (truck ? trucks : world) !== configuration) return;
        try {
          if (!current(configuration, false)) {
            invalidate();
            return;
          }
          const pending = linking?.size ? linking : remaining;
          const beforeCount = pending.size;
          const batchStart = performance.now();
          let yieldedMidBatch = false;
          let first = true;
          while (pending.size) {
            if (!first && performance.now() - batchStart >= SHADER_POLL_BUDGET_MS) {
              yieldedMidBatch = true;
              break;
            }
            first = false;
            const entry = cursor.next();
            if (entry.done) {
              cursor = pending.values();
              break;
            }
            const program = entry.value;
            if (pending === linking) {
              if (program.isReady()) pending.delete(program);
              continue;
            }
            if (!linking && !program.isReady()) continue;
            // Completion polling never replaces Three's real link/error/metadata checks.
            const metadataAt = performance.now();
            try {
              program.getUniforms();
              program.getAttributes();
            } finally {
              if (truck) telemetry.truckMetadataMilliseconds += performance.now() - metadataAt;
              else telemetry.worldMetadataMilliseconds += performance.now() - metadataAt;
            }
            if (program.diagnostics?.runnable === false)
              throw new Error('Startup shader program is not runnable');
            remaining.delete(program);
          }
          reportShaders();
          if (pending === linking && pending.size) {
            // The graphics process has little to do while the driver links the rest.
            if (firstDraws && !yieldedMidBatch && !getStartupSnapshot().opened) {
              firstDraws.step(linking);
              telemetry.firstDraws = firstDraws.drawn;
              telemetry.firstDrawsLeft = firstDraws.left;
            }
            timer = setTimeout(check, yieldedMidBatch ? 0 : linkPollMs(pending.size));
          } else if (pending === linking) {
            endFirstDraws();
            cursor = remaining.values();
            timer = setTimeout(check, 0);
          } else if (!remaining.size) {
            if (!current(configuration, true)) {
              invalidate();
              return;
            }
            configuration.ready = true;
            // A succeeded attempt retires its window, so a later re-preparation
            // gets a fresh one; a deferred one that finishes late certifies too.
            if (truck) {
              disarmTruckWindow();
              finishTask();
              showDeferred(false);
            } else telemetry.worldCompletedAt = performance.now();
          } else if (yieldedMidBatch && channel && pending.size < beforeCount) {
            channel.port1.onmessage = check;
            channel.port2.postMessage(null);
          } else timer = setTimeout(check, yieldedMidBatch ? 0 : configuration.deferred ? 250 : 10);
        } catch (error) {
          fail(error);
        }
      };
      if (linking) {
        reportShaders();
        renderer.getContext().flush();
        firstDraws = createStartupFirstDraws({ renderer, scene, camera: mainCamera, target });
        timer = setTimeout(check, 0);
      } else if (truck && configuration.programs.size > 0) timer = setTimeout(check, 10);
      else check();
    };
    const prepare = (beautyTarget: THREE.WebGLRenderTarget | null): boolean => {
      if (cancelled || failed) return false;
      if (getStartupSnapshot().ready) return true;
      target = beautyTarget;
      const data = document.documentElement.dataset;
      const startup = getStartupSnapshot();
      if (
        data.millosWorldReady !== 'true' ||
        data.millosStaticBatchesPending !== '0' ||
        startup.pendingAssets !== 0 ||
        startup.pendingTasks !== (release ? 1 : 0) ||
        startup.errors !== 0 ||
        document.visibilityState === 'hidden'
      ) {
        if (world || trucks) {
          try {
            invalidate();
          } catch (error) {
            fail(error);
          }
        }
        return false;
      }
      if (valid()) {
        observeDoubleSideDraws();
        return true;
      }
      // A live truck poll with no admission above is still pending. The
      // first valid() already checked both material sets, and invalidation
      // clears trucks. Avoid scanning them again until the poll advances.
      if (failed || trucks) return false;
      try {
        if (renderer.getContext().isContextLost()) throw new Error('Startup shader context lost');
        beginTask();
        if (!world) {
          // Prepare the finished beauty assembly, never N8AO's subset: what is hidden follows.
          telemetry.worldSubmittedAt = performance.now();
          world = compile([shown]);
          leftOut = coverWaitsForAll ? [] : leftOutOf(scene);
          telemetry.leftOut = leftOut.length;
          telemetry.worldMaterials = world.materials.size;
          telemetry.worldPrograms = world.programs.size;
          poll(world, false);
          if (world) stageMaps(world);
        }
        // Opened sessions draw before admission; observe as soon as a world exists.
        // Working if those DoubleSide draws never invalidate the compiled world.
        observeDoubleSideDraws();
        if (!world?.ready || failed) return false;
        if (!trucks) {
          const fullTrucks = ['shipping-truck', 'receiving-truck'].flatMap((name) => {
            const full = scene.getObjectByName(name)?.getObjectByName('truck-full-detail');
            return full ? [full] : [];
          });
          trucks = compile(fullTrucks);
          if (trucks.programs.size > 0) armTruckWindow();
          // Only compiler-owned shared materials advance during these submissions.
          // Their actual variants are checked by the truck poll too.
          for (const [material, config] of trucks.materials)
            if (world.materials.has(material)) world.materials.set(material, config);
          world.checks = Array.from(world.materials.values());
          poll(trucks, true);
        }
        const admitted = valid(true);
        if (admitted) observeDoubleSideDraws();
        return admitted;
      } catch (error) {
        fail(error);
        return false;
      }
    };
    const unregister = registerStartupDrawOwner({ prepare, fail });
    return () => {
      cancelled = true;
      clearTimeout(stagingTimer);
      endFirstDraws();
      endLeftOut?.();
      channel?.port1.close();
      channel?.port2.close();
      clearTimeout(timer);
      clearTimeout(deadlineTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      showDeferred(false);
      unregister();
      retireObservers();
      if (scene.userData.startupPreparation === telemetry) {
        if (previousTelemetry === undefined) delete scene.userData.startupPreparation;
        else scene.userData.startupPreparation = previousTelemetry;
      }
      finishTask();
      preparationGuardRef.current = () => false;
      trucksPreparedRef.current = () => false;
      openedRef.current = () => {};
    };
  }, [renderer, scene, mainCamera]);
  useFrame(
    ({ gl }) => {
      const startup = getStartupSnapshot();
      if (startup.ready || startup.opened) openedRef.current();
      if (startup.ready) return;
      const data = document.documentElement.dataset;
      const serial = getStartupDrawSerial();
      const completedDraw = serial > lastDrawRef.current;
      lastDrawRef.current = serial;
      const prerequisitesReady = (whole = false): boolean =>
        data.millosWorldReady === 'true' &&
        data.millosStaticBatchesPending === '0' &&
        getStartupSnapshot().pendingAssets === 0 &&
        getStartupSnapshot().pendingTasks === 0 &&
        getStartupSnapshot().errors === 0 &&
        preparationGuardRef.current(whole) &&
        document.visibilityState !== 'hidden' &&
        !gl.getContext().isContextLost();
      const revision = (): string =>
        [
          getStartupSnapshot().revision,
          gl.info.programs?.length ?? 0,
          gl.info.memory.geometries,
          gl.info.memory.textures,
          useGraphicsStore.getState().graphics.quality,
          useGraphicsStore.getState().graphics.resolutionScale,
        ].join(':');
      const frameRevision = revision();
      const graphics = useGraphicsStore.getState().graphics;
      const frame = {
        now: performance.now(),
        prerequisitesReady: completedDraw && prerequisitesReady(),
        revision: frameRevision,
      };
      const settled = windowRef.current.sample(frame) && trucksPreparedRef.current();
      if (settled && preparationGuardRef.current(true)) {
        markStartupReady();
        retireObserversRef.current();
      } else {
        // What the last look at everything found makes these frames the old world's.
        if (settled) windowRef.current.sample({ ...frame, prerequisitesReady: false });
        setStartupSettleFrames(windowRef.current.onTime);
        markStartupPrepared(
          windowRef.current.prepared,
          () =>
            prerequisitesReady(true) &&
            revision() === frameRevision &&
            useGraphicsStore.getState().graphics === graphics,
          windowRef.current.sustainedSlow
        );
      }
      if (!isPostProcessingActive(graphics)) {
        drawStartupFrame(null, () => {
          renderer.render(scene, mainCamera);
          if (renderer.getContext().isContextLost())
            throw new Error('Context lost during startup draw');
        });
      }
    },
    ready ? -999 : 1
  );
  return null;
}
