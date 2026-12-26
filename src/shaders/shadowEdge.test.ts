import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { sunShadowRadius } from '../components/environment/OptimizedSkySystem';
import { edgeUnderCloud, snapShadowCentre } from '../components/environment/SunShadowRig';
import { artTerm } from '../runtime/artSwitches';
import { getOvercastWeight } from '../simulation/atmosphere';
import { TENT_MAX_RADIUS } from './sunShadowChunks';
import {
  shadowNearDepth,
  shadowNearShare,
  shadowNearShareText,
  shadowRowSlant,
  slantShadowRows,
} from './shadowEdge';

/** A shadow camera as `SunShadowRig` sets it up, and where a point lands on its map. */
function mapFor(sun: THREE.Vector3) {
  const camera = new THREE.OrthographicCamera(-40, 40, 30, -30, 1, 400);
  camera.position.copy(sun).multiplyScalar(200);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const e = camera.matrixWorld.elements;
  const slant = shadowRowSlant(e[0], e[2], e[4], e[6]);
  camera.updateProjectionMatrix();
  slantShadowRows(camera, slant);
  return {
    camera,
    slant,
    at: (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).project(camera),
  };
}
const NOON = new THREE.Vector3(0.268, 0.623, 0.735).normalize();
const MORNING = new THREE.Vector3(0.948, 0.311, 0.072).normalize();
const EVENING = new THREE.Vector3(-0.869, 0.121, 0.479).normalize();

describe('soft shadow edges under a closed sky (endShadow)', () => {
  const [clear, cloudy, rain, storm] = [0.1, 0.52, 0.74, 0.9];
  afterEach(() => {
    artTerm('endShadow').value = 0;
    artTerm('E14').value = 0;
  });

  it('changes nothing while the entry is off', () => {
    artTerm('endShadow').value = 0;
    expect(sunShadowRadius(rain, 0)).toBeGreaterThan(TENT_MAX_RADIUS);
    expect(edgeUnderCloud(getOvercastWeight(storm))).toBe(1);
  });

  it('keeps rain and storm on the smooth filter and leaves clear and cloudy skies alone', () => {
    artTerm('E14').value = 1;
    const before = [clear, cloudy].map((cover) => sunShadowRadius(cover, 0.09));
    artTerm('endShadow').value = 1;
    for (const cover of [rain, storm, 1])
      for (const low of [0, 0.78]) expect(sunShadowRadius(cover, low)).toBe(TENT_MAX_RADIUS);
    expect([clear, cloudy].map((cover) => sunShadowRadius(cover, 0.09))).toEqual(before);
    expect([clear, cloudy].map((cover) => edgeUnderCloud(getOvercastWeight(cover)))).toEqual([
      1, 1,
    ]);
  });

  it('lets the edge go soft as the deck closes, without a step', () => {
    artTerm('endShadow').value = 1;
    let last = 1;
    for (let cover = 0; cover <= 1; cover += 0.005) {
      const edge = edgeUnderCloud(getOvercastWeight(cover));
      expect(edge).toBeLessThanOrEqual(last);
      expect(last - edge).toBeLessThan(0.08);
      last = edge;
    }
    expect(edgeUnderCloud(getOvercastWeight(rain))).toBe(0);
    // Before the sky has written anything on the light.
    expect(edgeUnderCloud(undefined)).toBe(1);
  });
});

describe('straight shadow edges (E14)', () => {
  afterEach(() => {
    artTerm('E14').value = 0;
  });

  it('changes nothing while the entry is off', () => {
    artTerm('E14').value = 0;
    const { camera, slant } = mapFor(NOON);
    const square = camera.projectionMatrix.clone();
    camera.updateProjectionMatrix();
    expect(slant).toBe(0);
    expect(camera.projectionMatrix.equals(square)).toBe(true);
    expect([shadowNearShareText(), shadowNearShare(), shadowNearDepth('vertex', '0.35')]).toEqual([
      '',
      '',
      '',
    ]);
    expect(shadowNearDepth('fragment', '0.35')).toBe(' + shadowBias * 0.35');
  });

  it('runs the rows along the ledges of the wall that faces the sun', () => {
    artTerm('E14').value = 1;
    const noon = mapFor(NOON);
    expect(noon.at(-5, 3, 2).y).toBeCloseTo(noon.at(5, 3, 2).y, 10);
    const morning = mapFor(MORNING);
    expect(morning.at(1, 3, -5).y).toBeCloseTo(morning.at(1, 3, 5).y, 10);
  });

  it('keeps posts and corners upright on the map', () => {
    artTerm('E14').value = 1;
    for (const sun of [NOON, MORNING, EVENING]) {
      const map = mapFor(sun);
      expect(map.at(4, 0, 2).x).toBeCloseTo(map.at(4, 6, 2).x, 10);
    }
  });

  it('keeps the size of a texel, and dies away with the sun', () => {
    artTerm('E14').value = 1;
    const { camera } = mapFor(NOON);
    const p = camera.projectionMatrix.elements;
    expect(p[0] * p[5] - p[1] * p[4]).toBeCloseTo(1 / (40 * 30), 12);
    expect(Math.abs(mapFor(EVENING).slant)).toBeLessThan(0.1);
    // Never past what a sun diagonal to the walls asks for.
    for (let hour = 0; hour <= 180; hour += 5) {
      const a = (hour * Math.PI) / 180;
      const sun = new THREE.Vector3(Math.cos(a), 0.7, Math.sin(a)).normalize();
      expect(Math.abs(mapFor(sun).slant)).toBeLessThan(0.7);
    }
  });

  it('moves by whole texels when the viewer walks, so no edge swims', () => {
    artTerm('E14').value = 1;
    const texel = 80 / 1024;
    for (const sun of [NOON, MORNING, EVENING]) {
      const { camera, slant } = mapFor(sun);
      expect(slant).not.toBe(0);
      const place = (walked: number) => {
        // The rig's own steps: into the light's axes, along the slanted rows, snapped, back.
        const centre = new THREE.Vector3(walked, 0, walked * 0.37);
        centre.applyQuaternion(camera.quaternion.clone().invert());
        centre.y += slant * centre.x;
        snapShadowCentre(centre, slant, texel, texel);
        camera.position.copy(centre.applyQuaternion(camera.quaternion)).addScaledVector(sun, 200);
        camera.updateMatrixWorld();
        const p = new THREE.Vector3(3.1, 1.2, -2.3).project(camera);
        return [(p.x * 40) / texel, (p.y * 30) / texel];
      };
      const start = place(0);
      for (let step = 1; step <= 40; step++) {
        place(step * 0.031).forEach((at, k) => {
          expect(Math.abs(at - start[k] - Math.round(at - start[k]))).toBeLessThan(1e-6);
        });
      }
    }
  });

  it('keeps a low sun in a clear sky on the smooth filter, and leaves a closed sky as it was', () => {
    const [clear, closed, evening] = [0.1, 1, 0.78];
    const before = sunShadowRadius(clear, evening);
    const rain = sunShadowRadius(closed, 0);
    expect(before).toBeGreaterThan(TENT_MAX_RADIUS);
    artTerm('E14').value = 1;
    expect(sunShadowRadius(clear, evening)).toBe(TENT_MAX_RADIUS);
    expect(sunShadowRadius(clear, 0.09)).toBeCloseTo(1.09, 6);
    expect(sunShadowRadius(closed, 0)).toBe(rain);
  });

  it('takes the depth offset once, and spares no surface that is in the map itself', () => {
    artTerm('E14').value = 1;
    expect(shadowNearDepth('fragment', '0.35')).toBe('');
    expect(shadowNearDepth('vertex', '0.35')).toContain('shadowBias * shdShare * 0.35');
    expect(shadowNearShareText()).toMatch(/DOUBLE_SIDED[^\n]*\n\s*float shdShare = 1\.0;/);
  });
});
