import { expect, it } from 'vitest';
import { VILLAGE_EAST_SHOP_PASSAGE_CRAFT } from '../../VillageArea';
import { gardenOf } from '../../garden/gardenPlot';
import { MARK_STRIDE } from '../../garden/plantMarks';
import { clearedForFronts } from './squareClearing';

// The passage's two flower beds once stood on through the back walls of the bookshop and the
// post office, with a flower in the air over each.
it('leaves nothing of the old passage in the new houses or against their backs', () => {
  const standing = (x: number, y: number, z: number) =>
    x > 17.8 && x < 23.2 && z > -7.5 && z < 2.5 && y > 0.05;
  const found = (source: (typeof VILLAGE_EAST_SHOP_PASSAGE_CRAFT)['body']) => {
    const at = source.getAttribute('position');
    const marks = gardenOf(source) ?? new Float32Array();
    let [corners, plants] = [0, 0];
    for (let i = 0; i < at.count; i++) if (standing(at.getX(i), at.getY(i), at.getZ(i))) corners++;
    for (let m = 0; m < marks.length; m += MARK_STRIDE)
      if (standing(marks[m + 2], marks[m + 3], marks[m + 4])) plants++;
    return { corners, plants, all: marks.length / MARK_STRIDE };
  };
  const { body, lens } = VILLAGE_EAST_SHOP_PASSAGE_CRAFT;
  const before = found(body);
  expect(before.corners).toBeGreaterThan(0);
  expect(before.plants).toBeGreaterThan(0);
  const after = found(clearedForFronts(body));
  expect(after).toMatchObject({ corners: 0, plants: 0 });
  // The pergola over the way out keeps its roses.
  expect(after.all).toBeGreaterThan(20);
  expect(found(clearedForFronts(lens)).corners).toBe(0);
});
