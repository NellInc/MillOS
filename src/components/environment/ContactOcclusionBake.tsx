/**
 * Bakes the contact occlusion map once the world has loaded (`shdContact`).
 * The shaders and the receiver are in `src/shaders/contactOcclusion.ts`.
 *
 * The first build (2026-12-09) was held off after it lost `tank-farm` blind:
 * its receiver gate drew the tanks' plan outlines on the slab and it read hand
 * rails as walls. It also never reached the shipping dock: `static-merge:
 * authored-truck-yard:*` matched the mover pattern, so every pallet, sack and
 * bollard in the truck yard was left out. Both are rebuilt here (see the
 * shader module's header); `setVisualTerm('shdContact', 0)` unbinds the map.
 *
 * Cost: two scene renders and thirteen full-region quads, once the world is
 * committed with nothing loading, and again only after a later load finishes
 * (the startup resource revision moved, nothing pending) and the static
 * world's structural mesh count changed (at most 16 bakes). Camera movement
 * never rebakes: LOD levels are pinned to the nearest for the bake. About
 * 112 MB of transient targets is released when the bake ends; the 2048^2 RG16F
 * result (16 MB) stays. Nothing runs per frame after that.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import { getStartupSnapshot } from '../../utils/startupReadiness';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { isWindDeformedMaterial } from '../scenery/WindDriver';
import {
  BLUR_FRAGMENT,
  CONTACT_BAKE,
  CONTACT_DIRECT,
  HEIGHT_FRAGMENT,
  HEIGHT_VERTEX,
  installContactOcclusion,
  MORPH_FRAGMENT,
  OCCUPANCY_FRAGMENT,
  QUAD_VERTEX,
  shdContactParams,
  shdContactTexture,
} from '../../shaders/contactOcclusion';
import { HALL_AFTER_DARK } from '../../shaders/hallAfterDark';
import { SUN_REACH_ON } from '../../shaders/sunReach';
import { SunReach } from './sunReachBake';

// Module scope, before any world material compiles (MillScene is lazy).
installContactOcclusion();
// Registered here so the term exists before the first bake asks for it.
visualTerm('shdContact');
// The share of the occlusion on direct light: a uniform every lit material shares.
let directShare = CONTACT_DIRECT;
const DIRECT_TERM = visualTerm('shdContactDirect');
onVisualTerm('shdContactDirect', (value) => {
  shdContactParams.x = directShare * Math.max(0, value);
});
/**
 * endNight: after dark the direct light is lamps overhead, a whole ceiling of them in the hall, and
 * they cast no shadows: what covers the floor hides them as it hides the sky, so the map takes most
 * of their light too. By day the sun is the direct light and has its own shadows.
 */
const CONTACT_DIRECT_AFTER_DARK = 0.92;
const NIGHT_SHADE = artOn('endNight');
/** E13: on Low nothing else shades the ground from the sun, so there the map does most of it. */
const CONTACT_DIRECT_ON_LOW = 0.85;
// The analytic ring at the silos' feet, which the survey cannot see.
onVisualTerm('shdSiloFoot', (value) => {
  shdContactParams.y = Math.max(0, value);
});

/**
 * Things that move, and parts of them, by name. A bare `truck` also matched the
 * static batch `authored-truck-yard` and every `static-merge:` mesh it makes,
 * which took the whole dock dressing out of the bake; the trucks themselves
 * are `shipping-truck` and `receiving-truck`, with their detail groups. The
 * train, the village bus, the handcart and the bicycle run on timetables, so
 * they are left out too: baked, they would darken the ground where they stood.
 */
const MOVER_NAME =
  /worker|personnel|forklift|(shipping|receiving)-truck|truck-(full|compact)-detail|truck-wash|railway-train|village-bus|handcart|bicycle|bird|clock-hand|pedestrian/i;
const BAKE_DELAY_FRAMES = 10;
const RECHECK_FRAMES = 60;
/** A guard, not a schedule: rebakes follow loads that change the world. The year's do not count. */
const MAX_BAKES = 16;

/**
 * The world is committed and nothing is loading. Startup readiness itself
 * comes later (settle frames), and a capture can begin within frames of it.
 */
function worldLoaded(): boolean {
  const startup = getStartupSnapshot();
  if (startup.ready) return true;
  return (
    typeof document !== 'undefined' &&
    document.documentElement.dataset.millosWorldReady === 'true' &&
    startup.pendingAssets === 0 &&
    startup.pendingTasks === 0
  );
}

/** Why an object is left out of the height field, or null if it is in. */
export function bakeExclusion(object: THREE.Object3D): string | null {
  if (object.userData?.dynamic) return 'dynamic';
  if (MOVER_NAME.test(object.name)) return 'mover';
  if ((object as THREE.Points).isPoints || (object as THREE.Line).isLine) return 'points-or-lines';
  if ((object as THREE.Sprite).isSprite) return 'sprite';
  const mesh = object as THREE.Mesh;
  if (!mesh.isMesh) return null;
  if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) return 'skinned';
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  // Drawn only from inside (a bore, a pit): from outside it shows nothing, but
  // the survey draws both sides. Leaving such meshes out removed a 3-4 m wide
  // dark band across empty paving in `yard` at 17.25 (patch 0.822 to 0.999); the
  // mesh that drew it was not identified.
  if (materials.length > 0 && materials.every((m) => m?.side === THREE.BackSide)) {
    return 'inside-out';
  }
  for (const m of materials) {
    if (!m) continue;
    if (m.transparent || m.alphaTest > 0 || m.opacity < 0.99) return 'alpha';
    // An invisible material draws nothing, but the bake's override material would.
    if (!m.visible || !m.colorWrite || m.allowOverride === false) return 'not-drawn-plainly';
    if (isWindDeformedMaterial(m)) return 'wind';
  }
  // A custom pre-render hook (reflectors, troika text) would run against the
  // bake camera. Batched meshes need theirs to draw at all.
  if (
    mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender &&
    !(mesh as unknown as THREE.BatchedMesh).isBatchedMesh
  ) {
    return 'pre-render-hook';
  }
  return null;
}

function hideExcluded(object: THREE.Object3D, hidden: THREE.Object3D[]): void {
  if (!object.visible) return;
  if (bakeExclusion(object)) {
    object.visible = false;
    hidden.push(object);
    return;
  }
  for (const child of object.children) hideExcluded(child, hidden);
}

interface LodPin {
  lod: THREE.LOD;
  autoUpdate: boolean;
  visible: boolean[];
}

/**
 * Every LOD draws its nearest level for the bake, whatever the player's camera
 * last chose, and stops re-choosing against the bake camera while it renders:
 * the map must not depend on where the camera stood.
 */
function pinLods(scene: THREE.Object3D, pins: LodPin[]): void {
  scene.traverse((object) => {
    const lod = object as THREE.LOD;
    if (!lod.isLOD || lod.levels.length === 0) return;
    pins.push({
      lod,
      autoUpdate: lod.autoUpdate,
      visible: lod.levels.map((level) => level.object.visible),
    });
    lod.autoUpdate = false;
    lod.levels.forEach((level, index) => (level.object.visible = index === 0));
  });
}

/**
 * Meshes the bake would draw, counted from the graph's structure: visibility
 * is ignored and an LOD counts its nearest level only, because LOD switching
 * and near-camera fittings flip `visible` as the camera moves. A change means a
 * section was mounted or removed.
 */
export function countBakedMeshes(object: THREE.Object3D): number {
  if (bakeExclusion(object)) return 0;
  const lod = object as THREE.LOD;
  if (lod.isLOD && lod.levels.length > 0) return countBakedMeshes(lod.levels[0].object);
  let count = (object as THREE.Mesh).isMesh ? 1 : 0;
  for (const child of object.children) count += countBakedMeshes(child);
  return count;
}

interface BakeKit {
  final: THREE.WebGLRenderTarget;
  top: THREE.ShaderMaterial;
  peel: THREE.ShaderMaterial;
  morph: THREE.ShaderMaterial;
  occupancy: THREE.ShaderMaterial;
  blur: THREE.ShaderMaterial;
  quadScene: THREE.Scene;
  quad: THREE.Mesh;
  quadCamera: THREE.OrthographicCamera;
  cullCamera: THREE.OrthographicCamera;
}

/** `withSun`: two more channels, for the sun's shade on Low (`sunReachBake.ts`). */
function createKit(withSun: boolean): BakeKit {
  const res = CONTACT_BAKE.resolution;
  const final = new THREE.WebGLRenderTarget(res, res, {
    type: THREE.HalfFloatType,
    format: withSun ? THREE.RGBAFormat : THREE.RGFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });
  const height = (name: string, defines: Record<string, string>, peel: boolean) =>
    new THREE.ShaderMaterial({
      name,
      vertexShader: HEIGHT_VERTEX,
      fragmentShader: HEIGHT_FRAGMENT,
      defines,
      uniforms: peel ? { shdBakeBelow: { value: null } } : {},
      side: THREE.DoubleSide,
    });
  const morph = new THREE.ShaderMaterial({
    name: 'shd-contact-morph',
    vertexShader: QUAD_VERTEX,
    fragmentShader: MORPH_FRAGMENT,
    uniforms: {
      shdSrc: { value: null },
      shdStep: { value: new THREE.Vector2(1, 0) },
      shdDilate: { value: 0 },
      shdFromTop: { value: 1 },
      shdRadius: { value: CONTACT_BAKE.groundRadius },
    },
    depthTest: false,
    depthWrite: false,
  });
  const occupancy = new THREE.ShaderMaterial({
    name: 'shd-contact-occupancy',
    vertexShader: QUAD_VERTEX,
    fragmentShader: OCCUPANCY_FRAGMENT,
    uniforms: {
      shdTop: { value: null },
      shdGround: { value: null },
      shdGroundNear: { value: null },
      shdUnder: { value: null },
      shdSlab: { value: null },
    },
    depthTest: false,
    depthWrite: false,
  });
  const blur = new THREE.ShaderMaterial({
    name: 'shd-contact-blur',
    vertexShader: QUAD_VERTEX,
    fragmentShader: BLUR_FRAGMENT,
    uniforms: {
      shdSrc: { value: null },
      shdGround: { value: null },
      shdStep: { value: new THREE.Vector2(1, 0) },
      shdFinal: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
  });
  const quadScene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), morph);
  quad.frustumCulled = false;
  quadScene.add(quad);
  const half = CONTACT_BAKE.size / 2;
  const depth = CONTACT_BAKE.yMax - CONTACT_BAKE.yMin;
  const cullCamera = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, depth + 1);
  cullCamera.up.set(0, 0, -1);
  cullCamera.position.set(
    CONTACT_BAKE.originX + half,
    CONTACT_BAKE.yMax + 0.5,
    CONTACT_BAKE.originZ + half
  );
  cullCamera.lookAt(cullCamera.position.x, CONTACT_BAKE.yMin, cullCamera.position.z);
  cullCamera.updateMatrixWorld(true);
  cullCamera.updateProjectionMatrix();
  return {
    final,
    top: height('shd-contact-top', {}, false),
    peel: height('shd-contact-under', { SHD_FROM_BELOW: '', SHD_PEEL: '' }, true),
    morph,
    occupancy,
    blur,
    quadScene,
    quad,
    quadCamera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    cullCamera,
  };
}

function disposeKit(kit: BakeKit): void {
  kit.final.dispose();
  kit.top.dispose();
  kit.peel.dispose();
  kit.morph.dispose();
  kit.occupancy.dispose();
  kit.blur.dispose();
  kit.quad.geometry.dispose();
}

function transientTarget(withDepth: boolean): THREE.WebGLRenderTarget {
  const res = CONTACT_BAKE.resolution;
  const target = new THREE.WebGLRenderTarget(res, res, {
    type: THREE.HalfFloatType,
    format: THREE.RGFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: withDepth,
    generateMipmaps: false,
  });
  if (withDepth) {
    target.depthTexture = new THREE.DepthTexture(res, res, THREE.UnsignedShortType);
  }
  return target;
}

const _clearColour = new THREE.Color();

/** Survey the world and write the occlusion into `kit.final`. Returns the hidden count. */
export function bakeContactOcclusion(
  gl: THREE.WebGLRenderer,
  scene: THREE.Scene,
  kit: BakeKit,
  sun?: SunReach | null
): number {
  const top = transientTarget(true);
  const a = transientTarget(false);
  const b = transientTarget(false);
  const c = transientTarget(true);
  const d = transientTarget(false);
  const e = transientTarget(false);
  const previous = {
    target: gl.getRenderTarget(),
    autoClear: gl.autoClear,
    clearAlpha: gl.getClearAlpha(),
    override: scene.overrideMaterial,
    background: scene.background,
    shadowAuto: gl.shadowMap.autoUpdate,
    shadowNeeds: gl.shadowMap.needsUpdate,
  };
  gl.getClearColor(_clearColour);
  const hidden: THREE.Object3D[] = [];
  const lods: LodPin[] = [];
  try {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = false;
    gl.autoClear = true;
    gl.setClearColor(0x000000, 0);
    scene.background = null;
    pinLods(scene, lods);
    hideExcluded(scene, hidden);

    scene.overrideMaterial = kit.top;
    gl.setRenderTarget(top);
    gl.render(scene, kit.cullCamera);

    // Opening (erode x, erode y, dilate x, dilate y): the ground ends in b.
    // Two more dilations give the highest ground nearby, in d.
    const morph = kit.morph.uniforms;
    kit.quad.material = kit.morph;
    const passes: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget, number, number][] = [
      [top, a, 0, 0],
      [a, b, 1, 0],
      [b, a, 0, 1],
      [a, b, 1, 1],
      [b, a, 0, 1],
      [a, d, 1, 1],
    ];
    const morphPass = (
      source: THREE.WebGLRenderTarget,
      target: THREE.WebGLRenderTarget,
      axis: number,
      dilate: number,
      fromTop: boolean,
      radius: number
    ) => {
      morph.shdSrc.value = source.texture;
      (morph.shdStep.value as THREE.Vector2).set(axis === 0 ? 1 : 0, axis === 0 ? 0 : 1);
      morph.shdDilate.value = dilate;
      morph.shdFromTop.value = fromTop ? 1 : 0;
      morph.shdRadius.value = radius;
      gl.setRenderTarget(target);
      gl.render(kit.quadScene, kit.quadCamera);
    };
    passes.forEach(([source, target, axis, dilate], index) =>
      morphPass(source, target, axis, dilate, index === 0, CONTACT_BAKE.groundRadius)
    );

    // The slab opening of what stands (CONTACT_BAKE.slabRadius), in e.
    kit.quad.material = kit.morph;
    morphPass(top, a, 0, 0, true, CONTACT_BAKE.slabRadius);
    morphPass(a, e, 1, 0, false, CONTACT_BAKE.slabRadius);
    morphPass(e, a, 0, 1, false, CONTACT_BAKE.slabRadius);
    morphPass(a, e, 1, 1, false, CONTACT_BAKE.slabRadius);

    // Undersides: the lowest surface seen from below that lies above the ground.
    scene.overrideMaterial = kit.peel;
    kit.peel.uniforms.shdBakeBelow.value = b.texture;
    gl.setRenderTarget(c);
    gl.render(scene, kit.cullCamera);

    const occupancy = kit.occupancy.uniforms;
    occupancy.shdTop.value = top.texture;
    occupancy.shdGround.value = b.texture;
    occupancy.shdGroundNear.value = d.texture;
    occupancy.shdUnder.value = c.texture;
    occupancy.shdSlab.value = e.texture;
    kit.quad.material = kit.occupancy;
    gl.setRenderTarget(a);
    gl.render(kit.quadScene, kit.quadCamera);

    // Separable blur of both channels; the second axis writes the map.
    const blur = kit.blur.uniforms;
    kit.quad.material = kit.blur;
    blur.shdGround.value = b.texture;
    blur.shdSrc.value = a.texture;
    (blur.shdStep.value as THREE.Vector2).set(1, 0);
    blur.shdFinal.value = 0;
    gl.setRenderTarget(d);
    gl.render(kit.quadScene, kit.quadCamera);
    blur.shdSrc.value = d.texture;
    (blur.shdStep.value as THREE.Vector2).set(0, 1);
    blur.shdFinal.value = 1;
    gl.setRenderTarget(kit.final);
    gl.render(kit.quadScene, kit.quadCamera);
    sun?.survey(gl, scene, top.texture, c.texture, b.texture, hidden);
  } finally {
    for (const object of hidden) object.visible = true;
    for (const pin of lods) {
      pin.lod.autoUpdate = pin.autoUpdate;
      pin.lod.levels.forEach((level, index) => (level.object.visible = pin.visible[index]));
    }
    scene.overrideMaterial = previous.override;
    scene.background = previous.background;
    gl.setRenderTarget(previous.target);
    gl.autoClear = previous.autoClear;
    gl.setClearColor(_clearColour, previous.clearAlpha);
    gl.shadowMap.autoUpdate = previous.shadowAuto;
    gl.shadowMap.needsUpdate = previous.shadowNeeds;
    kit.peel.uniforms.shdBakeBelow.value = null;
    for (const name of ['shdTop', 'shdGround', 'shdGroundNear', 'shdUnder', 'shdSlab']) {
      kit.occupancy.uniforms[name].value = null;
    }
    kit.blur.uniforms.shdSrc.value = null;
    kit.blur.uniforms.shdGround.value = null;
    kit.morph.uniforms.shdSrc.value = null;
    top.dispose();
    a.dispose();
    b.dispose();
    c.dispose();
    d.dispose();
    e.dispose();
  }
  return hidden.length;
}

/** Mounted by `SunShadowRig`, so it exists exactly where the sun casts shadows. */
export function useContactOcclusionBake(): void {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  // E13: on Low too. Low's ground is lit and already reads the map, which was
  // left empty there, so nothing met the ground: Low has no shadows either.
  // It costs the one bake and its 16 MB, and nothing per frame.
  // ART E13: `contactOnLow` goes when E13 is on for good, and with it the test for Low.
  const contactOnLow = useArtSwitch('E13');
  const lowTier = useGraphicsStore((state) => state.graphics.quality) === 'low';
  const enabled = !lowTier || contactOnLow;
  useEffect(() => {
    directShare = lowTier && contactOnLow ? CONTACT_DIRECT_ON_LOW : CONTACT_DIRECT;
    shdContactParams.x = directShare * Math.max(0, visualTerm('shdContactDirect').value);
  }, [lowTier, contactOnLow]);
  const kitRef = useRef<BakeKit | null>(null);
  /** ART B13: Low's sun shade, which the other tiers draw as shadows. */
  const sunOnLow = SUN_REACH_ON && lowTier;
  const sunRef = useRef<SunReach | null>(null);
  const sunOnLowRef = useRef(sunOnLow);
  const bakeRef = useRef<() => void>(() => undefined);
  const enabledRef = useRef(enabled);
  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);
  const stateRef = useRef({
    on: true,
    baked: false,
    readyFrames: 0,
    sinceCheck: 0,
    bakes: 0,
    revision: -1,
    meshes: -1,
    supported: true,
  });

  useEffect(() => {
    const state = stateRef.current;
    state.supported =
      gl.extensions.has('EXT_color_buffer_float') ||
      gl.extensions.has('EXT_color_buffer_half_float');
    const apply = () => {
      const kit = kitRef.current;
      const texture =
        state.on && state.baked && kit
          ? ((gl.properties.get(kit.final.texture) as { __webglTexture?: WebGLTexture })
              .__webglTexture ?? null)
          : null;
      shdContactTexture.sourceTexture = texture;
    };
    const bake = () => {
      const startup = getStartupSnapshot();
      state.revision = startup.revision;
      state.meshes = countBakedMeshes(scene);
      if (sunOnLowRef.current) sunRef.current ??= new SunReach();
      state.bakes += 1;
      // One-off work, not per frame: the kit is built on the first bake only.
      kitRef.current ??= createKit(sunOnLowRef.current);
      bakeContactOcclusion(gl, scene, kitRef.current, sunRef.current);
      state.baked = true;
      apply();
    };
    bakeRef.current = bake;
    const stop = onVisualTerm('shdContact', (value) => {
      state.on = value >= 0.5;
      // Switched on with the world loaded: bake now, so a held frame shows it.
      const ready = enabledRef.current && state.supported && worldLoaded();
      if (state.on && !state.baked && ready && state.bakes < MAX_BAKES) bake();
      apply();
    });
    return () => {
      stop();
      shdContactTexture.sourceTexture = null;
      if (kitRef.current) disposeKit(kitRef.current);
      kitRef.current = null;
      sunRef.current?.dispose();
      sunRef.current = null;
      state.baked = false;
    };
  }, [gl, scene]);

  // Onto Low or off it, the map changes its format: the next frame bakes a new one.
  useEffect(() => {
    if (!SUN_REACH_ON) return;
    sunOnLowRef.current = sunOnLow;
    return () => {
      const state = stateRef.current;
      shdContactTexture.sourceTexture = null;
      if (kitRef.current) disposeKit(kitRef.current);
      kitRef.current = null;
      sunRef.current?.dispose();
      sunRef.current = null;
      state.baked = false;
      state.bakes = 0;
    };
  }, [sunOnLow]);

  useFrame(() => {
    const state = stateRef.current;
    if (!enabled || !state.on || !state.supported) return;
    if (!state.baked && state.bakes >= MAX_BAKES) return;
    if (!worldLoaded()) return;
    const startup = getStartupSnapshot();
    const revision = startup.revision;
    if (!state.baked) {
      state.readyFrames += 1;
      if (state.readyFrames < BAKE_DELAY_FRAMES) return;
    } else {
      // Only a finished load can change the static world: an integer compare
      // every 60 frames until one does, then one graph count.
      state.sinceCheck += 1;
      if (state.sinceCheck < RECHECK_FRAMES) return;
      state.sinceCheck = 0;
      if (startup.pendingAssets > 0 || startup.pendingTasks > 0) return;
      // The leaves come and go every year of the game, so theirs is not one of the sixteen.
      if (sunRef.current?.crownsChanged()) state.bakes -= 1;
      else {
        if (state.bakes >= MAX_BAKES || revision === state.revision) return;
        state.revision = revision;
        if (countBakedMeshes(scene) === state.meshes) return;
      }
    }
    bakeRef.current();
  });
  useFrame(() => {
    if (NIGHT_SHADE)
      shdContactParams.x =
        THREE.MathUtils.lerp(directShare, CONTACT_DIRECT_AFTER_DARK, HALL_AFTER_DARK.value) *
        Math.max(0, DIRECT_TERM.value);
    const kit = kitRef.current;
    if (kit && stateRef.current.baked) sunRef.current?.follow(gl, scene, kit.final);
  });
}
