import * as THREE from 'three';
import { visualTerm } from '../../runtime/visualTerms';

const coverageMasks = visualTerm('coverageMasks');
const sparseMasks = visualTerm('sparseMasks');

interface PreparedTransparencyPass {
  scene: THREE.Scene;
  camera: THREE.Camera;
  needsDepthTexture: boolean;
  depthTexture?: THREE.Texture;
  transparencyRenderTargetDWFalse?: THREE.WebGLRenderTarget;
  transparencyRenderTargetDWTrue?: THREE.WebGLRenderTarget;
  depthCopyPass?: {
    material: {
      uniforms: { depthTexture: { value: THREE.Texture }; reverseDepthBuffer: { value: boolean } };
    };
    render: (renderer: THREE.WebGLRenderer) => void;
  };
  renderTransparency: (renderer: THREE.WebGLRenderer) => void;
}

/**
 * N8AOPostPass follows the composer's beauty RenderPass. Both transparency
 * renders use that same scene and camera, with no intervening animation tick.
 * Reuse their prepared transforms, retaining all draws and shader effects.
 * Working if two redundant world updates disappear and next-frame poses,
 * transparency, original update flags and pass cleanup remain unchanged.
 */
export function reuseBeautyTransforms(candidate: unknown): () => void {
  const pass = candidate as PreparedTransparencyPass;
  if (
    !(pass?.scene instanceof THREE.Scene) ||
    !(pass.camera instanceof THREE.Camera) ||
    pass.needsDepthTexture !== true ||
    typeof pass.renderTransparency !== 'function'
  )
    return () => {};

  const original = pass.renderTransparency;
  // N8AO reads only alpha and depth from these two targets. Keep custom
  // Fresnel glass, particles, texture masks and all vertex animation intact.
  // Constant coverage panes need neither PBR nor a second shadow lookup.
  const flat = new Map<THREE.MeshStandardMaterial, THREE.MeshBasicMaterial>();
  function retire({ target }: { target: THREE.Material }) {
    if (!(target instanceof THREE.MeshStandardMaterial)) return;
    target.removeEventListener('dispose', retire);
    flat.get(target)?.dispose();
    flat.delete(target);
  }
  const changed: THREE.Mesh[] = [];
  const sources: THREE.MeshStandardMaterial[] = [];
  function coverage(mesh: THREE.Mesh, source: THREE.Material) {
    if (
      !(source instanceof THREE.MeshStandardMaterial) ||
      'isMeshPhysicalMaterial' in source ||
      !source.visible ||
      !source.transparent ||
      source.map ||
      source.alphaMap ||
      source.displacementMap ||
      source.vertexColors ||
      source.wireframe ||
      source.alphaHash ||
      source.alphaToCoverage ||
      source.alphaTest ||
      source.stencilWrite ||
      source.clippingPlanes?.length ||
      source.blending !== THREE.NormalBlending ||
      source.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ||
      source.onBeforeRender !== THREE.Material.prototype.onBeforeRender ||
      mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender ||
      mesh.onAfterRender !== THREE.Object3D.prototype.onAfterRender ||
      mesh.isMesh !== true ||
      'isBatchedMesh' in mesh
    )
      return;
    let mask = flat.get(source);
    if (!mask) {
      mask = new THREE.MeshBasicMaterial({ transparent: true, fog: false, toneMapped: false });
      flat.set(source, mask);
      source.addEventListener('dispose', retire);
    }
    if (mask.side !== source.side) {
      mask.side = source.side;
      mask.needsUpdate = true;
    }
    mask.forceSinglePass = source.forceSinglePass;
    mask.opacity = source.opacity;
    mask.depthTest = source.depthTest;
    mask.depthWrite = source.depthWrite;
    mask.depthFunc = source.depthFunc;
    mask.colorWrite = source.colorWrite;
    mask.polygonOffset = source.polygonOffset;
    mask.polygonOffsetFactor = source.polygonOffsetFactor;
    mask.polygonOffsetUnits = source.polygonOffsetUnits;
    sources.push(source);
    changed.push(mesh);
    mesh.material = mask;
  }
  // N8AO's two depth masks used to build a Map of the entire world and
  // traverse it four times per frame. Snapshot just visible material owners
  // once. Don't expose a child's draw through a masked or hidden ancestor.
  // Bucket 0: neither pass, 1: overlay, 2: depth-writing, 3: both.
  const buckets: THREE.Object3D[][] = [[], [], []];
  const black = new THREE.Color(0),
    previous = new THREE.Color();
  // Return a two-bit union of the draws reachable below this node. Keep
  // lights, LOD controllers and other special scene nodes active in both
  // passes. Fold an opaque subtree into one reversible visibility write.
  // Rebuild every frame: a pane may move or switch depth mode mid-shift.
  function collect(object: THREE.Object3D): number {
    if (!object.visible) return 0;
    const m = (object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material;
    let mask = 3;
    if (m) {
      const transparent = m.transparent && !object.userData.treatAsOpaque;
      const overlay = (transparent && !m.depthWrite) || object.userData.cannotReceiveAO;
      mask = (overlay ? 1 : 0) | (transparent && m.depthWrite ? 2 : 0);
      if (mask && coverageMasks.value > 0) coverage(object as THREE.Mesh, m);
    }
    const children = object.children;
    if (mask && children.length) {
      const start = buckets[0].length;
      let union = 0;
      for (let i = 0; i < children.length; i++) union |= collect(children[i]);
      // WebGLRenderer calls LOD.update during projection, which can set
      // level.visible back to true. Keep masks below those level roots.
      if (!m && object.type === 'Group' && !(object.parent as THREE.LOD | null)?.isLOD) {
        mask = union;
        if (!mask) buckets[0].length = start;
      }
    }
    if (mask !== 3) buckets[mask].push(object);
    return mask;
  }
  const visibility = (objects: THREE.Object3D[], visible: boolean) => {
    for (let i = 0; i < objects.length; i++) objects[i].visible = visible;
  };
  // The composer has just drawn this camera. Its accepted, sorted transparent
  // stream already accounts for layers, frustum, LOD and material groups.
  // Three recycles the entries on the next render, so take independent slots
  // before either mask. Keep the original scene, light order, callbacks and
  // depth targets. No frustum, geometry upload or LOD traversal to repeat.
  const slots: THREE.RenderItem[] = [];
  const overlays: THREE.RenderItem[] = [];
  const panes: THREE.RenderItem[] = [];
  const lights: THREE.Object3D[] = [];
  function eligible(object: THREE.Object3D) {
    let bits = 3;
    for (let o: THREE.Object3D | null = object; o && o !== pass.scene; o = o.parent) {
      if (!o.visible) return 0;
      const m = (o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material;
      if (!m) continue;
      const transparent = m.transparent && !o.userData.treatAsOpaque;
      bits &=
        ((transparent && !m.depthWrite) || o.userData.cannotReceiveAO ? 1 : 0) |
        (transparent && m.depthWrite ? 2 : 0);
      if (!bits) break;
    }
    return bits;
  }
  function collectLights(object: THREE.Object3D): boolean {
    const children = object.children;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (!child.visible) continue;
      if ((child as THREE.Light).isLight || 'isLightProbeGrid' in child) {
        // A light under a masked parent changes the shader permutation.
        if (child.children.length || eligible(child) !== 3) return false;
        lights.push(child);
      } else if (child.children.length && !collectLights(child)) return false;
    }
    return true;
  }
  function prepareLists(renderer: THREE.WebGLRenderer) {
    if (
      sparseMasks.value <= 0 ||
      !renderer.renderLists ||
      !renderer.shadowMap ||
      renderer.xr?.isPresenting ||
      pass.scene.overrideMaterial ||
      'isArrayCamera' in pass.camera
    )
      return;
    const list = renderer.renderLists.get(pass.scene, 0);
    if (!list?.opaque.length || list.transmissive.length || typeof list.finish !== 'function')
      return;
    // Opt-out paint is normally absent in MillOS. Keep the general traversal
    // if an opaque object is explicitly included in the overlay mask.
    for (const item of list.opaque) if (item.object.userData.cannotReceiveAO) return;
    for (const item of list.transparent) {
      if (item.group && item.object.userData.cannotReceiveAO) return;
    }
    if (!collectLights(pass.scene)) return;
    let n = 0;
    for (const item of list.transparent) {
      const mesh = item.object as THREE.Mesh;
      const bits = eligible(mesh);
      if (!bits) continue;
      if (coverageMasks.value > 0) coverage(mesh, item.material);
      const slot = slots[n] ?? (slots[n] = { ...item });
      Object.assign(slot, item);
      if (!Array.isArray(mesh.material)) slot.material = mesh.material;
      if (bits & 1) overlays.push(slot);
      if (bits & 2) panes.push(slot);
      n++;
    }
    slots.length = n;
    return list;
  }
  function drawMask(
    renderer: THREE.WebGLRenderer,
    list: THREE.WebGLRenderList | undefined,
    draws: THREE.RenderItem[]
  ) {
    const { scene, camera } = pass;
    if (!list) return renderer.render(scene, camera);
    if (!draws.length) return;
    const children = scene.children;
    const shadows = renderer.shadowMap;
    const auto = shadows.autoUpdate;
    const update = shadows.needsUpdate;
    const finish = list.finish;
    try {
      // The full beauty draw owns the sun map. A partial scene must never
      // replace that map, even if another pass requested a refresh.
      shadows.autoUpdate = shadows.needsUpdate = false;
      scene.children = lights;
      list.finish = () => {
        // Projection is over. Hooks and nested reflection cameras must see
        // the complete world, never this temporary light-only traversal.
        scene.children = children;
        finish.call(list);
        for (let i = 0; i < draws.length; i++) list.transparent.push(draws[i]);
      };
      renderer.render(scene, camera);
    } finally {
      list.finish = finish;
      scene.children = children;
      shadows.autoUpdate = auto;
      shadows.needsUpdate = update;
    }
  }
  const masks = (renderer: THREE.WebGLRenderer) => {
    const {
      depthCopyPass: copy,
      transparencyRenderTargetDWFalse: overlay,
      transparencyRenderTargetDWTrue: solid,
      depthTexture,
      scene,
    } = pass;
    // Unknown versions, custom pass owners and reverse depth retain their native path.
    const caps = renderer.capabilities as THREE.WebGLCapabilities & {
      reverseDepthBuffer?: boolean;
    };
    if (
      !caps ||
      caps.reversedDepthBuffer ||
      caps.reverseDepthBuffer ||
      !overlay ||
      !solid ||
      !depthTexture ||
      !copy?.material.uniforms.reverseDepthBuffer ||
      !copy.material.uniforms.depthTexture
    ) {
      original.call(pass, renderer);
      return;
    }
    const background = scene.background,
      autoDepth = renderer.autoClearDepth,
      alpha = renderer.getClearAlpha();
    renderer.getClearColor(previous);
    try {
      const list = prepareLists(renderer);
      if (!list) collect(scene);
      scene.background = null;
      renderer.autoClearDepth = false;
      renderer.setClearColor(black, 0);
      copy.material.uniforms.depthTexture.value = depthTexture;
      copy.material.uniforms.reverseDepthBuffer.value = false;
      visibility(buckets[0], false);
      visibility(buckets[2], false);
      renderer.setRenderTarget(overlay);
      renderer.clear(true, true, true);
      copy.render(renderer);
      drawMask(renderer, list, overlays);
      visibility(buckets[1], false);
      visibility(buckets[2], true);
      renderer.setRenderTarget(solid);
      renderer.clear(true, true, true);
      copy.render(renderer);
      drawMask(renderer, list, panes);
    } finally {
      lights.length = overlays.length = panes.length = 0;
      for (let i = 0; i < changed.length; i++) changed[i].material = sources[i];
      changed.length = sources.length = 0;
      for (const bucket of buckets) {
        visibility(bucket, true);
        bucket.length = 0;
      }
      scene.background = background;
      renderer.autoClearDepth = autoDepth;
      renderer.setClearColor(previous, alpha);
    }
  };
  const reused = (renderer: THREE.WebGLRenderer): void => {
    const sceneUpdates = pass.scene.matrixWorldAutoUpdate;
    const cameraUpdates = pass.camera.matrixWorldAutoUpdate;
    pass.scene.matrixWorldAutoUpdate = false;
    pass.camera.matrixWorldAutoUpdate = false;
    try {
      masks(renderer);
    } finally {
      pass.scene.matrixWorldAutoUpdate = sceneUpdates;
      pass.camera.matrixWorldAutoUpdate = cameraUpdates;
    }
  };
  pass.renderTransparency = reused;
  return () => {
    if (pass.renderTransparency === reused) pass.renderTransparency = original;
    for (const [source, mask] of flat) {
      source.removeEventListener('dispose', retire);
      mask.dispose();
    }
    flat.clear();
  };
}
