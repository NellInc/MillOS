import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { artTerm } from '../../runtime/artSwitches';
import { setVisualTerm } from '../../runtime/visualTerms';
import { surfHashMirror } from '../surfaceAgeing';
import {
  CLOSE_SURFACE,
  latticeHash,
  PLUMB_RUN,
  plumbRunCoverage,
  plumbRunMean,
  TWILL,
  TWILL_FINE_ENOUGH,
} from '../surfaceClose';
import { applyWorldSurface, weaveOnlyBelow } from '../worldSurface';

const before = artTerm('A12').value;
afterEach(() => {
  setVisualTerm('artA12', before);
  setVisualTerm('artA12weave', 1);
  setVisualTerm('artA12runs', 1);
});

describe('the lattice', () => {
  it('gives a corner one value from every cell that shares it, and spreads evenly', () => {
    let sum = 0,
      squares = 0,
      pairs = 0,
      n = 0;
    const buckets = new Array(10).fill(0);
    for (let x = -12; x < 12; x++)
      for (let y = -12; y < 12; y++)
        for (let z = -12; z < 12; z++) {
          const h = latticeHash(x, y, z);
          expect(h).toBeGreaterThanOrEqual(0);
          expect(h).toBeLessThan(1);
          sum += h;
          squares += h * h;
          pairs += h * latticeHash(x + 1, y, z);
          buckets[Math.floor(h * 10)]++;
          n++;
        }
    const mean = sum / n;
    expect(mean).toBeCloseTo(0.5, 1);
    expect(squares / n - mean * mean).toBeGreaterThan(0.075);
    expect(squares / n - mean * mean).toBeLessThan(0.092);
    // Neighbours are strangers, so no direction shows in the field.
    expect(Math.abs(pairs / n - mean * mean)).toBeLessThan(0.006);
    for (const count of buckets) expect(count / n).toBeCloseTo(0.1, 1);
  });

  it('replaces a hash that one lost bit turned into another number', () => {
    let torn = 0;
    for (let i = 0; i < 200; i++) {
      const here = surfHashMirror(i, 5, 7);
      const fromNextCell = surfHashMirror(i + 3e-6, 5, 7);
      if (Math.abs(here - fromNextCell) > 0.02) torn++;
    }
    expect(torn).toBeGreaterThan(20);
  });
});

describe('cloth', () => {
  it('weaves under 2 mm a rib, or not at all', () => {
    const rate = Math.hypot(...TWILL);
    expect(1000 / rate).toBeLessThan(2);
    // Four to eight times finer than the 8.35 mm it was.
    const old = Math.hypot(64, 83, 58);
    expect(rate / old).toBeGreaterThan(4);
    expect(rate / old).toBeLessThan(8);
    // A rib stretched by the angle of the cloth is gone before it reaches 2 mm.
    expect(1000 / TWILL_FINE_ENOUGH[0]).toBeLessThanOrEqual(2);
    // The front of a chest and the side of a sleeve still have theirs.
    expect(Math.hypot(TWILL[0], TWILL[1])).toBeGreaterThan(TWILL_FINE_ENOUGH[1]);
    expect(Math.hypot(TWILL[1], TWILL[2])).toBeGreaterThan(TWILL_FINE_ENOUGH[1]);
  });

  it('can be kept off hair, tape and hats without another uniform', () => {
    const cloth = applyWorldSurface(new THREE.MeshStandardMaterial(), 'fabric');
    const fibre = (m: THREE.Material) =>
      (m.userData.millosWorldSurface as { uSurfFibre: { value: THREE.Vector3 } }).uSurfFibre.value;
    expect(fibre(cloth).toArray()).toEqual([1, 0, 0]);
    expect(weaveOnlyBelow(cloth, 1.62)).toBe(cloth);
    expect(fibre(cloth).x).toBeCloseTo(3.62);
    const paint = applyWorldSurface(new THREE.MeshStandardMaterial(), 'painted');
    weaveOnlyBelow(paint);
    expect(fibre(paint).x).toBe(0);
  });
});

describe('runs on a door', () => {
  const pitch = 0.9;
  const column = pitch * PLUMB_RUN.pitchShare;

  it('falls straight: a run never leaves its own line by more than a centimetre', () => {
    expect(2 * PLUMB_RUN.drift * column).toBeLessThan(0.011);
    // and is thin: under 3 cm across, where the old ones reached 25.
    const widest = 2 * (PLUMB_RUN.halfWidth[0] + PLUMB_RUN.halfWidth[1]) * column;
    expect(widest).toBeLessThan(0.03);
  });

  it('keeps the tone of the wall when it blurs into its mean', () => {
    const storey = column * PLUMB_RUN.storeyPitches;
    let sum = 0,
      n = 0;
    for (let lane = 0; lane < 4; lane++)
      for (let i = 0; i < 300 * 40; i++)
        for (let j = 0; j < 40; j++) {
          sum += plumbRunCoverage(
            ((i + 0.5) / 40) * column,
            ((j * 7 + 0.5) / 40) * storey,
            pitch,
            lane
          );
          n++;
        }
    expect(Math.abs(sum / n - plumbRunMean()) / plumbRunMean()).toBeLessThan(0.15);
  }, 60_000);
});

it('hangs a flat steel leaf at the dock, with thin runs under its joints', async () => {
  vi.resetModules();
  await import('../../runtime/artSwitches');
  const { setVisualTerm: set } = await import('../../runtime/visualTerms');
  set('artA12', 1);
  const door = await import('../../components/truckbay/sectionalDoor');
  const leaf = door.SECTIONAL_LEAF_MATERIAL;
  // Relief a wall may have bent the mirrored piers of the hall into dark loops.
  const detail = (leaf.userData.millosWorldSurface as { uSurfDetail: { value: THREE.Vector4 } })
    .uSurfDetail.value;
  expect(detail.z).toBeLessThan(0.002);
  const { data, width, height } = (leaf.map as THREE.DataTexture).image as {
    data: Uint8Array;
    width: number;
    height: number;
  };
  let marked = 0,
    widest = 0;
  for (let row = 0; row < height; row++) {
    const clean = Math.round(door.sectionalDoorTone((row + 0.5) / height) * 255);
    let run = 0;
    for (let column = 0; column < width; column++) {
      const red = data[(row * width + column) * 4];
      expect(red).toBeGreaterThan(clean * 0.65);
      run = red < clean * 0.93 ? run + 1 : 0;
      if (run) marked++;
      widest = Math.max(widest, run);
    }
  }
  expect(marked).toBeGreaterThan(300);
  expect(marked / (width * height)).toBeLessThan(0.03);
  // Two that share a start may touch: 7 cm at the most, where the old loops reached 25.
  expect((widest / width) * door.SECTIONAL_DOOR.width).toBeLessThan(0.08);
});

it('has three looks that can be judged apart, and one side of each in the program', () => {
  setVisualTerm('artA12', 0);
  expect(CLOSE_SURFACE.value.toArray()).toEqual([0, 0, 0]);
  setVisualTerm('artA12', 1);
  expect(CLOSE_SURFACE.value.toArray()).toEqual([1, 1, 1]);
  setVisualTerm('artA12runs', 0);
  expect(CLOSE_SURFACE.value.toArray()).toEqual([1, 1, 0]);
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  };
  applyWorldSurface(new THREE.MeshStandardMaterial(), 'painted').onBeforeCompile(
    shader as never,
    undefined as never
  );
  // A constant, so a card compiles only the side this page draws. Both are in the text.
  expect(shader.fragmentShader).toMatch(/const vec3 uArtA12 = vec3\( ([01]\.0, ){2}[01]\.0 \);/);
  for (const text of ['0.3183099', 'millosLatticeNoise( p )', 'uArtA12.y > 0.5', 'uArtA12.z > 0.5'])
    expect(shader.fragmentShader).toContain(text);
});
