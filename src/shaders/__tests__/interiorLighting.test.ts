import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  BANK_LINE,
  bankLineDelivered,
  bankLineIncident,
  bankLineIrradiance,
  installInteriorLighting,
  patchInteriorLightingBegin,
  patchInteriorLightingPars,
  roofSunOcclusion,
} from '../interiorLighting';
import {
  compactUnshadowedPunctualLoops,
  cullZeroPunctualContributions,
} from '../punctualLightCulling';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { SIFTER_LAYOUT } from '../../constants/siteLayout';
import {
  REDUCED_ZONE_LIGHT_POSITIONS,
  ZONE_LIGHT_DISTANCE,
  ZONE_LIGHT_HEIGHT,
  ZONE_LIGHT_INTENSITY,
} from '../../components/environment/InteriorLightRig';

const originalBegin = THREE.ShaderChunk.lights_fragment_begin;
const originalPars = THREE.ShaderChunk.lights_pars_begin;
afterEach(() => {
  THREE.ShaderChunk.lights_fragment_begin = originalBegin;
  THREE.ShaderChunk.lights_pars_begin = originalPars;
});

const up = new THREE.Vector3(0, 1, 0);
const total = (point: THREE.Vector3, normal: THREE.Vector3) =>
  REDUCED_ZONE_LIGHT_POSITIONS.reduce(
    (sum, light) =>
      sum + bankLineIrradiance(new THREE.Vector3(...light), ZONE_LIGHT_INTENSITY, point, normal),
    0
  );

describe('interior fluorescent rows as line sources', () => {
  it('keeps the old under-fixture floor irradiance exactly at the row centre', () => {
    const [x, y, z] = REDUCED_ZONE_LIGHT_POSITIONS[1];
    const floor = new THREE.Vector3(x, SITE_LAYOUT.datum.interiorFloor, z);
    // The old point light: decay 0, three's smooth window at the 44 m cutoff.
    const oldPoint = ZONE_LIGHT_INTENSITY * (1 - (y / ZONE_LIGHT_DISTANCE) ** 4) ** 2;
    expect(
      bankLineIrradiance(new THREE.Vector3(x, y, z), ZONE_LIGHT_INTENSITY, floor, up)
    ).toBeCloseTo(oldPoint, 6);
  });

  it('lights the camera-facing west faces of all three plansifters alike', () => {
    // BLOCKER from the 19:00/22:00 captures: one isotropic source on the hall
    // centre-line lit only sifter C's west face, because it is the only one of
    // the three facing x = 0. A row of fittings lights every west face.
    const west = new THREE.Vector3(-1, 0, 0);
    const faces = SITE_LAYOUT.machines.sifters.map(({ position: [x, y, z] }) =>
      total(new THREE.Vector3(x - 3.25, y + SIFTER_LAYOUT.bodyCentreY, z + 1), west)
    );
    for (const value of faces) expect(value).toBeGreaterThan(ZONE_LIGHT_INTENSITY * 0.25);
    expect(Math.max(...faces) / Math.min(...faces)).toBeLessThan(1.6);
  });

  it('reaches nothing on the outdoor silo battery', () => {
    for (const {
      position: [x, , z],
    } of SITE_LAYOUT.machines.silos) {
      for (let y = 0; y <= 32; y += 4) {
        const wall = new THREE.Vector3(x - 6, y, z);
        expect(total(wall, new THREE.Vector3(-1, 0, 0))).toBe(0);
      }
    }
  });

  it('stays bounded next to the fittings, where the process pipes run', () => {
    let peak = 0;
    for (const light of REDUCED_ZONE_LIGHT_POSITIONS) {
      for (let dx = -40; dx <= 40; dx += 2) {
        for (let dy = -3; dy <= 3; dy += 0.5) {
          const point = new THREE.Vector3(light[0] + dx, light[1] + dy, light[2] + 0.4);
          for (const normal of [up, new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, -1)]) {
            peak = Math.max(
              peak,
              bankLineIrradiance(new THREE.Vector3(...light), ZONE_LIGHT_INTENSITY, point, normal)
            );
          }
        }
      }
    }
    expect(peak).toBeLessThan(ZONE_LIGHT_INTENSITY * 4.5);
  });

  it('sends only the uplight fraction to the roof deck', () => {
    const [x, y, z] = REDUCED_ZONE_LIGHT_POSITIONS[1];
    const deck = new THREE.Vector3(x, SITE_LAYOUT.factory.bounds.maxY - 0.2, z);
    const down = new THREE.Vector3(0, -1, 0);
    // Direct light only; the floor bounce is pinned separately below.
    const value = bankLineIrradiance(
      new THREE.Vector3(x, y, z),
      ZONE_LIGHT_INTENSITY,
      deck,
      down,
      44,
      false
    );
    expect(value).toBeGreaterThan(0);
    // A ceiling 4 m from a bare isotropic line would take several times the
    // floor's light; the down-facing optic keeps it to a modest glow.
    expect(value).toBeLessThan(ZONE_LIGHT_INTENSITY * BANK_LINE.uplight * 4.1);
  });

  it('lights the roof deck between and beyond the rows with the floor bounce', () => {
    // The 22:00 interior capture read the deck as black (luma 0.9 over the
    // dock end): the rows send it only their uplight, and nothing returned the
    // light the lit slab throws back up. A deck panel now receives the slab
    // beneath it, scaled by the slab's bounce.
    const down = new THREE.Vector3(0, -1, 0);
    const deckY = SITE_LAYOUT.factory.bounds.maxY - 0.4;
    const [, , rowZ] = REDUCED_ZONE_LIGHT_POSITIONS[1];
    const underRow = total(new THREE.Vector3(0, 0, rowZ), up);
    const deckAt = (x: number, z: number) => total(new THREE.Vector3(x, deckY, z), down);
    const directAt = (x: number, z: number) =>
      REDUCED_ZONE_LIGHT_POSITIONS.reduce(
        (sum, light) =>
          sum +
          bankLineIrradiance(
            new THREE.Vector3(...light),
            ZONE_LIGHT_INTENSITY,
            new THREE.Vector3(x, deckY, z),
            down,
            44,
            false
          ),
        0
      );
    // Over the row the bounce is a share of the slab's light, not all of it.
    const bounceOverRow = deckAt(0, rowZ) - directAt(0, rowZ);
    expect(bounceOverRow).toBeGreaterThan(underRow * BANK_LINE.floorBounce * 0.5);
    expect(bounceOverRow).toBeLessThan(underRow * BANK_LINE.floorBounce);
    // At the dock end, 22 m from the nearest row, it is no longer black.
    expect(deckAt(-10, 44)).toBeGreaterThan(underRow * 0.06);
    // A deck sees the whole slab, so its bounce varies less along the hall
    // than the slab's own light does.
    const zs = [-44, -30, -16, 0, 10, 22, 35, 44];
    const spread = (values: number[]) => Math.max(...values) / Math.min(...values);
    const deck = zs.map((z) => deckAt(0, z) - directAt(0, z));
    const slab = zs.map((z) => total(new THREE.Vector3(0, 0, z), up));
    expect(spread(deck)).toBeLessThan(spread(slab) * 0.6);
  });

  it('adds no bounce to up-facing or side-facing surfaces, or to the slab itself', () => {
    const [x, y, z] = REDUCED_ZONE_LIGHT_POSITIONS[1];
    const light = new THREE.Vector3(x, y, z);
    const direct = (point: THREE.Vector3, normal: THREE.Vector3) =>
      bankLineIrradiance(light, ZONE_LIGHT_INTENSITY, point, normal, 44, false);
    for (const [point, normal] of [
      [new THREE.Vector3(5, 0, z + 3), up],
      [new THREE.Vector3(-6, 4, z + 2), new THREE.Vector3(0, 0, -1)],
      [new THREE.Vector3(3, 0.2, z), new THREE.Vector3(0, -1, 0)],
    ] as const) {
      expect(bankLineIrradiance(light, ZONE_LIGHT_INTENSITY, point, normal)).toBe(
        direct(point, normal)
      );
    }
  });

  it('carries the bounce in the shader as well as in its mirror', () => {
    const pars = patchInteriorLightingPars(originalPars);
    expect(pars).toContain(BANK_LINE.floorBounce.toFixed(4));
    expect(pars).toMatch(/float bounce = /);
  });

  it('lets a panel bevel shade a face by N.L, never by clipping the row', () => {
    // The packers' painted steel read as ceramic tile and the plansifters as a
    // grid of glinting patches (final-med-12; gone with the banks switched to
    // the reference point lights in the same page load). The normal map's
    // bevels tilt the shading normal by ~0.3 across each panel edge. Integrated
    // against that normal, the row was clipped at a different place on every
    // bevel and the closest-point direction lay in the face's own plane, so a
    // flat west face took nothing and its upper bevels took everything.
    const delivered = (
      point: THREE.Vector3,
      geometric: THREE.Vector3,
      shading: THREE.Vector3
    ): number =>
      REDUCED_ZONE_LIGHT_POSITIONS.reduce(
        (sum, light) =>
          sum +
          bankLineDelivered(
            new THREE.Vector3(...light),
            ZONE_LIGHT_INTENSITY,
            point,
            geometric,
            shading
          ),
        0
      );
    const tilt = 0.3;
    const faces: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3[]]> = [];
    for (const { position } of SITE_LAYOUT.machines.sifters) {
      const point = new THREE.Vector3(
        position[0] - 3.25,
        position[1] + SIFTER_LAYOUT.bodyCentreY,
        position[2] + 1
      );
      faces.push([
        point,
        new THREE.Vector3(-1, 0, 0),
        [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)],
      ]);
    }
    for (const { position } of SITE_LAYOUT.machines.packers) {
      const [x, , z] = position;
      faces.push([
        new THREE.Vector3(x - 1.4, 2.5, z),
        new THREE.Vector3(-1, 0, 0),
        [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)],
      ]);
      faces.push([
        new THREE.Vector3(x, 2.5, z - 1.4),
        new THREE.Vector3(0, 0, -1),
        [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)],
      ]);
    }
    for (const [point, geometric, axes] of faces) {
      const received = total(point, geometric);
      expect(received).toBeGreaterThan(0);
      // A flat panel takes exactly the row's irradiance.
      expect(delivered(point, geometric, geometric)).toBeCloseTo(received, 3);
      // Sum of the rows' radiance: the most any change of shading normal can
      // move the delivered light per unit of normal change, under N.L.
      const radiance = REDUCED_ZONE_LIGHT_POSITIONS.reduce(
        (sum, light) =>
          sum +
          bankLineIncident(new THREE.Vector3(...light), ZONE_LIGHT_INTENSITY, point, geometric)
            .radiance,
        0
      );
      for (const axis of axes) {
        const plusNormal = geometric.clone().addScaledVector(axis, tilt).normalize();
        const minusNormal = geometric.clone().addScaledVector(axis, -tilt).normalize();
        const plus = delivered(point, geometric, plusNormal);
        const minus = delivered(point, geometric, minusNormal);
        // No step at a bevel: the light moves no faster than N.L allows...
        const step = plusNormal.distanceTo(geometric);
        expect(Math.abs(plus - received)).toBeLessThanOrEqual(radiance * step + 1e-6);
        expect(Math.abs(minus - received)).toBeLessThanOrEqual(radiance * step + 1e-6);
        // ...and a seam never averages darker than the panel either side of it
        // (N.L is linear until a facet turns past the light, where it clamps).
        expect((plus + minus) / 2 / received).toBeGreaterThan(0.95);
      }
    }
  });

  it('hands RE_Direct an incident that reproduces the irradiance on the geometric normal', () => {
    const deckY = SITE_LAYOUT.factory.bounds.maxY - 0.4;
    const cases: Array<[THREE.Vector3, THREE.Vector3]> = [
      [new THREE.Vector3(3, 0, 4), up],
      [new THREE.Vector3(-9, 3, -12), new THREE.Vector3(-1, 0, 0)],
      [new THREE.Vector3(12, 2, -20), new THREE.Vector3(0, 0, 1)],
      [new THREE.Vector3(0, deckY, 10), new THREE.Vector3(0, -1, 0)],
      [new THREE.Vector3(-20, 9, 6), new THREE.Vector3(0.6, -0.8, 0)],
    ];
    for (const light of REDUCED_ZONE_LIGHT_POSITIONS) {
      const source = new THREE.Vector3(...light);
      for (const [point, normal] of cases) {
        const incident = bankLineIncident(source, ZONE_LIGHT_INTENSITY, point, normal);
        expect(incident.radiance * Math.max(normal.dot(incident.direction), 0)).toBeCloseTo(
          bankLineIrradiance(source, ZONE_LIGHT_INTENSITY, point, normal),
          6
        );
      }
    }
  });

  it('is zero behind the receiving surface', () => {
    const [x, y, z] = REDUCED_ZONE_LIGHT_POSITIONS[0];
    const floor = new THREE.Vector3(x, 0, z);
    expect(
      bankLineIrradiance(
        new THREE.Vector3(x, y, z),
        ZONE_LIGHT_INTENSITY,
        floor,
        new THREE.Vector3(0, -1, 0)
      )
    ).toBe(0);
  });
});

describe('roof occlusion for the tier with no shadow map', () => {
  it('shades the covered hall and leaves the open site alone', () => {
    expect(roofSunOcclusion(0, 0.1, 0)).toBeLessThan(0.15);
    expect(roofSunOcclusion(-30, 3, 30)).toBeLessThan(0.15);
    expect(roofSunOcclusion(0, 0, 80)).toBe(1);
    expect(roofSunOcclusion(65, 10, 30)).toBe(1);
    expect(roofSunOcclusion(0, SITE_LAYOUT.factory.bounds.maxY + 0.5, 0)).toBe(1);
  });
});

describe('chunk installation', () => {
  it('falls back to the geometric normal before a bad mapped sample reaches lighting', () => {
    const begin = patchInteriorLightingBegin(originalBegin);
    const guard = begin.indexOf('normal = nonPerturbedNormal;');
    expect(guard).toBeGreaterThan(0);
    expect(guard).toBeLessThan(begin.indexOf('vec3 geometryNormal = normal;'));
    expect(begin.slice(0, guard)).toContain('USE_NORMALMAP_TANGENTSPACE');
    expect(begin.slice(0, guard)).toContain('floatBitsToUint( abs( normal ) )');
    expect(patchInteriorLightingBegin(begin)).toBe(begin);
  });

  it('applies roof occlusion to directional light only when there is no shadow map', () => {
    const begin = patchInteriorLightingBegin(originalBegin);
    const directional = begin.slice(begin.indexOf('#if ( NUM_DIR_LIGHTS > 0 )'));
    // Low reads the shade survey with the roof (B13); a shader without the survey reads the roof alone.
    const alone = directional.match(
      /getDirectionalLightInfo\( directionalLight, directLight \);\s*#ifndef USE_SHADOWMAP\s*#ifdef SHD_SUN_REACH\s*\{([^}]*)\}\s*#else\s*directLight\.color \*= millosRoofOcclusion\( geometryPosition \);\s*#endif\s*#endif/
    );
    expect(alone?.[1]).toContain('float shdRoof = millosRoofOcclusion( geometryPosition );');
    expect(alone?.[1]).toContain('directLight.color *= shdRoof * shdSunReach(');
  });

  it('extends the single-line point incident macro after punctual compaction', () => {
    const compact = compactUnshadowedPunctualLoops(cullZeroPunctualContributions(originalBegin));
    const begin = patchInteriorLightingBegin(compact);
    const macro = begin
      .split('\n')
      .find((line) => line.trim().startsWith('#define MILLOS_POINT_INCIDENT()'));
    expect(macro).toContain(
      'millosBankIncident( pointLight, geometryPosition, nonPerturbedNormal, directLight );'
    );
    // Civic shadows re-split on the canonical call; it must still occur once.
    expect(
      begin.split('getPointLightInfo( pointLight, geometryPosition, directLight );')
    ).toHaveLength(2);
  });

  it('also patches the stock assembly when compaction is absent', () => {
    const begin = patchInteriorLightingBegin(originalBegin);
    expect(begin.split('millosBankIncident(')).toHaveLength(2);
    expect(patchInteriorLightingPars(originalPars)).toContain('void millosBankIncident(');
  });

  it('installs once', () => {
    installInteriorLighting();
    const begin = THREE.ShaderChunk.lights_fragment_begin;
    const pars = THREE.ShaderChunk.lights_pars_begin;
    installInteriorLighting();
    expect(THREE.ShaderChunk.lights_fragment_begin).toBe(begin);
    expect(THREE.ShaderChunk.lights_pars_begin).toBe(pars);
  });
});

describe('sun-facing gate (D-125)', () => {
  it('mirrors the GLSL band: 0 behind, 0.5 edge-on, 1 facing', async () => {
    const { sunFacingGate } = await import('../interiorLighting');
    expect(sunFacingGate(-0.03)).toBe(0);
    expect(sunFacingGate(-1)).toBe(0);
    expect(sunFacingGate(0)).toBeCloseTo(0.5, 12);
    expect(sunFacingGate(0.03)).toBe(1);
    // Flat ground keeps full sun down to about 1.7 degrees of elevation.
    expect(sunFacingGate(Math.sin((1.75 * Math.PI) / 180))).toBe(1);
  });

  it('is inserted once, after the roof term, under both opt-outs', async () => {
    const { SUN_BACKLIT_DEFINE, SUN_FACING_OFF_DEFINE } = await import('../interiorLighting');
    const patched = patchInteriorLightingBegin(originalBegin);
    const gate = 'dot( nonPerturbedNormal, directLight.direction )';
    expect(patched.split(gate).length).toBe(2);
    expect(patched.indexOf(gate)).toBeGreaterThan(
      patched.indexOf('millosRoofOcclusion( geometryPosition )')
    );
    const guard = `#if !defined( ${SUN_BACKLIT_DEFINE} ) && !defined( ${SUN_FACING_OFF_DEFINE} )`;
    expect(patched).toContain(guard);
    expect(patched.indexOf(guard)).toBeLessThan(patched.indexOf(gate));
    expect(SUN_BACKLIT_DEFINE).toBe('MILLOS_SUN_BACKLIT');
    // Idempotent, and the assembly guard is unchanged.
    expect(patchInteriorLightingBegin(patched)).toBe(patched);
    expect(() => patchInteriorLightingBegin('void main() {}')).toThrow(/light assembly changed/);
  });

  it('lets a roof build-up part name its own sun factor, after the facing gate', async () => {
    const { SUN_OCCLUDED_DEFINE } = await import('../interiorLighting');
    const patched = patchInteriorLightingBegin(originalBegin);
    const scale = `directLight.color *= ${SUN_OCCLUDED_DEFINE};`;
    expect(SUN_OCCLUDED_DEFINE).toBe('MILLOS_SUN_OCCLUDED');
    expect(patched.split(scale).length).toBe(2);
    expect(patched).toContain(`#ifdef ${SUN_OCCLUDED_DEFINE}`);
    expect(patched.indexOf(`#ifdef ${SUN_OCCLUDED_DEFINE}`)).toBeLessThan(patched.indexOf(scale));
    expect(patched.indexOf(scale)).toBeGreaterThan(
      patched.indexOf('dot( nonPerturbedNormal, directLight.direction )')
    );
    // It scales the sun inside the directional loop, before that light is used:
    // no RE_Direct sits between the sun's incident and the scale, and one follows.
    const incident = patched.indexOf('getDirectionalLightInfo( directionalLight, directLight );');
    expect(incident).toBeGreaterThan(-1);
    expect(patched.slice(incident, patched.indexOf(scale))).not.toContain('RE_Direct(');
    expect(patched.indexOf('RE_Direct( directLight', patched.indexOf(scale))).toBeGreaterThan(-1);
  });
});

describe('night pools (litNightPools)', () => {
  it('keeps the bay mean, pools under fittings, and is exactly off by day', async () => {
    const { nightPoolFactor, nightPoolWeight, NIGHT_POOLS, NIGHT_POOLS_OFF_DEFINE } =
      await import('../interiorLighting');
    let sum = 0;
    const n = 1400;
    for (let i = 0; i < n; i++) sum += nightPoolFactor(-7 + (14 * (i + 0.5)) / n);
    expect(sum / n).toBeCloseTo(1, 6);
    expect(nightPoolFactor(14) / nightPoolFactor(7)).toBeGreaterThan(2.4);
    expect(nightPoolFactor(60)).toBe(1);
    const ratio = (hex: string) => {
      const c = new THREE.Color(hex);
      return c.b / c.r;
    };
    // The bank colours InteriorLightRig writes, day and night (linear).
    expect(nightPoolWeight(ratio('#fbf9f4'))).toBe(0);
    expect(nightPoolWeight(ratio('#ffe3c4'))).toBe(1);
    const pars = patchInteriorLightingPars(originalPars);
    expect(pars.split(`#ifndef ${NIGHT_POOLS_OFF_DEFINE}`).length).toBe(2);
    expect(pars).toContain('emit * endWindow * perpWindow * poolDirect');
    expect(pars).toContain(NIGHT_POOLS.depth.toFixed(4));
  });

  it('lifts only the roof zone by day, under the same define', async () => {
    const { patchIndoorSkyEnd, HALL_BOUNCE, NIGHT_POOLS_OFF_DEFINE } =
      await import('../interiorLighting');
    const end = patchIndoorSkyEnd(THREE.ShaderChunk.lights_fragment_end);
    expect(end).toContain(`#ifndef ${NIGHT_POOLS_OFF_DEFINE}`);
    expect(end).toContain(HALL_BOUNCE.share.toFixed(4));
    // Every machine stands below the zone; the fitting plane is above it.
    expect(HALL_BOUNCE.zoneLow).toBeGreaterThan(13);
    expect(HALL_BOUNCE.zoneHigh).toBeLessThanOrEqual(ZONE_LIGHT_HEIGHT);
  });
});

describe('the hall as its own environment, the gallery shade, the uplighters and the glazing', () => {
  it('compiles each behind its own define and bakes its constants', async () => {
    const {
      GLAZING,
      GLAZING_ON_DEFINE,
      HALL_ENV,
      HALL_ENV_OFF_DEFINE,
      MEZZANINE_OFF_DEFINE,
      MEZZANINE_SHADE,
      UPLIGHT_DECAY,
      UPLIGHT_ON_DEFINE,
      patchIndoorSkyEnd,
    } = await import('../interiorLighting');
    const pars = patchInteriorLightingPars(originalPars);
    const end = patchIndoorSkyEnd(THREE.ShaderChunk.lights_fragment_end);
    expect(pars).toContain(`#ifndef ${HALL_ENV_OFF_DEFINE}`);
    expect(pars).toContain('litHallFloor += light.color * millosBankSlab(');
    expect(pars).toContain(`#ifndef ${MEZZANINE_OFF_DEFINE}`);
    expect(pars).toContain(MEZZANINE_SHADE.underside.toFixed(4));
    // Authored off (D-142): in the text only where a control asks for it.
    expect(pars).toContain(`#ifdef ${UPLIGHT_ON_DEFINE}`);
    expect(pars).toContain(UPLIGHT_DECAY.toFixed(4));
    expect(end).toContain((HALL_ENV.floorAlbedo / Math.PI).toFixed(4));
    expect(end).toContain('radiance += litHallReflect;');
    // The uplighter optic rides the same single-line incident macro as the bank.
    const begin = patchInteriorLightingBegin(
      compactUnshadowedPunctualLoops(cullZeroPunctualContributions(originalBegin))
    );
    expect(begin).toContain('litUplightOptic( pointLight, geometryPosition, directLight );');
    expect(begin).toContain(`#ifdef ${GLAZING_ON_DEFINE}`);
    expect(begin).toContain(GLAZING.low.toFixed(4));
  });

  it('gives the low sun arm back indoors through shared uniforms (litHallLowSun)', async () => {
    const { HALL_FILL_UNDO, installHallFillUniforms, patchIndoorSkyEnd } =
      await import('../interiorLighting');
    const pars = patchInteriorLightingPars(originalPars);
    const end = patchIndoorSkyEnd(THREE.ShaderChunk.lights_fragment_end);
    expect(pars).toContain('uniform vec3 litHallFillSky;');
    expect(end).toContain('mix( litHallFillGround, litHallFillSky, litFillUp )');
    expect(end).toContain('litHallInside( geometryPosition, geometryNormal )');
    // The key's gain is divided out inside the shell; 0 (an undeclared uniform) is a no-op.
    const begin = patchInteriorLightingBegin(originalBegin);
    expect(pars).toContain('uniform vec2 litHallKey;');
    expect(begin).toContain('directLight.color *= 1.0 + litHallKey.x * litHallInside(');
    installHallFillUniforms();
    // Shared by reference through three's uniform cloning, so one JS write reaches every program.
    const cloned = THREE.UniformsUtils.clone(THREE.ShaderLib.standard.uniforms);
    expect(cloned.litHallFillSky.value).toBe(HALL_FILL_UNDO.sky);
    expect(THREE.ShaderLib.physical.uniforms.litHallFillGround.value).toBe(HALL_FILL_UNDO.ground);
    expect(cloned.litHallKey.value).toBe(HALL_FILL_UNDO.key);
  });

  it('an uplighter lights what rises from its lens and nothing on the lawn beside it', async () => {
    const { uplightOptic } = await import('../interiorLighting');
    expect(uplightOptic(new THREE.Vector3(1, -0.4, 0))).toBe(0);
    expect(uplightOptic(new THREE.Vector3(0.5, 3, 0))).toBe(1);
  });

  it('shades only receivers whose ray to a row crosses the deck', async () => {
    const { mezzanineDeckPass, MEZZANINE_SHADE } = await import('../interiorLighting');
    const z = MEZZANINE_SHADE.z;
    // Above the deck, and far from it: untouched.
    expect(mezzanineDeckPass(new THREE.Vector3(0, 12, z), ZONE_LIGHT_HEIGHT, 22)).toBe(1);
    expect(mezzanineDeckPass(new THREE.Vector3(0, 1, z + 30), ZONE_LIGHT_HEIGHT, 22)).toBe(1);
    // Just under the deck's middle, looking up at a row overhead: down to the deck's `direct` share.
    expect(mezzanineDeckPass(new THREE.Vector3(0, 7, z), ZONE_LIGHT_HEIGHT, z)).toBeCloseTo(
      MEZZANINE_SHADE.direct,
      10
    );
    // Past the deck's end along x: clear.
    expect(
      mezzanineDeckPass(new THREE.Vector3(MEZZANINE_SHADE.halfX + 2, 7, z), ZONE_LIGHT_HEIGHT, z)
    ).toBe(1);
  });
});
