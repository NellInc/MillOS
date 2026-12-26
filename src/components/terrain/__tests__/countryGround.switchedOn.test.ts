import { PlaneGeometry, BufferGeometry, Color, Matrix4, Object3D, BoxGeometry } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import '../../../test/blankPictures';
import { SPLAT_BOUNDS } from '../terrainTypes';

// The lake in its bank, the lawn's edges and tufts (E4) and the dark road
// tunnels (A9), with both switches on. Off, the old tests hold the old ground.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=E4,A9'));

const LAWN = -0.02;
let lake: typeof import('../lakeBasin');
let shore: typeof import('../../exterior/organicLakeGeometry');
let splat: typeof import('../splatMapGenerator');
let gloom: typeof import('../../scenery/roadTunnelGloom');
beforeAll(async () => {
  lake = await import('../lakeBasin');
  shore = await import('../../exterior/organicLakeGeometry');
  splat = await import('../splatMapGenerator');
  gloom = await import('../../scenery/roadTunnelGloom');
});

/** World x, z of the bank: `ratio` 0 at the water's edge, 1 at the lawn's. */
const bankAt = (angle: number, ratio: number): [number, number] => {
  const { water, shore: outer } = shore.lakeBankRadii;
  const [x, y] = shore.lakeBankPoint(angle, ratio, water, outer);
  return [x + lake.LAKE_BASIN.x, lake.LAKE_BASIN.z - y];
};
const ANGLES = Array.from({ length: 48 }, (_, i) => (i / 48) * Math.PI * 2 + 0.013);

describe('the lake lies in the ground (E4)', () => {
  it('has its water well below the lawn, and its decks where they were', () => {
    expect(LAWN - lake.LAKE_BASIN.waterLevel).toBeGreaterThan(0.2);
    expect(lake.LAKE_DECK_LEVEL).toBe(0.39);
  });

  it('comes down from the lawn to the water without a step, all the way round', () => {
    for (const angle of ANGLES) {
      let last = lake.sampleLakeBankHeight(...bankAt(angle, 0.985))!;
      expect(Math.abs(last - LAWN)).toBeLessThan(0.02);
      for (let ratio = 0.95; ratio >= 0; ratio -= 0.05) {
        const height = lake.sampleLakeBankHeight(...bankAt(angle, ratio))!;
        expect(height).toBeLessThanOrEqual(last + 0.005);
        expect(last - height).toBeLessThan(0.07);
        last = height;
      }
      expect(last).toBeCloseTo(lake.LAKE_BASIN.waterLevel, 1);
    }
  });

  it('leaves no hole between the cut lawn and the bank', () => {
    const ground = lake.cutLakeBasinFromTerrain(
      new PlaneGeometry(60, 60, 24, 24).translate(120, -120, 0) as PlaneGeometry
    );
    const p = ground.getAttribute('position');
    const index = ground.index!;
    const covered = (x: number, y: number) => {
      for (let i = 0; i < index.count; i += 3) {
        const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
        const side = (m: number, n: number) =>
          (p.getX(n) - p.getX(m)) * (y - p.getY(m)) - (p.getY(n) - p.getY(m)) * (x - p.getX(m));
        const [s, t, u] = [side(a, b), side(b, c), side(c, a)];
        if ((s >= 0 && t >= 0 && u >= 0) || (s <= 0 && t <= 0 && u <= 0)) return true;
      }
      return false;
    };
    const holes = ANGLES.flatMap((angle) =>
      [0.02, 0.5, 0.97, 1, 1.05].filter((ratio) => {
        const [x, z] = bankAt(angle, ratio);
        return !covered(x, -z);
      })
    );
    expect(holes).toEqual([]);
  });

  it('brings pieces set by hand at the old shore down with it, and nothing on the lawn', () => {
    const parts = [new BoxGeometry(), new BoxGeometry(), new BoxGeometry()];
    parts[0].translate(100, 0.4, 100);
    const [x, z] = bankAt(0.6, 0.3);
    parts[1].translate(x, 0.4, z);
    parts[2].translate(x, 0.4, z);
    lake.settleAtLakeShore(parts, 0);
    const middle = (g: BufferGeometry) => {
      g.computeBoundingBox();
      return (g.boundingBox!.min.y + g.boundingBox!.max.y) / 2;
    };
    expect(middle(parts[0])).toBeCloseTo(0.4);
    expect(middle(parts[1])).toBeLessThan(0.3);
  });
});

describe('earth and tufts belong to the lawn (E4)', () => {
  it('fades earth into grass over half a metre or more', async () => {
    const { wornEarthAt } = await import('../wornEarth');
    // Walk away from a kerb: no two points 10 cm apart differ by a cut edge.
    for (let z = 0; z < 60; z += 1.7) {
      for (let out = 0; out < 8; out += 0.1) {
        const step = wornEarthAt(z, 200, -3, out + 0.1) - wornEarthAt(z, 200, -3, out);
        // A smooth step over 60 cm is at most a quarter steep in 10 cm.
        expect(Math.abs(step)).toBeLessThan(0.251);
      }
    }
  });

  it('wanders: the earth beside a straight kerb is never the same width twice', async () => {
    const { wornEarthAt } = await import('../wornEarth');
    const widths = Array.from({ length: 30 }, (_, i) => {
      let out = 0;
      while (out < 8 && wornEarthAt(i * 3.1, 200, -3, out) > 0.4) out += 0.1;
      return out;
    });
    expect(Math.max(...widths) - Math.min(...widths)).toBeGreaterThan(1);
  });

  it('stays under the platforms and off the lawn between them and the lake path', () => {
    const data = splat.getMillosSplatData();
    const { minX, maxX, minZ, maxZ } = SPLAT_BOUNDS;
    // Mean earth, 0 to 1, over a box in world metres.
    const earth = (x0: number, x1: number, z0: number, z1: number) => {
      let sum = 0;
      let count = 0;
      for (let z = z0; z <= z1; z += 0.5)
        for (let x = x0; x <= x1; x += 0.5) {
          const i = Math.floor(((x - minX) / (maxX - minX)) * 1024);
          const j = Math.floor(((z - minZ) / (maxZ - minZ)) * 1024);
          sum += data[(j * 1024 + i) * 4 + 3] / 255;
          count += 1;
        }
      return sum / count;
    };
    // The two ends of the station's street front, where nothing is built. (North
    // of z 107 the lake path's own bare shore begins.)
    expect(earth(133, 140, 86, 106)).toBeLessThan(0.05);
    expect(earth(133, 140, -12, 3)).toBeLessThan(0.05);
    // The control: the cess between the platforms is still gravel.
    expect(earth(155, 160, 20, 80)).toBeGreaterThan(0.5);
  });

  it('is the same earth on the smaller maps Medium and Low draw', () => {
    // Medium draws 512 texels, not 1024: it once went on drawing the old slabs.
    const full = splat.getMillosSplatData();
    for (const size of [512, 256]) {
      const small = splat.generateSplatMap(splat.MILLOS_TERRAIN_REGIONS, size).image.data!;
      const share = (data: ArrayLike<number>) => {
        let sum = 0;
        for (let i = 3; i < data.length; i += 4) sum += data[i];
        return sum / data.length;
      };
      expect(Math.abs(share(small) / share(full) - 1)).toBeLessThan(0.01);
    }
  });

  it('has four forms of tuft, each tinted by the turf it stands in', async () => {
    const { lawnTuftForm, lawnTuftTint, poseLawnTuft } = await import('../../scenery/lawnTuft');
    const forms = new Set<number>();
    const tints = new Set<string>();
    const object = new Object3D();
    for (let i = 0; i < 80; i += 1) {
      const p = { x: 60 + i * 1.3, y: 0, z: 140 - i * 0.7, s: 1, rot: i, tint: 0.5 };
      forms.add(lawnTuftForm(p.x, p.z));
      tints.add(lawnTuftTint(p, new Matrix4(), new Color()).getHexString());
      poseLawnTuft(object, p);
      expect(object.position.y).toBeLessThan(0);
      expect(object.scale.y).toBeLessThan(0.8);
    }
    expect(forms.size).toBe(4);
    expect(tints.size).toBeGreaterThan(10);
  });
});

describe('the road tunnels go into the dark (A9)', () => {
  it('grows nothing inside either bore', async () => {
    const { groundCoverPlacements } = await import('../../exterior/GroundCover');
    const inside = Object.entries(groundCoverPlacements(200)).flatMap(([kind, data]) => {
      const found: string[] = [];
      for (let i = 0; i < data.length; i += 9) {
        const [x, z] = [data[i], data[i + 2]];
        if (Math.abs(x - Math.sign(z) * 20) < 7 && Math.abs(z) > 216) found.push(kind);
      }
      return found;
    });
    expect(inside).toEqual([]);
  }, 60_000);

  it('is black before the hill comes into the bore and before a lorry is reset', () => {
    // The hill's near face is 79 m in, the reset 68 m.
    expect(gloom.GLOOM_END).toBeLessThan(68);
    expect(Math.max(...gloom.TUNNEL_LAMPS)).toBeLessThan(gloom.GLOOM_END);
  });

  it('is one skin whose veils are drawn from the far end to the mouth', () => {
    const p = gloom.createGloomGeometry().getAttribute('position');
    const veils: number[] = [];
    for (let i = 0; i < p.count; i += 6) {
      const z = p.getZ(i);
      const flat = [1, 2, 3, 4, 5].every((k) => p.getZ(i + k) === z);
      if (flat && Math.abs(p.getX(i + 1) - p.getX(i)) > 11) veils.push(-z);
    }
    expect(veils[0]).toBe(gloom.GLOOM_END);
    expect(veils.length).toBeGreaterThan(15);
    expect([...veils].sort((a, b) => b - a)).toEqual(veils);
  });
});

describe('the ground under a walker (E4)', () => {
  it('is the bank that is drawn, not the grid under it', () => {
    const [x, z] = bankAt(2.1, 0.2);
    expect(splat.sampleTerrainGroundHeight(x, z, 200)).toBeCloseTo(
      lake.sampleLakeBankHeight(x, z)! - LAWN,
      5
    );
  });
});
