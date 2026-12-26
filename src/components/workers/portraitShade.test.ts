import * as THREE from 'three';
import { expect, it } from 'vitest';
import { artTerm } from '../../runtime/artSwitches';
import { patchIndoorSkyEnd } from '../../shaders/interiorLighting';
import { portraitSkin } from './workerPortrait';
import { SKIN_TONES } from './workerTypes';

function face(saloon = false) {
  const material = portraitSkin(
    new THREE.MeshPhysicalMaterial(),
    new THREE.Matrix4(),
    'masculine',
    saloon
  );
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  };
  material.onBeforeCompile(shader as never, undefined as never);
  material.dispose();
  return shader;
}

/** What only the face receives in full shade, on a plane facing `up` (0 down, 1 up). */
const extra = (up: number, on: number) => {
  const back = [0, 1, 2].map((c) =>
    THREE.MathUtils.lerp([0.12, 0.36, 0.49][c], [0.79, 1.38, 1.75][c], up)
  );
  return back.map(
    (b, c) =>
      THREE.MathUtils.lerp(1, [0.95, 1.075, 1.13][c], 1 - on) *
      (1 + THREE.MathUtils.lerp(b, back[0], on))
  );
};

it('takes the blue-green light off every face, and leaves the hue its neck has', () => {
  // A cheek in the shade of a doorway: the sky's own light, already cool.
  const sky = [0.92, 0.97, 1.03];
  const cheek = (tone: string, on: number) => {
    const skin = new THREE.Color(tone).toArray();
    return extra(0.8, on).map((f, c) => f * skin[c] * sky[c]);
  };
  for (const tone of SKIN_TONES) {
    const [r, g, b] = cheek(tone, 1);
    expect(r, tone).toBeGreaterThan(g);
    expect(g, tone).toBeGreaterThan(b);
  }
  const [r, g] = cheek('#f5d0c5', 0);
  expect(g, 'the fault this repairs').toBeGreaterThan(r);
  for (const up of [0, 0.5, 1]) {
    const lift = extra(up, 1);
    expect(lift[1]).toBeCloseTo(lift[0], 6);
    expect(lift[2]).toBeCloseTo(lift[0], 6);
  }
});

it('ties each of those terms to the one switch, and off leaves them whole', () => {
  const { fragmentShader, uniforms } = face();
  expect(uniforms.uArtA3).toBe(artTerm('A3'));
  expect(fragmentShader).toContain('mix(vec3(1.),vec3(.95,1.075,1.13),maskP*(1.-uArtA3))');
  expect(fragmentShader).toContain('returnP=mix(returnP,vec3(returnP.r');
  // Passengers, driver and traveller go by the coach's rule, which has no such return.
  const rider = face(true).fragmentShader;
  expect(rider).not.toContain('returnP');
  expect(rider).not.toContain('1.075,1.13');
});

it('lights a face in the gallery as it lights the hands beside it', () => {
  const end = patchIndoorSkyEnd(THREE.ShaderChunk.lights_fragment_end);
  expect(end).toContain('coverGain = mix(coverGain,1.,uArtA3);');
  // The booth's own light stays on the face, without the green of its screens.
  expect(end).toContain(
    'irradiance += mix(field,vec3(dot(field,vec3(.2126,.7152,.0722))),uArtA3)*(.32*shield'
  );
  // The uniform exists only in a portrait, so nothing outside one may name it.
  let depth = 0,
    portrait = 0;
  for (const line of end.split('\n')) {
    if (/^\s*#if/.test(line)) {
      depth++;
      if (line.includes('#ifdef MILLOS_PORTRAIT')) portrait = depth;
    }
    if (/^\s*#(else|endif)/.test(line) && portrait === depth) portrait = 0;
    if (/^\s*#endif/.test(line)) depth--;
    if (/uArtA3/.test(line)) expect(portrait, line).toBeGreaterThan(0);
  }
});
