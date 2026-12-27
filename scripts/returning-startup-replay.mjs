// Diagnostic branch only. No save checks, deployment or claims on the main streak.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { loadavg } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { preview } from "vite";
import { acquireCaptureLock } from "./lib/capture-lock.mjs";
import {
  platformGpuArgs,
  withChromeLeakGuard,
} from "./lib/chrome-launch-args.mjs";
import {
  beforeDeadline,
  deploymentBase,
  prepareReturningVisit,
  readReturningStartup,
} from "./lib/returning-player.mjs";

const trial = process.env.TRIAL;
const base = deploymentBase(await readFile("dist/index.html", "utf8"));
const info = JSON.parse(await readFile("dist/build-info.json", "utf8"));
assert.ok(info.buildId.endsWith(process.env.ORIGINAL.slice(0, 12)));
const lock = await acquireCaptureLock("returning-startup-replay");
let server;
async function visit(useStoredLow) {
  const variant = useStoredLow ? "saved-low" : "query-only";
  const report = {
    trial,
    variant,
    info,
    errors: [],
    samples: [],
    missed: false,
    opened: false,
  };
  const save = () =>
    writeFile("trace/" + variant + ".json", JSON.stringify(report, null, 2));
  const browser = await chromium.launch({
    headless: true,
    chromiumSandbox: true,
    channel: "chromium",
    args: withChromeLeakGuard([
      "--mute-audio",
      ...platformGpuArgs(),
      "--enable-gpu",
      "--disable-gpu-compositing",
    ]),
  });
  try {
    report.browser = browser.version();
    assert.equal(report.browser, "151.0.7922.34");
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      locale: "en-GB",
      serviceWorkers: "allow",
    });
    await context.addInitScript({
      content:
        "(" +
        prepareReturningVisit.toString() +
        ")();" +
        (useStoredLow ? "" : "localStorage.removeItem('millos-graphics');"),
    });
    await context.addInitScript(() => {
      const trace = (window.millTimeline = {
        frames: 0,
        last: 0,
        longestGap: 0,
        events: [],
        longTasks: [],
      });
      const frame = () => {
        const now = performance.now(),
          gap = now - trace.last;
        if (gap > 2000)
          trace.events.push(["gap", Math.round(now), Math.round(gap)]);
        trace.last = now;
        trace.longestGap = Math.max(trace.longestGap, gap);
        trace.frames++;
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      for (const name of [
        "visibilitychange",
        "webglcontextlost",
        "webglcontextrestored",
      ]) {
        document.addEventListener(
          name,
          () =>
            trace.events.push([
              name,
              Math.round(performance.now()),
              document.visibilityState,
            ]),
          true,
        );
      }
      new PerformanceObserver((list) => {
        for (const item of list.getEntries())
          if (item.duration > 250)
            trace.longTasks.push([
              Math.round(item.startTime),
              Math.round(item.duration),
            ]);
      }).observe({ type: "longtask", buffered: true });
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => report.errors.push(String(e)));
    page.on("crash", () => report.errors.push("crash"));
    const url = "http://127.0.0.1:4397" + base + "?quality=low";
    console.log("Starting", trial, variant, report.browser, info.buildId);
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 180000 });
    const start = Date.now();
    let previous = "";
    const deadline = start + 480000;
    while (Date.now() < deadline) {
      const sample = await beforeDeadline(
        page.evaluate(readReturningStartup),
        deadline,
        "replay observation",
      );
      const metrics = await beforeDeadline(
        page.evaluate(() => {
          const t = window.millTimeline;
          return {
            frames: t.frames,
            last: t.last,
            quality: JSON.parse(localStorage.getItem("millos-graphics"))?.state
              ?.graphics?.quality,
            buttons: Array.from(
              document.querySelectorAll("[data-millos-loading-cover] button"),
              (b) => b.textContent.trim(),
            ),
            stage: document
              .querySelector("[data-millos-loading-cover] [role=progressbar]")
              ?.getAttribute("aria-valuenow"),
          };
        }),
        deadline,
        "replay metrics",
      );
      const ms = Date.now() - start;
      const row = { ms, ...sample, ...metrics, load: loadavg() };
      report.samples.push(row);
      const stage = JSON.stringify([
        sample.progress,
        sample.action,
        metrics.quality,
        sample.covered,
      ]);
      if (stage !== previous)
        console.log(
          variant,
          ms,
          metrics.quality,
          sample.progress,
          sample.action,
        );
      previous = stage;
      if (ms > 300000 && !report.missed) {
        report.missed = true;
        console.log("Past original limit", variant, JSON.stringify(row));
        await save();
      }
      if (sample.action === "Open loaded scene (slow)") {
        await page
          .getByRole("button", { name: sample.action, exact: true })
          .click({ timeout: 10000 })
          .catch(() => {});
      }
      if (
        !sample.covered &&
        (await page.getByTestId("game-interface").isVisible())
      ) {
        report.opened = true;
        report.ms = Date.now() - start;
        break;
      }
      if (report.samples.length % 10 === 1) await save();
      await sleep(1000);
    }
    report.timeline = await beforeDeadline(
      page.evaluate(() => window.millTimeline),
      Date.now() + 30000,
      "timeline",
    );
    console.log(
      "Observed",
      variant,
      report.ms,
      report.opened,
      report.missed,
      report.timeline.longestGap,
    );
    assert.deepEqual(report.errors, []);
  } catch (e) {
    report.failure = String(e);
    throw e;
  } finally {
    await save();
    await browser.close();
  }
}
try {
  await mkdir("trace", { recursive: true });
  server = await preview({
    base,
    build: { outDir: "dist" },
    preview: { host: "127.0.0.1", port: 4397, strictPort: true },
  });
  for (const low of trial === "420" ? [false, true] : [true, false])
    await visit(low);
} finally {
  try {
    await server?.close();
  } finally {
    await lock.release();
  }
}
