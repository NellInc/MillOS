import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { rainReachesPoint } from '../../simulation/rainShelters';
import {
  AGEING_BODY_GLSL,
  AGEING_PARS_GLSL,
  AGEING_ROOF_ALLOWANCE,
  AGEING_STREAK,
  ageingFaceOpen,
  STREAK_FAR_FADE,
  STREAK_MEAN_COVERAGE,
  computeStreakMeanCoverage,
  streakCoverageMirror,
} from '../surfaceAgeing';
import {
  WORLD_SURFACE_AGEING_STRENGTH,
  WORLD_SURFACE_PROFILES,
  WORLD_SURFACE_STRENGTH,
  applyWorldSurface,
  type WorldSurfaceProfileName,
} from '../worldSurface';

function compileInjection(material: THREE.Material) {
  const lib = THREE.ShaderLib.physical;
  const shader = {
    uniforms: THREE.UniformsUtils.clone(lib.uniforms) as Record<string, THREE.IUniform>,
    vertexShader: lib.vertexShader,
    fragmentShader: lib.fragmentShader,
  };
  (material.onBeforeCompile as (s: typeof shader) => void)(shader);
  return shader;
}

const profileNames = Object.keys(WORLD_SURFACE_PROFILES) as WorldSurfaceProfileName[];
type AgeingProfile = {
  streak?: number;
  damp?: number;
  lichen?: number;
  corrosion?: number;
};

describe('run-off streak filter', () => {
  /**
   * The far field replaces the pattern with STREAK_MEAN_COVERAGE. If that number
   * were wrong, a wall would change tone as the camera backs away: the
   * distance-dependent shift the rib filter exists to prevent. It is computed
   * analytically, so check it against the sampled near-field mirror.
   */
  it('hands over to the exact mean of the near-field pattern', () => {
    const pitch = 0.9;
    const storey = pitch * AGEING_STREAK.storeyPitches;
    let sum = 0;
    let count = 0;
    // 3 lanes x 60 columns x 12 storeys, sampled finely across and down.
    for (let lane = 0; lane < 3; lane++) {
      for (let i = 0; i < 60 * 12; i++) {
        const u = (i + 0.5) * (pitch / 12);
        for (let j = 0; j < 12 * 24; j++) {
          const y = (j + 0.5) * (storey / 24);
          sum += streakCoverageMirror(u, y, pitch, lane * 4);
          count += 1;
        }
      }
    }
    const sampled = sum / count;
    expect(STREAK_MEAN_COVERAGE).toBeCloseTo(computeStreakMeanCoverage(pitch), 6);
    expect(Math.abs(sampled - STREAK_MEAN_COVERAGE) / STREAK_MEAN_COVERAGE).toBeLessThan(0.15);
  }, 60_000);

  it('is visible but sparse: a streak every few metres, not a striped wall', () => {
    expect(STREAK_MEAN_COVERAGE).toBeGreaterThan(0.01);
    expect(STREAK_MEAN_COVERAGE).toBeLessThan(0.06);
  });

  it('hands over before a column drops under 4 px (procedural rule 5)', () => {
    expect(1 / STREAK_FAR_FADE.to).toBeGreaterThanOrEqual(4);
    expect(1 / STREAK_FAR_FADE.from).toBeLessThanOrEqual(12);
  });

  it('bakes the computed mean and the fade into the GLSL', () => {
    expect(AGEING_PARS_GLSL).toContain(STREAK_MEAN_COVERAGE.toFixed(5));
    expect(AGEING_PARS_GLSL).toContain(
      `${STREAK_FAR_FADE.from.toFixed(2)}, ${STREAK_FAR_FADE.to.toFixed(2)}`
    );
  });
});

describe('ageing profiles', () => {
  /**
   * Signage must stay legible, the vessel shells carry their own maps, roads
   * and slabs are kept to a macro term, worn and carried things are object
   * space, and the trailers have `vehicleSurface`. Ageing on any of those has
   * been judged a defect before (the cotton tanks, the sand-beach apron).
   */
  it.each([
    'signage',
    'vessel',
    'paving',
    'slab',
    'exteriorSlab',
    'vegetation',
    'vehicle',
    'fabric',
    'skin',
  ] as const)('%s takes no ageing', (name) => {
    const profile = WORLD_SURFACE_PROFILES[name] as AgeingProfile;
    expect(profile.streak ?? 0).toBe(0);
    expect(profile.damp ?? 0).toBe(0);
    expect(profile.lichen ?? 0).toBe(0);
    expect(profile.corrosion ?? 0).toBe(0);
  });

  it('keeps lichen and damp to masonry, and rust to steel', () => {
    for (const name of profileNames) {
      const profile = WORLD_SURFACE_PROFILES[name] as AgeingProfile;
      if ((profile.lichen ?? 0) > 0 || (profile.damp ?? 0) > 0) expect(name).toBe('masonry');
      // Paint failure is opt-in per material: no profile carries it by default.
      expect(profile.corrosion ?? 0).toBe(0);
      for (const value of [profile.streak, profile.damp, profile.lichen, profile.corrosion]) {
        if (value !== undefined) {
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe('ageing injection', () => {
  it('shares its isolation switch by reference and carries the profile values', () => {
    const a = applyWorldSurface(new THREE.MeshStandardMaterial(), 'masonry');
    const b = applyWorldSurface(new THREE.MeshStandardMaterial(), 'painted');
    const ua = compileInjection(a).uniforms;
    const ub = compileInjection(b).uniforms;
    expect(ua.uSurfAgeing).toBe(WORLD_SURFACE_AGEING_STRENGTH);
    expect(ub.uSurfAgeing).toBe(WORLD_SURFACE_AGEING_STRENGTH);
    expect(ua.uSurfStrength).toBe(WORLD_SURFACE_STRENGTH);
    const masonry = WORLD_SURFACE_PROFILES.masonry as AgeingProfile;
    expect((ua.uSurfAge.value as THREE.Vector4).toArray()).toEqual([
      masonry.streak ?? 0,
      masonry.damp ?? 0,
      masonry.lichen ?? 0,
      masonry.corrosion ?? 0,
    ]);
  });

  it('is off, by uniform, on a profile that takes none', () => {
    const shader = compileInjection(applyWorldSurface(new THREE.MeshStandardMaterial(), 'signage'));
    expect((shader.uniforms.uSurfAge.value as THREE.Vector4).toArray()).toEqual([0, 0, 0, 0]);
    // A uniform branch around the whole stage, so derivatives inside are defined
    // and a profile without ageing pays one comparison.
    expect(shader.fragmentShader).toContain('if ( dot( uSurfAge, vec4( 1.0 ) ) > 0.0 )');
  });

  it('lands inside the program after the finish and before the relief', () => {
    const shader = compileInjection(applyWorldSurface(new THREE.MeshStandardMaterial(), 'painted'));
    const fs = shader.fragmentShader;
    const age = fs.indexOf(AGEING_BODY_GLSL.trim().slice(0, 60));
    expect(age).toBeGreaterThan(
      fs.indexOf('metalnessFactor = clamp( mix( metalnessFactor, 1.0, surfEdge * 0.5 )')
    );
    expect(age).toBeLessThan(fs.indexOf('vec2 surfDh'));
    expect(fs.indexOf('vec2 surfStreak(')).toBeGreaterThan(fs.indexOf('float surfFbm('));
    // `worldPosition` does not exist on the low tier (no shadow maps): never read it.
    expect(AGEING_BODY_GLSL + AGEING_PARS_GLSL).not.toMatch(/\bworldPosition\b/);
  });

  it('is killed by both the treatment switch and its own', () => {
    expect(AGEING_BODY_GLSL).toContain('clamp( uSurfAgeing, 0.0, 1.0 ) * surfKill');
  });
});

describe('ageing exposure', () => {
  /**
   * The rain-driven terms sample the shelters 0.35 m out along the face normal.
   * The hall's cladding is one material on both faces: the outer face must read
   * open and the inner face sheltered, or the rust and run-off land indoors.
   */
  const hall = SITE_LAYOUT.factory.bounds;
  const probe = (p: THREE.Vector3, n: THREE.Vector3) =>
    ageingFaceOpen([p.x, p.y, p.z], [n.x, n.y, n.z], rainReachesPoint);

  it('reads the hall wall outer face as open and its inner face as sheltered', () => {
    const y = 4;
    expect(probe(new THREE.Vector3(hall.maxX, y, 0), new THREE.Vector3(1, 0, 0))).toBe(true);
    expect(probe(new THREE.Vector3(hall.maxX - 0.2, y, 0), new THREE.Vector3(-1, 0, 0))).toBe(
      false
    );
    // x = 20: clear of the dock-face canopy, which shelters the end wall at x = 0.
    expect(probe(new THREE.Vector3(20, y, hall.minZ), new THREE.Vector3(0, 0, -1))).toBe(true);
    expect(probe(new THREE.Vector3(20, y, hall.minZ + 0.2), new THREE.Vector3(0, 0, 1))).toBe(
      false
    );
    // Under the canopy the end wall is dry, as the rain particles say.
    expect(probe(new THREE.Vector3(0, y, hall.minZ), new THREE.Vector3(0, 0, -1))).toBe(false);
  });

  it('reads the roof top as open and its liner as sheltered', () => {
    expect(probe(new THREE.Vector3(0, hall.maxY, 0), new THREE.Vector3(0, 1, 0))).toBe(true);
    expect(probe(new THREE.Vector3(0, hall.maxY - 0.3, 0), new THREE.Vector3(0, -1, 0))).toBe(
      false
    );
  });

  it('reads the roof liner and trusses above the eave as sheltered', () => {
    // The liner sits about 0.5 m above bounds.maxY and faces down; the first
    // capture rusted it because its probe landed above the shelter box.
    expect(probe(new THREE.Vector3(0, hall.maxY + 0.5, 0), new THREE.Vector3(0, -1, 0))).toBe(
      false
    );
    expect(probe(new THREE.Vector3(10, hall.maxY + 1.2, 5), new THREE.Vector3(1, 0, 0))).toBe(
      false
    );
    // An outward wall face above the eave (a parapet) is still open.
    expect(probe(new THREE.Vector3(hall.maxX, hall.maxY + 1, 0), new THREE.Vector3(1, 0, 0))).toBe(
      true
    );
  });

  it('samples exactly the points the TS rule does', () => {
    expect(AGEING_BODY_GLSL).toContain('vec3 surfProbe = vSurfWorld + vSurfNormalW * 0.35;');
    expect(AGEING_BODY_GLSL).toContain(
      `surfRainSheltered( surfProbe - vec3( 0.0, ${AGEING_ROOF_ALLOWANCE.toFixed(2)}, 0.0 ) )`
    );
    expect(AGEING_BODY_GLSL).toContain('vSurfNormalW.y < 0.3');
  });
});
