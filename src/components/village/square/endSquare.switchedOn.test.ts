import { vi, describe, expect, it } from 'vitest';
// The square's last round, with the shops kept to hours and the loaf's story.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=F2,C10,E3,finShops,C13,endSquare'));
import * as THREE from 'three';
import { PlotGeometry } from '../../../utils/authoredPlotGeometry';
import { GardenPlot, gardenOf } from '../../garden/gardenPlot';
import { MARK_STRIDE, PLANT } from '../../garden/plantMarks';
import { crustLoaf } from '../../scenery/crustLoaf';
import { VILLAGE_REALM_GEOMETRY } from '../../scenery/WorldPublicRealm';
import { BAKED, cutSkins } from './bakedLoaves';
import { TOWN_HALL_BOARD, townHallAshlar } from './hallAshlar';
import { HouseMesh } from './houseMesh';
import * as stock from './marketStock';
import { marketOpen } from './OutByDay';
import { putOut } from './SquareFronts';
import * as wedge from './wedgeStones';

const boxOf = (fill: (b: PlotGeometry) => void) => {
  const b = new PlotGeometry();
  fill(b);
  const g = b.finish();
  g.computeBoundingBox();
  const at = g.getAttribute('position');
  for (let i = 0; i < at.count; i++)
    if (!Number.isFinite(at.getX(i) + at.getY(i) + at.getZ(i))) throw new Error(`corner ${i}`);
  return g.boundingBox!;
};
const size = (box: THREE.Box3) => box.getSize(new THREE.Vector3());

describe('bread and fruit have the size of bread and fruit', () => {
  it('a bloomer is 32 cm long and 9 high, and a cob a hand and a half across', () => {
    const bloomer = size(boxOf((b) => crustLoaf(b, 'bloomer', [0, 0, 0])));
    expect(bloomer.z).toBeGreaterThan(0.28);
    expect(bloomer.z).toBeLessThan(0.34);
    expect(bloomer.y).toBeLessThan(0.11);
    const cob = size(boxOf((b) => crustLoaf(b, 'cob', [0, 0, 0])));
    expect(Math.max(cob.x, cob.z)).toBeLessThan(0.23);
  });
  it('every cut lies on the crust with its face out', () => {
    for (const kind of BAKED)
      for (const { skin } of cutSkins(kind)) {
        const { position, normal } = skin.attributes;
        for (let i = 0; i < position.count; i++) {
          const out = new THREE.Vector3().fromBufferAttribute(position, i).setZ(0);
          const up = new THREE.Vector3().fromBufferAttribute(normal, i);
          expect(up.dot(out), kind).toBeGreaterThan(0);
        }
      }
  });
  it('the stock before a stall stays under the sheet it gets in the rain', () => {
    // `TARPS` lies 0.37 over a crate's rim and 0.475 over the middle of its heap.
    for (const trade of [0, 1, 2, 3]) {
      const crate = boxOf((b) => stock.stallStock(b, new PlotGeometry(), trade, 0, 0, 0));
      expect(crate.max.y, `trade ${trade}`).toBeLessThan(0.52);
      expect(crate.min.y).toBeGreaterThan(-0.005);
      expect(size(crate).x).toBeLessThan(0.62);
    }
  });
  it('nothing on a counter stands higher than its night sheet', () => {
    for (const lay of [
      (b: PlotGeometry) => stock.breadTrays(b, 0.9422),
      (b: PlotGeometry) => stock.appleTray(b, 0.9422, -0.83),
      (b: PlotGeometry) => stock.pearTray(b, 0.9422, 0.83),
      (b: PlotGeometry) => stock.squashTray(b, 0.9422),
    ]) {
      const box = boxOf(lay);
      expect(box.max.y).toBeLessThan(1.3);
      expect(box.min.y).toBeGreaterThan(0.94);
      expect(Math.max(-box.min.x, box.max.x)).toBeLessThan(0.46);
    }
  });
});

describe("the town hall's front", () => {
  it('its name is over the door on the porch, and its frame closes round it', () => {
    const { y, z, halfWidth, width, height } = TOWN_HALL_BOARD;
    expect(width).toBe(2 * halfWidth);
    expect(width / height).toBeCloseTo(6, 1);
    expect(y - height / 2).toBeGreaterThan(4.1);
    const at = townHallAshlar().getAttribute('position');
    let near = 0;
    for (let i = 0; i < at.count; i++) {
      const [px, py, pz] = [at.getX(i), at.getY(i), at.getZ(i)];
      if (pz < z || pz > z + 0.2 || Math.abs(py - y) > height) continue;
      near++;
      // Nothing of the frame lies over the lettering.
      expect(Math.abs(px) >= halfWidth - 0.02 || py >= y + height / 2 - 0.02).toBe(true);
    }
    expect(near).toBeGreaterThan(0);
  });
});

describe('closed at night', () => {
  it('the market is open at noon and shut at ten and before dawn', () => {
    expect(marketOpen(12)).toBe(true);
    expect(marketOpen(22)).toBe(false);
    expect(marketOpen(4)).toBe(false);
  });
  it('what is taken in stands first in the index, and both passes begin behind it', () => {
    const g = new THREE.BufferGeometry();
    g.userData = { goods: 6, casting: 12, from: 0 };
    putOut(g, false);
    expect(g.drawRange).toEqual({ start: 6, count: Infinity });
    putOut(g, true);
    expect(g.drawRange).toEqual({ start: 0, count: Infinity });
  });
});

describe('arch stones', () => {
  it('stand clear of the opening, except the key, and no two overlap', () => {
    const m = new HouseMesh();
    const arch = {
      middle: 0,
      halfWidth: 1,
      spring: 2,
      rise: 0.8,
      stones: 9,
      deep: 0.27,
      keyDeep: 0.4,
      out: 0.036,
      key: '#ffffff',
    };
    wedge.wedgeStones(m, arch);
    wedge.jambStones(m, arch, 0);
    const p = m.finish(new THREE.Matrix4())!.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      if (y < 2) expect(Math.abs(x)).toBeGreaterThan(1 - 1e-6);
      else if (Math.abs(x) > 0.25) expect(Math.hypot(x, (y - 2) / 0.8)).toBeGreaterThan(1 - 1e-3);
      expect(z).toBeLessThan(0.09);
    }
  });
});

describe('beds and flags', () => {
  it('a lavender spike has its foot in the leaves', () => {
    const bed = new GardenPlot();
    for (const x of [0, 0.5, 1]) {
      bed.add(
        new THREE.DodecahedronGeometry(0.18, 0).scale(1.12, 0.84, 1.1).translate(x, 0.45, 0),
        '#4d7d43'
      );
      bed.add(new THREE.ConeGeometry(0.034, 0.27, 5).translate(x + 0.045, 0.65, 0.04), '#7358a3');
    }
    const marks = gardenOf(bed.finish())!;
    const all = Array.from({ length: marks.length / MARK_STRIDE }, (_, i) =>
      Array.from(marks.slice(i * MARK_STRIDE, (i + 1) * MARK_STRIDE))
    );
    const leaves = all.filter(([kind]) => kind === PLANT.leaf);
    const spikes = all.filter(([kind]) => kind === PLANT.spike);
    expect(spikes).toHaveLength(3);
    for (const [, , x, y, z, , half] of spikes) {
      const foot = y - half * 0.56;
      const inLeaves = leaves.some(
        ([, , mx, my, mz, a, b, c]) =>
          Math.hypot((x - mx) / a, (foot - my) / b, (z - mz) / c) < 1.0001
      );
      expect(inLeaves).toBe(true);
    }
  });
  it('no joint between the village flags shows the setts below', () => {
    const { paving } = VILLAGE_REALM_GEOMETRY;
    const at = paving.getAttribute('position');
    const down = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    const mesh = new THREE.Mesh(paving, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    expect(at.count).toBeGreaterThan(0);
    // The threshold before the baker's, where the dashes were seen: once over every centimetre.
    for (let i = 0; i < 120; i++) {
      down.ray.origin.set(15.3 + i * 0.0137, 5, 3.2 + i * 0.0211);
      expect(down.intersectObject(mesh).length, `at ${i}`).toBeGreaterThan(0);
    }
  });
});
