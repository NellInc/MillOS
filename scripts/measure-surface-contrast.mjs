/**
 * The discriminator for surface-treatment work.
 *
 * ---------------------------------------------------------------------------
 * WHY THIS EXISTS AT ALL
 * ---------------------------------------------------------------------------
 * `audit-scene-models.mjs` classifies a mesh as finished when it has a texture
 * slot OR an injected shader:
 *
 *     if (mesh.material.shaderInjected) entry.shaded += 1;
 *     else if (slots.size === 0)        entry.flat  += 1;
 *
 * and its flat work list skips the same meshes outright. So attaching ANY
 * `onBeforeCompile` to a material removes it from the work list whether or not
 * one pixel changed. A treatment that compiles and contributes nothing scores
 * exactly as well as one that works — the audit cannot tell them apart, and it
 * is the instrument this repo has been ordering surfacing work by.
 *
 * That is CLAUDE.md's "an absent term reads as exactly 1.000" in its identity
 * form. This script is the paired control that rule demands.
 *
 * ---------------------------------------------------------------------------
 * HOW IT DISCRIMINATES
 * ---------------------------------------------------------------------------
 * ONE page load, ONE variable. Every injected surface material in the app reads
 * a single shared `uSurfStrength` uniform object, so the treatment can be
 * switched off between two frames of the SAME render — same driver, same shader
 * cache, same clock, same warm GPU, same camera.
 *
 * FOUR SHOTS, NOT TWO: on, off, off, on (ABBA). The middle pair is the
 * treatment arm; each arm's own pair measures how much of the frame moves ON
 * ITS OWN. (It was three, on, off, on, until a null control showed swaying
 * foliage that sat still across the two "on" shots and moved in the "off" one
 * being credited to the treatment; see lib/surface-change-mask.mjs.)
 *
 * THE FRAME CLOCK IS HELD. Benchmark mode pauses the GAME clock
 * (`setGameSpeed(0)`) but not the render clock, so wind, conveyors, water,
 * workers and vehicles keep animating. After the settle the script calls
 * `holdFrame(true)`, which stops R3F's loop and redraws one instant before
 * every shot: anything driven by the frame clock is identical in all four.
 * The four-shot bracket alone left a null control at 0.01-0.20% changed, on
 * foliage. The ABBA exclusion stays as the check for what does not run on the
 * frame clock, and `motionFraction` reports it. Before the hold, a plain
 * two-shot diff credited all of that motion to the treatment. Measured: the
 * `interior` scene reported 3.12% of pixels changed at a mean delta of 23.8,
 * and the whole reading was four flour sacks travelling along a conveyor between
 * the two exposures. Every pixel that also differs between either arm's two
 * shots is therefore struck out of the mask before anything is computed — the
 * same intra-run-instability discriminator this repo used to separate "the
 * surface moved" from "the surface is now z-fighting".
 *
 *   changedFraction   fraction of pixels attributable to the treatment
 *   motionFraction    fraction excluded as self-animating, reported not hidden
 *   meanAbsDelta      mean 0-255 luma change over the attributable pixels
 *   contrastOn/Off    mean |Laplacian| (local contrast) restricted to that mask
 *
 * `changedFraction === 0` is the tell, and it is exact: the term is inert. Not
 * "subtle", not "cheap" — absent. Any non-zero reading localises itself, since
 * the mask IS the set of surfaces the treatment reaches, with no hand-authored
 * region rectangles to go stale.
 *
 * Contrast is measured ONLY inside that mask. A whole-frame average is
 * dominated by sky, terrain and machines that the treatment never touches, and
 * would dilute a real effect into the noise of two neighbouring frames.
 *
 * ---------------------------------------------------------------------------
 * WHAT IT CANNOT TELL YOU
 * ---------------------------------------------------------------------------
 * That the change is an IMPROVEMENT. It measures presence and magnitude. A
 * treatment that adds 40% local contrast may well have made the surface look
 * like sandpaper. Look at the frames — they are written next to the JSON for
 * exactly that reason.
 *
 * Usage:
 *   node scripts/measure-surface-contrast.mjs --label=<name> [options]
 *
 *   --label=<name>      Required. Output under test-results/surface-contrast/<name>.
 *   --scenes=<list>     Comma-separated benchmark scenes. Default: the surface set.
 *   --quality=<tier>    low | medium | high | ultra. Default medium.
 *   --port=<number>     Preview port. Default 4198.
 *   --settle=<seconds>  Seconds after the startup reveal before the first shot. Default 9.
 *   --ready-timeout=<s> Per readiness stage. Default 180, because the reveal
 *                       waits on shader compiles and static batching and this
 *                       machine runs at high load from other software.
 *   --crop=x,y,w,h      Restrict every measurement to this pixel rectangle of
 *                       the 1280x720 frame. See CROPS below.
 *   --no-toggle         Baseline mode: one shot per scene, no A/B. Used before
 *                       the treatment exists, to record the "before" frames.
 *   --control           Null control: the treatment is switched OFF for all
 *                       four shots, so the "on" and "off" arms are the same
 *                       arm and the only variable left is the instrument.
 *                       Every scene must read exactly 0 and INERT; anything
 *                       else is noise the instrument would credit to a real
 *                       treatment.
 *   --camera=x,y,z,tx,ty,tz  Re-pose the scene's camera through the runtime hook
 *                       before the settle, for a close look the scene set lacks.
 *   --toggle-key=<flag> The perfDebug flag both arms differ by. Default
 *                       disableSurfaceTreatment; disableSurfaceAgeing isolates the
 *                       ageing terms (utils/surfaceAgeing) inside it;
 *                       disableWaterCaustics isolates
 *                       the bed caustics (scenes lakeside and river; the far
 *                       water and lake cameras read 0 by design). A comma list
 *                       (or --toggle-keys=) measures each flag in turn in the
 *                       same page load, against the same held instant: the
 *                       leave-one-out ablation of the finished frame. The
 *                       lighting layers are disableSunShadows, disableSunLight,
 *                       disableSkyFill and disableFog
 *                       (performance/LightingLayerIsolation.tsx); for those the
 *                       lever's own report is read back and a reading where it
 *                       did not take is flagged rather than called inert.
 *   --time=<hour>       Game hour, 0-24, passed to the page as ?time=.
 *   --weather=<w>       clear | cloudy | rain | storm, passed as ?weather=
 *                       (rain rings: --toggle-key=disableRainRings).
 *   --frame-pairs=<n>   After the shots, time each key in n interleaved
 *                       control/treatment window pairs, order flipped each
 *                       pair (default 0: off). At least 3 for a result; a cost
 *                       smaller than the control windows' own spread is
 *                       reported as not a result. Timing runs at DPR 1.
 *   --frame-warmup=<s>  Seconds after each toggle before a window. Default 3:
 *                       shadow and fog keys recompile every lit program.
 *   --frame-window=<s>  Seconds per timing window. Default 4.
 *
 * Serving and readiness follow run-performance-benchmark.mjs, which is the
 * harness that has kept working: the preview gets the build's own VERSION and
 * the browser goes to its base, the page waits for the startup reveal rather
 * than the earlier world marker, and a stage that times out reports the
 * failed requests and page errors that explain it instead of a bare timeout.
 *
 * ---------------------------------------------------------------------------
 * CROPS: A SCENE AGGREGATE ANSWERS THE WRONG QUESTION
 * ---------------------------------------------------------------------------
 * `changedFraction` over the whole frame answers "did this SCENE change". It
 * cannot answer "did the thing I changed change", and the difference is not
 * academic: a dock-threshold treatment moved `interior`'s contrast ratio from
 * x1.031 to x1.031 because the dock is a few hundred pixels of a frame
 * dominated by conveyors, while the same treatment measured inside a crop of
 * the hazard band moved 321 of 655 pixels at mean delta 7.88.
 *
 * The crop is applied to the LUMA PLANE before any mask is built, so the
 * self-motion exclusion, the change mask, the dilation and the Laplacian all
 * operate on the cropped raster and every reported fraction is a fraction OF
 * THE CROP. Cropping after the fact - masking a full-frame result - would leave
 * the dilation reaching across the crop boundary and the denominator wrong.
 */
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { chromium } from '@playwright/test';
import { platformGpuArgs, withChromeLeakGuard } from './lib/chrome-launch-args.mjs';
import sharp from 'sharp';
import { acquireCaptureLock } from './lib/capture-lock.mjs';
import { changeMask } from './lib/surface-change-mask.mjs';
import {
  assertPreviewBuildIdentity,
  assertPreviewPortAvailable,
} from './lib/preview-build-identity.mjs';
import {
  DEFAULT_SURFACE_SCENES,
  READINESS_STAGES,
  parseBenchmarkScenes,
  previewPlan,
} from './lib/surface-measure-contract.mjs';

const ROOT = process.cwd();
const OUTPUT_ROOT = path.join(ROOT, 'test-results', 'surface-contrast');

const arg = (name, fallback) => {
  const match = process.argv.find((value) => value.startsWith(`--${name}=`));
  return match ? match.slice(name.length + 3) : fallback;
};
const flag = (name) => process.argv.includes(`--${name}`);

// The default scene set, the preview plan and the readiness stages are claims
// about the app, so they live in lib/surface-measure-contract.mjs where a test
// can hold them against the real source.
const DEFAULT_SCENES = DEFAULT_SURFACE_SCENES;

/** `x,y,w,h` in frame pixels, or null for the whole frame. */
function parseCrop(value) {
  if (!value) return null;
  const parts = value.split(',').map((part) => Number(part.trim()));
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part) || part < 0)) {
    throw new Error(`--crop= expects four non-negative numbers x,y,w,h; got "${value}"`);
  }
  const [left, top, width, height] = parts;
  if (width < 3 || height < 3) {
    throw new Error('--crop= needs at least 3x3 pixels: the Laplacian skips a one-pixel border.');
  }
  return { left, top, width, height };
}

/** `x,y,z,tx,ty,tz`: a pose set through the runtime hook after the scene loads. */
function parseCamera(value) {
  if (!value) return null;
  const numbers = value.split(',').map(Number);
  if (numbers.length !== 6 || numbers.some((n) => !Number.isFinite(n))) {
    throw new Error(`--camera= expects six numbers x,y,z,tx,ty,tz; got "${value}"`);
  }
  return { position: numbers.slice(0, 3), target: numbers.slice(3) };
}

const options = {
  label: arg('label', ''),
  scenes: arg('scenes', '') ? arg('scenes', '').split(',') : DEFAULT_SCENES,
  quality: arg('quality', 'medium'),
  port: Number(arg('port', '4198')),
  settle: Number(arg('settle', '9')),
  readyTimeoutMs: Number(arg('ready-timeout', '180')) * 1000,
  crop: parseCrop(arg('crop', '')),
  toggle: !flag('no-toggle'),
  control: flag('control'),
  // The perfDebug flags the paired control pulls, one A/B each, all in the same
  // page load and against the same held instant. `--toggle-keys` is an alias.
  toggleKeys: (arg('toggle-keys', '') || arg('toggle-key', 'disableSurfaceTreatment'))
    .split(',')
    .map((key) => key.trim())
    .filter(Boolean),
  camera: parseCamera(arg('camera', '')),
  // Game hour for every scene; the page's own default when omitted.
  time: arg('time', '') === '' ? null : Number(arg('time', '')),
  weather: arg('weather', ''),
  // Timing arm: interleaved control/treatment windows per key after the shots.
  framePairs: Number(arg('frame-pairs', '0')),
  frameWarmup: Number(arg('frame-warmup', '3')),
  frameWindow: Number(arg('frame-window', '4')),
};

/**
 * Keys whose lever is a render-time swap (`LightingLayerIsolation`), with the
 * report field that proves the last render took it. A zero pixel delta on one
 * of these is checked against this before it is reported as inert.
 */
const LEVER_READBACK = {
  disableSunShadows: (rig) => rig.isolation.sunShadowRemoved === true,
  disableSunLight: (rig) => (rig.isolation.sunIntensityRemoved ?? 0) > 0,
  disableSkyFill: (rig) => rig.isolation.skyFillRemoved !== null,
  disableFog: (rig) => rig.isolation.fogRemoved === true,
  // `enableIndoorSkyOcclusion` was removed here: since the energy contract (D-124)
  // the indoor sky term is compiled in and that perfDebug flag switches
  // nothing. Its control is the `litIndoorSky` visual term, which this script
  // does not toggle; `lightRig().indoorSky.tagged > 0` is the readback that
  // its off arm took (use `nb stills --terms=litIndoorSky`).
};

if (!options.label) {
  console.error('--label=<name> is required so a reading can be tied to a tree.');
  process.exitCode = 1;
  process.exit();
}

let preview = null;
let lock = null;

async function startPreview() {
  const indexHtml = await readFile(path.join(ROOT, 'dist', 'index.html'), 'utf8').catch(() => {
    throw new Error('dist/index.html is missing. Run npm run build first.');
  });
  const plan = previewPlan(indexHtml);
  // The build decides the base, not the caller's shell: a stray VERSION in the
  // environment would otherwise re-base the preview away from the bundle.
  const env = { ...process.env, BROWSER: 'none' };
  if (plan.version) env.VERSION = plan.version;
  else delete env.VERSION;
  const url = `http://127.0.0.1:${options.port}${plan.basePath}`;
  await assertPreviewPortAvailable(options.port);
  preview = spawn(
    process.execPath,
    [
      path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'),
      'preview',
      '--host',
      '127.0.0.1',
      '--port',
      String(options.port),
      '--strictPort',
    ],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env }
  );
  const deadline = Date.now() + 30000;
  for (;;) {
    try {
      if ((await fetch(`${url}/`)).ok) {
        // A stale or foreign dist/ would measure a different tree than the
        // label claims; the benchmark refuses that, and so does this.
        await assertPreviewBuildIdentity(url, path.join(ROOT, 'dist'));
        return url;
      }
    } catch {
      /* not up yet */
    }
    if (Date.now() > deadline) throw new Error(`Preview did not start on ${url}`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
const stopPreview = () => {
  if (preview && !preview.killed) preview.kill('SIGTERM');
};

/**
 * Rec. 709 luma, 0-255, one plane per frame.
 *
 * The crop is taken HERE, before anything is measured, so every mask and every
 * denominator downstream belongs to the crop rather than to the frame.
 */
async function lumaPlane(buffer) {
  let pipeline = sharp(buffer);
  if (options.crop) pipeline = pipeline.extract(options.crop);
  const { data, info } = await pipeline.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const luma = new Float32Array(width * height);
  for (let index = 0, pixel = 0; index < data.length; index += channels, pixel += 1) {
    luma[pixel] = 0.2126 * data[index] + 0.7152 * data[index + 1] + 0.0722 * data[index + 2];
  }
  return { luma, width, height };
}

/**
 * Mean |Laplacian| over a mask, which is local contrast: a flat-painted surface
 * scores near zero however bright it is, and surface detail raises it. The
 * 4-neighbour kernel is deliberate — it responds to one-pixel structure, which
 * is what "does this read as a surface or as paint" comes down to at these
 * camera distances.
 *
 * `mask` is null for the whole frame. Border pixels are skipped rather than
 * clamped, because a clamped border invents a zero-contrast ring whose size
 * depends on resolution.
 */
/**
 * Mean luma, 0-255, over a mask (null for the whole frame or crop). The
 * brightness side of a change: a lighting experiment that holds a target
 * level is checked against this, which `changedFraction` cannot say.
 */
function maskedMeanLuma(plane, mask) {
  let total = 0;
  let counted = 0;
  for (let index = 0; index < plane.luma.length; index += 1) {
    if (mask && !mask[index]) continue;
    total += plane.luma[index];
    counted += 1;
  }
  return counted ? total / counted : 0;
}

function maskedLaplacian(plane, mask) {
  const { luma, width, height } = plane;
  let total = 0;
  let counted = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      if (mask && !mask[index]) continue;
      const value =
        4 * luma[index] -
        luma[index - 1] -
        luma[index + 1] -
        luma[index - width] -
        luma[index + width];
      total += Math.abs(value);
      counted += 1;
    }
  }
  return { mean: counted ? total / counted : 0, counted };
}

const formatMs = (value) => `${value >= 0 ? '+' : ''}${value.toFixed(2)} ms`;

/**
 * The cost side, in the same page load as the pixels (CLAUDE.md: a
 * separate-process A/B cannot resolve under ~2 ms on this machine).
 *
 * Control and treatment windows alternate, and the order flips every pair,
 * because the drift is monotonic and a fixed order flatters whichever arm
 * runs second. Each window warms up after the toggle first: the shadow and fog
 * keys recompile every lit program. A layer's cost is control minus treatment,
 * so a positive number is what the layer costs. It is a result only when it
 * exceeds the spread of the control windows themselves.
 */
async function timeKey(page, key, setKey) {
  const sampleWindow = async (disabled) => {
    await setKey(key, disabled);
    await page.waitForTimeout(options.frameWarmup * 1000);
    await page.evaluate(() => window.__MILLOS_RUNTIME__.reset());
    await page.waitForTimeout(options.frameWindow * 1000);
    return page.evaluate(() => {
      const snapshot = window.__MILLOS_RUNTIME__.snapshot();
      return {
        averageMs: snapshot.averageFrameMs,
        p95Ms: snapshot.p95FrameMs,
        samples: snapshot.sampleCount,
      };
    });
  };
  const pairs = [];
  for (let index = 0; index < options.framePairs; index += 1) {
    // In --control both arms are the removed configuration.
    const arms = [
      ['control', options.control],
      ['treatment', true],
    ];
    if (index % 2 === 1) arms.reverse();
    const pair = {};
    for (const [arm, disabled] of arms) pair[arm] = await sampleWindow(disabled);
    pairs.push(pair);
  }
  await setKey(key, options.control);
  const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const controls = pairs.map((pair) => pair.control.averageMs);
  const costAverageMs = mean(
    pairs.map((pair) => pair.control.averageMs - pair.treatment.averageMs)
  );
  const costP95Ms = mean(pairs.map((pair) => pair.control.p95Ms - pair.treatment.p95Ms));
  const controlSpreadMs = Math.max(...controls) - Math.min(...controls);
  return {
    pairs: pairs.length,
    warmupSeconds: options.frameWarmup,
    windowSeconds: options.frameWindow,
    costAverageMs,
    costP95Ms,
    controlSpreadMs,
    resolved: pairs.length >= 3 && Math.abs(costAverageMs) > controlSpreadMs,
    windows: pairs,
  };
}

async function main() {
  const outputDir = path.join(OUTPUT_ROOT, options.label);
  await mkdir(outputDir, { recursive: true });
  if (options.crop) {
    const { left, top, width, height } = options.crop;
    console.log(`Measuring inside crop ${width}x${height} at (${left}, ${top}) of 1280x720.`);
  }

  // The runtime coerces an unknown scene to `overview` without a word, so a
  // stale name would be measured, and reported, as a scene it is not.
  const validScenes = parseBenchmarkScenes(
    await readFile(path.join(ROOT, 'src', 'runtime', 'runtimeMode.ts'), 'utf8')
  );
  const unknownScenes = options.scenes.filter((scene) => !validScenes.includes(scene));
  if (unknownScenes.length > 0) {
    throw new Error(
      `Unknown benchmark scene(s): ${unknownScenes.join(', ')}. The runtime would silently ` +
        `measure "overview" under that name.\nValid scenes: ${validScenes.join(', ')}`
    );
  }

  lock = await acquireCaptureLock('measure-surface-contrast', { root: ROOT });
  const baseUrl = await startPreview();
  // Launched the way run-performance-benchmark.mjs launches: Metal through
  // ANGLE with the GPU sandbox intact, rather than whatever headless picks.
  const browser = await chromium.launch({
    headless: true,
    channel: 'chrome',
    chromiumSandbox: true,
    ignoreDefaultArgs: ['--enable-unsafe-swiftshader'],
    args: withChromeLeakGuard([
      '--mute-audio',
      '--enable-automation',
      ...platformGpuArgs(),
      // Headless Chrome paces requestAnimationFrame at 60 Hz, so a scene that
      // finishes inside 16.7 ms reads 16.66 ms in both arms and any layer's cost
      // is hidden under the cap (village did exactly that). The timing arm
      // needs the frame loop GPU-bound; the held shots are unaffected.
      ...(options.framePairs > 0 ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []),
    ]),
  });
  const results = [];

  try {
    for (const scene of options.scenes) {
      // A fresh context per scene, with service workers blocked so a cached
      // bundle from an earlier build can never answer for this one.
      const context = await browser.newContext({
        viewport: { width: 1280, height: 720 },
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      const failedRequests = [];
      const pageErrors = [];
      const consoleErrors = [];
      page.on('requestfailed', (request) =>
        failedRequests.push(`${request.url()} ${request.failure()?.errorText ?? ''}`)
      );
      page.on('response', (response) => {
        if (response.status() >= 400)
          failedRequests.push(`${response.url()} HTTP ${response.status()}`);
      });
      page.on('pageerror', (error) => pageErrors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text());
      });
      try {
        await page.goto(
          `${baseUrl}/?benchmark=${scene}&quality=${options.quality}&duration=300&art=1` +
            (options.time === null ? '' : `&time=${options.time}`) +
            (options.weather ? `&weather=${options.weather}` : ''),
          { waitUntil: 'domcontentloaded', timeout: 90000 }
        );
        for (const stage of READINESS_STAGES) {
          const startedAt = Date.now();
          try {
            await page.waitForFunction(stage.predicate, null, { timeout: options.readyTimeoutMs });
          } catch (error) {
            // A bundle that 404s is visible in the first second. Say so,
            // rather than letting it surface as a bare timeout minutes later.
            const evidence = [
              ...failedRequests.slice(0, 8).map((line) => `  failed request: ${line}`),
              ...pageErrors.slice(0, 5).map((line) => `  page error: ${line}`),
              ...consoleErrors.slice(0, 5).map((line) => `  console error: ${line}`),
            ];
            throw new Error(
              `${scene}: "${stage.name}" not reached in ${Math.round(
                (Date.now() - startedAt) / 1000
              )} s (${stage.emitter} never emitted it).\n` +
                (evidence.length ? evidence.join('\n') : '  no failed requests or page errors'),
              { cause: error }
            );
          }
        }
        if (options.camera) {
          await page.evaluate(
            ({ position, target }) => window.__MILLOS_RUNTIME__.setCameraPose(position, target),
            options.camera
          );
        }
        // Lazily mounted branches land seconds after the reveal; the settle
        // keeps the first shot clear of them.
        // In --control every key is off for every shot, so each key's two arms
        // are the same configuration and only the instrument is left.
        if (options.control) {
          await page.evaluate(
            (keys) =>
              window.__MILLOS_RUNTIME__?.setPerfDebug(
                Object.fromEntries(keys.map((key) => [key, true]))
              ),
            options.toggleKeys
          );
        }
        await page.waitForTimeout(options.settle * 1000);

        const holdable = await page.evaluate(() => Boolean(window.__MILLOS_RUNTIME__?.holdFrame));
        if (!holdable) throw new Error('runtime hook has no holdFrame: rebuild dist/');
        // Every shot from here is drawn at this one instant of the frame clock.
        const hold = () => page.evaluate(() => window.__MILLOS_RUNTIME__.holdFrame(true));
        const heldAt = await hold();

        const onPath = path.join(outputDir, `${scene}-on.png`);
        await page.screenshot({ path: onPath, timeout: 30000 });

        if (!options.toggle) {
          const plane = await lumaPlane(await sharp(onPath).toBuffer());
          const whole = maskedLaplacian(plane, null);
          results.push({ scene, mode: 'baseline', wholeFrameContrast: whole.mean });
          console.log(`${scene.padEnd(18)} whole-frame contrast ${whole.mean.toFixed(4)}`);
          continue;
        }

        const supported = await page.evaluate(() =>
          Boolean(window.__MILLOS_RUNTIME__?.setPerfDebug)
        );
        if (!supported) throw new Error('runtime hook has no setPerfDebug');
        const setKey = (key, disabled) =>
          page.evaluate(
            ({ key: flag, disabled: value }) =>
              window.__MILLOS_RUNTIME__.setPerfDebug({ [flag]: value }),
            { key, disabled }
          );

        for (const [keyIndex, key] of options.toggleKeys.entries()) {
          // One file stem per key; a single-key run keeps the old names.
          const stem = options.toggleKeys.length > 1 ? `${scene}-${key}` : scene;
          let keyOnPath = onPath;
          if (keyIndex > 0) {
            await hold();
            keyOnPath = path.join(outputDir, `${stem}-on.png`);
            await page.screenshot({ path: keyOnPath, timeout: 30000 });
          }

          await setKey(key, true);
          // The store write has to commit and its effect run before the held
          // frame is redrawn. A key that recompiles does so inside hold().
          await page.waitForTimeout(400);
          await hold();
          // The lever's own record of the render just drawn, for the keys
          // that have one: an exact zero is believed only if the lever took.
          const leverTook = LEVER_READBACK[key]
            ? await page.evaluate(() => {
                const rig = window.__MILLOS_RUNTIME__.lightRig();
                return { isolation: rig.isolation, indoorSky: rig.indoorSky };
              })
            : null;
          const offPath = path.join(outputDir, `${stem}-off.png`);
          await page.screenshot({ path: offPath, timeout: 30000 });
          // The off arm's own second shot, at the same 400 ms spacing: whatever
          // moves between these two moves without the frame clock (see changeMask
          // on swaying foliage, which did before the hold).
          await page.waitForTimeout(400);
          await hold();
          const offLatePath = path.join(outputDir, `${stem}-off-late.png`);
          await page.screenshot({ path: offLatePath, timeout: 30000 });
          // In --control the "on" arm stays off, so every shot is the same arm.
          await setKey(key, options.control);
          // The last shot closes the ABBA bracket at the same spacing, so the
          // self-motion it measures is the motion the on-off pair also contains.
          await page.waitForTimeout(400);
          const heldLate = await hold();
          if (heldLate !== heldAt) {
            throw new Error(
              `${scene}: frame clock moved during the hold (${heldAt} -> ${heldLate})`
            );
          }
          const latePath = path.join(outputDir, `${stem}-on-late.png`);
          await page.screenshot({ path: latePath, timeout: 30000 });

          const [onPlane, offPlane, offLatePlane, latePlane] = await Promise.all([
            lumaPlane(await sharp(keyOnPath).toBuffer()),
            lumaPlane(await sharp(offPath).toBuffer()),
            lumaPlane(await sharp(offLatePath).toBuffer()),
            lumaPlane(await sharp(latePath).toBuffer()),
          ]);
          const change = changeMask(onPlane, offPlane, latePlane, offLatePlane);
          const contrastOn = maskedLaplacian(onPlane, change.mask);
          const contrastOff = maskedLaplacian(offPlane, change.mask);
          const ratio = contrastOff.mean > 0 ? contrastOn.mean / contrastOff.mean : 0;
          const lever =
            leverTook === null ? null : { took: LEVER_READBACK[key](leverTook), report: leverTook };

          results.push({
            scene,
            key,
            mode: 'toggle',
            changedFraction: change.changedFraction,
            motionFraction: change.motionFraction,
            changedPixels: change.changedPixels,
            meanAbsDelta: change.meanAbsDelta,
            maxAbsDelta: change.maxAbsDelta,
            contrastOn: contrastOn.mean,
            contrastOff: contrastOff.mean,
            contrastRatio: ratio,
            // "on" is the default arm, "off" the flag's true arm.
            lumaOn: maskedMeanLuma(onPlane, change.mask),
            lumaOff: maskedMeanLuma(offPlane, change.mask),
            frameLumaOn: maskedMeanLuma(onPlane, null),
            frameLumaOff: maskedMeanLuma(offPlane, null),
            inert: change.changedPixels === 0,
            lever,
          });
          console.log(
            `${scene.padEnd(18)} ${key.padEnd(26)} changed ${(change.changedFraction * 100).toFixed(2)}%` +
              `  (self-motion ${(change.motionFraction * 100).toFixed(2)}% excluded)` +
              `  meanΔ ${change.meanAbsDelta.toFixed(2)}` +
              `  maxΔ ${change.maxAbsDelta.toFixed(0)}` +
              `  contrast ${contrastOff.mean.toFixed(3)} -> ${contrastOn.mean.toFixed(3)}` +
              `  (x${ratio.toFixed(3)})` +
              `  luma ${maskedMeanLuma(onPlane, null).toFixed(1)} -> ${maskedMeanLuma(offPlane, null).toFixed(1)}` +
              (change.changedPixels === 0 ? '   *** INERT ***' : '') +
              (lever && !lever.took && !options.control ? '   *** LEVER DID NOT TAKE ***' : '')
          );
        }

        if (options.framePairs > 0) {
          await page.evaluate(() => window.__MILLOS_RUNTIME__.holdFrame(false));
          for (const key of options.toggleKeys) {
            const timing = await timeKey(page, key, setKey);
            const row = results.find((entry) => entry.scene === scene && entry.key === key);
            if (row) row.timing = timing;
            console.log(
              `${scene.padEnd(18)} ${key.padEnd(26)} cost ${formatMs(timing.costAverageMs)} avg` +
                `  ${formatMs(timing.costP95Ms)} p95  control spread ${timing.controlSpreadMs.toFixed(2)} ms` +
                `  (${timing.pairs} pairs)${timing.resolved ? '' : '   below spread: not a result'}`
            );
          }
        }
      } finally {
        await context.close();
      }
    }

    const inert = results.filter((row) => row.inert);
    await writeFile(
      path.join(outputDir, 'surface-contrast.json'),
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          label: options.label,
          quality: options.quality,
          time: options.time,
          settleSeconds: options.settle,
          crop: options.crop,
          toggle: options.toggle,
          control: options.control,
          toggleKeys: options.toggleKeys,
          framePairs: options.framePairs,
          // Timing is at DPR 1 (the 1280x720 frames the pixel arm needs);
          // per-pixel layers cost less here than at the benchmark's DPR 2.
          deviceScaleFactor: 1,
          frameRateUncapped: options.framePairs > 0,
          baseUrl,
          // Pixel fractions do not depend on load, but readiness timing does.
          loadPerCore: Number((os.loadavg()[0] / os.cpus().length).toFixed(2)),
          results,
        },
        null,
        2
      )
    );
    if (options.toggle) {
      console.log(
        `\n${results.length - inert.length}/${results.length} scenes moved. ` +
          (inert.length
            ? `INERT in: ${inert.map((row) => `${row.scene}/${row.key}`).join(', ')}`
            : 'No exactly-zero readings.')
      );
    }
    console.log(`Frames and JSON: ${outputDir}`);
  } finally {
    await browser.close();
    stopPreview();
    await lock?.release();
  }
}

main().catch(async (error) => {
  stopPreview();
  await lock?.release();
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
});
