import { describe, expect, it, vi } from 'vitest';

// The numbers below are the hall's as B14 and B15 leave it.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=B14,B15,B16,B22'));
const plan = await import('../hallLightPlan');
const { GLAZING, INDOOR_SKY, patchInteriorLightingPars } = await import('../interiorLighting');
const roof = await import('../../components/infrastructure/roofDaylight');
const { SITE_LAYOUT } = await import('../../constants/siteLayout');
const { HALL_SIDES } = await import('../../components/infrastructure/hallMasonry');
const { LOW_WINDOW, hallGlassFoot } = await import('../../components/infrastructure/hallWalls');
const { DOCK_END_PLANS } = await import('../../components/infrastructure/dockEndWall');

const { HALL_GLASS, HALL_NIGHT_PLAN, bayLevel, bayTurn, stationLight, windowHeightFor } = plan;

describe('by day (B22)', () => {
  it('stands every mill, sifter and packer in the light', () => {
    const { rollerMills, sifters, packers } = SITE_LAYOUT.machines;
    for (const { position } of [...rollerMills, ...packers])
      expect(stationLight(position[0], 1.5, position[2])).toBeGreaterThan(0.95);
    for (const { position } of sifters)
      expect(stationLight(position[0], 11, position[2])).toBeGreaterThan(0.95);
  });

  it('leaves the slab by the glass, the storage and the docks out of it', () => {
    for (const [x, z] of [
      [37, 20],
      [20, 44],
      [-20, -34],
      [0, 6],
      [0, 46],
    ])
      expect(stationLight(x, 0, z)).toBe(0);
  });

  it('takes the sun as it is: only reads it, and gives back what the slab returns', () => {
    expect(plan.HALL_PLAN_SUN).toContain('litSunLight = directionalLight.color');
    expect(plan.HALL_PLAN_SUN).not.toMatch(/directLight\.\w+ [*+-]?=/);
    // Pale concrete, no mirror: less comes back than fell on it, second bounces included.
    const { slab, bounce, glass, glazing, lantern } = plan.HALL_DAY_PLAN;
    expect(Math.max(...slab) * bounce * glass.open).toBeLessThan(0.6);
    expect(glazing).toEqual(GLAZING);
    expect(lantern.x).toBe(roof.ROOF_HALF_CENTRE + roof.skylightLocalX(1));
    expect(lantern.z).toBe(roof.SKYLIGHT_Z[2]);
    expect(lantern.area).toBeLessThan(roof.SKYLIGHT_SIZE.x * roof.SKYLIGHT_SIZE.z);
  });
});

describe('by night (B16)', () => {
  it('brings the bays on one after another, all of them inside the lamps own hour', () => {
    expect([0, 1, 2, 3, 4].map(bayTurn).sort()).toEqual([0, 1, 2, 3, 4]);
    for (const z of [-40, -20, 0, 20, 40]) {
      expect(bayLevel(z, 0)).toBe(0);
      expect(bayLevel(z, 1)).toBe(1);
    }
    // Early in the hour the front bay is lit and the middle one still dark.
    expect(bayLevel(40, 0.26)).toBe(1);
    expect(bayLevel(0, 0.7)).toBe(0);
  });

  it('knows where the glass is', () => {
    for (const side of HALL_SIDES)
      expect(side.solid ? HALL_GLASS.foot.solid : HALL_GLASS.foot.front).toBeCloseTo(
        hallGlassFoot(side),
        1
      );
    expect(HALL_GLASS.low.half).toBeCloseTo(LOW_WINDOW.half, 2);
    expect(HALL_GLASS.low.sill).toBeCloseTo(LOW_WINDOW.sill, 2);
    expect(HALL_GLASS.dockHead.shipping).toBe(DOCK_END_PLANS.shipping.pier);
    expect(HALL_GLASS.dockHead.receiving).toBe(DOCK_END_PLANS.receiving.pier);
  });

  it('ends at the roof deck, so no lamp lights the gables above it', () => {
    const { deckTop: top, deckHalfCentre: halfCentre, deckPitch: pitch } = INDOOR_SKY;
    expect(plan.HALL_DECK).toEqual({ top, halfCentre, pitch });
  });

  it('lays each window on the ground from its sill near the wall to its arch 15 m out or more', () => {
    const { foot, spring, rise } = HALL_GLASS;
    expect(windowHeightFor(1)).toBeLessThan(foot.front);
    expect(windowHeightFor(2)).toBeGreaterThan(foot.front);
    expect(windowHeightFor(6)).toBeLessThan(foot.solid);
    expect(windowHeightFor(8)).toBeGreaterThan(foot.solid);
    expect(windowHeightFor(15)).toBeLessThan(spring + rise);
    expect(HALL_NIGHT_PLAN.reach).toBeLessThan(24);
  });
});

/** Names in the plan's shader text that neither it nor the light assembly declares. */
function undeclared(source: string): string[] {
  const text = source.replace(/\/\/.*$|^\s*#.*$/gm, '');
  const types = 'float|vec2|vec3|bool';
  const known = new Set(
    (
      'const in return if else true false void bool float vec2 vec3 mat3 ' +
      'viewMatrix cameraPosition vViewPosition normal incident directLight directionalLight material diffuseColor ' +
      'reflectedLight irradiance iblIrradiance radiance litHallKey litHallNight litHallFloor ' +
      // B6lights: dims the plan during a stop; declared in hallAlarmLight.ts, just before it.
      'litAlarm'
    ).split(' ')
  );
  for (const [, name] of text.matchAll(new RegExp(`^(?:const )?(?:${types}) (\\w+) =`, 'gm')))
    known.add(name);
  // Function by function, so a parameter of one is not taken for a name in the next.
  return text.split(/^(?=\w+ \w+\()/m).flatMap((part) => {
    const own = new Set(
      [...part.matchAll(new RegExp(`(?:${types}) (\\w+)(?=\\s*[=,;)])`, 'g'))].map((m) => m[1])
    );
    return [...part.matchAll(/(?<![\w.])([A-Za-z_]\w*)(?!\w|\s*\()/g)]
      .map((m) => m[1])
      .filter((name) => !known.has(name) && !own.has(name));
  });
}

it('uses no name that nothing declares', () => {
  // A slip here fails no build: it keeps the game behind its loading cover.
  const { HALL_PLAN_PARS, HALL_PLAN_BEGIN, HALL_PLAN_BANK, HALL_PLAN_SUN, HALL_PLAN_END } = plan;
  const text = [HALL_PLAN_PARS, HALL_PLAN_BEGIN, HALL_PLAN_BANK, HALL_PLAN_SUN, HALL_PLAN_END].join(
    '\n'
  );
  expect(undeclared(text)).toEqual([]);
  // The slip that did it on 24 December.
  expect(undeclared(text.replace('litPlace( litP,', 'litPlace( p,'))).toEqual(['p']);
});

it('adds no uniform of its own: the evening rides on the one the hall already shares', () => {
  const source = patchInteriorLightingPars('');
  expect(source).toContain('const float uArtB22 = 1.0;');
  expect(source).toContain('const float uArtB16 = 1.0;');
  expect(plan.HALL_PLAN_PARS).not.toMatch(/\buniform\b/);
});
