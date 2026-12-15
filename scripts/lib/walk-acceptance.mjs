import assert from 'node:assert/strict';
import path from 'node:path';
import { observeCompletedWorldFrame } from './world-presentation.mjs';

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
  const press = (key) => page.keyboard.press(key);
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
  const walked = await camera();
  assert.ok(start.position[2] > walked.position[2], 'W should approach the casing');
  await look.waitFor();
  await shot('walk-mill');
  const eye = await lens();
  await press('e');
  await button('Grind middlings into flour').click();
  assert.equal(await button('Next').isDisabled(), true);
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
  const rolls = () =>
    page.evaluate((id) => {
      const group = window.jevObservedThree
        .find((scene) => scene.isScene && scene.getObjectByName('machine-inspection-' + id))
        .getObjectByName('machine-inspection-' + id);
      const sample = { phase: group.userData.phase };
      group.traverse((mesh) => {
        if (mesh.isInstancedMesh && mesh.visible) sample.kernels = mesh.count;
        else if (mesh.isMesh && mesh.position.z !== 0)
          sample[mesh.position.z > 0 ? 'front' : 'back'] = mesh.rotation.x;
      });
      return sample;
    }, anchor[1]);
  const live = await rolls();
  const dial = page.getByRole('slider', { name: 'Turn the model' });
  await dial.press('End');
  await nextFrames(3);
  const model = await rolls();
  assert.ok(Math.abs(model.front + 5 * Math.PI) < 1e-6);
  assert.ok(Math.abs(model.back - 2 * Math.PI) < 1e-6);
  assert.equal(model.kernels, 70);
  assert.equal(model.phase, live.phase, 'The sample must not advance the paused plant');
  await shot('walk-rolls');
  await button('Next').click();
  await nextFrames(3);
  assert.deepEqual(await rolls(), live, 'Changing stage hands the model back to the mill');
  await dial.press('ArrowRight');
  await dial.press('ArrowRight');
  await dial.press('ArrowRight');
  await nextFrames(3);
  await shot('walk-differential');
  await button('Reset the model').click();
  await nextFrames(3);
  assert.deepEqual(await rolls(), live, 'Reset hands the model back to the mill');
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
  await page.mouse.move(width / 2 + 260, height / 2, { steps: 5 });
  await page.mouse.up();
  await look.waitFor({ state: 'hidden' });
  assert.equal(await button('Shear the grain open').count(), 0);
  await press('Escape');
  await page.waitForFunction(
    () => document.querySelector('canvas[data-millos-fps-entry]')?.style.cursor !== 'grab'
  );
  await nextFrames(3);
  assert.deepEqual(await camera(), orbit, 'Exit must return to the original view');
  await press('v');
  await button('Use drag controls').click();
  await nextFrames(3);
  assert.deepEqual(await camera(), entered, 'A second walk keeps the ground spawn and lens');
  await press('v');
  await nextFrames(3);
  assert.deepEqual(await camera(), orbit);
  assert.ok(
    JSON.stringify(await preferences()) === JSON.stringify(stored),
    'Control changes must leave the stored plant, graphics and PA settings untouched'
  );
  return { machine: anchor[1], orbit, entered, start, walked, section, live, model, resumed };
}
