import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// Layout and shader text are read as modules load, so the switch is turned before them.
vi.hoisted(() => {
  window.history.replaceState(null, '', '/?terms=endNight');
});
const { NIGHT_GLASS, NIGHT_ROOM } = await import('./nightGlass');
const { afterDark, HALL_AFTER_DARK } = await import('../../shaders/hallAfterDark');
const { FACTORY_GLASS_MATERIAL } = await import('./OptimizedFactoryInfrastructure');
const { FIXTURE_GRID_X, FIXTURE_GRID_Z } = await import('../environment/InteriorLightRig');
const { contactOccupancy, contactOcclusionFrom } = await import('../../shaders/contactOcclusion');
const { TIP_LAMPS } = await import('../truckbay/dockApronLayout');
const { valleyLamps, LAMP_GROUND_LUX } = await import('../exterior/valleyLampList');
const { CONVEYOR_LAYOUT } = await import('../../constants/siteLayout');
const { beltShadeAt, BELT_NIGHT_SHADE } = await import('../conveyors/BeltNightShade');

const glassShader = () => {
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  };
  FACTORY_GLASS_MATERIAL.onBeforeCompile(
    shader as unknown as THREE.WebGLProgramParametersWithUniforms,
    null as unknown as THREE.WebGLRenderer
  );
  return shader;
};

afterEach(() => {
  HALL_AFTER_DARK.value = 0;
});

describe('the hall after dark (endNight)', () => {
  it('waits for the sky, not for the lamps, and is gone before the day', () => {
    for (const hour of [6, 9, 12, 17.25, 18, 30]) expect(afterDark(hour)).toBe(0);
    for (const hour of [19.5, 22, 0, 3, 4.6]) expect(afterDark(hour)).toBe(1);
    expect(afterDark(18.75)).toBeGreaterThan(0.3);
    expect(afterDark(18.75)).toBeLessThan(0.7);
  });

  it('gives the panes one shared level, and only panes seen from inside', () => {
    const { uniforms, fragmentShader } = glassShader();
    expect(uniforms.uHallAfterDark).toBe(HALL_AFTER_DARK);
    expect(fragmentShader).toContain('uHallAfterDark > 0.001 && halOut < 0.5');
    // The room's own names are in scope where the pane is finished.
    expect(fragmentShader.indexOf('vec3 nightRoom(')).toBeLessThan(
      fragmentShader.indexOf('nightRoom( halWorld')
    );
    expect(fragmentShader.indexOf('float halOut =')).toBeLessThan(
      fragmentShader.indexOf('uHallAfterDark > 0.001')
    );
  });

  it('mirrors every row of fittings and keeps the view', () => {
    const { fragmentShader } = glassShader();
    for (const z of FIXTURE_GRID_Z)
      expect(fragmentShader).toContain(`nightLamp( under, ${z.toFixed(1)}, blur )`);
    expect(new Set(FIXTURE_GRID_X.slice(1).map((x, i) => x - FIXTURE_GRID_X[i])).size).toBe(1);
    expect(NIGHT_ROOM.lampY).toBeLessThan(NIGHT_ROOM.ceiling);
    // The dark mirror of the first build took the arches and the valley away.
    expect(NIGHT_GLASS.sky * (1 - NIGHT_GLASS.faceOn)).toBeGreaterThan(0.35);
    expect(NIGHT_GLASS.low).toBeGreaterThan(NIGHT_GLASS.sky);
  });

  it('shades the floor under a belt, a bench and a table, and none under a gantry', () => {
    const under = (lift: number, thick: number) => {
      const { contact, wide } = contactOccupancy(lift + thick, 0, lift);
      return contactOcclusionFrom(contact, wide);
    };
    expect(under(0.62, 0.5)).toBeGreaterThan(0.5);
    expect(contactOccupancy(6, 0, 5.4).contact).toBe(0);
    // A rail or a wire is no cover.
    expect(contactOccupancy(1.05, 0, 1).contact).toBe(0);
  });

  it('lights the tipping grid from the three canopy lamps, weaker and let go between them', () => {
    const at = (x: number) => ({ x, z: -50 - TIP_LAMPS.u });
    const glasses = TIP_LAMPS.xs.map((x) => ({
      object: new THREE.Object3D(),
      index: -1,
      ...at(x),
      y: 5.6,
      half: 0.3,
      flat: true,
      drawn: true,
    }));
    const pools = TIP_LAMPS.xs.map((x) => ({
      ...at(x),
      y: 0.05,
      radius: TIP_LAMPS.radius,
      ...TIP_LAMPS.look,
    }));
    const lamps = valleyLamps(glasses, pools, []);
    expect(lamps).toHaveLength(3);
    for (const lamp of lamps) {
      expect(lamp.y).toBeCloseTo(5.6);
      expect(lamp.warmth).toBe(1);
    }
    // What reaches flat ground, with the shader's own way of letting go at the end of a lamp's range.
    const ground = (x: number) =>
      lamps.reduce((sum, lamp) => {
        const square = (x - lamp.x) ** 2 + lamp.y ** 2;
        const edge = Math.min(1, square / lamp.range ** 2);
        return (
          sum + ((lamp.candela * (1 - edge * edge) ** 2) / square) * (lamp.y / Math.sqrt(square))
        );
      }, 0);
    expect(ground(0)).toBeLessThan(LAMP_GROUND_LUX / 3);
    expect(ground(0)).toBeGreaterThan(LAMP_GROUND_LUX / 8);
    expect(ground(TIP_LAMPS.xs[2] / 2)).toBeLessThan(ground(0) / 2);
    // The wide pair keeps the wall and the board legible, at a quarter of what it was.
    expect(TIP_LAMPS.wide.lux).toBeLessThan(LAMP_GROUND_LUX / 2);
    expect(TIP_LAMPS.wide.lux).toBeGreaterThan(LAMP_GROUND_LUX / 5);
  });

  it('lays the belt a broad soft shade, darker to the dock side, away from the lamps', () => {
    const middle = CONVEYOR_LAYOUT.shipping.position[2];
    // Every row hangs to the mill side of the belt.
    for (const z of FIXTURE_GRID_Z) expect(z).toBeLessThan(middle);
    expect(beltShadeAt(0.3)).toBeGreaterThan(0.5);
    expect(beltShadeAt(1.2)).toBeGreaterThan(2 * beltShadeAt(-1.2));
    const { width, aside } = BELT_NIGHT_SHADE;
    for (const side of [-1, 1]) expect(beltShadeAt(aside + (side * width) / 2)).toBeCloseTo(0, 3);
  });
});
