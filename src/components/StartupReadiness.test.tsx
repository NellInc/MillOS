import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

const probe = vi.hoisted(() => ({
  callback: null as null | ((state: unknown) => void),
  startup: { pendingAssets: 0, pendingTasks: 0, revision: 0, ready: false, errors: 0 },
  beginTask: vi.fn(),
  markReady: vi.fn(),
  markPrepared: vi.fn(),
  setDeferred: vi.fn(),
  setShaders: vi.fn(),
  contextLost: false,
  benchmark: false,
}));
vi.mock('@react-three/fiber', () => ({
  useThree: () => ({ gl, scene, camera }),
  useFrame: (callback: (state: unknown) => void) => {
    probe.callback = callback;
  },
}));
vi.mock('../utils/startupReadiness', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/startupReadiness')>()),
  getStartupSnapshot: () => probe.startup,
  beginStartupTask: probe.beginTask,
  markStartupReady: probe.markReady,
  markStartupPrepared: probe.markPrepared,
  setStartupDeferredShaders: probe.setDeferred,
  setStartupShaderProgress: probe.setShaders,
}));
vi.mock('../runtime/runtimeMode', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../runtime/runtimeMode')>();
  return {
    ...actual,
    getRuntimeMode: () => ({ ...actual.getRuntimeMode(), benchmark: probe.benchmark }),
  };
});
import { leftOutIsComing } from './startupHidden';
import { StartupReadiness } from './StartupReadiness';
import { drawStartupFrame, registerStartupDrawOwner } from '../utils/startupReadiness';

let now = 0;
let renderTarget: THREE.WebGLRenderTarget | null = null;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera();
const gl = {
  info: { programs: [], memory: { geometries: 50, textures: 10 } },
  getContext: () => ({ isContextLost: () => probe.contextLost }),
  outputColorSpace: THREE.SRGBColorSpace,
  toneMapping: THREE.NeutralToneMapping,
  getRenderTarget: vi.fn(() => renderTarget),
  getActiveCubeFace: vi.fn(() => 2),
  getActiveMipmapLevel: vi.fn(() => 3),
  setRenderTarget: vi.fn(
    (target: THREE.WebGLRenderTarget | null, _face?: number, _mip?: number) => {
      renderTarget = target;
    }
  ),
  render: vi.fn((_scene: THREE.Scene, _camera: THREE.Camera) => {}),
  compile: vi.fn(
    (_object: THREE.Object3D, _camera: THREE.Camera, _scene?: THREE.Scene) =>
      new Set<THREE.Material>()
  ),
  properties: { get: vi.fn((_material: THREE.Material) => ({ programs: new Map() })) },
};
/** The world is compiled as what is shown of it; the two lorries by themselves. */
const isLorry = (object: THREE.Object3D): boolean => object.name === 'truck-full-detail';
function frames(count = 60): void {
  for (let i = 0; i < count; i++) {
    now += 16;
    drawStartupFrame(null, () => gl.render(scene, camera));
    probe.callback?.({ gl });
  }
}
beforeEach(() => {
  now = 0;
  probe.beginTask.mockClear();
  probe.markReady.mockClear();
  probe.markReady.mockImplementation(() => {
    probe.startup.ready = true;
  });
  probe.markPrepared.mockClear();
  probe.setDeferred.mockClear();
  probe.setShaders.mockClear();
  probe.contextLost = false;
  probe.benchmark = false;
  probe.startup = { pendingAssets: 0, pendingTasks: 0, revision: 0, ready: false, errors: 0 };
  renderTarget = null;
  gl.setRenderTarget.mockClear();
  gl.render.mockReset();
  // three calls a scene's hook with four arguments, the fourth its render target.
  gl.render.mockImplementation(() =>
    scene.onBeforeRender(
      ...([gl, scene, camera, renderTarget] as unknown as Parameters<
        THREE.Object3D['onBeforeRender']
      >)
    )
  );
  scene.clear();
  scene.environment = null;
  scene.onBeforeRender = vi.fn();
  gl.compile.mockReset();
  gl.compile.mockReturnValue(new Set());
  gl.properties.get.mockReset();
  gl.properties.get.mockReturnValue({ programs: new Map() });
  probe.beginTask.mockImplementation(() => {
    probe.startup.pendingTasks++;
    probe.startup.revision++;
    let released = false;
    return (failed = false) => {
      if (released) return;
      released = true;
      probe.startup.pendingTasks--;
      probe.startup.revision++;
      probe.startup.errors += Number(failed);
    };
  });
  document.documentElement.dataset.millosWorldReady = 'true';
  document.documentElement.dataset.millosStaticBatchesPending = '0';
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete document.documentElement.dataset.millosWorldReady;
  delete document.documentElement.dataset.millosStaticBatchesPending;
});

describe('retained truck first-use preparation', () => {
  function truckPrograms() {
    vi.useFakeTimers();
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    for (const name of ['shipping-truck', 'receiving-truck']) {
      const truck = new THREE.Group();
      truck.name = name;
      const full = new THREE.Group();
      full.name = 'truck-full-detail';
      full.visible = false;
      truck.add(full);
      scene.add(truck);
    }
    const material = new THREE.MeshStandardMaterial();
    const programs = [true, false].map((ready) => ({
      program: {} as WebGLProgram,
      isReady: vi.fn(() => ready),
      getUniforms: vi.fn(),
      getAttributes: vi.fn(),
    }));
    const worldMaterial = new THREE.MeshStandardMaterial();
    const worldProgram = {
      program: {} as WebGLProgram,
      isReady: vi.fn(() => true),
      getUniforms: vi.fn(),
      getAttributes: vi.fn(),
    };
    gl.compile.mockImplementation(
      (object: THREE.Object3D) => new Set([isLorry(object) ? material : worldMaterial])
    );
    gl.properties.get.mockImplementation((candidate: THREE.Material) => ({
      programs: new Map(
        candidate === worldMaterial
          ? [['world', worldProgram]]
          : programs.map((p, i) => [String(i), p])
      ),
    }));
    return { programs, material };
  }
  const draw = () => drawStartupFrame(null, () => gl.render(scene, camera));

  it('submits a busy world before polling and defers metadata until the last link', () => {
    vi.useFakeTimers();
    const flush = vi.fn();
    vi.spyOn(gl, 'getContext').mockReturnValue({ isContextLost: () => false, flush });
    const material = new THREE.MeshStandardMaterial();
    const variants = Array.from({ length: 32 }, (_, i) => ({
      program: {},
      isReady: vi.fn(() => i !== 0),
      getUniforms: vi.fn(),
      getAttributes: vi.fn(),
    }));
    gl.compile.mockReturnValue(new Set([material]));
    gl.properties.get.mockReturnValue({ programs: new Map(variants.entries()) });
    render(<StartupReadiness />);
    expect(draw()).toBe(false);
    expect(flush).toHaveBeenCalledOnce();
    expect(variants[0].isReady).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10);
    expect(variants[31].isReady).toHaveBeenCalledOnce();
    expect(variants[31].getUniforms).not.toHaveBeenCalled();
    expect(probe.startup.pendingTasks).toBe(1);
    // The cover counts links as they finish (D-029), before any metadata is read.
    expect(probe.setShaders).toHaveBeenLastCalledWith(31, 32);
    variants[0].isReady.mockReturnValue(true);
    vi.advanceTimersByTime(20);
    for (const program of variants) {
      expect(program.getUniforms).toHaveBeenCalledOnce();
      expect(program.getAttributes).toHaveBeenCalledOnce();
    }
    expect(draw()).toBe(true);
  });

  it('yields on expensive pending link queries without starving later ready programs', () => {
    const { programs } = truckPrograms();
    programs[0].isReady.mockImplementation(() => {
      now += 16;
      return false;
    });
    programs[1].isReady.mockReturnValue(true);
    render(<StartupReadiness />);
    draw();
    vi.advanceTimersByTime(10);
    expect(programs[1].isReady).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2);
    expect(programs[1].getAttributes).toHaveBeenCalledTimes(1);
    expect(probe.startup.pendingTasks).toBe(1);
    programs[0].isReady.mockReturnValue(true);
    vi.advanceTimersByTime(20);
    expect(probe.startup.pendingTasks).toBe(0);
    expect(programs[1].getAttributes).toHaveBeenCalledTimes(1);
  });

  it('withholds world draws and compilation until assets and batching finish', () => {
    const { programs } = truckPrograms();
    probe.startup.pendingAssets = 1;
    document.documentElement.dataset.millosStaticBatchesPending = '7';
    render(<StartupReadiness />);
    draw();
    draw();
    expect(gl.compile).not.toHaveBeenCalled();
    expect(gl.render).not.toHaveBeenCalled();
    expect(probe.beginTask).not.toHaveBeenCalled();
    for (const program of programs) {
      expect(program.getUniforms).not.toHaveBeenCalled();
      expect(program.getAttributes).not.toHaveBeenCalled();
    }
    frames();
    expect(probe.markReady).not.toHaveBeenCalled();
    expect(probe.markPrepared.mock.lastCall?.[0]).toBe(false);
  });

  it('never replaces either scene render hook or changes scene visibility', () => {
    truckPrograms();
    const before = scene.onBeforeRender;
    const after = scene.onAfterRender;
    render(<StartupReadiness />);
    draw();
    expect(scene.onBeforeRender).toBe(before);
    expect(scene.onAfterRender).toBe(after);
    expect(scene.visible).toBe(true);
  });

  it('surfaces a prewarm submission failure without retry or readiness certification', () => {
    truckPrograms();
    gl.compile.mockImplementation(() => {
      throw new Error('submission failed');
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<StartupReadiness />);
    draw();
    draw();
    frames();
    expect(gl.compile).toHaveBeenCalledTimes(1);
    expect(probe.startup.errors).toBe(1);
    expect(probe.startup.pendingTasks).toBe(0);
    expect(error).toHaveBeenCalledTimes(1);
    expect(probe.markReady).not.toHaveBeenCalled();
  });

  it('waits for every exact variant under the real scene callback before stable frames', async () => {
    const { programs } = truckPrograms();
    const previous = scene.onBeforeRender;
    render(<StartupReadiness />);
    frames();
    expect(probe.markReady).not.toHaveBeenCalled();
    draw();
    expect(previous).not.toHaveBeenCalled();
    expect(gl.compile.mock.calls).toHaveLength(3);
    // The world, as what is shown of it, then each lorry: all for the drawn scene's lights.
    expect(gl.compile.mock.calls[0]).toEqual([expect.any(THREE.Object3D), camera, scene]);
    for (const args of gl.compile.mock.calls.slice(1))
      expect(args).toEqual([expect.any(THREE.Group), camera, scene]);
    expect(probe.startup.pendingTasks).toBe(1);
    vi.advanceTimersByTime(10);
    expect(programs[0].getUniforms).toHaveBeenCalledTimes(1);
    expect(programs[1].getUniforms).not.toHaveBeenCalled();
    frames();
    expect(probe.markReady).not.toHaveBeenCalled();
    programs[1].isReady.mockReturnValue(true);
    vi.advanceTimersByTime(10);
    expect(programs[1].getUniforms).toHaveBeenCalledTimes(1);
    expect(probe.startup.pendingTasks).toBe(0);
    frames(44);
    expect(probe.markReady).not.toHaveBeenCalled();
    await act(async () => frames());
    expect(probe.markReady).toHaveBeenCalled();
    draw();
    expect(gl.compile).toHaveBeenCalledTimes(3);
  });

  it.each(['missing', 'empty'])('rejects a %s compiled-program map', (shape) => {
    truckPrograms();
    gl.properties.get.mockReturnValue(
      (shape === 'missing' ? {} : { programs: new Map() }) as ReturnType<typeof gl.properties.get>
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<StartupReadiness />);
    draw();
    vi.advanceTimersByTime(10);
    expect(probe.startup.errors).toBe(1);
    frames();
    expect(probe.markReady).not.toHaveBeenCalled();
  });

  it.each(['version', 'key', 'environment'])(
    're-prepares %s drift under the real callback with one continuous work barrier',
    async (change) => {
      const { material, programs } = truckPrograms();
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      render(<StartupReadiness />);
      draw();
      if (change === 'version') material.needsUpdate = true;
      else if (change === 'key') material.customProgramCacheKey = () => 'late-finish';
      else scene.environment = new THREE.Texture();
      vi.advanceTimersByTime(10);
      expect(probe.startup.pendingTasks).toBe(1);
      expect(probe.beginTask).toHaveBeenCalledTimes(1);
      expect(probe.startup.errors).toBe(0);
      frames();
      vi.advanceTimersByTime(100);
      expect(gl.compile).toHaveBeenCalledTimes(6);
      expect(probe.markReady).not.toHaveBeenCalled();
      draw();
      expect(gl.compile).toHaveBeenCalledTimes(6);
      programs[1].isReady.mockReturnValue(true);
      vi.advanceTimersByTime(10);
      expect(probe.startup.pendingTasks).toBe(0);
      frames(44);
      expect(probe.markReady).not.toHaveBeenCalled();
      await act(async () => frames());
      expect(probe.markReady).toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    }
  );

  it('invalidates a ready preparation when its finish changes during the stable-frame window', async () => {
    const { material, programs } = truckPrograms();
    programs[1].isReady.mockReturnValue(true);
    render(<StartupReadiness />);
    draw();
    vi.advanceTimersByTime(10);
    frames(30);
    expect(probe.startup.pendingTasks).toBe(0);
    material.needsUpdate = true;
    frames(20);
    expect(probe.startup.pendingTasks).toBe(1);
    expect(probe.markReady).not.toHaveBeenCalled();
    draw();
    vi.advanceTimersByTime(10);
    frames(44);
    expect(probe.markReady).not.toHaveBeenCalled();
    await act(async () => frames());
    expect(probe.markReady).toHaveBeenCalled();
  });

  // 3,600 materials twice a frame were 5 ms of the 33 a slow Mac has while its frames are timed.
  it.each(['unchanged', 'changed', 'changed-and-opened'])(
    'asks a large world by shares and all of it before it is let through (%s)',
    (route) => {
      const { material, programs } = truckPrograms();
      programs[1].isReady.mockReturnValue(true);
      let asked = 0;
      let last = 0;
      const large = Array.from({ length: 3000 }, (_, i) => {
        const each = new THREE.MeshStandardMaterial();
        each.customProgramCacheKey = () => {
          asked++;
          last = i;
          return 'its own';
        };
        return each;
      });
      gl.compile.mockImplementation(
        (object: THREE.Object3D) => new Set(isLorry(object) ? [material] : large)
      );
      render(<StartupReadiness />);
      draw();
      vi.advanceTimersByTime(10);
      expect(probe.startup.pendingTasks).toBe(0);
      if (route === 'changed-and-opened') {
        for (let i = 0; i < 60; i++) {
          now += 60;
          draw();
          probe.callback?.({ gl });
        }
        const [prepared, guard] = probe.markPrepared.mock.lastCall!;
        expect(prepared).toBe(true);
        expect(guard()).toBe(true);
        large[last].needsUpdate = true;
        expect(guard()).toBe(false);
        return;
      }
      frames(20);
      asked = 0;
      frames(10);
      expect(asked).toBeLessThanOrEqual(10 * 2 * 512);
      frames(15);
      expect(probe.markReady).not.toHaveBeenCalled();
      // The one the next two looks don't come to: they go on from here.
      if (route === 'changed') large[last].needsUpdate = true;
      frames(1);
      if (route === 'unchanged') {
        expect(probe.markReady).toHaveBeenCalledOnce();
        return;
      }
      expect(probe.markReady).not.toHaveBeenCalled();
      expect(probe.markPrepared.mock.lastCall?.[0]).toBe(false);
      expect(probe.startup.pendingTasks).toBe(1);
      draw();
      vi.advanceTimersByTime(10);
      frames(45);
      expect(probe.markReady).not.toHaveBeenCalled();
      frames(1);
      expect(probe.markReady).toHaveBeenCalledOnce();
    }
  );

  it.each(['context-loss', 'disposed', 'metadata'])(
    'surfaces %s and never certifies a failed preparation',
    (failure) => {
      const { material, programs } = truckPrograms();
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      render(<StartupReadiness />);
      draw();
      if (failure === 'context-loss') {
        probe.contextLost = true;
        material.needsUpdate = true;
      } else if (failure === 'disposed') {
        Reflect.deleteProperty(programs[0], 'program');
        material.needsUpdate = true;
      } else
        programs[0].getUniforms.mockImplementation(() => {
          throw new Error('shader metadata');
        });
      vi.advanceTimersByTime(10);
      expect(probe.startup.pendingTasks).toBe(0);
      expect(probe.startup.errors).toBe(1);
      expect(error).toHaveBeenCalledTimes(1);
      frames();
      draw();
      expect(gl.compile).toHaveBeenCalledTimes(3);
      expect(probe.markReady).not.toHaveBeenCalled();
      expect(probe.markPrepared.mock.lastCall?.[0]).not.toBe(true);
    }
  );

  it('reprepares a retired variant after replacement without certifying its stale frames', async () => {
    const { programs } = truckPrograms();
    programs[1].isReady.mockReturnValue(true);
    render(<StartupReadiness />);
    draw();
    vi.advanceTimersByTime(10);
    frames(20);
    const retired = programs[0];
    programs[0] = { ...retired, program: {} as WebGLProgram, getUniforms: vi.fn() };
    Reflect.deleteProperty(retired, 'program');
    frames(1);
    expect(probe.startup.errors).toBe(0);
    expect(probe.markReady).not.toHaveBeenCalled();
    draw();
    vi.advanceTimersByTime(10);
    expect(programs[0].getUniforms).toHaveBeenCalled();
    frames(44);
    expect(probe.markReady).not.toHaveBeenCalled();
    await act(async () => frames());
    expect(probe.markReady).toHaveBeenCalledOnce();
  });

  it('counts a terminal disposal once during the final stable-frame window', () => {
    const { programs } = truckPrograms();
    programs[1].isReady.mockReturnValue(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<StartupReadiness />);
    draw();
    vi.advanceTimersByTime(10);
    frames(20);
    Reflect.deleteProperty(programs[0], 'program');
    frames();
    draw();
    expect(probe.startup.errors).toBe(1);
    expect(probe.startup.pendingTasks).toBe(0);
    expect(probe.markReady).not.toHaveBeenCalled();
  });

  // A slow but healthy compile on a loaded GPU is not a broken page: when the
  // truck prewarm outlives its window the player is offered the loaded scene,
  // never Reload. Strict readiness still waits for the trucks.
  it.each(['pending', 'late-ready', 'late-metadata'])(
    'offers the loaded scene, not a startup error, when the truck prewarm outlives its window (%s)',
    async (route) => {
      const { programs } = truckPrograms();
      if (route === 'late-metadata') {
        programs[1].isReady.mockReturnValue(true);
        programs[1].getAttributes.mockImplementation(() => {
          now += 15001;
        });
      }
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      render(<StartupReadiness />);
      draw();
      if (route !== 'late-metadata') {
        now += 15000;
        if (route === 'late-ready') programs[1].isReady.mockReturnValue(true);
        vi.advanceTimersByTime(15000);
      } else vi.advanceTimersByTime(10);
      expect(probe.startup.errors).toBe(0);
      expect(probe.startup.pendingTasks).toBe(0);
      expect(error).not.toHaveBeenCalled();
      if (route === 'pending') {
        expect(probe.setDeferred).toHaveBeenLastCalledWith(true);
        frames();
        expect(probe.markReady).not.toHaveBeenCalled();
        const [prepared, guard] = probe.markPrepared.mock.lastCall!;
        expect(prepared).toBe(true);
        expect(guard()).toBe(true);
        // The compile was slow, not hung: finishing later still certifies.
        programs[1].isReady.mockReturnValue(true);
        vi.advanceTimersByTime(250);
        expect(probe.setDeferred).toHaveBeenLastCalledWith(false);
      }
      frames(44);
      await act(async () => frames());
      expect(probe.markReady).toHaveBeenCalled();
      expect(probe.startup.errors).toBe(0);
      draw();
      expect(gl.compile).toHaveBeenCalledTimes(3);
    }
  );

  it('restarts the truck window when a changed finish re-prepares, and stays bounded', async () => {
    const { material, programs } = truckPrograms();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(<StartupReadiness />);
    draw();
    now += 14900;
    vi.advanceTimersByTime(14900);
    material.needsUpdate = true;
    now += 10;
    vi.advanceTimersByTime(10);
    // Invalidated: the barrier is held for the re-preparation, no error.
    expect(probe.startup.pendingTasks).toBe(1);
    draw();
    expect(gl.compile).toHaveBeenCalledTimes(6);
    now += 14000;
    vi.advanceTimersByTime(14000);
    expect(probe.startup.errors).toBe(0);
    expect(probe.startup.pendingTasks).toBe(1);
    expect(probe.setDeferred).not.toHaveBeenCalledWith(true);
    // The new attempt has its own bound.
    now += 1000;
    vi.advanceTimersByTime(1000);
    expect(probe.startup.pendingTasks).toBe(0);
    expect(probe.startup.errors).toBe(0);
    expect(probe.setDeferred).toHaveBeenLastCalledWith(true);
    programs[1].isReady.mockReturnValue(true);
    vi.advanceTimersByTime(250);
    frames(44);
    await act(async () => frames());
    expect(probe.markReady).toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it('does not spend the truck window while the tab is hidden', async () => {
    const { programs } = truckPrograms();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let visibility: DocumentVisibilityState = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    const view = render(<StartupReadiness />);
    draw();
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    now += 60000;
    vi.advanceTimersByTime(60000);
    expect(probe.startup.errors).toBe(0);
    expect(probe.startup.pendingTasks).toBe(1);
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    now += 14000;
    vi.advanceTimersByTime(14000);
    expect(probe.startup.pendingTasks).toBe(1);
    expect(probe.setDeferred).not.toHaveBeenCalledWith(true);
    programs[1].isReady.mockReturnValue(true);
    vi.advanceTimersByTime(10);
    expect(probe.startup.pendingTasks).toBe(0);
    frames(44);
    await act(async () => frames());
    expect(probe.markReady).toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    const removed = vi.spyOn(document, 'removeEventListener');
    view.unmount();
    expect(removed).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
  });

  it.each(['deadline-passed', 'stale-timer'])(
    'retires a succeeded truck deadline before later re-preparation (%s)',
    async (route) => {
      const { material, programs } = truckPrograms();
      programs[1].isReady.mockReturnValue(true);
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      render(<StartupReadiness />);
      draw();
      vi.advanceTimersByTime(10);
      expect(probe.startup.pendingTasks).toBe(0);
      if (route === 'deadline-passed') {
        // 'Use low graphics' after the recovery delay: resetStartupPreparation bumps the revision.
        now = 20000;
        probe.startup.revision++;
        frames(1);
      } else {
        // A re-preparation still compiling when the first attempt's 15 s timer fires.
        vi.advanceTimersByTime(14970);
        programs[1].isReady.mockReturnValue(false);
        material.needsUpdate = true;
        frames(1);
        vi.advanceTimersByTime(30);
        programs[1].isReady.mockReturnValue(true);
      }
      expect(probe.startup.errors).toBe(0);
      expect(probe.startup.pendingTasks).toBe(1);
      draw();
      vi.advanceTimersByTime(10);
      expect(probe.startup.pendingTasks).toBe(0);
      frames(44);
      await act(async () => frames());
      expect(probe.markReady).toHaveBeenCalled();
      expect(probe.startup.errors).toBe(0);
      expect(error).not.toHaveBeenCalled();
    }
  );

  it('accepts only the actual two DoubleSide renderer increments and retires its object hooks', async () => {
    const { material, programs } = truckPrograms();
    material.transparent = true;
    material.side = THREE.DoubleSide;
    programs[1].isReady.mockReturnValue(true);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
    const before = mesh.onBeforeRender,
      after = mesh.onAfterRender;
    scene.add(mesh);
    gl.compile.mockImplementation(() => {
      material.needsUpdate = true;
      material.needsUpdate = true;
      return new Set([material]);
    });
    gl.render.mockImplementation(() => {
      mesh.onBeforeRender(
        gl as unknown as THREE.WebGLRenderer,
        scene,
        camera,
        mesh.geometry,
        material,
        null as unknown as THREE.Group
      );
      material.side = THREE.BackSide;
      material.needsUpdate = true;
      material.side = THREE.FrontSide;
      material.needsUpdate = true;
      material.side = THREE.DoubleSide;
      mesh.onAfterRender(
        gl as unknown as THREE.WebGLRenderer,
        scene,
        camera,
        mesh.geometry,
        material,
        null as unknown as THREE.Group
      );
    });
    render(<StartupReadiness />);
    draw();
    vi.advanceTimersByTime(10);
    frames(35);
    expect(gl.compile).toHaveBeenCalledTimes(3);
    expect(probe.markReady).not.toHaveBeenCalled();
    material.needsUpdate = true;
    frames(20);
    vi.advanceTimersByTime(10);
    expect(gl.compile).toHaveBeenCalledTimes(6);
    expect(probe.markReady).not.toHaveBeenCalled();
    await act(async () => frames());
    expect(probe.markReady).toHaveBeenCalled();
    expect(mesh.onBeforeRender).toBe(before);
    expect(mesh.onAfterRender).toBe(after);
  });

  it('revokes completed preparation when new work starts and recompiles after it finishes', async () => {
    const { programs } = truckPrograms();
    programs[1].isReady.mockReturnValue(true);
    render(<StartupReadiness />);
    draw();
    vi.advanceTimersByTime(10);
    frames(20);
    probe.startup.pendingAssets++;
    probe.startup.revision++;
    expect(drawStartupFrame(null, vi.fn())).toBe(false);
    expect(probe.startup.pendingTasks).toBe(1);
    probe.startup.pendingAssets--;
    probe.startup.revision++;
    draw();
    vi.advanceTimersByTime(10);
    expect(gl.compile).toHaveBeenCalledTimes(6);
    frames(44);
    expect(probe.markReady).not.toHaveBeenCalled();
    await act(async () => frames());
    expect(probe.markReady).toHaveBeenCalled();
  });

  it('restores the real beauty target, cube face and mip even when compilation throws', () => {
    truckPrograms();
    const original = new THREE.WebGLRenderTarget(8, 8);
    const beauty = new THREE.WebGLRenderTarget(16, 16);
    renderTarget = original;
    gl.compile.mockImplementation(() => {
      throw new Error('submission failed');
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<StartupReadiness />);
    expect(drawStartupFrame(beauty, vi.fn())).toBe(false);
    expect(renderTarget).toBe(original);
    expect(gl.setRenderTarget.mock.lastCall).toEqual([original, 2, 3]);
    expect(scene.visible).toBe(true);
    expect(probe.startup.errors).toBe(1);
  });

  it('never counts suppressed CPU ticks or a throwing draw as rendered readiness', () => {
    const { programs } = truckPrograms();
    programs[1].isReady.mockReturnValue(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<StartupReadiness />);
    draw();
    vi.advanceTimersByTime(10);
    for (let i = 0; i < 80; i++) {
      now += 16;
      probe.callback?.({ gl });
    }
    expect(probe.markReady).not.toHaveBeenCalled();
    expect(probe.markPrepared.mock.lastCall?.[0]).toBe(false);
    expect(() =>
      drawStartupFrame(null, () => {
        throw new Error('render failed');
      })
    ).toThrow('render failed');
    expect(probe.startup.errors).toBe(1);
    frames();
    expect(probe.markReady).not.toHaveBeenCalled();
  });

  it('cancels borrowed work on unmount and preserves a later callback owner', () => {
    const { programs } = truckPrograms();
    const mounted = render(<StartupReadiness />);
    draw();
    const later = vi.fn();
    const releaseLater = registerStartupDrawOwner({
      prepare: later.mockReturnValue(true),
      fail: vi.fn(),
    });
    scene.onBeforeRender = later;
    mounted.unmount();
    vi.advanceTimersByTime(100);
    expect(probe.startup.pendingTasks).toBe(0);
    expect(probe.startup.errors).toBe(0);
    expect(scene.onBeforeRender).toBe(later);
    for (const program of programs) expect(program.getUniforms).not.toHaveBeenCalled();
    expect(drawStartupFrame(null, vi.fn())).toBe(true);
    releaseLater();
  });
});

describe('StartupReadiness actual work barriers', () => {
  it('rechecks the real context and work barriers when a prepared slow scene is opened', () => {
    render(<StartupReadiness />);
    for (let i = 0; i < 46; i++) {
      now += 60;
      drawStartupFrame(null, () => gl.render(scene, camera));
      probe.callback?.({ gl });
    }
    expect(probe.markReady).not.toHaveBeenCalled();
    const [prepared, guard] = probe.markPrepared.mock.lastCall!;
    expect(prepared).toBe(true);
    expect(guard()).toBe(true);
    probe.contextLost = true;
    expect(guard()).toBe(false);
    probe.contextLost = false;
    probe.startup.pendingAssets = 1;
    expect(guard()).toBe(false);
    probe.startup.pendingAssets = 0;
    probe.startup.revision++;
    expect(guard()).toBe(false);
  });
  it.each(['world', 'assets', 'tasks', 'batches', 'unregistered-batches'])(
    'keeps rendering behind the overlay while %s is incomplete',
    async (barrier) => {
      if (barrier === 'world') delete document.documentElement.dataset.millosWorldReady;
      if (barrier === 'assets') probe.startup.pendingAssets = 1;
      if (barrier === 'tasks') probe.startup.pendingTasks = 1;
      if (barrier === 'batches') document.documentElement.dataset.millosStaticBatchesPending = '1';
      if (barrier === 'unregistered-batches') {
        delete document.documentElement.dataset.millosStaticBatchesPending;
      }
      render(<StartupReadiness />);
      frames();
      expect(probe.markReady).not.toHaveBeenCalled();
      probe.startup.pendingAssets = 0;
      probe.startup.pendingTasks = 0;
      document.documentElement.dataset.millosWorldReady = 'true';
      document.documentElement.dataset.millosStaticBatchesPending = '0';
      frames(44);
      expect(probe.markReady).not.toHaveBeenCalled();
      await act(async () => frames());
      expect(probe.markReady).toHaveBeenCalled();
    }
  );
});

describe('what nobody can see yet', () => {
  type Program = { program: object; isReady: () => boolean };
  /** three's own way with programs: one for each material it is handed, kept with it. */
  function world() {
    vi.useFakeTimers();
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const programs = new Map<THREE.Material, Map<string, Program>>();
    const list: Program[] = [];
    (gl.info as { programs: unknown[] }).programs = list;
    gl.compile.mockImplementation((object: THREE.Object3D) => {
      const submitted = new Set<THREE.Material>();
      object.traverse((each) => {
        const { material } = each as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
        if (!material) return;
        submitted.add(material);
        // Two-sided glass is compiled a side at a time, which makes it a new version twice over.
        if (material.transparent) material.version += 2;
        if (programs.has(material)) return;
        const program = {
          program: {},
          isReady: () => true,
          getUniforms: () => {},
          getAttributes: () => {},
        };
        programs.set(material, new Map([['its own', program]]));
        list.push(program);
      });
      return submitted;
    });
    gl.properties.get.mockImplementation((material: THREE.Material) => ({
      programs: (programs.get(material) ?? new Map()) as Map<never, never>,
    }));
    const add = (name: string, parent: THREE.Object3D = scene, material?: THREE.Material) => {
      const mesh = new THREE.Mesh(
        new THREE.BufferGeometry(),
        material ?? new THREE.MeshStandardMaterial()
      );
      mesh.name = name;
      parent.add(mesh);
      return mesh;
    };
    const has = (mesh: THREE.Mesh) => programs.has(mesh.material as THREE.Material);
    return { add, has };
  }
  const until = (done: () => boolean) => {
    for (let i = 0; i < 100 && !done(); i++) {
      frames(1);
      vi.advanceTimersByTime(100);
    }
    expect(done()).toBe(true);
  };
  afterEach(() => {
    (gl.info as { programs: unknown[] }).programs = [];
  });

  it('does not hold the cover, and is prepared a few at a time once it is off', () => {
    const { add, has } = world();
    const shown = add('shown');
    const hidden = Array.from({ length: 10 }, (_, i) => add(`hidden ${i}`));
    for (const mesh of hidden) mesh.visible = false;
    const closed = new THREE.Group();
    closed.visible = false;
    scene.add(closed);
    const inside = add('inside', closed);
    render(<StartupReadiness />);
    frames(46);
    expect(probe.markReady).toHaveBeenCalledOnce();
    expect(has(shown)).toBe(true);
    expect([...hidden, inside].filter(has)).toEqual([]);

    const before = gl.compile.mock.calls.length;
    frames(1);
    expect(leftOutIsComing()).toBe(true);
    until(() => !leftOutIsComing());
    expect([...hidden, inside].filter(has)).toHaveLength(11);
    const slices = gl.compile.mock.calls.slice(before);
    expect(slices.length).toBeGreaterThanOrEqual(3);
    // For a scene that stands in, so that the drawn one's materials are not all looked up again.
    for (const [, , target] of slices) expect(target).not.toBe(scene);
    expect(scene.userData.startupPreparation.leftOutCompletedAt).toBeGreaterThan(0);
  });

  it('is prepared with everything else on a benchmark page, whose frames are measured', () => {
    const { add, has } = world();
    probe.benchmark = true;
    const hidden = add('hidden');
    hidden.visible = false;
    render(<StartupReadiness />);
    frames(1);
    expect(gl.compile.mock.calls[0]).toEqual([scene, camera]);
    expect(has(hidden)).toBe(true);
    frames(60);
    expect(probe.markReady).toHaveBeenCalledOnce();
    expect(leftOutIsComing()).toBe(false);
  });

  it('follows in a slow world that is opened by hand, and takes nothing back of what is ready', () => {
    const { add, has } = world();
    const glass = new THREE.MeshStandardMaterial({ transparent: true, side: THREE.DoubleSide });
    add('window', scene, glass);
    add('far window', scene, glass).visible = false;
    const hidden = add('hidden');
    hidden.visible = false;
    render(<StartupReadiness />);
    frames(1);
    vi.advanceTimersByTime(10);
    frames(1);
    expect(probe.startup.pendingTasks).toBe(0);
    const { revision } = probe.startup;
    (probe.startup as { opened?: boolean }).opened = true;
    frames(1);
    until(() => !leftOutIsComing());
    expect(has(hidden)).toBe(true);
    frames(3);
    expect(probe.startup.revision).toBe(revision);
    expect(probe.startup.pendingTasks).toBe(0);
  });

  it('is left alone once the world goes', () => {
    const { add, has } = world();
    const hidden = add('hidden');
    hidden.visible = false;
    const { unmount } = render(<StartupReadiness />);
    frames(47);
    expect(leftOutIsComing()).toBe(true);
    unmount();
    expect(leftOutIsComing()).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(has(hidden)).toBe(false);
  });
});

// Opening is one-way module state on the real snapshot, so this block must stay last.
describe('explicitly opened slow session', () => {
  it('draws during truck preparation without DoubleSide draws forcing per-frame recompiles', async () => {
    vi.useFakeTimers();
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const actual = await vi.importActual<typeof import('../utils/startupReadiness')>(
      '../utils/startupReadiness'
    );
    const truck = new THREE.Group();
    truck.name = 'shipping-truck';
    const full = new THREE.Group();
    full.name = 'truck-full-detail';
    full.visible = false;
    truck.add(full);
    scene.add(truck);
    const glass = new THREE.MeshStandardMaterial({ transparent: true, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), glass);
    scene.add(mesh);
    const truckMaterial = new THREE.MeshStandardMaterial();
    const program = (ready: boolean) => ({
      program: {} as WebGLProgram,
      isReady: vi.fn(() => ready),
      getUniforms: vi.fn(),
      getAttributes: vi.fn(),
    });
    const worldProgram = program(true),
      truckProgram = program(false);
    gl.compile.mockImplementation(
      (object: THREE.Object3D) => new Set([isLorry(object) ? truckMaterial : glass])
    );
    gl.properties.get.mockImplementation((candidate: THREE.Material) => ({
      programs: new Map([['p', candidate === glass ? worldProgram : truckProgram]]),
    }));
    gl.render.mockImplementation(() => {
      const args = [
        gl as unknown as THREE.WebGLRenderer,
        scene,
        camera,
        mesh.geometry,
        glass,
        null,
      ];
      mesh.onBeforeRender(...(args as Parameters<THREE.Object3D['onBeforeRender']>));
      glass.side = THREE.BackSide;
      glass.needsUpdate = true;
      glass.side = THREE.FrontSide;
      glass.needsUpdate = true;
      glass.side = THREE.DoubleSide;
      mesh.onAfterRender(...(args as Parameters<THREE.Object3D['onAfterRender']>));
    });
    actual.markStartupPrepared(true, () => true);
    expect(actual.openPreparedStartup()).toBe(true);
    render(<StartupReadiness />);
    const serial = actual.getStartupDrawSerial();
    frames(5);
    expect(gl.render.mock.calls.length).toBeGreaterThanOrEqual(5);
    expect(gl.compile).toHaveBeenCalledTimes(2);
    expect(actual.getStartupDrawSerial()).toBe(serial);
    expect(probe.startup.errors).toBe(0);
    expect(probe.startup.pendingTasks).toBe(1);
    truckProgram.isReady.mockReturnValue(true);
    vi.advanceTimersByTime(10);
    expect(probe.startup.pendingTasks).toBe(0);
    frames(44);
    expect(probe.markReady).not.toHaveBeenCalled();
    await act(async () => frames());
    expect(probe.markReady).toHaveBeenCalled();
    expect(gl.compile).toHaveBeenCalledTimes(2);
    delete document.documentElement.dataset.millosStartupDegraded;
  });
});
