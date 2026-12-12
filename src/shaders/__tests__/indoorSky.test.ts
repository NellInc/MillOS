import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  INDOOR_SKY,
  INDOOR_SKY_BANK_GAIN,
  INDOOR_SKY_OFF_DEFINE,
  bankDeckPass,
  indoorSkyDeckTop,
  indoorSkyVisibility,
  installInteriorLighting,
  patchDiffuseEnvironment,
  patchIndoorSkyEnd,
} from '../interiorLighting';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import {
  ROOF_DECK_TOP,
  ROOF_HALF_CENTRE,
  ROOF_PITCH,
} from '../../components/infrastructure/OptimizedFactoryInfrastructure';
import {
  INDOOR_SKY_DAY_BANK_GAIN,
  ZONE_LIGHT_INTENSITY,
  zoneWorkLightIntensity,
} from '../../components/environment/InteriorLightRig';
import {
  readIndoorSkyOcclusionReport,
  releaseIndoorSkyOcclusion,
  sweepIndoorSkyOcclusion,
} from '../../components/performance/IndoorSkyOcclusion';
import {
  DEFAULT_PERF_DEBUG,
  GRAPHICS_PRESETS,
  sanitizeGraphicsSettings,
  useGraphicsStore,
} from '../../stores/graphicsStore';

const bounds = SITE_LAYOUT.factory.bounds;
const originalEnd = THREE.ShaderChunk.lights_fragment_end;
const originalBegin = THREE.ShaderChunk.lights_fragment_begin;
const originalPars = THREE.ShaderChunk.lights_pars_begin;
const originalMaps = THREE.ShaderChunk.lights_fragment_maps;
afterEach(() => {
  THREE.ShaderChunk.lights_fragment_maps = originalMaps;
  THREE.ShaderChunk.lights_fragment_end = originalEnd;
  THREE.ShaderChunk.lights_fragment_begin = originalBegin;
  THREE.ShaderChunk.lights_pars_begin = originalPars;
  releaseIndoorSkyOcclusion();
});

describe('indoor sky visibility (D-063)', () => {
  it('reaches its floor in the middle of the hall', () => {
    expect(indoorSkyVisibility(0, 1, 0)).toBeCloseTo(INDOOR_SKY.floor, 10);
  });

  it('is exactly 1 on and beyond every wall plane, so no exterior face can change', () => {
    for (const x of [bounds.maxX, bounds.maxX + 0.31, bounds.maxX + 20]) {
      expect(indoorSkyVisibility(x, 3, 0)).toBe(1);
      expect(indoorSkyVisibility(-x, 3, 0)).toBe(1);
    }
    for (const z of [bounds.maxZ, bounds.maxZ + 0.31, bounds.maxZ + 30]) {
      expect(indoorSkyVisibility(0, 3, z)).toBe(1);
      expect(indoorSkyVisibility(0, 3, -z)).toBe(1);
    }
    // The inner face itself, inside the inset, is still fully sky-lit.
    expect(indoorSkyVisibility(bounds.maxX - INDOOR_SKY.inset, 3, 0)).toBe(1);
  });

  it('is exactly 1 on and above the pitched deck, eaves included', () => {
    expect(INDOOR_SKY.deckTop).toBe(ROOF_DECK_TOP);
    expect(INDOOR_SKY.deckHalfCentre).toBe(ROOF_HALF_CENTRE);
    expect(INDOOR_SKY.deckPitch).toBe(ROOF_PITCH);
    for (const x of [0, 10, 25, 35, 38.5]) {
      const top = indoorSkyDeckTop(x);
      // Rooftop plant and skylight kerbs stand on the top face.
      expect(indoorSkyVisibility(x, top, 0)).toBe(1);
      expect(indoorSkyVisibility(-x, top + 0.9, 20)).toBe(1);
    }
    // The eaves sit below the flat underside the sun's roof term uses.
    expect(indoorSkyDeckTop(bounds.maxX)).toBeLessThan(bounds.maxY);
  });

  it('counts the lower face of the deck as indoors', () => {
    const lowerFace = indoorSkyDeckTop(20) - 0.36;
    expect(indoorSkyVisibility(20, lowerFace, 0)).toBeLessThan(0.5);
  });

  it('rises monotonically from the middle to the glazed wall', () => {
    let previous = indoorSkyVisibility(0, 2, 0);
    for (let x = 1; x <= bounds.maxX; x += 1) {
      const value = indoorSkyVisibility(x, 2, 0);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });
});

describe('indoor sky chunk patch', () => {
  // D-124: compiled into every program; only the control's define takes it out.
  it('scales the indirect diffuse before three reads it, unless the control compiles it out', () => {
    const patched = patchIndoorSkyEnd(originalEnd);
    const term = patched.indexOf('millosIndoorSkyVisibility( geometryPosition )');
    expect(term).toBeGreaterThanOrEqual(0);
    expect(term).toBeLessThan(patched.indexOf('RE_IndirectDiffuse( irradiance,'));
    expect(patched).toContain(
      `#if !defined( ${INDOOR_SKY_OFF_DEFINE} ) && defined( RE_IndirectDiffuse )`
    );
    // D-124 (2026-12-09): indoors the environment must be the hall or
    // dimmed by the indoor sky term, never the open sky at full strength, so
    // the reflection takes the same visibility as the fill, inside the same
    // control. (Was: diffuse only, while the specular was an experiment.)
    const block = patched.slice(0, patched.indexOf('#if defined( STANDARD )'));
    expect(block).toMatch(
      /#if defined\( RE_IndirectSpecular \)\s+[^#]*radiance \*= millosSkyVisibility;/
    );
  });

  it('is idempotent and installed with the rest of the interior lighting', () => {
    expect(patchIndoorSkyEnd(patchIndoorSkyEnd(originalEnd))).toBe(patchIndoorSkyEnd(originalEnd));
    installInteriorLighting();
    expect(THREE.ShaderChunk.lights_fragment_end).toBe(patchIndoorSkyEnd(originalEnd));
    expect(THREE.ShaderChunk.lights_pars_begin).toContain('float millosIndoorSkyVisibility(');
  });

  it('refuses a light assembly it does not recognise', () => {
    expect(() => patchIndoorSkyEnd('void main() {}')).toThrow(/indoor sky/);
  });
});

describe('indoor sky banks', () => {
  // D-124: the term is on by default, so the banks carry the hall by day
  // (INDOOR_SKY_DAY_BANK_GAIN) and hold D-063's level at night.
  it('carry the hall by day and hold the D-063 level at night', () => {
    expect(zoneWorkLightIntensity(1)).toBeCloseTo(ZONE_LIGHT_INTENSITY * INDOOR_SKY_DAY_BANK_GAIN);
    expect(zoneWorkLightIntensity(NaN)).toBeCloseTo(
      ZONE_LIGHT_INTENSITY * INDOOR_SKY_DAY_BANK_GAIN
    );
    expect(zoneWorkLightIntensity(0)).toBeCloseTo(ZONE_LIGHT_INTENSITY * INDOOR_SKY_BANK_GAIN);
    // Continuous and bounded by its two ends through the day.
    const low = Math.min(INDOOR_SKY_DAY_BANK_GAIN, INDOOR_SKY_BANK_GAIN) * ZONE_LIGHT_INTENSITY;
    const high = Math.max(INDOOR_SKY_DAY_BANK_GAIN, INDOOR_SKY_BANK_GAIN) * ZONE_LIGHT_INTENSITY;
    let previous = zoneWorkLightIntensity(0);
    for (let i = 1; i <= 100; i += 1) {
      const value = zoneWorkLightIntensity(i / 100);
      expect(value).toBeGreaterThanOrEqual(low - 1e-9);
      expect(value).toBeLessThanOrEqual(high + 1e-9);
      expect(Math.abs(value - previous)).toBeLessThan(ZONE_LIGHT_INTENSITY * 0.02);
      previous = value;
    }
  });

  it('leave the reference banks alone, and fall back to the old curve with the term off', () => {
    expect(zoneWorkLightIntensity(1, 'medium', true, true)).toBe(
      zoneWorkLightIntensity(1, 'medium', true, false)
    );
    expect(zoneWorkLightIntensity(1, 'medium', false, false)).toBe(ZONE_LIGHT_INTENSITY);
    expect(zoneWorkLightIntensity(0, 'medium', false, false)).toBeCloseTo(
      ZONE_LIGHT_INTENSITY * 1.65
    );
  });
});

describe('IndoorSkyOcclusion tagging', () => {
  it('tags lit materials only and restores each one exactly', () => {
    const scene = new THREE.Scene();
    const standard = new THREE.MeshStandardMaterial();
    const lambert = new THREE.MeshLambertMaterial();
    const basic = new THREE.MeshBasicMaterial();
    const standardDefines = { ...standard.defines };
    const geometry = new THREE.BoxGeometry();
    scene.add(
      new THREE.Mesh(geometry, standard),
      new THREE.Mesh(geometry, [lambert, basic]),
      new THREE.Mesh(geometry, standard)
    );

    expect(sweepIndoorSkyOcclusion(scene)).toBe(2);
    expect(readIndoorSkyOcclusionReport().tagged).toBe(2);
    expect(standard.defines?.[INDOOR_SKY_OFF_DEFINE]).toBe('');
    expect((lambert as THREE.Material & { defines?: object }).defines).toEqual({
      [INDOOR_SKY_OFF_DEFINE]: '',
    });
    expect((basic as THREE.Material & { defines?: object }).defines).toBeUndefined();
    // A second sweep finds nothing new.
    expect(sweepIndoorSkyOcclusion(scene)).toBe(0);

    const versions = [standard.version, lambert.version];
    releaseIndoorSkyOcclusion();
    expect(standard.defines).toEqual(standardDefines);
    expect((lambert as THREE.Material & { defines?: object }).defines).toBeUndefined();
    expect(standard.version).toBeGreaterThan(versions[0]);
    expect(lambert.version).toBeGreaterThan(versions[1]);
    expect(readIndoorSkyOcclusionReport().tagged).toBe(0);
  });
});

// D-124 reverses D-063's "off": the term is compiled in and the old perfDebug
// flag no longer switches it. The flag's own defaults (in graphicsStore)
// are still pinned so a stale save cannot change anything.
describe('the old experiment flag (D-063)', () => {
  it('is off in the defaults, every tier, a fresh store and a save written before it existed', () => {
    expect(DEFAULT_PERF_DEBUG.enableIndoorSkyOcclusion).toBe(false);
    for (const preset of Object.values(GRAPHICS_PRESETS)) {
      expect(preset.perfDebug.enableIndoorSkyOcclusion).toBe(false);
    }
    expect(useGraphicsStore.getState().graphics.perfDebug.enableIndoorSkyOcclusion).toBe(false);
    const olderPerfDebug: Partial<typeof DEFAULT_PERF_DEBUG> = { ...DEFAULT_PERF_DEBUG };
    delete olderPerfDebug.enableIndoorSkyOcclusion;
    const restored = sanitizeGraphicsSettings({
      ...GRAPHICS_PRESETS.medium,
      perfDebug: olderPerfDebug,
    });
    expect(restored.perfDebug.enableIndoorSkyOcclusion).toBe(false);
  });

  it('ships the term on: banks on the indoor curve and nothing tagged off', () => {
    expect(zoneWorkLightIntensity(1, 'medium', false)).toBe(
      zoneWorkLightIntensity(1, 'medium', false, true)
    );
    expect(readIndoorSkyOcclusionReport().tagged).toBe(0);
  });
});

describe('diffuse environment removal (D-124)', () => {
  it('drops the PMREM diffuse read once and refuses an unknown chunk', () => {
    const patched = patchDiffuseEnvironment(originalMaps);
    expect(patched).not.toContain('iblIrradiance += getIBLIrradiance( geometryNormal );');
    // The specular read is untouched: reflections stay.
    expect(patched).toContain('getIBLRadiance(');
    expect(patchDiffuseEnvironment(patched)).toBe(patched);
    expect(() => patchDiffuseEnvironment('void main() {}')).toThrow(/diffuse environment/);
    installInteriorLighting();
    expect(THREE.ShaderChunk.lights_fragment_maps).toBe(patched);
  });
});

describe('bank light stops at the roof deck', () => {
  it('reaches everything under the deck and nothing on it inside the hall', () => {
    for (const x of [0, 12, 30, 38]) {
      const top = indoorSkyDeckTop(x);
      expect(bankDeckPass(x, top, 10)).toBe(0);
      expect(bankDeckPass(x, top + 1.5, -20)).toBe(0);
      expect(bankDeckPass(x, top - 0.36, 10)).toBe(1);
      expect(bankDeckPass(x, 2, 10)).toBe(1);
    }
  });

  it('leaves light through the glazing onto the yard alone', () => {
    expect(bankDeckPass(bounds.maxX + 3, 30, 0)).toBe(1);
    expect(bankDeckPass(0, 30, bounds.maxZ + 3)).toBe(1);
  });
});
