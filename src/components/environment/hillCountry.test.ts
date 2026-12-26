import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { setVisualTerm } from '../../runtime/visualTerms';
import {
  HILL_COUNTRY,
  HILL_FIELD_CHARACTER,
  createHillCountryMaterial,
  hillCanopyAt,
  hillCountryBake,
  hillKeepOut,
  hillMoundAt,
  hillReliefAt,
} from './hillCountry';

/**
 * A test that bakes the hill country pays for the whole map: 9 s for the first
 * bake and 16 s where both arms are baked, on CI's runners beside the rest of
 * the suite (2026-12-12), against a 10 s default.
 */
const BAKE_TIMEOUT = { timeout: 60_000 };

describe('hill country', () => {
  it(
    'keeps the castle, its trail and the hill town on bare, undisplaced ground',
    BAKE_TIMEOUT,
    () => {
      const [cx, , cz] = SITE_LAYOUT.landmarks.castle.position;
      for (let a = 0; a < 16; a++)
        for (const r of [0, 20, 45, 65]) {
          const x = cx + Math.cos(a) * r,
            z = cz + Math.sin(a) * r;
          expect(hillKeepOut(x, z)).toBe(1);
          expect(hillCanopyAt(x, z)).toBe(0);
          expect(Math.abs(hillReliefAt(x, z))).toBe(0);
        }
      // A lot in the middle of the town (NearHorizonCity: angle -0.2, 364 m).
      expect(hillKeepOut(Math.cos(-0.2) * 364, Math.sin(-0.2) * 364)).toBe(1);
    }
  );

  it('stands woods on the slopes without raising the foot that meets the lawn', () => {
    let wooded = 0,
      samples = 0;
    for (let a = 0; a < 720; a++) {
      const angle = (a / 720) * Math.PI * 2;
      expect(hillCanopyAt(Math.cos(angle) * 285, Math.sin(angle) * 285)).toBe(0);
      for (const r of [340, 380, 420, 460]) {
        const canopy = hillCanopyAt(Math.cos(angle) * r, Math.sin(angle) * r);
        expect(canopy).toBeGreaterThanOrEqual(0);
        expect(canopy).toBeLessThanOrEqual(HILL_COUNTRY.canopy[1]);
        samples++;
        if (canopy > 2) wooded++;
      }
    }
    // A farmed country with woods in it, not a forest and not bare.
    expect(wooded / samples).toBeGreaterThan(0.06);
    expect(wooded / samples).toBeLessThan(0.3);
  });

  it('raises a mound to the castle rock foot that never stands above it', () => {
    const [cx, cy, cz] = SITE_LAYOUT.landmarks.castle.position;
    // The rock's centre is inside the outline: the mound there is the foot.
    expect(hillMoundAt(cx, cz)).toBeCloseTo(cy - 0.2 * SITE_LAYOUT.landmarks.castle.scale, 6);
    for (let a = 0; a < 24; a++)
      for (const r of [10, 30, 45, 60]) {
        const m = hillMoundAt(cx + Math.cos(a) * r, cz + Math.sin(a) * r);
        expect(m).toBeLessThanOrEqual(cy);
      }
    expect(hillMoundAt(cx + 200, cz)).toBe(-Infinity);
  });

  it('bounds the ground undulation', () => {
    for (let i = 0; i < 400; i++) {
      const relief = hillReliefAt(300 + i, -200 + i * 0.7);
      expect(Math.abs(relief)).toBeLessThanOrEqual(HILL_COUNTRY.relief[0]);
    }
  });

  it('injects at anchors three still ships, with a stable program key', BAKE_TIMEOUT, () => {
    const material = createHillCountryMaterial('test');
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    } as unknown as THREE.WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.fragmentShader).toContain('atmHillRelief');
    expect(shader.vertexShader).toContain('vAtmHillPos =');
    // v6: field character, hedge form and trees, the join and the warm air (round 3);
    // v7: the hedge edge noise fades by its footprint (c6-noon lake).
    // v8: field rows, hedgerows and the dress texture (round 4).
    // v9: shadows capped and faded at low sun (look9 lake 17.25).
    // foot1: the lawn runs up into the hills (art E1). shade: a shadow on the near hills reaches the foot of what casts it (art E2).
    // patchwork1: hedges, corn and pasture as one patchwork (finHills). hedged3: hedges that stand on their
    // lines (endHills). shower2: grey air under a closed sky (endTown).
    expect(material.customProgramCacheKey()).toBe(
      'millos-atm-hill-country-v9-foot1_shade_patchwork1_hedged3_shower2_year18'
    );
    expect(shader.fragmentShader).toContain('terBladeLean(normal, atmGeometric');
    expect(shader.fragmentShader).toContain('reflectedLight.indirectDiffuse += diffuseColor.rgb');
    for (const term of ['FieldCrop', 'HedgeForm', 'HedgeTrees', 'HillJoin', 'HazeWarm'])
      expect(shader.fragmentShader).toContain(`uniform float uAtm${term};`);
    expect(material.fog).toBe(true);
    material.dispose();
  });

  // Judge #3: flat pastel cells, a uniform dark hedge on every boundary.
  describe('round 3 arms', () => {
    const bytes = (texture: THREE.DataTexture | null) => texture!.image.data as Uint8Array;
    const flip = (term: string, value: number) => expect(setVisualTerm(term, value)).toBe(true);

    it(
      'binds the shipped bytes at 0 and keeps the ring geometry in every arm',
      BAKE_TIMEOUT,
      () => {
        const bake = hillCountryBake();
        const formedAlbedo = bake.albedo.value;
        const formedField = bake.field.value;
        const canopy = [340, 380, 420, 460].map((r) => hillCanopyAt(r * 0.6, r * -0.8));
        flip('atmFieldCrop', 0);
        flip('atmHedgeForm', 0);
        expect(bake.albedo.value).not.toBe(formedAlbedo);
        expect(bake.field.value).not.toBe(formedField);
        expect([340, 380, 420, 460].map((r) => hillCanopyAt(r * 0.6, r * -0.8))).toEqual(canopy);
        const plainField = bytes(bake.field.value);
        const field = bytes(formedField);
        // Wood distance and rows are the same; only the hedge distance moved.
        let gaps = 0,
          widened = 0,
          hedge = 0,
          moved = 0;
        for (let k = 0; k < plainField.length; k += 4) {
          if (field[k + 1] !== plainField[k + 1] || field[k + 2] !== plainField[k + 2]) moved++;
          if (plainField[k] < 32) {
            hedge++;
            if (field[k] >= 64) gaps++;
            if (field[k] === 0 && plainField[k] > 8) widened++;
          }
        }
        expect(moved).toBe(0);
        // Gaps and gates are the shader's, faded with footprint: baked as 8 m
        // spikes the mips averaged them along each hedge and erased far ones.
        expect(hedge).toBeGreaterThan(0);
        expect(gaps).toBe(0);
        expect(widened).toBeGreaterThan(0);
        flip('atmFieldCrop', 1);
        flip('atmHedgeForm', 1);
        expect(bake.albedo.value).toBe(formedAlbedo);
        expect(bake.field.value).toBe(formedField);
      }
    );

    it('turns a few holdings to plough and fallow, off the foot', () => {
      const field = bytes(hillCountryBake().field.value);
      const n = HILL_COUNTRY.size;
      let turned = 0,
        farmed = 0,
        onFoot = 0;
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const x = -HILL_COUNTRY.extent + ((i + 0.5) * 2 * HILL_COUNTRY.extent) / n,
            z = -HILL_COUNTRY.extent + ((j + 0.5) * 2 * HILL_COUNTRY.extent) / n;
          const r = Math.hypot(x, z);
          const a = field[(j * n + i) * 4 + 3];
          if (r < 300) {
            if (a !== (r < 250 ? 255 : 0)) onFoot++;
          } else if (r < 470) {
            farmed++;
            if (a > 0) turned++;
          }
        }
      expect(onFoot).toBe(0);
      expect(turned / farmed).toBeGreaterThan(0.02);
      expect(turned / farmed).toBeLessThan(HILL_FIELD_CHARACTER.turned * 1.8);
    });
  });
});
