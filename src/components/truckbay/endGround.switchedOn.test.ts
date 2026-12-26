import { beforeAll, describe, expect, it, vi } from 'vitest';

// The yard's ground with its swept edges, its channel of setts and the wear on its concrete.
vi.hoisted(() =>
  window.history.replaceState(null, '', '/?terms=D20,D13,D16,D8,finPaving,endGround')
);

let plan: typeof import('./yardGroundLayout');
let wear: typeof import('./yardLaneWear');
let slab: typeof import('./yardSlabWear');
let ruts: typeof import('../../shaders/wetRuts');
let lorry: typeof import('./yardWear');
beforeAll(async () => {
  plan = await import('./yardGroundLayout');
  wear = await import('./yardLaneWear');
  slab = await import('./yardSlabWear');
  ruts = await import('../../shaders/wetRuts');
  lorry = await import('./yardWear');
}, 60_000);

const turnAt = (loop: readonly (readonly [number, number])[], i: number) => {
  const n = loop.length;
  const [a, b, c] = [loop[(i + n - 1) % n], loop[i], loop[(i + 1) % n]];
  const one = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const two = Math.atan2(c[1] - b[1], c[0] - b[0]);
  return Math.abs(Math.atan2(Math.sin(two - one), Math.cos(two - one)));
};

describe('the yard underfoot, swept and worn (endGround)', () => {
  it('sweeps the lanes round: no corner of the turning circle or its island shows', () => {
    for (const loop of plan.yardLaneLoops('receiving')) {
      const sharp = loop.filter(([, z], i) => z > -104 && z < -72 && turnAt(loop, i) > 0.4);
      expect(sharp).toEqual([]);
    }
  });

  it('lays the wear of the concrete on concrete, and little of it', () => {
    const strips = slab.yardSlabWear();
    let segments = 0;
    for (const { points, tone } of strips) {
      segments += points.length - 1;
      for (const [x, z] of points) expect(slab.onPouredYard(x, z), `${x}, ${z}`).toBe(true);
      // Never paler than the concrete, which the windows light at night and this mesh does not.
      expect(Math.max(...[tone].flat())).toBeLessThan(0.2);
    }
    expect(segments * 6).toBeLessThan(7000);
    const { index, attributes } = wear.buildYardLaneWearGeometry();
    expect(index!.count / 3).toBeLessThan(18_000);
    // No strip folds over on itself at a bend: every triangle looks up.
    const at = attributes.position;
    for (let i = 0; i < index!.count; i += 3) {
      const [a, b, c] = [index!.getX(i), index!.getX(i + 1), index!.getX(i + 2)];
      const up =
        (at.getZ(b) - at.getZ(a)) * (at.getX(c) - at.getX(a)) -
        (at.getX(b) - at.getX(a)) * (at.getZ(c) - at.getZ(a));
      expect(up).toBeGreaterThan(-1e-3);
    }
  });

  it('puts the wet ruts where the lorry’s own wheels run', () => {
    const trailer = lorry.TRUCK_WHEEL_LINES.filter((line) => line.isTrailer);
    const middle = trailer[Math.floor(trailer.length / 2)].axleZ;
    const ids = trailer.filter((line) => line.axleZ === middle).map((line) => `${line.id}:`);
    const at = lorry
      .buildYardWearLayout('shipping')
      .tracks.filter((track) => ids.some((id) => track.id.startsWith(id)))
      .flatMap(({ samples }) => samples);
    const near = ({ x, z }: { x: number; z: number }) => {
      let best = 0;
      for (const [dx, dz] of [
        [0, 0],
        [0.35, 0],
        [-0.35, 0],
        [0, 0.35],
        [0, -0.35],
      ])
        best = Math.max(best, ruts.wetRut(x + dx, z + dz));
      return best;
    };
    const turning = at.filter(({ x, z }) => z < 84 && x > 6);
    expect(turning.length).toBeGreaterThan(20);
    const met = turning.filter((p) => near(p) > 0.3).length / turning.length;
    expect(met).toBeGreaterThan(0.8);
    // And the receiving yard is the same half turned round.
    expect(ruts.wetRut(-8.5, -74.6 + 0.96)).toBeCloseTo(ruts.wetRut(8.5, 74.6 - 0.96), 6);
  });
});
