import { fireEvent, render, screen, act, cleanup } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import { PerspectiveCamera, Scene, WebGLRenderTarget } from 'three';
import { WatchCamera, WatchMonitor } from './WatchCamera';
const probe = vi.hoisted(() => ({ step: vi.fn() }));
vi.mock('@react-three/fiber', () => ({
  useFrame: (step: typeof probe.step) => {
    probe.step = step;
  },
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it('uses a separate lens, drops busy samples and retires an in-flight feed on camera change', async () => {
  const put = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: put,
  } as unknown as CanvasRenderingContext2D);
  let complete = () => {};
  const old = new WebGLRenderTarget(10, 10);
  const gl = {
    getRenderTarget: () => old,
    getActiveCubeFace: () => 1,
    getActiveMipmapLevel: () => 2,
    setRenderTarget: vi.fn(),
    clear: vi.fn(),
    render: vi.fn(),
    xr: { isPresenting: false },
    shadowMap: { autoUpdate: true, needsUpdate: true },
    readRenderTargetPixelsAsync: vi.fn(
      () =>
        new Promise<void>((resolve) => {
          complete = resolve;
        })
    ),
  };
  const state = { gl, scene: new Scene(), camera: new PerspectiveCamera() };
  render(
    <>
      <WatchCamera />
      <WatchMonitor />
    </>
  );
  probe.step(state, 1);
  expect(gl.render).not.toHaveBeenCalled();
  const details = screen.getByText('Mill CCTV · simulation').parentElement!;
  details.setAttribute('open', '');
  fireEvent(details, new Event('toggle'));
  probe.step(state, 1);
  probe.step(state, 1);
  expect(gl.render).toHaveBeenCalledTimes(1);
  expect(gl.render.mock.calls[0][1]).not.toBe(state.camera);
  expect(gl.setRenderTarget).toHaveBeenLastCalledWith(old, 1, 2);
  expect(gl.shadowMap).toEqual({ autoUpdate: true, needsUpdate: true });
  const dispose = vi.spyOn(gl.setRenderTarget.mock.calls[0][0], 'dispose');
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'packing' } });
  await act(async () => complete());
  expect(put).not.toHaveBeenCalled();
  expect(dispose).toHaveBeenCalledOnce();
  probe.step(state, 1);
  await act(async () => complete());
  expect(put).toHaveBeenCalledOnce();
  probe.step(state, 0.1);
  expect(gl.render).toHaveBeenCalledTimes(2);
  cleanup();
  probe.step(state, 1);
  expect(gl.render).toHaveBeenCalledTimes(2);
});
