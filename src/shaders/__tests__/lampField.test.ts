import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildLampField,
  installLampShader,
  LAMP_CELL_LIMIT,
  LAMP_FIELD_GLSL,
  LAMP_FIELD_ORIGIN,
  LAMP_FIELD_UNIFORM,
  LAMP_FIELD_WIDTH,
  LAMP_SIGHT_BINS,
  lampLevelAt,
  sampleLampField,
  sightDirection,
  sightTurn,
  type FieldLamp,
} from '../lampField';
import {
  applyCivicLampShadows,
  injectCivicLampShadows,
  VALLEY_LAMP_SHADER,
} from '../civicLampShadows';
import { applyFoliageShading } from '../../components/scenery/foliageShading';
import { CIVIC_SHADOW_ATLAS_SIZE, CIVIC_SOURCE_LOOKUP } from '../../constants/civicSquareLighting';

const lamp = (x: number, z: number, more: Partial<FieldLamp> = {}): FieldLamp => ({
  x,
  y: 4.3,
  z,
  candela: 92,
  range: 11,
  near: 1.3,
  up: 0.4,
  warmth: 0.5,
  phase: 0,
  sight: null,
  glass: 0.15,
  ...more,
});
const shaderOf = () =>
  ({
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  }) as unknown as THREE.WebGLProgramParametersWithUniforms;

afterEach(() => {
  VALLEY_LAMP_SHADER.value = null;
});

describe('the lamp field', () => {
  it('gives back each lamp, its place, its strength and the way to it', () => {
    const field = buildLampField([lamp(-190, 14), lamp(120, 50, { candela: 131, y: 5.12 })]);
    const [under] = sampleLampField(field, 1, [120, 0, 50]);
    // 131 cd at 5.12 m is 5 lux, less the soft edge of its range.
    expect(under.light).toBeGreaterThan(4.3);
    expect(under.light).toBeLessThan(5.1);
    expect(under.toLamp[1]).toBeCloseTo(1, 3);
    const [side] = sampleLampField(field, 1, [-187, 1, 14]);
    expect(side.toLamp[0]).toBeLessThan(-0.6);
    expect(sampleLampField(field, 1, [0, 0, 0])).toEqual([]);
  });

  it('fades to nothing at its range, so no light ends in a line', () => {
    const field = buildLampField([lamp(0, 0)]);
    let last = Infinity;
    for (let x = 0; x <= 12; x += 0.25) {
      const light = sampleLampField(field, 1, [x, 0, 0])[0]?.light ?? 0;
      expect(light).toBeLessThanOrEqual(last + 1e-6);
      last = light;
    }
    expect(last).toBe(0);
    expect(sampleLampField(field, 1, [9.9, 0, 0])[0]?.light ?? 0).toBeLessThan(0.05);
  });

  it('lights nothing behind a wall', () => {
    const sight = new Float32Array(LAMP_SIGHT_BINS).fill(63);
    // A wall two metres to the east, seen in the four middle directions.
    for (let bin = 0; bin < LAMP_SIGHT_BINS; bin += 1)
      if (sightDirection(bin)[0] > 0.9) sight[bin] = 2;
    const field = buildLampField([lamp(0, 0, { sight })]);
    expect(sampleLampField(field, 1, [4, 0, 0])[0].light).toBe(0);
    expect(sampleLampField(field, 1, [1.5, 0, 0])[0].light).toBeGreaterThan(1);
    expect(sampleLampField(field, 1, [-4, 0, 0])[0].light).toBeGreaterThan(1);
  });

  it('numbers its directions as the shader does', () => {
    for (let bin = 0; bin < LAMP_SIGHT_BINS; bin += 1) {
      const turn = sightTurn(...sightDirection(bin));
      expect(turn).toBeCloseTo(((bin + 0.5) / LAMP_SIGHT_BINS) * 4, 5);
    }
  });

  it('keeps the lamp that stands in a crowded cell, and says how many it left out', () => {
    const crowd = Array.from({ length: 16 }, (_, i) =>
      lamp(20 + (i % 4), 20 + Math.floor(i / 4) * 1.4, { candela: 900, range: 20 })
    );
    // The faintest of the seventeen that reach its cell.
    const small = lamp(28.5, 22.5, { candela: 5, range: 4, warmth: 1 });
    const field = buildLampField([...crowd, small]);
    expect(field.most).toBe(LAMP_CELL_LIMIT);
    expect(field.crowded).toBeGreaterThan(0);
    const there = sampleLampField(field, 1, [28.5, 0.4, 22.5]);
    expect(there.some(({ warmth }) => warmth > 0.99)).toBe(true);
  });

  it('stays in the empty margin of the picture it borrows, below the lookup already there', () => {
    const many = Array.from({ length: 500 }, (_, i) =>
      lamp(-350 + (i % 25) * 28, -350 + Math.floor(i / 25) * 34)
    );
    const { rows, data } = buildLampField(many);
    expect(LAMP_FIELD_ORIGIN[0]).toBeGreaterThanOrEqual(CIVIC_SOURCE_LOOKUP.origin[0]);
    expect(LAMP_FIELD_ORIGIN[0] + LAMP_FIELD_WIDTH).toBe(CIVIC_SHADOW_ATLAS_SIZE[0]);
    expect(LAMP_FIELD_ORIGIN[1]).toBeGreaterThan(
      CIVIC_SOURCE_LOOKUP.origin[1] + CIVIC_SOURCE_LOOKUP.slots / CIVIC_SOURCE_LOOKUP.width
    );
    expect(LAMP_FIELD_ORIGIN[1] + rows).toBeLessThanOrEqual(CIVIC_SHADOW_ATLAS_SIZE[1]);
    expect(data).toHaveLength(rows * LAMP_FIELD_WIDTH * 4);
  });

  it('lights the lamps in order, all out at 0 and all full at 1', () => {
    for (const phase of [0, 0.3, 0.7, 1]) {
      expect(lampLevelAt(0, phase)).toBe(0);
      expect(lampLevelAt(1, phase)).toBe(1);
    }
    expect(lampLevelAt(0.4, 0.2)).toBe(1);
    expect(lampLevelAt(0.4, 0.8)).toBe(0);
  });
});

describe('the lit shader', () => {
  it('is what it was while the lamps are not installed', () => {
    const plain = shaderOf();
    injectCivicLampShadows(plain);
    expect(plain.fragmentShader).not.toContain('uLampField');
    expect(plain.fragmentShader).toContain('tap < 5');
    expect(Object.keys(plain.uniforms).sort()).toEqual(
      ['civicDepthAtlas', 'civicShadowStrength', 'civicSources'].sort()
    );
    const material = new THREE.MeshStandardMaterial();
    applyCivicLampShadows(material);
    expect(material.customProgramCacheKey()).toMatch(/\|millos-civic-lamp-visibility-v5$/);
  });

  it('adds the lamps once, with one shared uniform and no new texture', () => {
    installLampShader();
    const lit = shaderOf();
    injectCivicLampShadows(lit);
    injectCivicLampShadows(lit);
    expect(lit.fragmentShader.split(LAMP_FIELD_GLSL)).toHaveLength(2);
    expect(lit.uniforms.uLampField).toBe(LAMP_FIELD_UNIFORM);
    expect(lit.fragmentShader.match(/uniform sampler2D (civic|lamp)\w*/g)).toEqual([
      'uniform sampler2D civicDepthAtlas',
    ]);
    // The lamps join the material's other direct lights, before the indirect ones.
    const lamps = lit.fragmentShader.indexOf('lampLit * lampShare');
    expect(lamps).toBeGreaterThan(-1);
    expect(lamps).toBeLessThan(lit.fragmentShader.indexOf('#include <lights_fragment_maps>'));
  });

  it('gives a lamp glass its burner, after every other glow has been added', () => {
    installLampShader();
    const material = new THREE.MeshStandardMaterial();
    material.userData.lampGlass = true;
    applyCivicLampShadows(material);
    expect(material.customProgramCacheKey()).toContain('-glass');
    const lit = shaderOf();
    material.onBeforeCompile(lit, {} as THREE.WebGLRenderer);
    const at = lit.fragmentShader.indexOf('totalEmissiveRadiance = lampGlass(');
    expect(at).toBeGreaterThan(lit.fragmentShader.indexOf('#include <emissivemap_fragment>'));
    expect(at).toBeLessThan(lit.fragmentShader.indexOf('#include <lights_physical_fragment>'));
  });

  it('dims a lamp among leaves only, never on a sign or a flag cut from a picture', () => {
    installLampShader();
    const dims = '#if defined( USE_ALPHATEST ) && defined( MILLOS_SUN_BACKLIT )';
    for (const leaf of [true, false]) {
      const material = new THREE.MeshStandardMaterial({ alphaTest: 0.5 });
      if (leaf) applyFoliageShading(material, 'leaf');
      applyCivicLampShadows(material);
      const lit = {
        uniforms: {},
        vertexShader: THREE.ShaderLib.standard.vertexShader,
        fragmentShader: THREE.ShaderLib.standard.fragmentShader,
      } as unknown as THREE.WebGLProgramParametersWithUniforms;
      material.onBeforeCompile(lit, {} as THREE.WebGLRenderer);
      const at = lit.fragmentShader.indexOf(dims);
      const said = lit.fragmentShader.indexOf('#define MILLOS_SUN_BACKLIT');
      expect(at).toBeGreaterThan(0);
      expect(said >= 0 && said < at).toBe(leaf);
    }
  });

  it('weighs its nine shadow taps to one, wherever the pixel lies in the texel', () => {
    for (const within of [-0.5, -0.31, 0, 0.12, 0.5]) {
      let sum = 0;
      for (const offset of [-1, 0, 1])
        sum += offset === 0 ? 0.75 - within * within : 0.5 * (0.5 + within * offset) ** 2;
      expect(sum).toBeCloseTo(1, 12);
    }
    installLampShader();
    const lit = shaderOf();
    injectCivicLampShadows(lit);
    expect(lit.fragmentShader).toContain(
      'mix(0.75 - within * within, 0.5 * side * side, abs(offset))'
    );
    expect(lit.fragmentShader).not.toContain('visibility * 0.2');
  });
});
