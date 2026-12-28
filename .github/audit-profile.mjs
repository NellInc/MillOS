import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { cpus, loadavg, release } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { withChromeLeakGuard } from '../scripts/lib/chrome-launch-args.mjs';
import { acquireCaptureLock } from '../scripts/lib/capture-lock.mjs';
import {
  assertMetalBrowserAdmission,
  assertHostedMetalCompositor,
} from '../scripts/lib/metal-browser-admission.mjs';
import { assertPreviewBuildIdentity } from '../scripts/lib/preview-build-identity.mjs';
import { classifyDiagnostics } from '../scripts/lib/diagnostics.mjs';

const scope = process.argv[2];
assert.ok(['startup', 'frames', 'weir'].includes(scope));
const options = { quality: 'low', output: 'test-results/audit-profile' };
const CONTENDED_LOAD_PER_CORE = 3;
// Reuse the exact live control/first walk, CPU and resource timing checks from
// scripts/run-performance-benchmark.mjs on the same sandboxed Metal browser.
function machineLoad() {
  const cores = cpus().length || 1;
  const [oneMinute, fiveMinute] = loadavg();
  return {
    cores,
    loadAverage1m: Number(oneMinute.toFixed(2)),
    loadAverage5m: Number(fiveMinute.toFixed(2)),
    loadPerCore: Number((oneMinute / cores).toFixed(2)),
    contendedThreshold: CONTENDED_LOAD_PER_CORE,
    contended: oneMinute / cores > CONTENDED_LOAD_PER_CORE,
  };
}

async function trackWorldStartup(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
  let cpu;
  await page.exposeFunction('sampleWorldCpu', () => {
    // CDP handles this asynchronously after the world marker. Retain sample
    // time so report readers can see the lag. ScriptDuration includes JS
    // callbacks as well as initial module evaluation on the renderer thread.
    cpu ??= cdp.send('Performance.getMetrics').then(({ metrics }) => {
      const values = Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
      return {
        sampledAtMs: (values.Timestamp - values.NavigationStart) * 1000,
        scriptCpuMs: values.ScriptDuration * 1000,
        taskCpuMs: values.TaskDuration * 1000,
      };
    });
  });
  await page.addInitScript(() => {
    performance.setResourceTimingBufferSize(5000);
    performance.addEventListener('resourcetimingbufferfull', () => {
      window.startupBufferFull = true;
    });
    window.addEventListener('millos:world-ready', () => void window.sampleWorldCpu(), {
      once: true,
    });
  });
  return async () => {
    const timing = await page.evaluate(() => {
      const worldReadyMs = performance.getEntriesByName('millos:world-ready', 'mark')[0]?.startTime;
      if (worldReadyMs == null || window.startupBufferFull) return null;
      const requests = [
        ...performance.getEntriesByType('navigation'),
        ...performance.getEntriesByType('resource'),
      ].filter((entry) => entry.responseEnd > 0 && entry.responseEnd <= worldReadyMs);
      const scripts = requests.filter((entry) => /\.m?js$/.test(new URL(entry.name).pathname));
      return {
        worldReadyMs,
        completedRequests: requests.length,
        transferredBytes: requests.reduce((total, entry) => total + entry.transferSize, 0),
        javaScriptTransferredBytes: scripts.reduce((total, entry) => total + entry.transferSize, 0),
        javaScript: scripts.map((entry) => new URL(entry.name).pathname),
      };
    });
    const sample = await cpu;
    await cdp.detach();
    if (!timing || !Number.isFinite(sample?.scriptCpuMs)) {
      throw new Error('Incomplete world startup timing or Resource Timing buffer overflow');
    }
    return { ...timing, ...sample };
  };
}

async function measurePlayerStartup(context, baseUrl, cache) {
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const report = {
    cache,
    load: machineLoad(),
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
  };
  page.on('console', (message) => {
    if (message.type() === 'error') report.consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => report.pageErrors.push(error.message));
  page.on('requestfailed', (request) => {
    report.failedRequests.push({ url: request.url(), error: request.failure()?.errorText });
  });
  page.on('response', (response) => {
    if (response.status() >= 400)
      report.failedRequests.push({ url: response.url(), error: String(response.status()) });
  });
  try {
    const worldTiming = await trackWorldStartup(page);
    await page.addInitScript(() => {
      const stats = (window.startupProbe = { framesOver50Ms: 0, longestFrameMs: 0 });
      let last;
      function tick(now) {
        if (last !== undefined) {
          const gap = now - last;
          if (gap > 50) stats.framesOver50Ms++;
          stats.longestFrameMs = Math.max(stats.longestFrameMs, gap);
        }
        last = now;
        if (!stats.walkMs) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
      window.addEventListener(
        'keydown',
        (event) => {
          if (event.code === 'KeyW') stats.inputMs = event.timeStamp;
        },
        true
      );
    });
    await page.goto(`${baseUrl}/?lang=en`, { waitUntil: 'commit', timeout: 60000 });
    // The cover can open on a complete but slow world. Measure the player's
    // actions there too, without granting that run a smooth startup pass.
    await page.waitForFunction(
      () =>
        (document.documentElement.dataset.millosStartupReady === 'true' ||
          document.documentElement.dataset.millosStartupDegraded === 'true') &&
        !document.querySelector('[data-millos-loading-cover]') &&
        performance.getEntriesByName('millos:loading-cover-cleared', 'mark').length > 0 &&
        !document.querySelector('[role="dialog"][aria-modal="true"] [role="progressbar"]'),
      null,
      { timeout: 180000 }
    );
    const order = page.getByRole('button', { name: /^Open the commitment:/ });
    await page.evaluate(() => {
      document.addEventListener(
        'click',
        (event) => {
          const button = event.target.closest('button[aria-label^="Open the commitment:"]');
          if (!button) return;
          window.startupProbe.orderClickMs = performance.now();
          window.startupProbe.order = button.getAttribute('aria-label');
        },
        true
      );
    });
    await order.click();
    const card = page.getByRole('region', { name: 'Your shift commitment' });
    await card.waitFor();
    report.orderOpenMs = await page.evaluate(() => performance.now());
    // First verified response to a player action, including automation latency.
    report.firstUsableControlMs = report.orderOpenMs;
    report.throughWorldReady = await worldTiming();
    await page.keyboard.press('Escape');
    await card.waitFor({ state: 'hidden' });
    await page.keyboard.press('v');
    await page.getByRole('button', { name: 'Use drag controls' }).click();
    await page.waitForFunction(() =>
      document.activeElement?.matches('canvas[data-millos-fps-entry]')
    );
    const origin = await page.evaluate(() => window.__MILLOS_RUNTIME__.cameraPosition());
    await page.keyboard.down('w');
    try {
      await page.waitForFunction(
        ([x, , z]) => {
          const [nextX, , nextZ] = window.__MILLOS_RUNTIME__.cameraPosition();
          if (Math.hypot(nextX - x, nextZ - z) < 0.05) return false;
          window.startupProbe.walkMs = performance.now();
          return true;
        },
        origin,
        { timeout: 10000 }
      );
    } finally {
      await page.keyboard.up('w');
    }
    const { quality, canvas } = await page.evaluate(() => {
      const { quality, canvas } = window.__MILLOS_RUNTIME__.snapshot();
      return { quality, canvas };
    });
    Object.assign(report, { quality, canvas, origin });
    if (quality !== options.quality) throw new Error('Unexpected graphics quality');
  } catch (error) {
    report.error = String(error);
  } finally {
    Object.assign(
      report,
      await page
        .evaluate(() => {
          const resources = performance.getEntriesByType('resource');
          const stats = window.startupProbe;
          const mark = (name) => performance.getEntriesByName(name, 'mark')[0]?.startTime ?? null;
          return {
            ...stats,
            firstFrameLoopMs: mark('millos:first-frame'),
            worldReadyMs: mark('millos:world-ready'),
            coverClearMs: mark('millos:loading-cover-cleared'),
            startupDegraded: document.documentElement.dataset.millosStartupDegraded === 'true',
            inputToWalkMs: stats.walkMs - stats.inputMs,
            startupReadyMs: mark('millos:startup-ready'),
            // A revalidated body can transfer headers. Chrome reports it as
            // 'cache' even when transferSize is nonzero (304 on Vite preview).
            cachedResources: resources.filter(
              (r) =>
                r.name.startsWith(location.origin + '/') &&
                r.decodedBodySize > 0 &&
                (r.deliveryType === 'cache' || r.transferSize === 0)
            ).length,
            transferredBytes: resources.reduce((sum, r) => sum + r.transferSize, 0),
          };
        })
        .catch(() => ({}))
    );
    await page.close();
  }
  report.loadEnd = machineLoad();
  const interactionPassed =
    !report.error &&
    report.orderClickMs > 0 &&
    Number.isFinite(report.inputToWalkMs) &&
    report.inputToWalkMs >= 0 &&
    !classifyDiagnostics(report).actionable.length &&
    (cache === 'cold' || report.cachedResources > 0);
  const passed =
    interactionPassed && !report.startupDegraded && Number.isFinite(report.startupReadyMs);
  const result = { ...report, interactionPassed, passed };
  console.log(JSON.stringify(result));
  await writeFile(
    path.join(options.output, `player-startup-${cache}.json`),
    JSON.stringify(result, null, 2) + '\n'
  );
  if (!passed) process.exitCode = 1;
}

const profile = {
  assembly: JSON.parse(await readFile('accepted.json', 'utf8')),
  platform: release(),
  cpu: cpus()[0].model,
  views: [],
  scope,
};
const record = () =>
  writeFile(path.join(options.output, 'profile.json'), JSON.stringify(profile, null, 2) + '\n');
const quiet = () => {
  const load = machineLoad();
  assert.ok(!load.contended, 'Load exceeded three per core');
  return load;
};
function distribution(values) {
  assert.ok(
    values.length && values.every((v) => Number.isFinite(v) && v >= 0),
    'Incomplete timing'
  );
  const sorted = values.toSorted((a, b) => a - b);
  const at = (q) => sorted[Math.ceil(q * sorted.length) - 1];
  return { count: values.length, median: at(0.5), p95: at(0.95), p99: at(0.99) };
}
const viewport = { width: 1280, height: 720 };
function returningUi() {
  if (window !== window.top) return;
  localStorage.setItem('millos-ui', JSON.stringify({ state: { hasSeenIntro: true }, version: 2 }));
  localStorage.setItem(
    'millos-audio',
    JSON.stringify({
      version: 2,
      muted: true,
      volume: 0,
      musicEnabled: false,
      musicVolume: 0,
      machineVolume: 0,
    })
  );
}
function startProbe() {
  const scenes = new Set();
  const observer = (window.__THREE_DEVTOOLS__ = new EventTarget());
  observer.addEventListener('observe', ({ detail }) => {
    if (detail?.isScene) scenes.add(detail);
  });
  window.findWeir = () => {
    for (const scene of scenes) {
      const found = scene.getObjectByName('canal-outlet-weir-craft');
      if (found) return found;
    }
  };
  window.findRiverWorld = () =>
    Array.from(scenes).find((scene) => scene.getObjectByName('junction-reflection-capture'));
}
async function bindRiver() {
  const runtime = window.__MILLOS_RUNTIME__;
  const scene = window.findRiverWorld();
  if (!scene) throw new Error('No mounted reflection receiver');
  const marker = scene.getObjectByName('junction-reflection-capture');
  const onBefore = scene.onBeforeRender;
  let viewer;
  scene.onBeforeRender = function (renderer, world, camera, target) {
    if (camera.isPerspectiveCamera && camera.layers.mask !== 1 << 29) viewer = camera;
    return onBefore.apply(this, arguments);
  };
  try {
    for (let i = 0; i < 120 && !viewer; i++) await new Promise(requestAnimationFrame);
  } finally {
    scene.onBeforeRender = onBefore;
  }
  if (!viewer) throw new Error('No active perspective camera');
  // Save the real river camera heading, so translating it does not change the lens or pitch.
  const origin = runtime.cameraPosition();
  const direction = viewer.getWorldDirection(viewer.position.clone()).multiplyScalar(40).toArray();
  // Historical second visible walk. Current light selection is always active.
  // Replay only the extra discovery work. Never change layers, materials or the draw list.
  function discoverLights() {
    const found = [];
    scene.traverseVisible((object) => {
      if (object.isLight && object.layers.test(viewer.layers)) found.push(object);
    });
    return found;
  }
  window.riverProbe = { marker, discoverLights, origin, direction };
  return {
    origin,
    direction,
    lights: discoverLights().length,
    marker: marker.userData.captures ?? 0,
  };
}
async function sampleWindow({ replay, duration }) {
  const runtime = window.__MILLOS_RUNTIME__;
  const river = window.riverProbe;
  const captures = [];
  const intervals = [];
  const next = () => new Promise(requestAnimationFrame);
  if (river) runtime.showBenchmarkScene('river');
  // A repeated, time-based 16 m sweep with identical phase in both arms.
  const phase = await next();
  function move(now) {
    if (!river) return;
    const [x, y, z] = river.origin;
    const [dx, dy, dz] = river.direction;
    const at = x + 8 * Math.sin(((now - phase) * 2 * Math.PI) / 4000);
    runtime.setCameraPose([at, y, z], [at + dx, y + dy, z + dz]);
  }
  let now = phase;
  do {
    now = await next();
    move(now);
  } while (now - phase < 2000);
  runtime.reset();
  const start = now;
  let previous = river?.marker.userData.captures ?? 0;
  let minX = Infinity,
    maxX = -Infinity;
  while (now - start < duration || (intervals.length < 150 && now - start < 90000)) {
    const last = now;
    now = await next();
    intervals.push(now - last);
    if (!river) continue;
    const data = river.marker.userData;
    if (data.error) throw new Error(data.error);
    if (data.captures > previous) {
      const capture = {
        index: data.captures,
        selectionMs: data.selectionCpuMs,
        submissionMs: data.lastCpuMs,
        triangles: data.triangles,
        selected: data.draws,
        calls: data.submittedCalls,
      };
      if (replay) {
        const t = performance.now();
        capture.lights = river.discoverLights().length;
        capture.extraWalkMs = performance.now() - t;
      }
      captures.push(capture);
      previous = data.captures;
    }
    const x = runtime.cameraPosition()[0];
    minX = Math.min(x, minX);
    maxX = Math.max(x, maxX);
    move(now);
  }
  const { sampleCount, p50FrameMs, p95FrameMs, p99FrameMs, averageFrameMs, framesOver50Ms } =
    runtime.framePacingSnapshot();
  return {
    replay,
    intervals,
    captures,
    span: river ? maxX - minX : null,
    frame: { sampleCount, p50FrameMs, p95FrameMs, p99FrameMs, averageFrameMs, framesOver50Ms },
  };
}
async function heldViews(page, view) {
  const frames = [];
  try {
    await page.evaluate((scene) => {
      const rt = window.__MILLOS_RUNTIME__;
      rt.showBenchmarkScene(scene);
      rt.holdFrame(true);
    }, view.scene);
    for (const label of ['native', 'repeat', 'walk']) {
      const clock = await page.evaluate((label) => {
        if (label === 'walk') window.riverProbe?.discoverLights();
        return window.__MILLOS_RUNTIME__.holdFrame(true);
      }, label);
      const png = await page.screenshot({
        path: path.join(options.output, view.quality + '-' + label + '.png'),
        scale: 'device',
      });
      const rgb = await sharp(png).removeAlpha().raw().toBuffer();
      frames.push({ clock, rgb });
    }
  } finally {
    await page.evaluate(() => window.__MILLOS_RUNTIME__.holdFrame(false));
  }
  const error = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
  const [a, b, c] = frames;
  assert.equal(a.clock, c.clock);
  const { channels } = await sharp(path.join(options.output, view.quality + '-native.png')).stats();
  assert.ok(channels[0].stdev > 5, 'Blank frame');
  view.held = {
    clock: a.clock,
    repeatMeanAbsoluteError: error(a.rgb, b.rgb),
    walkMeanAbsoluteError: error(b.rgb, c.rgb),
  };
}
async function settleWorld(page) {
  await page.waitForFunction(
    () => document.documentElement.dataset.millosStaticBatchesPending === '0',
    null,
    { timeout: 240000, polling: 400 }
  );
  await page.waitForTimeout(12000);
  await page.waitForFunction(
    () => document.documentElement.dataset.millosStaticBatchesPending === '0',
    null,
    { timeout: 240000, polling: 400 }
  );
}
async function measureView(browser, baseURL, quality) {
  const river = quality === 'high';
  const scene = river ? 'river' : 'overview';
  const view = {
    scene,
    quality,
    windows: [],
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
  };
  profile.views.push(view);
  const context = await browser.newContext({
    viewport: { width: 320, height: 240 },
    deviceScaleFactor: 2,
    reducedMotion: 'no-preference',
    colorScheme: 'dark',
    serviceWorkers: 'block',
  });
  try {
    const page = await context.newPage();
    await page.addInitScript(returningUi);
    if (river) await page.addInitScript(startProbe);
    page.on('pageerror', (e) => view.pageErrors.push(e.message));
    page.on('console', (message) => {
      if (message.type() === 'error') view.consoleErrors.push(message.text());
    });
    page.on('requestfailed', (r) =>
      view.failedRequests.push({ url: r.url(), error: r.failure()?.errorText })
    );
    const query = new URLSearchParams({
      benchmark: 'sun',
      operations: 'on',
      quality,
      art: 'on',
      motion: 'on',
      duration: '300',
      weather: 'clear',
      time: '12',
      scada: 'off',
      pa: 'off',
    });
    console.log('Loading', quality, scene, quiet());
    await page.goto(baseURL + '/?' + query, { waitUntil: 'domcontentloaded', timeout: 120000 });
    page.on('console', (message) => {
      if (message.type() === 'warning' && /shader preparation|startup/i.test(message.text()))
        console.log(message.text().slice(0, 145));
    });
    await page.waitForFunction(
      () =>
        window.__MILLOS_RUNTIME__?.ready &&
        document.documentElement.dataset.millosStartupReady === 'true' &&
        !document.querySelector('[data-millos-loading-cover]') &&
        performance.getEntriesByName('millos:loading-cover-cleared', 'mark').length > 0,
      null,
      { timeout: 480000 }
    );
    view.bootstrap = { viewport: page.viewportSize(), scene: 'sun' };
    await page.setViewportSize(viewport);
    assert.ok(
      await page.evaluate((scene) => window.__MILLOS_RUNTIME__.showBenchmarkScene(scene), scene)
    );
    await settleWorld(page);
    const describe = () =>
      page.evaluate(() => {
        const runtime = window.__MILLOS_RUNTIME__;
        const { quality, renderer, canvas, camera, sceneGraph } = runtime.snapshot();
        return {
          quality,
          renderer,
          canvas,
          camera,
          bootstrap: runtime.mode.benchmarkScene,
          motion: runtime.mode.motionCapture,
          objects: sceneGraph.objects,
        };
      });
    view.start = await describe();
    assert.equal(view.start.quality, quality);
    assert.equal(view.start.bootstrap, 'sun');
    const [x, y, z] = view.start.camera.position;
    assert.ok(
      river
        ? Math.abs(x - 34) + Math.abs(y - 16) + Math.abs(z + 118) < 0.25
        : Math.min(Math.abs(x + 55.2) + Math.abs(z - 123.3), Math.abs(x + 61) + Math.abs(z - 132)) <
            0.25,
      'Unexpected measured pose ' + JSON.stringify(view.start.camera)
    );
    assert.equal(view.start.canvas.cssWidth, viewport.width);
    assert.equal(view.start.canvas.cssHeight, viewport.height);
    assert.equal(view.start.motion, true);
    assert.match(view.start.renderer.adapter, /Metal/i);
    assert.doesNotMatch(view.start.renderer.adapter, /swiftshader|software/i);
    if (river) {
      view.river = await page.evaluate(bindRiver);
      assert.ok(view.river.lights > 0);
      console.log('Viewer', view.river);
    }
    // Four interleaved pairs. Overview is a native reference only and has no eligible reflection.
    for (const replay of river
      ? [true, false, false, true, true, false, false, true]
      : [false, false, false, false]) {
      const before = quiet();
      const result = await page.evaluate(sampleWindow, { replay, duration: 30000 });
      const after = quiet();
      const w = { before, after, ...result };
      view.windows.push(w);
      await record();
      assert.ok(w.frame.sampleCount >= 100 && w.intervals.length >= 100, 'Too few rendered frames');
      w.rafMs = distribution(w.intervals);
      assert.ok(
        [w.frame.p50FrameMs, w.frame.p95FrameMs, w.frame.p99FrameMs, w.frame.averageFrameMs].every(
          (n) => Number.isFinite(n) && n > 0
        )
      );
      if (river) {
        assert.ok(w.span > 14 && w.captures.length >= 10, 'No moving river capture sequence');
        assert.ok(
          w.captures.every(
            (c) =>
              c.calls > 0 &&
              c.selected > 0 &&
              c.selected <= 96 &&
              c.triangles > 0 &&
              c.triangles <= 180000
          )
        );
        w.selectionMs = distribution(w.captures.map((c) => c.selectionMs));
        w.submissionMs = distribution(w.captures.map((c) => c.submissionMs));
        if (replay) {
          assert.ok(w.captures.every((c) => c.lights > 0));
          w.extraWalkMs = distribution(w.captures.map((c) => c.extraWalkMs));
        }
      }
      console.log(
        quality,
        replay ? 'extra walk' : 'native',
        w.frame,
        w.selectionMs,
        w.submissionMs,
        w.extraWalkMs
      );
    }
    view.end = await describe();
    assert.equal(view.end.quality, quality);
    assert.deepEqual(view.start.canvas, view.end.canvas);
    await heldViews(page, view);
    await record();
    console.log('Held frames', view.held);
    assert.deepEqual(classifyDiagnostics(view).actionable, []);
  } catch (e) {
    const page = context.pages()[0];
    view.diagnostic = await page
      ?.evaluate(() => ({
        ready: document.documentElement.dataset.millosStartupReady,
        degraded: document.documentElement.dataset.millosStartupDegraded,
        world: document.documentElement.dataset.millosWorldReady,
        batches: document.documentElement.dataset.millosStaticBatchesPending,
        frame: window.__MILLOS_RUNTIME__?.framePacingSnapshot(),
        cover: !!document.querySelector('[data-millos-loading-cover]'),
      }))
      .catch(() => null);
    console.log('Frame diagnostic', JSON.stringify(view.diagnostic)?.slice(0, 1500));
    throw e;
  } finally {
    await context.close();
    await record();
  }
}
// Inspect actual mounts on both verified assemblies. Animation phases can differ
// between pages, so this is a framing and material check, not a timing contrast.
async function captureWeir(browser, url, label) {
  const context = await browser.newContext({
    viewport: { width: 320, height: 240 },
    deviceScaleFactor: 2,
    reducedMotion: 'no-preference',
    colorScheme: 'dark',
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  try {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.addInitScript(returningUi);
    await page.addInitScript(startProbe);
    await page.goto(
      url +
        '/?benchmark=sun&operations=on&quality=medium&art=on&motion=off&weather=clear&time=12&scada=off&pa=off',
      { waitUntil: 'domcontentloaded', timeout: 120000 }
    );
    page.on('console', (message) => {
      if (message.type() === 'warning' && /shader preparation|startup/i.test(message.text()))
        console.log(message.text().slice(0, 145));
    });
    await page.waitForFunction(
      () =>
        window.__MILLOS_RUNTIME__?.ready &&
        document.documentElement.dataset.millosStartupReady === 'true' &&
        !document.querySelector('[data-millos-loading-cover]'),
      null,
      { timeout: 480000 }
    );
    await page.setViewportSize(viewport);
    await page.evaluate(() =>
      window.__MILLOS_RUNTIME__.setCameraPose([-104, 10, -136], [-118, 0, -120])
    );
    await settleWorld(page);
    const data = await page.evaluate(() => {
      const rt = window.__MILLOS_RUNTIME__;
      rt.holdFrame(true);
      const { camera, canvas, quality, renderer } = rt.snapshot();
      const mount = window.findWeir();
      if (!mount) throw new Error('Missing mounted canal weir');
      const materials = [];
      mount.traverse((o) => {
        if (!o.isMesh || !o.geometry.name.startsWith('canal-outlet-weir-')) return;
        materials.push({
          part: o.geometry.name,
          count: o.geometry.attributes.position.count,
          material: o.material.type,
          cast: o.castShadow,
          receive: o.receiveShadow,
        });
      });
      return { camera, canvas, quality, adapter: renderer.adapter, materials };
    });
    assert.equal(data.quality, 'medium');
    assert.match(data.adapter, /metal/i);
    assert.ok(data.materials.some((m) => m.part === 'canal-outlet-weir-lens' && m.count === 36));
    const pathName = path.join(options.output, 'weir-' + label + '.png');
    await page.screenshot({ path: pathName, scale: 'device' });
    assert.ok((await sharp(pathName).stats()).channels[0].stdev > 5);
    assert.deepEqual(errors, []);
    console.log('Weir', label, data);
    return data;
  } finally {
    await context.close();
  }
}
async function compareWeir(browser, base, baseURL) {
  const reference = JSON.parse(await readFile('reference/accepted.json', 'utf8'));
  const dir = path.resolve('reference/dist');
  const previewMain = await preview({
    root: process.cwd(),
    base,
    build: { outDir: dir },
    preview: { host: '127.0.0.1', port: 4399, strictPort: true },
  });
  try {
    const url = 'http://127.0.0.1:4399' + base.slice(0, -1);
    await assertPreviewBuildIdentity(url, dir);
    const before = await captureWeir(browser, url, 'main');
    const after = await captureWeir(browser, baseURL, 'candidate');
    profile.weir = { reference, before, after };
    assert.deepEqual(before, after);
  } finally {
    await new Promise((r) => previewMain.httpServer.close(r));
  }
}

const root = process.cwd();
const lock = await acquireCaptureLock('audit-profile', { root });
let server, browser;
try {
  await mkdir(options.output, { recursive: true });
  const html = await readFile('dist/index.html', 'utf8');
  const base = html.match(/src="([^"]*\/)assets\/main-[^"]+\.js"/)?.[1];
  assert.ok(base);
  const baseURL = 'http://127.0.0.1:4398' + base.slice(0, -1);
  server = await preview({
    root,
    base,
    build: { outDir: path.resolve('dist') },
    preview: { host: '127.0.0.1', port: 4398, strictPort: true },
  });
  profile.identity = await assertPreviewBuildIdentity(baseURL, path.resolve('dist'));
  assertHostedMetalCompositor({
    metalRenderer: true,
    softwareRenderer: false,
    localMetalDist: false,
    platform: process.platform,
    githubActions: process.env.GITHUB_ACTIONS,
  });
  browser = await chromium.launch({
    channel: 'chromium',
    headless: true,
    chromiumSandbox: true,
    ignoreDefaultArgs: ['--enable-unsafe-swiftshader'],
    args: withChromeLeakGuard([
      '--enable-automation',
      '--mute-audio',
      '--enable-gpu',
      '--use-gl=angle',
      '--use-angle=metal',
      '--disable-gpu-compositing',
    ]),
  });
  const session = await browser.newBrowserCDPSession();
  const { gpu } = await session.send('SystemInfo.getInfo');
  const { arguments: args } = await session.send('Browser.getBrowserCommandLine');
  await session.detach();
  assert.ok(
    !args.some((arg) =>
      [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-seccomp-filter-sandbox',
        '--enable-unsafe-swiftshader',
      ].includes(arg)
    )
  );
  assertMetalBrowserAdmission(gpu, args, true);
  Object.assign(profile, {
    browser: browser.version(),
    gpu: gpu.auxAttributes.glRenderer,
    webgl: gpu.featureStatus.webgl,
    sandboxed: gpu.auxAttributes.sandboxed,
    compositor: gpu.featureStatus.gpu_compositing,
  });
  console.log(profile);
  await record();
  if (scope === 'startup') {
    // A separate ordinary Low, 1x visit, as in Returning player. No camera
    // override, no manual fallback and no change to the strict ready gate.
    const context = await browser.newContext({
      viewport,
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
      colorScheme: 'dark',
    });
    try {
      await context.addInitScript((tier) => {
        if (window !== window.top) return;
        localStorage.clear();
        localStorage.setItem(
          'millos-ui',
          JSON.stringify({ state: { hasSeenIntro: true }, version: 2 })
        );
        localStorage.setItem(
          'millos-graphics',
          JSON.stringify({ state: { graphics: { quality: tier } }, version: 7 })
        );
        localStorage.setItem(
          'millos-audio',
          JSON.stringify({
            version: 2,
            muted: true,
            volume: 0,
            musicEnabled: false,
            musicVolume: 0,
            machineVolume: 0,
          })
        );
      }, options.quality);
      for (const cache of ['cold', 'warm']) await measurePlayerStartup(context, baseURL, cache);
    } finally {
      await context.close();
    }
  }
  if (scope === 'frames')
    for (const quality of ['low', 'medium', 'high']) await measureView(browser, baseURL, quality);
  if (scope === 'weir') await compareWeir(browser, base, baseURL);
  profile.passed = !process.exitCode;
} catch (e) {
  profile.error = String(e);
  throw e;
} finally {
  try {
    await record();
    await browser?.close();
    if (server) await new Promise((r) => server.httpServer.close(r));
  } finally {
    await lock.release();
  }
}
