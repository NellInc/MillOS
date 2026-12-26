import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => window.history.replaceState({}, '', '/?terms=finBrick'));
import * as THREE from 'three';
import { PERSONNEL_DOOR } from '../../constants/accessibilityLayout';
import { LOADING_DOCK_CANOPY_GLB_EXTENT as DRY } from '../../simulation/rainShelters';
import { MILL_BRICK_SHEET, millBrickMap, quietMips } from '../../textures/millBrick';
import { MEADOW_SLATE } from '../scenery/meadowRoofTiles';
import { DOCK_FACADE_LINES } from '../truckbay/dockApronLayout';
import { buildDockCanopyIron, DOCK_CANOPY_IRON } from '../truckbay/dockCanopyIron';
import { courses, hallBrickTile } from './hallMasonry';
import { buildMillFrontage } from './MillFrontage';
import { PIER_FACE, pierAt } from './millBrickwork';

const looks = { whole: true, lifted: true, walls: true, life: true };
const hall = buildMillFrontage(undefined, looks);

/** World faces near one corner of the hall (+x, +z), as [normal axis, plane, y range, reach along]. */
function facesAtCorner(g: THREE.BufferGeometry, normal: 'x' | 'z') {
  const p = g.getAttribute('position'),
    n = g.getAttribute('normal');
  const found: { y: [number, number]; plane: number; end: number; flat: boolean }[] = [];
  const count = g.index?.count ?? p.count;
  for (let i = 0; i < count; i += 3) {
    const at = [0, 1, 2].map((j) => g.index?.getX(i + j) ?? i + j);
    const [out, along] = normal === 'z' ? (['getZ', 'getX'] as const) : (['getX', 'getZ'] as const);
    if (n[out](at[0]) < 0.99) continue;
    const plane = p[out](at[0]);
    const [wall, corner] = normal === 'z' ? [50, 40] : [40, 50];
    const end = Math.max(...at.map((k) => p[along](k)));
    if (plane < wall + 0.3 || plane > wall + 1.4 || end < corner + 0.3) continue;
    const ys = at.map((k) => p.getY(k));
    found.push({ y: [Math.min(...ys), Math.max(...ys)], plane, end, flat: true });
  }
  return found;
}

describe('the hall in bricks of life size (finBrick)', () => {
  it('lays 26 to 28 courses from the ground to the staff door’s head', () => {
    const course = hallBrickTile()[1] / MILL_BRICK_SHEET.courses;
    expect(course).toBeGreaterThanOrEqual(0.075);
    expect(course).toBeLessThanOrEqual(0.08);
    // The door's own head, not the frame over it.
    expect(Math.round(2.1 / course)).toBeGreaterThanOrEqual(26);
    expect(Math.round(2.1 / course)).toBeLessThanOrEqual(28);
    expect(PERSONNEL_DOOR.openingTop).toBeGreaterThan(2.1);
    // The hall's heights are still whole courses.
    expect((courses(1) / course) % 1).toBeCloseTo(0, 6);
  });

  it('carries brick, bands and foot to one line where two walls meet', () => {
    for (const g of [hall.brick, hall.trim]) {
      const front = facesAtCorner(g, 'z');
      const side = facesAtCorner(g, 'x');
      expect(front.length).toBeGreaterThan(0);
      // Each face that ends at the corner ends exactly on the other wall's face.
      for (const [mine, other, corner, wall] of [
        [front, side, 40, 50],
        [side, front, 50, 40],
      ] as const)
        for (const face of mine) {
          const depth = face.plane - wall;
          if (Math.abs(face.end - corner - depth) > 1e-4) continue;
          expect(
            other.some(
              (o) => Math.abs(o.plane - face.end) < 1e-4 && o.y[0] < face.y[1] && o.y[1] > face.y[0]
            ),
            `a face at ${face.plane.toFixed(3)}, y ${face.y[0].toFixed(2)}`
          ).toBe(true);
        }
    }
    const brick = facesAtCorner(hall.brick, 'z').filter((f) => f.y[1] - f.y[0] > 7.5);
    expect(brick.length).toBeGreaterThan(0);
    for (const face of brick) expect(face.end).toBeCloseTo(40 + PIER_FACE, 4);
  });

  it('ends every pier in the same joint left and right', () => {
    for (const [x, half] of [
      [20, 40],
      [39.5, 40],
      [-39.5, 40],
      [49.53, 50],
    ] as const) {
      const { from, to } = pierAt(x, half);
      const headers = (to - from) / MILL_BRICK_SHEET.header;
      expect(Math.round(headers) % 2).toBe(1);
      expect(Math.abs(headers - Math.round(headers))).toBeLessThan(0.27);
    }
  });

  it('lets no pale strip end in the air over the foot', () => {
    // Strips are 0.104 m wide and more than 15 m tall; each starts inside the first band.
    const p = hall.trim.getAttribute('position');
    const index = hall.trim.index!;
    let strips = 0;
    for (let i = 0; i < index.count; i += 3) {
      const ys = [0, 1, 2].map((j) => p.getY(index.getX(i + j)));
      const [low, high] = [Math.min(...ys), Math.max(...ys)];
      if (high - low < 18.5 || high - low > 19.2 || low < 0.5) continue;
      strips++;
      expect(low).toBeLessThanOrEqual(1.13 + 1e-4);
    }
    expect(strips).toBeGreaterThan(0);
  });

  it('smooths the far copies of the picture over a course, so joints cannot beat', () => {
    const map = quietMips(millBrickMap());
    expect(map.generateMipmaps).toBe(false);
    const level = (map.mipmaps as unknown as { data: Uint8Array; width: number }[]).find(
      (m) => m.width === 32
    )!;
    // Two texels to a course: rows of joints would show as a two-row stripe.
    let stripe = 0;
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 32; x++) stripe += (y % 2 ? 1 : -1) * level.data[(y * 32 + x) * 4];
    expect(Math.abs(stripe) / 1024).toBeLessThan(1.5);
  });

  it('keeps Meadow Way’s slates out of the painted finish’s glossy coats', () => {
    for (const hex of [...MEADOW_SLATE.slates, MEADOW_SLATE.lead, MEADOW_SLATE.ridge]) {
      const c = new THREE.Color(hex);
      const [low, high] = [Math.min(c.r, c.g, c.b), Math.max(c.r, c.g, c.b)];
      expect((high - low) / high, hex).toBeLessThan(0.25);
    }
  });
});

describe('the iron roof over a truck door (finBrick)', () => {
  const g = buildDockCanopyIron([-20 / 3, 0, 20 / 3]);
  g.computeBoundingBox();
  const box = g.boundingBox!;

  it('stays inside what the rain keeps clear and under the dock’s sign', () => {
    // A moulding may stand a few centimetres past the dry ground; the roof may not fall short.
    expect(Math.abs(box.max.x - DRY.halfWidth)).toBeLessThan(0.06);
    expect(Math.abs(box.max.y - DRY.roofY)).toBeLessThan(0.06);
  });

  it('leaves a lorry its height between the columns, and the pigeons their ledge', () => {
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++)
      if (Math.abs(p.getX(i)) < 7.4) expect(p.getY(i)).toBeGreaterThan(5.2);
    const { y, z } = DOCK_CANOPY_IRON.lip;
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const ray = new THREE.Raycaster(new THREE.Vector3(1.3, 9, z), new THREE.Vector3(0, -1, 0));
    expect(Math.abs(ray.intersectObject(mesh)[0].point.y - y)).toBeLessThan(0.06);
  });

  it('leaves the dock’s name whole for somebody 13 m away in the yard', () => {
    // `DockFacadeSign` on the wall, in the canopy's frame: the dock's middle is 8 m behind it.
    const y = DOCK_FACADE_LINES.title.y - 1.15 + 0.36 * DOCK_FACADE_LINES.title.fontSize;
    const eye = new THREE.Vector3(-13, 1.7, 13);
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    for (const x of [-2.2, 0, 2.2]) {
      const sign = new THREE.Vector3(x, y, DOCK_FACADE_LINES.z + 0.33 - 8);
      const [way, far] = [sign.clone().sub(eye).normalize(), eye.distanceTo(sign)];
      const ray = new THREE.Raycaster(eye, way, 0, far);
      expect(ray.intersectObject(mesh)).toHaveLength(0);
    }
  });

  it('is cheap enough for a prop seen from the yard', () => {
    expect((g.index?.count ?? g.getAttribute('position').count) / 3).toBeLessThan(8000);
  });
});
