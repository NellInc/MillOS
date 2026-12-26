import type * as THREE from 'three';

type Hook = THREE.Material['onBeforeCompile'];
type Key = THREE.Material['customProgramCacheKey'];

/**
 * Roughness and metalness carried by the vertices of a merged static mesh.
 *
 * `StaticMeshBatch` joins parts whose finishes differ and writes each part's two
 * scalars to all of its own vertices. Only the two uniforms are substituted, so
 * all surface and civic lighting code downstream is kept, weathering and edge
 * wear included. The varying is `flat` and equal at all three corners of every
 * triangle: which corner provokes it cannot show.
 */
const streams = new WeakMap<Hook, { before: Hook; key: Key; installedKey: Key }>();

export function applyFinishStream(material: THREE.Material): void {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  const installed: Hook = function (this: THREE.Material, shader, renderer) {
    before.call(this, shader, renderer);
    shader.vertexShader =
      'attribute vec2 millFinish; flat varying vec2 vMillFinish;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvMillFinish = millFinish;'
      );
    shader.fragmentShader =
      'flat varying vec2 vMillFinish;\n' +
      shader.fragmentShader
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMillFinish.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMillFinish.y;');
  };
  const installedKey: Key = () => `${key.call(material)}_mill_finish_v1`;
  streams.set(installed, { before, key, installedKey });
  material.onBeforeCompile = installed;
  material.customProgramCacheKey = installedKey;
}

/** The hooks a finish stream was laid over. Exact wrapper identity, never a name. */
export function finishStreamUnderlying(before: Hook, key: Key) {
  const entry = streams.get(before);
  return entry?.installedKey === key ? entry : undefined;
}
