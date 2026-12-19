import { expect, it } from 'vitest';
import * as THREE from 'three';
import { WAY_LAMPS } from '../../constants/meadowWay';
import { ridePitch } from '../../stores/route42Ride';
import { updateCoachGlass, vehicleOptics } from './vehicleOptics';

function compile(style: 'panes' | 'coachPanes') {
  const glass = vehicleOptics(new THREE.MeshStandardMaterial(), style);
  const shader = {
    ...THREE.ShaderLib.standard,
    uniforms: {} as Record<string, THREE.IUniform>,
  };
  glass.onBeforeCompile(
    shader as Parameters<typeof glass.onBeforeCompile>[0],
    {} as THREE.WebGLRenderer
  );
  glass.dispose();
  return shader;
}

it('only wets the coach panes and follows real roadside lamps on the live uniforms', () => {
  const coach = compile('coachPanes');
  expect(compile('panes').fragmentShader).not.toContain('uCoachRain');
  expect(coach.vertexShader).toContain('vPaneWorld =');
  expect(coach.fragmentShader).toContain('uWayHeads[i]');
  const heads = coach.uniforms.uWayHeads.value as THREE.Vector4[];
  const rain = coach.uniforms.uCoachRain.value as THREE.Vector4;
  for (const [x, z, side] of WAY_LAMPS) {
    updateCoachGlass(x + side * 0.89, z, 0.7, 'storm', 15);
    expect(heads[0].toArray()).toEqual([x + side * 0.89, 3.48, z, 0.7]);
    expect(rain.toArray()).toEqual([1, 15, 0, 0]);
    updateCoachGlass(x, z, 0, 'rain', 0);
    expect(heads.every((v) => v.w === 0)).toBe(true);
    expect(rain.toArray()).toEqual([0.66, 0, 0, 0]);
  }
  updateCoachGlass(0, 0, 1, 'clear', 30);
  expect(heads.every((v) => v.w === 0)).toBe(true);
  expect(rain.x).toBe(0);
});

it('settles on each landing with less than a third of a degree of spring travel', () => {
  for (const from of ['mill', 'meadow'] as const) {
    const seconds = from === 'mill' ? 27 : 25;
    expect(ridePitch(from, 0)).toBe(0);
    expect(Math.abs(ridePitch(from, seconds))).toBe(0);
    expect(ridePitch(from, 2)).toBeGreaterThan(0);
    expect(ridePitch(from, seconds - 2)).toBeCloseTo(-ridePitch(from, 2), 8);
    for (let i = 0; i < seconds * 60; i++)
      expect(Math.abs(ridePitch(from, i / 60))).toBeLessThan(Math.PI / 540);
  }
});
