import * as T from 'three';
import { visualTerm } from '../../runtime/visualTerms';

// Keep behind the capture switch until a real driver has passed pixel parity
// and the depth blit beats rerasterising the same triangles.
const enabled = visualTerm('staticSunAtlas');
enabled.value = 0;

/** One full-resolution directional tile. Only the first static draw may seed
 * it: all live casters must come afterwards, including foliage and vehicles.
 * A second identical fit earns a capture. A moving sun pays no copy cost.
 */
export function staticSunAtlas(renderer: T.WebGLRenderer) {
  let tile: T.WebGLRenderTarget | undefined;
  let source: T.WebGLRenderTarget | null = null;
  let last: T.BufferGeometry | undefined;
  let owner: T.DirectionalLight | undefined;
  let selected: T.Mesh | undefined;
  let version = -1,
    count = 0;
  let valid = false,
    capture = false,
    skipped = false;
  const projection = new T.Matrix4(),
    view = new T.Matrix4(),
    model = new T.Matrix4();

  function invalidate() {
    valid = false;
    last = undefined;
    source = null;
  }
  function dispose() {
    invalidate();
    tile?.dispose();
    tile = undefined;
    renderer.domElement?.removeEventListener?.('webglcontextlost', invalidate);
  }
  function copy(target: T.WebGLRenderTarget, save: boolean) {
    const depth = target.depthTexture!;
    try {
      if (!tile || tile.width !== target.width || tile.height !== target.height) {
        tile?.dispose();
        tile = new T.WebGLRenderTarget(target.width, target.height, {
          format: T.RedFormat,
          generateMipmaps: false,
          depthTexture: new T.DepthTexture(target.width, target.height, T.UnsignedIntType),
        });
        renderer.domElement.addEventListener('webglcontextlost', invalidate);
        renderer.initRenderTarget(tile);
      }
      const cached = tile.depthTexture!;
      renderer.copyTextureToTexture(save ? depth : cached, save ? cached : depth);
    } finally {
      // Three's depth copy unbinds the read and draw framebuffers.
      renderer.setRenderTarget(target);
    }
  }
  const before: T.Mesh['onBeforeShadow'] = (gl, _scene, _eye, camera, g) => {
    const object = selected;
    const target = renderer.getRenderTarget();
    if (
      gl !== renderer ||
      !object ||
      object.geometry !== g ||
      !owner ||
      !target ||
      target !== owner.shadow.map ||
      camera !== owner.shadow.camera ||
      target.samples ||
      target.scissorTest ||
      target.depthTexture?.type !== T.UnsignedIntType ||
      target.depthTexture.format !== T.DepthFormat ||
      !g.index ||
      g.drawRange.start !== 0 ||
      g.drawRange.count <= 0 ||
      target.viewport.x !== 0 ||
      target.viewport.y !== 0 ||
      target.viewport.z !== target.width ||
      target.viewport.w !== target.height
    )
      return;
    const same =
      last === g &&
      source === target &&
      version === g.index.version &&
      count === g.drawRange.count &&
      projection.equals(camera.projectionMatrix) &&
      view.equals(camera.matrixWorldInverse) &&
      model.equals(object.matrixWorld) &&
      (!tile || (tile.width === target.width && tile.height === target.height));
    if (!same) {
      invalidate();
      if (tile && (tile.width !== target.width || tile.height !== target.height)) dispose();
      source = target;
      last = g;
      version = g.index.version;
      count = g.drawRange.count;
      projection.copy(camera.projectionMatrix);
      view.copy(camera.matrixWorldInverse);
      model.copy(object.matrixWorld);
      return;
    }
    if (!valid) {
      capture = true;
      return;
    }
    copy(target, false);
    skipped = true;
    g.setDrawRange(0, 0);
  };
  function restore() {
    if (skipped && last) last.setDrawRange(0, count);
    skipped = false;
  }
  const after: T.Mesh['onAfterShadow'] = () => {
    restore();
    if (capture && source && renderer.getRenderTarget() === source) {
      copy(source, true);
      valid = true;
    }
    capture = false;
  };
  return {
    begin(scene: T.Scene, light: T.DirectionalLight, meshes: T.Mesh[]) {
      if (enabled.value <= 0) {
        if (tile) dispose();
        return;
      }
      if (
        renderer.shadowMap.type !== T.PCFShadowMap ||
        renderer.clippingPlanes.length ||
        light.shadow.getViewportCount() !== 1 ||
        renderer.xr.isPresenting
      )
        return;
      let largest = 0;
      for (const mesh of meshes) {
        const size = mesh.geometry.index?.count ?? 0;
        if (mesh.name === 'architecture-depth' && size > largest) {
          largest = size;
          selected = mesh;
        }
      }
      if (!selected) return;
      owner = light;
      selected.onBeforeShadow = before;
      selected.onAfterShadow = after;
      const i = scene.children.lastIndexOf(selected);
      scene.children.splice(i, 1);
      scene.children.unshift(selected);
    },
    end() {
      restore();
      if (selected) {
        Reflect.deleteProperty(selected, 'onBeforeShadow');
        Reflect.deleteProperty(selected, 'onAfterShadow');
      }
      selected = undefined;
      owner = undefined;
      capture = false;
    },
    dispose,
  };
}
