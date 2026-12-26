import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyWorldSurface } from '../../utils/worldSurface';
import { createRailGeometry } from './RailwayTrack';
import { closerStations, keepSteady } from './steadyRail';

describe('far rails (A22)', () => {
  it('knows the middle of each running face, and leaves web and foot alone', () => {
    const rails = createRailGeometry(true);
    const half = rails.getAttribute('railHalf');
    const at = rails.getAttribute('position');
    const index = rails.index!;
    const [body, face] = rails.groups;
    for (let i = body.start; i < body.start + body.count; i++) {
      const v = index.getX(i);
      expect(Math.hypot(half.getX(v), half.getY(v))).toBe(0);
    }
    for (let i = face.start; i < face.start + face.count; i += 3) {
      // The 72 mm head: each edge 36 mm from a middle both edges share.
      const v = index.getX(i);
      const other = v % 2 ? v - 1 : v + 1;
      expect(Math.hypot(half.getX(v), half.getY(v))).toBeCloseTo(0.036, 4);
      expect(at.getX(v) - half.getX(v)).toBeCloseTo(at.getX(other) - half.getX(other), 4);
      expect(at.getZ(v) - half.getY(v)).toBeCloseTo(at.getZ(other) - half.getY(other), 4);
    }
    rails.dispose();
  });

  it('adds stations only where they are far apart, and few triangles', () => {
    expect(closerStations([0, 1, 13], 6)).toEqual([0, 1, 7, 13]);
    const was = createRailGeometry(false);
    const now = createRailGeometry(true);
    expect(was.getAttribute('railHalf')).toBeUndefined();
    expect((now.index!.count - was.index!.count) / 3).toBeLessThan(800);
    expect(now.boundingBox!.max.y).toBeCloseTo(was.boundingBox!.max.y, 6);
    was.dispose();
    now.dispose();
  });

  it('finds every place it needs in the shader, over the surface finish', () => {
    const metal = () => applyWorldSurface(new THREE.MeshStandardMaterial(), 'metal');
    const plain = metal();
    const material = keepSteady(metal());
    expect(material.customProgramCacheKey()).not.toBe(plain.customProgramCacheKey());
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const shader = { uniforms: {}, vertexShader, fragmentShader } as never as Parameters<
      THREE.Material['onBeforeCompile']
    >[0];
    material.onBeforeCompile(shader, null as never);
    expect(shader.vertexShader).toContain('attribute vec2 railHalf');
    expect(shader.vertexShader).toContain('gl_Position = vec4( ( mid + across )');
    expect(shader.fragmentShader).toContain('metalnessFactor *= vRailSteel');
    expect(shader.fragmentShader).toContain('uSurf');
    expect(shader.fragmentShader).toContain('- uDullFrom )');
    expect(shader.uniforms).toHaveProperty('uRailView');
  });
});
