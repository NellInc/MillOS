import { act } from 'react';
import { createRoot } from '@react-three/fiber';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { setVisualTerm } from '../../runtime/visualTerms';
import { createRecordingGl } from '../../test/recordingGl';
import {
  getStartupSnapshot,
  markStartupPrepared,
  markStartupReady,
  openPreparedStartup,
} from '../../utils/startupReadiness';
import { PunctualLightIsolation } from './PunctualLightIsolation';

vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);

async function mount() {
  const gl = createRecordingGl();
  const renderer = new THREE.WebGLRenderer({ canvas: gl.canvas, context: gl.context });
  const native = renderer.render;
  const root = createRoot(gl.canvas);
  await root.configure({
    gl: renderer,
    frameloop: 'never',
    size: { width: 64, height: 36, top: 0, left: 0 },
  });
  let store: ReturnType<typeof root.render> | undefined;
  await act(async () => void (store = root.render(<PunctualLightIsolation />)));
  let time = 0;
  return {
    renderer,
    native,
    /** Whether the pack has begun: the first thing it does to a context. */
    begun: () => gl.provoking() === 'first',
    frames(n: number) {
      for (let i = 0; i < n; i++) store?.getState().advance((time += 1 / 60));
    },
    empty: () => act(async () => void root.render(null)),
  };
}

afterEach(() => void setVisualTerm('drawPack', 0));

describe('the draw pack where it is mounted', () => {
  it('begins with the certificate, or without one that does not come', async () => {
    setVisualTerm('drawPack', 1);
    const slow = await mount();
    slow.frames(400);
    expect(slow.begun()).toBe(false);
    markStartupPrepared(true, () => true);
    expect(openPreparedStartup()).toBe(true);
    expect(getStartupSnapshot()).toMatchObject({ opened: true, ready: false });
    slow.frames(300);
    expect(slow.begun()).toBe(false);
    slow.frames(1);
    expect(slow.begun()).toBe(true);
    const smooth = await mount();
    smooth.frames(1);
    expect(smooth.begun()).toBe(false);
    markStartupReady();
    smooth.frames(1);
    expect(smooth.begun()).toBe(true);
    await slow.empty();
    await smooth.empty();
  });

  it.each([1, 0])('leaves the renderer as it found it (raised on mounting: %i)', async (value) => {
    setVisualTerm('drawPack', value);
    const { renderer, native, frames, empty } = await mount();
    setVisualTerm('drawPack', 1);
    frames(3);
    expect(renderer.render).not.toBe(native);
    await empty();
    expect(renderer.render).toBe(native);
  });
});
