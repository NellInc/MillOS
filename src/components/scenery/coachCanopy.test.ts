import * as THREE from 'three';
import { expect, it } from 'vitest';
import { WAY_TREES } from '../../constants/meadowWay';
import { lightInCoach } from './coachLighting';
import { updateCoachGlass, vehicleOptics } from './vehicleOptics';

function assemble(kind: 'glass' | 'seat' | 'passenger') {
  const material = new THREE.MeshStandardMaterial();
  if (kind === 'glass') vehicleOptics(material, 'coachPanes');
  else lightInCoach(material, kind === 'seat');
  const shader = {
    ...THREE.ShaderLib.standard,
    uniforms: {} as Record<string, THREE.IUniform>,
  };
  material.onBeforeCompile(
    shader as Parameters<typeof material.onBeforeCompile>[0],
    {} as THREE.WebGLRenderer
  );
  material.dispose();
  return shader;
}

it('shares the passing canopy across glass, seats and riders without disturbing weather', () => {
  const glass = assemble('glass');
  const fade = glass.uniforms.uCrownFade.value as THREE.Vector4;
  const trees = glass.uniforms.uWayCrowns.value as THREE.Vector4[];
  for (const shader of [assemble('seat'), assemble('passenger')]) {
    expect(shader.uniforms.uSaloonOaks.value).toBe(trees);
    expect(shader.uniforms.uSaloonLeaves.value).toBe(fade);
    expect(shader.fragmentShader).toContain('tree.xyz-w');
  }
  const [x, z] = WAY_TREES[0];
  try {
    updateCoachGlass(x + 9, z, 0, 'storm', 15);
    expect(fade.x).toBe(1);
    expect(glass.uniforms.uCoachRain.value.toArray()).toEqual([1, 15, 0, 0]);
    updateCoachGlass(x + 10.5, z, 0, 'clear', 16);
    expect(fade.x).toBeGreaterThan(0);
    expect(fade.x).toBeLessThan(1);
    updateCoachGlass(0, 0, 0, 'clear', 17);
    expect(fade.lengthSq()).toBe(0);
    expect(trees.every((tree) => tree.w === 0)).toBe(true);
  } finally {
    updateCoachGlass(0, 0, 0, 'clear', 0);
  }
});
