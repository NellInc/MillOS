import * as THREE from 'three';
import { expect, it } from 'vitest';
import { artTerm } from '../../runtime/artSwitches';
import { coachCabin, setStopLamp } from './CoachCabin';
import { lightInCoach } from './coachLighting';

function assemble(material: THREE.MeshStandardMaterial) {
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  };
  material.onBeforeCompile(shader as never, undefined as never);
  return shader;
}

/** The shader's emission: over-range red, and with A10 on also the lamp's own flag. */
const glow = (red: number, lamp: number, on: number) =>
  red >= 3.5 ? red * THREE.MathUtils.lerp(1, lamp, on) : 0;

it('lights the request lamp by its own flag, and nothing people wear', () => {
  const wearer = new THREE.MeshStandardMaterial();
  lightInCoach(wearer);
  const worn = assemble(wearer);
  const cabin = coachCabin();
  const lamp = assemble(cabin.material);
  expect(worn.uniforms.uRequestLamp.value).toBe(0);
  expect(lamp.uniforms.uRequestLamp.value).toBe(1);
  expect(worn.uniforms.uArtA10).toBe(artTerm('A10'));
  // One program for both: only the flag differs.
  expect(worn.fragmentShader).toContain(
    'vColor.rgb * step(3.5,vColor.r) * mix(1.,uRequestLamp,uArtA10)'
  );

  // A lace on a dark shoe, as workerFootwear.ts divides it.
  const lace = new THREE.Color('#b38e59').r / new THREE.Color('#2b2320').r;
  expect(lace).toBeGreaterThan(3.5);
  expect(glow(lace, worn.uniforms.uRequestLamp.value as number, 0)).toBeGreaterThan(3.5);
  expect(glow(lace, worn.uniforms.uRequestLamp.value as number, 1)).toBe(0);

  setStopLamp(cabin.mount, true);
  const colour = cabin.mount.getAttribute('color');
  let lit = 0;
  for (let i = 0; i < colour.count; i++)
    if (glow(colour.getX(i), lamp.uniforms.uRequestLamp.value as number, 1) > 0) lit++;
  setStopLamp(cabin.mount, false);
  expect(lit).toBe(4);
  wearer.dispose();
});
