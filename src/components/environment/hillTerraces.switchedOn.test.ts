import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=E7,E1,E2,E12,finHills,endTown'));

import * as THREE from 'three';
import { sampleFoothillGroundHeight as groundAt } from './foothillGround';
import { HILL_TOWN, TOWN_KIND, TownBuilder, createHillTownMaterial, hedgerow } from './hillTown';
import type { TownHouse } from './hillTown';
import { TOWN_STREETS, TOWN_TERRACES } from './hillTerraces';
import { buildNearCityLayout, buildNearCityTown } from './NearHorizonCity';
import { applyTownEvening } from './townEvening';

const town = buildNearCityTown(buildNearCityLayout(true));
const houses = town.houses.filter((h) => h.flag === 0);

/** How far two houses reach into each other (m), less than nothing when they are apart. */
function overlap(a: TownHouse, b: TownHouse): number {
  let least = Infinity;
  for (const { yaw } of [a, b])
    for (const [x, z] of [
      [Math.cos(yaw), -Math.sin(yaw)],
      [Math.sin(yaw), Math.cos(yaw)],
    ]) {
      const reach = (h: TownHouse) =>
        (Math.abs(Math.cos(h.yaw) * x - Math.sin(h.yaw) * z) * h.width +
          Math.abs(Math.sin(h.yaw) * x + Math.cos(h.yaw) * z) * h.depth) /
        2;
      least = Math.min(least, reach(a) + reach(b) - Math.abs((a.x - b.x) * x + (a.z - b.z) * z));
    }
  return least;
}

describe('the town in its streets (endTown)', { timeout: 60_000 }, () => {
  it('builds the terraces, one church, and little over what the lots came to', () => {
    const terraced = TOWN_TERRACES.reduce((sum, t) => sum + t.houses, 0);
    expect(houses.length).toBeGreaterThan(terraced);
    expect(houses.filter((h) => h.style === 'spire')).toHaveLength(1);
    const position = town.geometry.getAttribute('position');
    expect((position.array as Float32Array).every(Number.isFinite)).toBe(true);
    // 13,000 for the town itself; endHills' trunks, gates and stock stand in the same mesh.
    expect(position.count / 3).toBeLessThan(20000);
  });

  it('stands houses beside each other, none inside another but the church in its parts', () => {
    houses.forEach((a, i) =>
      houses.slice(i + 1).forEach((b) => {
        if (a.wall === b.wall && a.front === b.front && a.chimneys === 0 && b.chimneys === 0)
          return;
        // Neighbours on the High Street's bends share a wedge of their party wall.
        expect(overlap(a, b), `${a.wall} ${a.x},${a.z} and ${b.wall} ${b.x},${b.z}`).toBeLessThan(
          1
        );
      })
    );
  });

  it('keeps every door above the ground before it, and every upper sash under the eaves', () => {
    for (const h of houses) {
      if (h.front === TOWN_KIND.church) continue;
      const front = h.depth / 2 + 0.3;
      const ground = groundAt(h.x + Math.sin(h.yaw) * front, h.z + Math.cos(h.yaw) * front);
      expect(h.baseY - ground, `${h.x},${h.z}`).toBeGreaterThan(-0.35);
      expect(h.baseY - ground, `${h.x},${h.z}`).toBeLessThan(2.4);
    }
    for (const t of TOWN_TERRACES)
      expect(t.eaves).toBeGreaterThan((t.groundFloor ?? HILL_TOWN.groundFloor[0]) + 2.3 + 0.4);
  });

  it('climbs no street steeper than one in five', () => {
    for (const [name, line] of Object.entries(TOWN_STREETS))
      line.slice(1).forEach(([a1, r1], i) => {
        const [a0, r0] = line[i];
        const run = Math.hypot(((a1 - a0) * (r0 + r1)) / 2, r1 - r0);
        const rise =
          groundAt(Math.cos(a1) * r1, Math.sin(a1) * r1) -
          groundAt(Math.cos(a0) * r0, Math.sin(a0) * r0);
        expect(Math.abs(rise) / run, name).toBeLessThan(name === 'lane' ? 0.3 : 0.2);
      });
  });

  it('grows its trees clear of the walls', () => {
    const own = town.trees.filter((t) => !t.dress);
    expect(own.length).toBeGreaterThan(45);
    for (const tree of own)
      for (const h of houses) {
        const [dx, dz] = [tree.x - h.x, tree.z - h.z];
        const u = Math.abs(Math.cos(h.yaw) * dx - Math.sin(h.yaw) * dz) - h.width / 2;
        const v = Math.abs(Math.sin(h.yaw) * dx + Math.cos(h.yaw) * dz) - h.depth / 2;
        expect(Math.max(u, v)).toBeGreaterThan(0.3);
      }
  });

  it('grows a hedge as one body that turns its faces outward', () => {
    const out = new TownBuilder();
    const line: Array<[number, number]> = [
      [0, 0],
      [20, 4],
    ];
    hedgerow(out, line, 1.6, new THREE.Color('#3f5a2c'), () => 5, 3);
    const p = out.position;
    let highest = 0;
    for (let i = 0; i < p.length; i += 3) {
      const [x, y, z] = [p[i], p[i + 1], p[i + 2]];
      highest = Math.max(highest, y);
      // Across the run, away from its middle line; the crown wanders 0.2 m off it.
      const side = (z - x / 5) / Math.hypot(1, 0.2);
      if (Math.abs(side) > 0.25) expect(side * out.normal[i + 2]).toBeGreaterThan(0);
      if (y > 5) expect(out.normal[i + 1]).toBeGreaterThan(-0.01);
    }
    expect(highest).toBeGreaterThan(6);
    expect(highest).toBeLessThan(7.1);
  });

  it('names its program, and the evening still finds its places in it', () => {
    const material = createHillTownMaterial();
    applyTownEvening(material);
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    } as unknown as THREE.WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.fragmentShader).toContain('townStone');
    expect(shader.fragmentShader).toContain('uTownWake');
    expect(material.customProgramCacheKey()).toContain('_streets5');
    // In rain it keeps some of its own dark, and a sunlit wall its amber at dusk.
    expect(shader.fragmentShader).toContain('hillHeld = min(hillHeld');
    expect(shader.fragmentShader).toContain('townSunny * townDusk');
  });
});
