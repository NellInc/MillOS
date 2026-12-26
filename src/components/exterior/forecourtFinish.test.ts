import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MARK_STRIDE, PLANT } from '../garden/plantMarks';
import { PotPlants } from '../garden/potPlants';
import { boreLight, createDarkBore, RAIL_TUNNEL_WOOD } from '../scenery/railTunnelDark';
import { RailwayGeometry } from '../scenery/railwayGeometry';
import { addLuggage, type BarrowLoad } from '../scenery/stationLuggage';
import { hangingBasket, plantedBarrel, windowTrough } from '../scenery/stationPlanting';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { addAgave } from './agave';
import { setLampGlass } from './forecourtFinish';
import { createForecourtStains, createGradePanels, createHungNozzles, PUMPS } from './pumpFinish';
import { HEADING, SHEET_CELLS } from './stationSheet';

const box = (g: THREE.BufferGeometry) =>
  new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute);

/** The finishing round "fin-forecourt": shapes that are only drawn with its switch on. */
describe('fin-forecourt', () => {
  it('leaves a lit lantern exactly as it was and makes an unlit one darker, clearer glass', () => {
    const glass = new THREE.MeshStandardMaterial({
      color: '#ffe9c4',
      opacity: 0.9,
      roughness: 0.32,
    });
    const before = glass.clone();
    setLampGlass(glass, 0);
    expect(glass.opacity).toBeLessThan(0.6);
    expect(glass.color.r).toBeLessThan(before.color.r);
    expect(glass.roughness).toBeLessThan(before.roughness);
    setLampGlass(glass, 1);
    expect(glass.color.equals(before.color)).toBe(true);
    expect(glass.opacity).toBe(before.opacity);
    expect(glass.roughness).toBe(before.roughness);
  });

  it('fills a window box from end to end with leaves and flowers that stay on it', () => {
    const [paint, plants] = [new RailwayGeometry(), new PotPlants()];
    windowTrough(
      paint,
      plants,
      { face: 10, top: 4, t0: 1, t1: 2.6, seed: 2, axis: 'x' },
      { paint: '#1f4d36', rim: '#2c5f45' }
    );
    const leaves: number[] = [];
    let flowers = 0;
    for (let m = 0; m < plants.values.length; m += MARK_STRIDE) {
      const [kind, , x, y, z] = plants.values.slice(m, m + 5);
      expect(Number.isFinite(x + y + z)).toBe(true);
      expect(x).toBeLessThan(10.05);
      expect(x).toBeGreaterThan(9.4);
      if (kind === PLANT.leaf) leaves.push(z);
      else flowers += 1;
    }
    leaves.sort((a, b) => a - b);
    expect(leaves[0]).toBeLessThan(1.25);
    expect(leaves[leaves.length - 1]).toBeGreaterThan(2.35);
    leaves.slice(1).forEach((z, i) => expect(z - leaves[i]).toBeLessThan(0.3));
    expect(flowers).toBeGreaterThan(12);
  });

  it('plants every barrel and basket, each kind differently', () => {
    const kinds = (['bedding', 'ball', 'lavender'] as const).map((kind) => {
      const plants = new PotPlants();
      plantedBarrel(new RailwayGeometry(), plants, [0, 0, 0], 0.38, kind, 3);
      expect(plants.count).toBeGreaterThan(15);
      return plants.values.join();
    });
    expect(new Set(kinds).size).toBe(3);
    const basket = new PotPlants();
    hangingBasket(new RailwayGeometry(), basket, [0, 3.7, 0], -0.42, 1);
    expect(basket.count).toBeGreaterThan(10);
  });

  it('opens an agave outward, wider than it is high', () => {
    const g = new PlotGeometry();
    addAgave((part, colour) => g.add(part, colour), [0, 0, 0], 0.42);
    const size = box(g.finish()).getSize(new THREE.Vector3());
    expect(size.x).toBeGreaterThan(size.y);
    expect(size.z).toBeGreaterThan(size.y);
  });

  it('gives no two barrows the same load', () => {
    const loads = (['cases', 'mail', 'parcels', 'dairy', 'traveller'] as BarrowLoad[]).map(
      (load) => {
        const g = new PlotGeometry();
        addLuggage((part, colour) => g.add(part, colour), load, [0, 0, 0]);
        const made = g.finish();
        const middle = box(made).getCenter(new THREE.Vector3());
        expect(box(made).min.y).toBeGreaterThan(-0.02);
        expect(Math.hypot(middle.x, middle.z)).toBeLessThan(0.35);
        return made.getAttribute('position').count;
      }
    );
    expect(new Set(loads).size).toBe(loads.length);
  });

  it('is dark fifteen metres into the tunnel and never brighter further in', () => {
    expect(boreLight(0)).toBe(1);
    expect(boreLight(15)).toBeLessThan(0.04);
    const g = createDarkBore(24);
    const p = g.getAttribute('position');
    const c = g.getAttribute('color');
    const lined = p.count - 4;
    const ring = lined / 9;
    for (let i = ring; i < lined; i++) expect(c.getX(i)).toBeLessThanOrEqual(c.getX(i - ring));
  });

  it('stands the tunnel wood on the hill, clear of the line', () => {
    expect(RAIL_TUNNEL_WOOD.length).toBeGreaterThan(18);
    for (const { position } of RAIL_TUNNEL_WOOD) {
      expect(position[1]).toBeGreaterThan(0.5);
      // Over the bore, not in it.
      if (Math.abs(position[0]) < 4.6) expect(position[1]).toBeGreaterThan(6.5);
    }
  });

  it('hangs a nozzle at hand height and a clear loop of hose on every pump but the customer’s', () => {
    const p = createHungNozzles().getAttribute('position');
    const [first, ...rest] = PUMPS;
    const near = (pump: { x: number; z: number }) => {
      const at = new THREE.Box3();
      const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        if (Math.abs(v.x - pump.x) < 0.9 && Math.sign(v.z) === Math.sign(pump.z))
          at.expandByPoint(v);
      }
      return at;
    };
    for (const pump of rest) {
      const at = near(pump);
      expect(at.max.y).toBeGreaterThan(1.45);
      expect(at.max.y).toBeLessThan(1.7);
      expect(at.min.y).toBeGreaterThan(0.25);
      expect(at.min.y).toBeLessThan(0.8);
    }
    // The customer's own hose hangs there already: brackets only.
    expect(near(first).min.y).toBeGreaterThan(0.95);
  });

  it('gives each pump its ten signs and lays the oil just over the ground', () => {
    // And fourteen on what stands between the pumps, all in one piece (endCars).
    expect(createGradePanels().getAttribute('position').count).toBe((PUMPS.length * 10 + 14) * 4);
    const stains = createForecourtStains();
    const uv = stains.getAttribute('uv');
    for (let i = 0; i < uv.count; i++)
      for (const t of [uv.getX(i), uv.getY(i)]) {
        expect(t).toBeGreaterThanOrEqual(0);
        expect(t).toBeLessThanOrEqual(1);
      }
    const at = stains.getAttribute('position');
    // Two sheets of oil on the ground and the island; the rest is what hands leave on the pumps' cheeks (endCars).
    expect(Math.max(...Array.from({ length: 8 }, (_, i) => at.getY(i)))).toBeCloseTo(0.203);
    expect(at.count).toBe((2 + PUMPS.length * 2) * 4);
    expect(box(stains).max.y).toBeLessThan(1.75);
  });

  it('keeps the boards apart on their sheet', () => {
    // `trains` is no board of its own: it is the timetable from below its heading.
    const { trains, ...painted } = SHEET_CELLS;
    const [tx, ty, tw, th] = painted.timetable;
    expect([trains[0], trains[2], trains[1] + trains[3]]).toEqual([tx, tw, ty + th]);
    const [hx, hy, deep, long, wideH, highH] = HEADING;
    expect(Math.abs((long / deep) * (highH / wideH) - 1)).toBeLessThan(0.05);
    const cells = [...Object.values(painted), [hx, hy, deep, long, deep, long] as const];
    cells.forEach(([x, y, w, h, wide, high], i) => {
      expect(x + w).toBeLessThanOrEqual(1024);
      expect(y + h).toBeLessThanOrEqual(1024);
      // Letters keep their shape.
      expect(Math.abs((w / h) * (high / wide) - 1)).toBeLessThan(0.05);
      for (const [x2, y2, w2, h2] of cells.slice(i + 1))
        expect(x < x2 + w2 && x2 < x + w && y < y2 + h2 && y2 < y + h).toBe(false);
    });
  });
});
