import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { decodeRGB } from '../refine-authored-png.mjs';
import { observeCompletedWorldFrame } from './world-presentation.mjs';

// The controls and the 3D model are painted separately. The slider can be
// usable while the entire upper pane is blank. Count only the unobstructed
// interior, well clear of the sheet's border, shadow and scroll area.
export function inspectionCoverage(png) {
  const { raw, width, height } = decodeRGB(png);
  const margin = 16;
  const bottom = Math.floor(height / 2) - margin;
  const start = 3 * (margin * width + margin);
  let varied = 0;
  for (let y = margin; y < bottom; y++) {
    for (let x = margin; x < width - margin; x++) {
      const i = 3 * (y * width + x);
      if (
        Math.abs(raw[i] - raw[start]) > 6 ||
        Math.abs(raw[i + 1] - raw[start + 1]) > 6 ||
        Math.abs(raw[i + 2] - raw[start + 2]) > 6
      )
        varied++;
    }
  }
  return varied / ((width - 2 * margin) * (bottom - margin));
}

// Use the already verified world, renderer and sandbox. Only placement uses
// the existing capture rig. Admission, walking, aiming and the answers are
// ordinary player gestures, with no pointer lock, store changes or synthetic UI.
export async function checkWalk(page, layoutSource, output) {
  const anchor = layoutSource.match(
    /rollerMills:\s*\[\s*\{\s*id:\s*'([^']+)',\s*position:\s*(\[[^\]]+\])/
  );
  assert.ok(anchor, 'The first working roller mill needs an installed position');
  const [x, y, z] = JSON.parse(anchor[2]);
  const camera = () => page.evaluate(() => window.__MILLOS_RUNTIME__.snapshot().camera);
  const lens = async () => {
    const frame = await page.evaluate(observeCompletedWorldFrame, 12000);
    assert.ok(frame.observed, frame.reason);
    assert.ok(
      await page.evaluate(() =>
        document.activeElement?.matches('canvas[data-millos-fps-entry="true"]')
      ),
      'Walk controls must have keyboard focus'
    );
    return { heading: frame.camera.quaternion, projection: frame.camera.projection };
  };
  const shot = (name) => page.screenshot({ path: path.join(output, name + '.png') });
  const nextFrames = (count) =>
    page.evaluate(
      (n) =>
        new Promise((resolve) => {
          const step = () => (--n ? requestAnimationFrame(step) : resolve());
          requestAnimationFrame(step);
        }),
      count
    );
  // A walk has weight (D-331): the body runs on for about a quarter of a second
  // after the key is up, then stands exactly still. This place isn't rounded.
  const standStill = () =>
    page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          let place = '';
          let still = 0;
          let looks = 0;
          const look = () => {
            const now = window.__MILLOS_RUNTIME__.cameraPosition().join();
            still = now === place ? still + 1 : 0;
            place = now;
            if (still === 3) resolve();
            else if (++looks === 300) reject(new Error('The walker never came to rest'));
            else requestAnimationFrame(look);
          };
          requestAnimationFrame(look);
        })
    );
  const press = (key) => page.keyboard.press(key);
  const checkMap = async (level) => {
    await press('g');
    const marker = page.locator(`[data-walk-map="${level}"] [data-testid="mini-map-player"]`);
    await marker.waitFor();
    await nextFrames(3);
    assert.equal(await button('Show production target tracker').count(), 0);
    assert.equal(await page.getByRole('region', { name: 'Production target tracker' }).count(), 0);
    assert.ok(
      await marker.evaluate((arrow) => {
        const player = arrow.getBoundingClientRect();
        const chart = arrow.ownerSVGElement.getBoundingClientRect();
        return (
          player.left >= chart.left &&
          player.right <= chart.right &&
          player.top >= chart.top &&
          player.bottom <= chart.bottom &&
          chart.left >= 0 &&
          chart.right <= innerWidth &&
          chart.top >= 0 &&
          chart.bottom <= innerHeight
        );
      }),
      'The player and heading must be visible on the ' + level + ' map'
    );
    await shot('walk-map-' + level);
    await press('g');
    await marker.waitFor({ state: 'detached' });
  };
  const button = (name) => page.getByRole('button', { name, exact: true });
  const look = page.getByText(/^Look inside /);
  const preferences = () =>
    page.evaluate(() =>
      ['millos-graphics', 'millos-pa', 'millos-autonomous-simulation'].map((name) =>
        localStorage.getItem(name)
      )
    );
  const stored = await preferences();
  const orbit = await camera();
  await press('v');
  await button('Use drag controls').waitFor();
  await shot('walk-entry');
  await press('Enter');
  await page.waitForFunction(
    () =>
      !document.pointerLockElement &&
      document.activeElement?.matches('canvas[data-millos-fps-entry="true"]')
  );
  await nextFrames(3);
  const entered = await camera();
  assert.equal(entered.fov, 75, 'The orbit or benchmark must not retake the lens on entry');
  assert.ok(entered.position[1] < orbit.position[1], 'The player must start on the ground');
  await page.evaluate(
    ([x, y, z]) => {
      window.__MILLOS_RUNTIME__.setCameraPose([x, y + 1.7, z + 3.8], [x, y + 1.15, z]);
    },
    [x, y, z]
  );
  await look.waitFor();
  const start = await camera();
  await page.keyboard.down('w');
  try {
    await nextFrames(5);
  } finally {
    await page.keyboard.up('w');
  }
  await standStill();
  const walked = await camera();
  assert.ok(start.position[2] > walked.position[2], 'W should approach the casing');
  // FOOT_SIGHT_NEAR (D-232): closer than the 0.24 m an instrument asks for.
  assert.equal(walked.near, 0.2, 'Keep the close guard in front of the lens');
  await look.waitFor();
  await shot('walk-mill');
  await checkMap('hall');
  const eye = await lens();
  await press('e');
  await button('Grind middlings into flour').click();
  assert.equal(await button('Next').isDisabled(), true);
  assert.equal(await button('Show production target tracker').isVisible(), false);
  await button('Shear the grain open').click();
  await button('Next').click();
  await page.waitForFunction(
    (id) =>
      window.jevObservedThree.some(
        (scene) => scene.isScene && scene.getObjectByName('machine-inspection-' + id)?.visible
      ),
    anchor[1]
  );
  await nextFrames(2);
  const section = await camera();
  assert.ok(section.fov < walked.fov, 'The cutaway should frame the rolls');
  const mechanism = (machine = anchor[1]) =>
    page.evaluate((id) => {
      const group = window.jevObservedThree
        .find((scene) => scene.isScene && scene.getObjectByName('machine-inspection-' + id))
        .getObjectByName('machine-inspection-' + id);
      const sample = { phase: group.userData.phase, fill: group.userData.fill };
      group.traverse((mesh) => {
        if (mesh.isInstancedMesh && mesh.visible) sample.kernels = mesh.count;
        else if (mesh.isMesh && mesh.position.z !== 0)
          sample[mesh.position.z > 0 ? 'front' : 'back'] = mesh.rotation.x;
      });
      return sample;
    }, machine);
  const live = await mechanism();
  const dial = page.getByRole('slider', { name: 'Turn the model' });
  await dial.press('End');
  await nextFrames(3);
  const model = await mechanism();
  assert.ok(Math.abs(model.front + 5 * Math.PI) < 1e-6);
  assert.ok(Math.abs(model.back - 2 * Math.PI) < 1e-6);
  assert.equal(model.kernels, 70);
  assert.equal(model.phase, live.phase, 'The sample must not advance the paused plant');
  await shot('walk-rolls');
  await button('Next').click();
  await nextFrames(3);
  assert.deepEqual(await mechanism(), live, 'Changing stage hands the model back to the mill');
  await dial.press('ArrowRight');
  await dial.press('ArrowRight');
  await dial.press('ArrowRight');
  await nextFrames(3);
  await shot('walk-differential');
  await button('Reset the model').click();
  await nextFrames(3);
  assert.deepEqual(await mechanism(), live, 'Reset hands the model back to the mill');
  await button('The front roll, nearer you').click();
  await button('Next').click();
  await button('Finish').click();
  await look.waitFor();
  await nextFrames(3);
  const resumed = await camera();
  assert.deepEqual(resumed, walked, 'Finishing a cutaway must return the walking lens');
  assert.deepEqual(await lens(), eye, 'Finish must restore heading and crop');
  const { width, height } = page.viewportSize();
  await page.mouse.click(width / 2, height / 2);
  await button('Shear the grain open').waitFor();
  await press('Escape');
  await look.waitFor();
  await nextFrames(3);
  assert.deepEqual(await lens(), eye, 'Escape must restore heading and crop');
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.down();
  // 77 degrees: past the end of the bank of three mills (D-220), 4.7 m from its middle.
  await page.mouse.move(width / 2 + 360, height / 2, { steps: 5 });
  await page.mouse.up();
  await look.waitFor({ state: 'hidden' });
  assert.equal(await button('Shear the grain open').count(), 0);
  const turned = await lens();
  await press('Escape');
  await page.waitForFunction(
    () => document.querySelector('canvas[data-millos-fps-entry]')?.style.cursor !== 'grab'
  );
  await nextFrames(3);
  assert.deepEqual(await camera(), orbit, 'Exit must return to the original view');
  await press('v');
  await button('Use drag controls').click();
  await nextFrames(3);
  // V goes back to the last place stood (D-208), the same way round and with the walking lens.
  assert.deepEqual(await camera(), walked, 'A second walk goes on where the first was left');
  const back = await lens();
  // 1 for the same heading. Saved as two angles, it comes back with other last digits.
  const alike = Math.abs(turned.heading.reduce((sum, part, i) => sum + part * back.heading[i], 0));
  assert.ok(alike > 1 - 1e-9, 'A second walk looks the way the first was left: ' + alike);
  // The other three machine classes use different floor levels, sight
  // lines and mechanisms. Check one installed example of each in this walk.
  const place = (position, target) =>
    page.evaluate(([p, t]) => window.__MILLOS_RUNTIME__.setCameraPose(p, t), [position, target]);
  const installed = (id) => {
    const line = layoutSource.split('\n').find((s) => s.includes("id: '" + id + "', position:"));
    assert.ok(line, 'No installation for ' + id);
    return JSON.parse(line.match(/position:\s*(\[[^\]]+\])/)[1]);
  };
  const failures = [];
  await place([27.36, 1.68, 137.6], [30, 1.68, 110]);
  await nextFrames(3);
  await checkMap('yard');
  const readGlass = async (kind, id, title, depth, unit, height = 1.7) => {
    const [x, , z] = installed(id);
    const position = [x, height, z + depth];
    await place(position, [x, height, z]);
    const key = 'local-' + kind + ':' + id;
    const pane = await page.waitForFunction((key) => {
      for (const scene of window.jevObservedThree) {
        if (!scene.isScene) continue;
        const face = scene.getObjectByName(key);
        if (!face?.parent?.visible || !face.material.emissiveMap) continue;
        face.geometry.computeBoundingSphere();
        return face.localToWorld(face.geometry.boundingSphere.center.clone()).toArray();
      }
      return null;
    }, key);
    await place(position, await pane.jsonValue());
    await pane.dispose();
    const instrument = page.getByRole('region', { name: title, exact: true });
    await instrument.waitFor();
    const reading = await instrument.innerText();
    assert.match(reading, /simulation/i);
    assert.ok(reading.includes(unit), reading);
    await page.getByText('Open SCADA controls', { exact: true }).waitFor();
    await shot('walk-' + kind + '-instrument');
    return reading;
  };
  // Retain each view even if one of the other installations fails.
  const checkGlass = async (...args) => {
    try {
      return await readGlass(...args);
    } catch (error) {
      await shot('walk-' + args[0] + '-instrument-failure');
      failures.push(args[1] + ': ' + error.message);
    }
  };
  const millReading = await checkGlass('mill', anchor[1], 'RM101', 1.85, 't/h');
  const visit = async (id, height = 1.7) => {
    const [x, , z] = installed(id);
    await place(id.startsWith('silo-') ? [x + 8, height, z] : [x, height, z + 3.8], [x, height, z]);
    await nextFrames(3);
    await look.waitFor();
    await press('e');
    await button('Close').waitFor();
    await nextFrames(3);
    return mechanism(id);
  };
  const stageThree = async (answer) => {
    await button(answer).click();
    await button('Next').click();
    await button('Next').click();
    assert.equal(await button('Next').isDisabled(), true);
  };
  const silo = await visit('silo-0');
  const level = Math.round(silo.fill * 10) * 10;
  await button('About ' + level + '% full').click();
  assert.equal(await button('Next').isEnabled(), true);
  await shot('walk-silo');
  await button('Close').click();
  await nextFrames(3);

  const packingReading = await checkGlass('packer', 'packer-0', 'Line 1', 2.6, 'bar');
  await visit('packer-0');
  await stageThree('The buffer hopper above the gate');
  const gate = page.getByRole('slider', { name: 'Cycle the model gate' });
  await gate.click();
  await nextFrames(3);
  assert.equal((await mechanism('packer-0')).kernels, 70);
  assert.equal(await gate.getAttribute('aria-valuetext'), 'Flour flowing');
  await shot('walk-packer');
  await page.setViewportSize({ width: 390, height: 844 });
  await nextFrames(6);
  const resized = inspectionCoverage(await shot('walk-packer-resized'));
  await gate.scrollIntoViewIfNeeded();
  assert.ok(
    await gate.evaluate((slider) => {
      const r = slider.getBoundingClientRect();
      return (
        r.left >= 0 && r.right <= innerWidth && r.top >= innerHeight / 2 && r.bottom <= innerHeight
      );
    }),
    'The narrow lesson must keep its model and gate control in separate halves'
  );
  assert.equal(await gate.getAttribute('aria-valuetext'), 'Flour flowing');
  const narrow = inspectionCoverage(await shot('walk-packer-narrow'));
  // Keep the untouched screenshots above authoritative. On the same frame
  // layout, compare the old fully opaque sheet, then restore production CSS.
  // A compositor that handles both correctly need not reproduce the defect.
  const sheet = page.getByRole('dialog').filter({ has: gate }).locator(':scope > div');
  const savedStyle = await sheet.getAttribute('style');
  let opaque;
  try {
    await sheet.evaluate((el) => (el.style.backgroundColor = '#0b1923'));
    await nextFrames(3);
    opaque = inspectionCoverage(await shot('walk-packer-opaque-control'));
    if (opaque <= 0.1) {
      await sheet.evaluate((el) => (el.style.height = 'calc(50dvh - 80px)'));
      await nextFrames(3);
      await shot('walk-packer-height-control');
    }
  } finally {
    await sheet.evaluate((el, style) => {
      if (style === null) el.removeAttribute('style');
      else el.setAttribute('style', style);
    }, savedStyle);
  }
  await nextFrames(3);
  const restored = inspectionCoverage(await shot('walk-packer-restored'));
  if (!(restored > 0.1)) failures.push('Restoring the lesson left the model blank: ' + restored);
  if (!(resized > 0.1 && narrow > 0.1)) {
    failures.push('Packing model missing above the lesson: ' + JSON.stringify({ resized, narrow }));
    const frame = await page.evaluate(observeCompletedWorldFrame, 12000);
    const viewport = await page.evaluate(() => ({
      size: [innerWidth, innerHeight],
      scroll: [scrollX, scrollY],
      stack: document.elementsFromPoint(195, 200).map((el) => ({
        tag: el.tagName,
        name: el.className,
        rect: el.getBoundingClientRect().toJSON(),
        scroll: [el.scrollLeft, el.scrollTop],
        background: getComputedStyle(el).backgroundColor,
      })),
    }));
    await writeFile(path.join(output, 'walk-resize.json'), JSON.stringify({ frame, viewport }));
    await nextFrames(10);
    await shot('walk-packer-late');
  }
  await page.setViewportSize({ width, height });
  await nextFrames(6);
  await gate.press('End');
  await nextFrames(3);
  assert.equal((await mechanism('packer-0')).kernels, undefined);
  await button('Close').click();
  await nextFrames(3);

  // Look from the two mapped approaches, not from an orbit camera already
  // facing the section. The nests are behind a solid wall from the west.
  const inspectFarm = async (name, position, target, prompt, answer) => {
    await place(position, target);
    await page.getByText(prompt, { exact: true }).waitFor();
    await nextFrames(3);
    if (name === 'windmill') await checkMap('farm');
    const before = await camera();
    const view = await lens();
    await press('e');
    await button(answer).waitFor();
    await nextFrames(3);
    assert.notDeepEqual(
      (await camera()).position,
      before.position,
      name + ' must face the section'
    );
    await shot('walk-' + name);
    if (name === 'windmill') {
      await page.setViewportSize({ width: 568, height: 320 });
      await nextFrames(6);
      const slider = page.getByRole('slider', { name: 'Turn the sails' });
      await slider.scrollIntoViewIfNeeded();
      assert.ok(
        await slider.evaluate((control) => {
          const panel = control.closest('[role="dialog"]').firstElementChild;
          const area = control.closest('.walk-reading').getBoundingClientRect();
          const label = control.parentElement.getBoundingClientRect();
          const r = control.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return (
            panel.scrollHeight === panel.clientHeight &&
            panel.scrollWidth === panel.clientWidth &&
            label.top >= area.top &&
            r.bottom <= area.bottom &&
            r.height >= 44 &&
            hit === control
          );
        }),
        'A short screen must fit the sail control and its label without scrolling the footer'
      );
      await shot('walk-windmill-landscape');
    }
    await button(answer).click();
    await button('Next').click();
    if (name === 'windmill') {
      await page.setViewportSize({ width: 390, height: 844 });
      await nextFrames(6);
      const sails = page.getByRole('slider', { name: 'Turn the sails' });
      const transmission = () =>
        page.evaluate(() => {
          const scene = window.jevObservedThree.find(
            (s) => s.isScene && s.getObjectByName('windmill-interior')
          );
          const part = (name) => scene.getObjectByName('windmill-' + name);
          return {
            crown: part('crown').rotation.x,
            shaft: part('upright').rotation.y,
            runner: part('runner').rotation.y,
            nut: part('stone-nut').rotation.y,
            kernel: Array.from(part('grain').instanceMatrix.array.slice(12, 15)),
          };
        });
      const natural = await transmission();
      await sails.press('End');
      await nextFrames(3);
      const turned = await transmission();
      assert.equal(turned.crown, -Math.PI / 2);
      assert.equal(turned.shaft, 1.5 * Math.PI);
      assert.equal(turned.runner, -6 * Math.PI);
      assert.equal(turned.nut, turned.runner);
      await sails.press('ArrowLeft');
      await nextFrames(3);
      assert.notDeepEqual((await transmission()).kernel, turned.kernel);
      await shot('walk-windmill-feed');
      await button('Return to wind power').click();
      await nextFrames(3);
      assert.deepEqual(await transmission(), natural);
      await button('Next').click();
      await button('Bed stone').waitFor();
      await sails.press('ArrowRight');
      await nextFrames(3);
      assert.ok(Math.abs((await transmission()).runner + Math.PI / 15) < 1e-8);
      await shot('walk-windmill-stones');
      await page.setViewportSize({ width, height });
      await nextFrames(6);
      await button('Bed stone').click();
      await button('Next').click();
      await nextFrames(3);
      assert.equal((await transmission()).runner, natural.runner);
      await shot('walk-windmill-sack');
      await button('Finish').click();
    } else {
      await nextFrames(3);
      await shot('walk-henhouse-feed');
      await press('Escape');
    }
    await page.getByText(prompt, { exact: true }).waitFor();
    await nextFrames(3);
    assert.deepEqual(await camera(), before, name + ' changed the walking position');
    assert.deepEqual(await lens(), view, name + ' changed the heading or lens');
  };
  await inspectFarm(
    'windmill',
    [54.2, 1.68, 134],
    [60, 5.76, 134.68],
    'Inside the windmill',
    'Runner stone'
  );
  await inspectFarm(
    'henhouse',
    [59.5, 1.68, 125],
    [63, 1.31, 125],
    'Inspect the henhouse',
    'Laying eggs'
  );

  // Ride the real lift from the lower landing; never set an upstairs flag.
  await place([16, 1.7, 9.9], [16, 1.7, 20]);
  await page.getByRole('button', { name: /Lift to the sifting gallery/ }).waitFor();
  await press('e');
  await page.getByRole('button', { name: /Lift to the mill floor/ }).waitFor({ timeout: 90000 });
  const upper = await camera();
  assert.ok(upper.position[1] > 10);
  assert.equal(upper.near, 0.16, 'The lift must keep close focus throughout the ride');
  await checkMap('gallery');
  const sifterReading = await checkGlass(
    'sifter',
    'sifter-b',
    'Sifter B',
    3.3,
    'mm',
    upper.position[1]
  );
  await visit('sifter-b', upper.position[1]);
  await stageThree('Pieces too big for its openings');
  const screen = page.getByRole('slider', { name: 'Follow a sample' });
  await screen.press('End');
  await nextFrames(3);
  assert.equal((await mechanism('sifter-b')).kernels, 70);
  assert.equal(
    await screen.getAttribute('aria-valuetext'),
    'Through the mesh: 35. Off the end: 35.'
  );
  await screen.press('PageDown');
  await screen.press('PageDown');
  await nextFrames(3);
  await shot('walk-sifter');
  await button('Close').click();
  await nextFrames(3);
  assert.equal((await camera()).position[1], upper.position[1]);
  await press('v');
  await nextFrames(3);
  assert.deepEqual(await camera(), orbit);
  assert.ok(
    JSON.stringify(await preferences()) === JSON.stringify(stored),
    'Control changes must leave the stored plant, graphics and PA settings untouched'
  );
  assert.deepEqual(failures, []);
  return {
    resized,
    narrow,
    opaque,
    restored,
    machine: anchor[1],
    orbit,
    entered,
    start,
    walked,
    section,
    live,
    model,
    resumed,
    level,
    upper,
    readings: [millReading, packingReading, sifterReading],
  };
}
