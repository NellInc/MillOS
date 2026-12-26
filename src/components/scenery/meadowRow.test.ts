import { expect, it } from 'vitest';
import {
  MEADOW_HOME_START,
  MEADOW_ROW,
  MEADOW_ROW_SOLIDS,
  MEADOW_SEAT,
} from '../../constants/meadowWay';
import { MEADOW_YARD_SOLIDS } from '../../constants/meadowYards';
import { MEADOW_CROSSING } from '../../constants/publicRealmLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { walkingObstacleAt } from '../../utils/walkingObstacles';
import {
  chairSpawnClear,
  moveWalkingPosition,
  sampleWalkingGroundHeight,
  walkingBlocks,
} from '../../utils/stepFreeNavigation';
import { SEATED_EYE } from '../../stores/wheelchairMode';
import { meadowRow } from './meadowRow';

it.each([64, 128])('rolls from the flush home threshold past the bench on grid %i', (segments) => {
  const [x, z] = MEADOW_HOME_START;
  const y = sampleWalkingGroundHeight(x, z, segments);
  expect(chairSpawnClear(x, z, segments)).toBe(true);
  expect(walkingObstacleAt(MEADOW_SEAT.x, MEADOW_SEAT.z)?.id).toBe('meadow-seat');
  expect(walkingObstacleAt(MEADOW_ROW.front, z)?.id).toBe('meadow-terrace');
  const p = { x: MEADOW_ROW.front + 0.69, y: y + SEATED_EYE, z };
  const blocked = (u: number, v: number) =>
    walkingBlocks(u, v, y, 0.5) || !!walkingObstacleAt(u, v, 0.5);
  expect(blocked(p.x, z)).toBe(false);
  moveWalkingPosition(p, x - p.x, 0, segments, true, SEATED_EYE, blocked, 1.8, true);
  expect(p.x).toBeCloseTo(x);
  moveWalkingPosition(p, 0, 175 - z, segments, true, SEATED_EYE, blocked, 1.8, true);
  expect(p.z).toBeCloseTo(175);
  expect(p.y).toBeCloseTo(y + SEATED_EYE);
});

it('fits the built terrace, stalls, bicycles and yards inside the real walking solids', () => {
  const solids = [...MEADOW_ROW_SOLIDS, ...MEADOW_YARD_SOLIDS];
  const b = new PlotGeometry();
  const shell = meadowRow(b),
    trim = b.finish({ keepIndices: true });
  try {
    let triangles = 0;
    for (const g of [shell, trim]) {
      triangles += g.index!.count / 3;
      for (const attr of Object.values(g.attributes))
        expect(attr.array.every(Number.isFinite)).toBe(true);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) > 2.1) continue;
        const x = p.getX(i),
          z = p.getZ(i);
        if (
          !solids.some(
            (s) =>
              x >= s.minX - 1e-5 && x <= s.maxX + 1e-5 && z >= s.minZ - 1e-5 && z <= s.maxZ + 1e-5
          )
        )
          throw Error(`Unprotected shop fitting at ${x}, ${z}`);
      }
    }
    // 31,846: roofs in real courses, garden walls and gates (art entry F2).
    expect(triangles).toBeLessThan(32000);
    expect(shell.boundingBox!.max.y).toBeGreaterThan(11);
    for (const s of solids)
      expect(walkingObstacleAt(s.maxX - 0.05, (s.minZ + s.maxZ) / 2, 0.01)?.id).toBe(s.id);
  } finally {
    shell.dispose();
    trim.dispose();
  }
});

it('keeps both edges of the Meadow walk open to a chair past every shop', () => {
  const { x, width } = MEADOW_CROSSING;
  for (const side of [-1, 1])
    for (let z = MEADOW_ROW.start - 1; z <= 174; z += 0.25) {
      const centre = x + side * (width / 2 - 0.5);
      expect(walkingBlocks(centre, z, -0.02, 0.5)).toBe(false);
      expect(walkingObstacleAt(centre, z, 0.5)).toBeNull();
    }
});
