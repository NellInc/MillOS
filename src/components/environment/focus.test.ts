import { readFileSync } from 'node:fs';
import { DepthOfFieldEffect } from 'postprocessing';
import { MathUtils, PerspectiveCamera, Vector3, WebGLRenderTarget } from 'three';
import { describe, expect, it } from 'vitest';
import { FOCUS, holdFocus } from './focus';

const HEIGHT = 1080;
const card = { setRenderTarget() {}, render() {} };

/** The blur's radius in pixels for something `metres` from the eye, once a frame has been drawn. */
const lens = (camera: PerspectiveCamera, controls: unknown, height = HEIGHT) => {
  const focus = new DepthOfFieldEffect(camera, { focusRange: FOCUS.range });
  focus.setSize((height * 16) / 9, height);
  holdFocus(focus, camera, controls);
  focus.update(card as never, new WebGLRenderTarget(1, 1));
  const { cocMaterial, bokehScale } = focus;
  // The sum below is the library's own. If it changes, so do our numbers' units.
  expect(cocMaterial.fragmentShader).toContain(
    'float signedDistance=distance-focusDistance;float magnitude=smoothstep(0.0,focusRange,abs(signedDistance));'
  );
  return (metres: number) =>
    MathUtils.smoothstep(Math.abs(metres - cocMaterial.focusDistance), 0, cocMaterial.focusRange) *
    bokehScale;
};

describe('what depth of field keeps sharp', () => {
  const camera = new PerspectiveCamera(65, 16 / 9, 0.2, 500);

  it('keeps the hall sharp for a walker as far as its other end, and lets the hills go soft', () => {
    const blur = lens(camera, null);
    for (const metres of [0.4, 2, 12, 25]) expect(blur(metres)).toBeLessThan(0.05);
    // From one pixel on, the library draws it from a picture 480 lines high.
    expect(blur(85)).toBeLessThan(1);
    expect(blur(220)).toBeCloseTo(FOCUS.softness);
  });

  it('is as soft on a sharper screen', () => {
    const [plain, sharp] = [1080, 2160].map((height) => lens(camera, null, height)(220) / height);
    expect(sharp).toBeCloseTo(plain);
  });

  it('holds what the view turns round from the air, and glides as the opening film flies past it', () => {
    const target = new Vector3(12, 6, 0);
    camera.position.set(-55, 23, 123);
    camera.lookAt(target);
    const off = camera.position.distanceTo(target);
    expect(lens(camera, { target })(off)).toBeCloseTo(0);
    // The mill's front with its name on it stands before that point, the silos behind.
    for (const metres of [-45, 50])
      expect(lens(camera, { target })(off + metres)).toBeLessThan(0.5);
    let last = lens(camera, { target })(100);
    for (let degree = 0; degree < 180; degree += 1) {
      camera.rotateY(MathUtils.DEG2RAD);
      const now = lens(camera, { target })(100);
      expect(Math.abs(now - last)).toBeLessThan(0.1);
      last = now;
    }
  });

  it('is what the game mounts', () => {
    const post = readFileSync('src/components/PostProcessing.tsx', 'utf8');
    expect(post).toContain('holdFocus(focusRef.current, camera, controls);');
    expect(post).toMatch(
      /<DepthOfField ref=\{focusRef\} focusRange=\{FOCUS\.range\} height=\{480\} \/>/
    );
  });
});
