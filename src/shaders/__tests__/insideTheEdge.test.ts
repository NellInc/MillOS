import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { keepInsideTheEdge } from '../insideTheEdge';

describe('thin ground marks keep their values inside their own triangles (endGround)', () => {
  it('holds the colour and the texture places in both shaders alike, under a name of its own', () => {
    const material = new THREE.MeshStandardMaterial();
    let earlier = 0;
    material.onBeforeCompile = () => void (earlier += 1);
    material.customProgramCacheKey = () => 'mine';
    keepInsideTheEdge(material);
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const shader = { vertexShader, fragmentShader } as THREE.WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, null as unknown as THREE.WebGLRenderer);
    expect(earlier).toBe(1);
    for (const text of [shader.vertexShader, shader.fragmentShader])
      for (const name of [
        'vec4 vColor',
        'vec2 vMapUv',
        'vec2 vNormalMapUv',
        'vec2 vRoughnessMapUv',
      ])
        expect(text).toContain(`centroid varying ${name};`);
    expect(material.customProgramCacheKey()).toBe('mine|inside-the-edge-v1');
  });
});
