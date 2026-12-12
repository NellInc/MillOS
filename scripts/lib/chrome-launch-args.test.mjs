import { describe, expect, it } from 'vitest';
import { platformGpuArgs, platformGpuBackend, withChromeLeakGuard } from './chrome-launch-args.mjs';

describe('platformGpuArgs', () => {
  it('keeps a headless Mac on Metal and leaves a headed Mac to Chrome', () => {
    expect(platformGpuArgs({ platform: 'darwin', linuxGpu: undefined })).toEqual([
      '--use-gl=angle',
      '--use-angle=metal',
    ]);
    expect(platformGpuArgs({ platform: 'darwin', headed: true, linuxGpu: undefined })).toEqual([]);
    // The Linux switch means nothing on a Mac.
    expect(platformGpuBackend({ platform: 'darwin', linuxGpu: 'egl' })).toBe('angle-metal');
  });

  it('gives Linux no backend flags unless MILLOS_LINUX_GPU asks for them', () => {
    expect(platformGpuArgs({ platform: 'linux', linuxGpu: undefined })).toEqual([]);
    expect(platformGpuArgs({ platform: 'linux', linuxGpu: '' })).toEqual([]);
    expect(platformGpuBackend({ platform: 'linux', linuxGpu: undefined })).toBe('default');
    expect(platformGpuArgs({ platform: 'win32', linuxGpu: 'egl' })).toEqual([]);
  });

  it('selects the EGL backend on Linux, which keeps the GPU process sandboxed', () => {
    const args = platformGpuArgs({ platform: 'linux', linuxGpu: 'egl' });
    expect(args).toEqual(['--use-gl=angle', '--use-angle=gl-egl']);
    // Vulkan reaches the same GPU with the GPU sandbox off, and the benchmark
    // refuses any launch that names a sandbox or SwiftShader switch.
    expect(args.join(' ')).not.toMatch(/vulkan|sandbox|swiftshader|blocklist/i);
    expect(platformGpuBackend({ platform: 'linux', linuxGpu: 'egl' })).toBe('angle-egl');
    expect(platformGpuArgs({ platform: 'linux', headed: true, linuxGpu: 'egl' })).toEqual([]);
  });

  it('rejects a backend it does not know instead of launching on software', () => {
    expect(() => platformGpuArgs({ platform: 'linux', linuxGpu: 'vulkan' })).toThrow(
      /MILLOS_LINUX_GPU must be "egl"/
    );
  });

  it('passes through the leak guard untouched', () => {
    const args = withChromeLeakGuard([
      '--mute-audio',
      ...platformGpuArgs({ platform: 'linux', linuxGpu: 'egl' }),
    ]);
    expect(args.slice(0, 3)).toEqual(['--mute-audio', '--use-gl=angle', '--use-angle=gl-egl']);
    expect(args.filter((argument) => argument.startsWith('--disable-features='))).toHaveLength(1);
    expect(args.at(-1)).toContain('MacAppCodeSignClone');
  });
});
