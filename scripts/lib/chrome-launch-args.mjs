// Installed Chrome clones its whole app bundle (~2 GB) into
// $TMPDIR/../X/com.google.Chrome.code_sign_clone on every launch and removes
// the clone only on a clean exit. Automation launches that end in a kill leave
// it behind: 165 leaked clones filled the disk in 25 hours (2026-11-06).
// Disabling the MacAppCodeSignClone feature stops the clone being made.
//
// Chrome honours only the LAST --disable-features switch, so passing ours alone
// would silently re-enable everything Playwright disables. This repeats
// Playwright 1.64.1's own list and merges in any caller-supplied entries.
// Working if a Playwright launch through this helper adds no directory under
// com.google.Chrome.code_sign_clone, and Browser.getBrowserCommandLine shows one
// --disable-features value containing both MacAppCodeSignClone and Translate.
const PLAYWRIGHT_DISABLED_FEATURES = [
  'AvoidUnnecessaryBeforeUnloadCheckSync',
  'DestroyProfileOnBrowserClose',
  'DialMediaRouteProvider',
  'GlobalMediaControls',
  'HttpsUpgrades',
  'LensOverlay',
  'MediaRouter',
  'PaintHolding',
  'ThirdPartyStoragePartitioning',
  'BlockOriginHeaderModificationOnRedirect',
  'AvoidCorsURLLoaderRestartOnRedirect',
  'Translate',
  'AutoDeElevate',
  'OptimizationHints',
  'NetworkTimeServiceQuerying',
  'AimEnabled',
  'msForceBrowserSignIn',
  'msEdgeUpdateLaunchServicesPreferredVersion',
];

const PREFIX = '--disable-features=';

/** Returns `args` with one merged --disable-features switch that includes MacAppCodeSignClone. */
export function withChromeLeakGuard(args = []) {
  const kept = [];
  const disabled = [...PLAYWRIGHT_DISABLED_FEATURES];
  for (const argument of args) {
    if (argument.startsWith(PREFIX)) disabled.push(...argument.slice(PREFIX.length).split(','));
    else kept.push(argument);
  }
  disabled.push('MacAppCodeSignClone');
  return [...kept, PREFIX + [...new Set(disabled.filter(Boolean))].join(',')];
}

// Headless Chrome draws WebGL on SwiftShader unless it is told which ANGLE
// backend to use. The Mac uses Metal. Linux is opt-in through
// MILLOS_LINUX_GPU=egl, for a rented NVIDIA box when the Mac is too loaded to
// render: ANGLE on the driver's own EGL keeps Chrome's GPU process sandboxed,
// which the benchmark's admission requires. ANGLE's Vulkan backend reaches the
// same GPU, but Chrome then runs the GPU process unsandboxed.
// Probed 2026-12-08 on a Tesla T4 (driver 580.82.07, Chrome 158): EGL reported
// sandboxed true and Vulkan false, and a 160-step full-screen draw took 18.5 ms
// on EGL against 10,335 ms on SwiftShader.
// Without the variable a Linux launch gets no backend flags, so CI is unchanged
// and the admission check still refuses software WebGL.
// Working if gpu-admission.json from a Linux run names an NVIDIA renderer with
// sandboxed true, and a Linux run without the variable gets no backend flags.
const GPU_BACKEND_ARGS = {
  'angle-metal': ['--use-gl=angle', '--use-angle=metal'],
  'angle-egl': ['--use-gl=angle', '--use-angle=gl-egl'],
  default: [],
};

/** Names the ANGLE backend a launch on this platform asks for. */
export function platformGpuBackend({
  platform = process.platform,
  headed = false,
  linuxGpu = process.env.MILLOS_LINUX_GPU,
} = {}) {
  if (platform === 'darwin') return headed ? 'default' : 'angle-metal';
  if (platform !== 'linux' || !linuxGpu) return 'default';
  if (linuxGpu !== 'egl') {
    throw new Error(`MILLOS_LINUX_GPU must be "egl" or unset, not "${linuxGpu}".`);
  }
  return headed ? 'default' : 'angle-egl';
}

/** Returns the Chrome switches that select that backend. */
export function platformGpuArgs(config) {
  return GPU_BACKEND_ARGS[platformGpuBackend(config)];
}
