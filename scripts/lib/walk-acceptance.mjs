import assert from 'node:assert/strict';
import path from 'node:path';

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
  await shot('walk-rolls');
  await button('Next').click();
  await button('The front roll, nearer you').click();
  await button('Next').click();
  await button('Finish').click();
  await look.waitFor();
  await nextFrames(3);
  const resumed = await camera();
  assert.deepEqual(resumed, walked, 'Finishing a cutaway must return the walking lens');
  const { width, height } = page.viewportSize();
  await page.mouse.click(width / 2, height / 2);
  await button('Shear the grain open').waitFor();
  await press('Escape');
  await look.waitFor();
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
  return { machine: anchor[1], start, walked, section, resumed };
}
