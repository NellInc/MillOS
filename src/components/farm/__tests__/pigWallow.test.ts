import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { wallowEdge, wallowHeight, wallowPrints } from '../../../textures/pigWallow';
import { muddyPigMaterial } from '../pigMud';
import { createWallowGeometry, createWallowMaterial } from '../PigWallow';

const TURF = -0.02;

describe('the pigs’ wallow (G8)', () => {
  it('has a raised rim round lower mud, and never dips under the turf', () => {
    const geometry = createWallowGeometry();
    const position = geometry.getAttribute('position');
    let rim = 0;
    let rims = 0;
    let bowl = 0;
    let bowls = 0;
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      expect(y).toBeGreaterThan(TURF);
      // Inside the pen's fence, three metres off.
      expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(2.85);
      const edge = wallowEdge(x, z);
      if (Math.abs(edge - 1) < 0.01) [rim, rims] = [rim + y, rims + 1];
      if (edge < 0.75) [bowl, bowls] = [bowl + y, bowls + 1];
    }
    expect(rim / rims - bowl / bowls).toBeGreaterThan(0.03);
    expect(geometry.index!.count / 3).toBeLessThan(1600);
    const normal = geometry.getAttribute('normal');
    for (let i = 0; i < normal.count; i++) expect(normal.getY(i)).toBeGreaterThan(0.5);
    geometry.dispose();
  });

  it('is trodden all over, the same on every visit', () => {
    const prints = wallowPrints();
    expect(prints.length).toBeGreaterThan(120);
    expect(prints).toEqual(wallowPrints());
    expect(wallowHeight(0.4, 0.7)).toBe(wallowHeight(0.4, 0.7));
  });

  it('has mud or water at a pool’s shore, never the silver between them', () => {
    const material = createWallowMaterial();
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const shader = { vertexShader, fragmentShader, uniforms: {} as Record<string, unknown> };
    material.onBeforeCompile(shader as never, null as never);
    const read = shader.fragmentShader.indexOf('#include <roughnessmap_fragment>');
    const chosen = shader.fragmentShader.indexOf('roughnessFactor < 0.35 ? 0.09');
    // After the picture is read and before any light falls on it.
    expect(read).toBeGreaterThan(0);
    expect(chosen).toBeGreaterThan(read);
    expect(chosen).toBeLessThan(
      shader.fragmentShader.indexOf('#include <lights_physical_fragment>')
    );
    // The picture itself holds both, on either side of the choice.
    const picture = material.roughnessMap!.image.data as Uint8Array;
    let [water, mud] = [0, 0];
    for (let i = 0; i < picture.length; i += 4) {
      if (picture[i + 1] < 0.12 * 255) water++;
      if (picture[i + 1] > 0.58 * 255) mud++;
    }
    expect(water).toBeGreaterThan(5000);
    expect(mud).toBeGreaterThan(100000);
    expect(water + mud).toBeGreaterThan((picture.length / 4) * 0.98);
    material.dispose();
  });

  it('puts mud over a copy of the pig’s coat and leaves the coat alone', () => {
    const coat = new THREE.MeshStandardMaterial();
    const pig = new THREE.SkinnedMesh(new THREE.BoxGeometry(0.4, 0.8, 1.2), coat);
    const muddy = muddyPigMaterial(pig)!;
    expect(muddy).not.toBe(coat);
    expect(pig.material).toBe(coat);
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const shader = { vertexShader, fragmentShader, uniforms: {} as Record<string, unknown> };
    muddy.onBeforeCompile(shader as never, null as never);
    expect(shader.vertexShader).toContain('vPigRest = (');
    expect(shader.fragmentShader).toContain('pigMudAt = uPigMud');
    expect(shader.fragmentShader).toContain('mix( 0.95, 0.34, pigWet )');
    expect(Object.keys(shader.uniforms)).toContain('uPigFrame');
    muddy.dispose();
    pig.geometry.dispose();
  });
});
