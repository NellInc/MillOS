import '../../test/appShaders';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SunReach } from '../../components/environment/sunReachBake';
import { machineInspectionYaw } from '../../components/machines/machineInspectionCamera';
import { SILO_IRONWORK } from '../../components/machines/siloIronwork';
import { getSiloAssemblyScale, SITE_LAYOUT } from '../../constants/siteLayout';
import { artOn } from '../../runtime/artSwitches';
import { useProcessInspectionStore } from '../../stores/processInspectionStore';
import { CONTACT_BAKE, installContactOcclusion } from '../contactOcclusion';
import { reachLooks, reachWriteFragment, SUN_REACH } from '../sunReach';

const TEXEL = 440 / 2048;

/** The passes on a small plan, as the card runs them. */
function reachOver(tops: Float64Array, side: number, sun: [number, number, number]) {
  let now = tops;
  reachLooks(...sun, TEXEL).forEach(({ x, z, drop }, k) => {
    const next = new Float64Array(tops.length);
    for (let j = 0; j < side; j++)
      for (let i = 0; i < side; i++) {
        const inside = i + x >= 0 && i + x < side && j + z >= 0 && j + z < side;
        const there = inside ? now[(j + z) * side + i + x] - drop : -1000;
        next[j * side + i] = k === 0 ? there : Math.max(there, now[j * side + i]);
      }
    now = next;
  });
  return now;
}

describe('the sun over a plan of heights (B13)', () => {
  it('throws a shade as long as the height over the tangent, away from the sun', () => {
    const side = 160;
    const tops = new Float64Array(side * side);
    // A block 10 texels square and 6 m high, the sun in the +x +z quarter.
    for (let j = 110; j < 120; j++) for (let i = 110; i < 120; i++) tops[j * side + i] = 6;
    for (const height of [20, 35]) {
      const up = Math.tan(THREE.MathUtils.degToRad(height));
      const reach = reachOver(tops, side, [Math.SQRT1_2, up, Math.SQRT1_2]);
      const long = 6 / up / TEXEL;
      const at = (away: number) => {
        const p = Math.round(110 - away * Math.SQRT1_2);
        return p < 0 ? 0 : reach[p * side + p];
      };
      for (const share of [0.1, 0.35, 0.6, 0.9])
        expect(at(long * share), `${height} degrees, ${share}`).toBeGreaterThan(0.2);
      expect(at(long + 4)).toBeLessThanOrEqual(0);
      // The side towards the sun is in the light.
      expect(reach[125 * side + 125]).toBeLessThanOrEqual(0);
    }
  });

  it('lets the sun into the hall by the glass that is there', () => {
    const text = reachWriteFragment(CONTACT_BAKE);
    // The same dock bay, panes and roof line as the glass of the tiers above.
    const grid = THREE.ShaderChunk.lights_pars_begin;
    for (const shared of ['14.25', '9.55', '20.2', '9.4', '3.87', '2.975'])
      expect(text.includes(shared) && grid.includes(shared), shared).toBe(true);
    expect(text).toContain('millRoofMask');
  });

  it('looks no further than a tower can reach, and nowhere when the sun is down', () => {
    const noon = reachLooks(0.5, 0.62, 0.6, TEXEL);
    const dusk = reachLooks(0.99, 0.1, 0.1, TEXEL);
    expect(noon.length).toBeLessThan(dusk.length);
    expect(dusk.length).toBeLessThanOrEqual(SUN_REACH.passes);
    // Each look goes as far as all before it together, so no height on the way is missed.
    for (const looks of [noon, dusk])
      looks.slice(1).forEach(({ drop }, k) => {
        const before = k === 0 ? looks[0].drop : 2 * looks[k].drop;
        expect(drop).toBeCloseTo(before, 6);
      });
    expect(reachLooks(0.9, -0.2, 0.4, TEXEL)).toHaveLength(0);
  });

  it('takes a silo out of its own shade while a look inside has it open', () => {
    const written: number[][] = [];
    const gl = {
      autoClear: true,
      state: { buffers: { color: { setMask: () => {}, setLocked: () => {} } } },
      getContext: () => ({ colorMask: () => {} }),
      getRenderTarget: () => null,
      setRenderTarget: () => {},
      render: ({ children: [quad] }: THREE.Scene) => {
        const { name, uniforms } = (quad as THREE.Mesh).material as THREE.ShaderMaterial;
        if (name === 'sun-reach-write') written.push(uniforms.opened.value.toArray());
      },
    } as unknown as THREE.WebGLRenderer;
    const world = new THREE.Scene();
    const sun = new THREE.DirectionalLight();
    sun.name = 'sun-key-light';
    sun.position.set(50, 60, 50);
    world.add(sun);
    world.updateMatrixWorld(true);
    const reach = new SunReach();
    const map = new THREE.WebGLRenderTarget(1, 1);
    const { register, start, close } = useProcessInspectionStore.getState();
    const leave = [
      register({ id: 'silo-0', kind: 'silo', name: 'silo-0' }),
      register({ id: 'rm-101', kind: 'mill', name: 'rm-101' }),
    ];
    // The sun stands still, so a second frame adds nothing.
    const after = (act: () => unknown) => {
      written.length = 0;
      act();
      reach.follow(gl, world, map);
      reach.follow(gl, world, map);
      return written;
    };
    const [x, , z] = SITE_LAYOUT.machines.silos[0].position;
    expect(after(() => {})).toEqual([[0, 0, 0]]);
    expect(after(() => start('silo-0'))).toEqual([[x, z, 6]]);
    expect(after(close)).toEqual([[0, 0, 0]]);
    expect(after(() => start('rm-101'))).toEqual([]);
    close();
    for (const stop of leave) stop();
    reach.dispose();
  });

  it('knows how a silo is cut and how far its ironwork stands out', () => {
    const yaw = machineInspectionYaw('silo');
    expect([Math.sin(yaw), Math.cos(yaw)]).toEqual([1, expect.closeTo(0, 9)]);
    const [wide, , deep] = SITE_LAYOUT.machineDimensions.silo;
    const [sx, , sz] = getSiloAssemblyScale(SITE_LAYOUT.machineDimensions.silo);
    const at = SILO_IRONWORK.getAttribute('position');
    let out = 0;
    for (let i = 0; i < at.count; i++)
      out = Math.max(out, Math.hypot(at.getX(i) * sx, at.getZ(i) * sz));
    expect(wide).toBe(deep);
    expect(out).toBeGreaterThan(wide / 2);
    expect(out).toBeLessThan(wide / 2 + SUN_REACH.fittings);
    // And the next silo begins beyond that.
    const [a, b] = SITE_LAYOUT.machines.silos;
    expect(Math.abs(a.position[2] - b.position[2]) - wide).toBeGreaterThan(SUN_REACH.fittings);
  });

  it('is in the lit materials only with B13 on, and only where no shadow map is read', () => {
    installContactOcclusion();
    const { aomap_pars_fragment: pars, lights_fragment_begin: lights } = THREE.ShaderChunk;
    expect(pars.includes('shdSunReach')).toBe(artOn('B13'));
    expect(lights.includes('shdSunReach')).toBe(artOn('B13'));
    if (!artOn('B13')) return;
    const at = lights.indexOf('shdSunReach');
    const opened = lights.lastIndexOf('#ifndef USE_SHADOWMAP', at);
    expect(opened).toBeGreaterThan(-1);
    expect(lights.slice(opened, at)).not.toContain('#else');
    expect(lights.slice(opened, at).split('#endif')).toHaveLength(1);
  });
});
