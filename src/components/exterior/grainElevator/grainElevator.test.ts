import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PERSONNEL_DOOR, PERSONNEL_DOORS } from '../../../constants/accessibilityLayout';
import { GRAIN_ELEVATOR_SOLIDS } from '../../../constants/grainElevatorLayout';
import { BULK_STORAGE_GALLERY, SITE_LAYOUT } from '../../../constants/siteLayout';
import { PlotGeometry } from '../../../utils/authoredPlotGeometry';
import { GRATE, RECEIVING_STAND } from '../../truckbay/grainIntakeParts';
import { yardIntakeBounds } from '../serviceYardDressingLayout';
import { GALLERY_SPANS } from './BucketElevator';
import { BUCKETS } from './elevatorMotion';
import { buildDrum, drumZ, GALLERY } from './galleryParts';
import {
  openRuns,
  receivingTroughGeometry,
  TROUGH,
  TROUGH_ROUTES,
  yardTroughGeometry,
} from './intakeTrough';
import {
  bucketGeometry,
  bucketWheatGeometry,
  glassGeometry,
  HEAD,
  LEG,
  LEG_WINDOWS,
  liningGeometry,
  towerGeometry,
} from './towerParts';

const boxOf = (geometry: THREE.BufferGeometry) => {
  geometry.computeBoundingBox();
  return geometry.boundingBox!;
};

describe('the elevator’s legs', () => {
  it('hides both ends of a strand in the boot and the head house, wherever the belt stands', () => {
    const lowest = BUCKETS.firstY + BUCKETS.pitch;
    const highest = BUCKETS.firstY + (BUCKETS.count - 1) * BUCKETS.pitch;
    expect(lowest).toBeLessThan(LEG.bottom);
    expect(highest).toBeGreaterThan(HEAD.floor);
    expect(highest + BUCKETS.pitch + LEG.bucketHeight).toBeLessThan(HEAD.top);
  });

  it('carries its buckets inside the casing, clear of the glass and the lining', () => {
    for (const geometry of [bucketGeometry(), bucketWheatGeometry()]) {
      const box = boxOf(geometry);
      expect(LEG.beltX + 0.016 - box.min.x).toBeLessThan(LEG.x + LEG.half - 0.1);
      expect(Math.max(-box.min.z, box.max.z)).toBeLessThan(LEG.half - 0.1);
    }
  });

  it('leaves every window open: nothing solid of the tower stands in front of the belt', () => {
    const paint = new THREE.MeshBasicMaterial();
    const { outline, fittings } = towerGeometry();
    const tower = [new THREE.Mesh(outline, paint), new THREE.Mesh(fittings, paint)];
    for (const side of [-1, 1])
      for (const [low, high] of LEG_WINDOWS) {
        const at = new THREE.Vector3(side * 6, low + (high - low) * 0.21, 0.2);
        const hit = new THREE.Raycaster(at, new THREE.Vector3(-side, 0, 0)).intersectObjects(
          tower
        )[0];
        // The first thing met is the belt, not the casing.
        expect(Math.abs(hit.point.x)).toBeLessThan(LEG.beltX + 0.03);
      }
    // Its lining is a wall behind the glass and does not come through it.
    expect(boxOf(liningGeometry()).max.z).toBeLessThan(LEG.half);
    expect(boxOf(glassGeometry()).max.z).toBeLessThan(LEG.half);
  });
});

describe('the gallery', () => {
  it('joins the old ports and keeps the old outline the silos’ saddles were made to', () => {
    const { head, nearBin, farBin } = BULK_STORAGE_GALLERY;
    const ends = [
      [head, nearBin],
      [nearBin, farBin],
    ];
    GALLERY_SPANS.forEach(({ span, position, quaternion, geometry }, i) => {
      [-1, 1].forEach((s, k) => {
        const port = new THREE.Vector3(0, 0, (s * span.length) / 2)
          .applyQuaternion(quaternion)
          .add(position);
        expect(port.distanceTo(new THREE.Vector3(...ends[i][k]))).toBeLessThan(1e-6);
      });
      const { outline, fittings } = geometry();
      const box = boxOf(outline).union(boxOf(fittings));
      expect(box.max.x).toBeLessThan(1.21);
      expect(box.min.y).toBeGreaterThan(-1.4);
      expect(box.min.y).toBeLessThan(-1.36);
    });
  });

  it('begins its walkway outside the head house, below its floor', () => {
    const { span, position, quaternion } = GALLERY_SPANS[0];
    const start = new THREE.Vector3(0, GALLERY.railY, -span.length / 2 + span.walkFrom)
      .applyQuaternion(quaternion)
      .add(position);
    const [, , z] = SITE_LAYOUT.bulkStorage.elevator.position;
    expect(start.z - z).toBeGreaterThan(HEAD.depth / 2 + 0.1);
  });

  it('turns its drums clear of the walkway, the pan and the hand rail', () => {
    const g = new PlotGeometry();
    buildDrum(g);
    const box = boxOf(g.finish());
    expect(GALLERY.drum.y + box.min.y).toBeGreaterThan(GALLERY.walkY);
    expect(GALLERY.drum.y + box.max.y).toBeLessThan(GALLERY.railY);
    expect(box.max.x).toBeLessThan(GALLERY.railX - 0.05);
    for (const { span } of GALLERY_SPANS) expect(drumZ(span.length)).toBeLessThan(span.length / 2);
  });
});

describe('the troughs', () => {
  it('start at the two grates and end at the elevator', () => {
    const [from] = TROUGH_ROUTES.receiving;
    expect(from[0] - RECEIVING_STAND.x - GRATE.halfWidth - GRATE.kerb).toBeCloseTo(0.02, 5);
    expect(Math.abs(from[1] - (RECEIVING_STAND.z - GRATE.z))).toBeLessThan(GRATE.halfLength);
    const grate = yardIntakeBounds();
    const [yard] = TROUGH_ROUTES.yard;
    expect(grate.minX - yard[0]).toBeCloseTo(0.02, 5);
    expect(yard[1]).toBeGreaterThan(grate.minZ);
    expect(yard[1]).toBeLessThan(grate.maxZ);
    const [plinth] = GRAIN_ELEVATOR_SOLIDS;
    const end = TROUGH_ROUTES.yard[TROUGH_ROUTES.yard.length - 1];
    expect(end[0] - plinth.maxX).toBeCloseTo(0.05, 5);
  });

  it('stop on both sides of the walk painted from the back door, and nowhere else', () => {
    const [first, second] = openRuns(TROUGH_ROUTES.receiving);
    const { x } = PERSONNEL_DOORS.find((door) => door.outward < 0)!;
    expect(first.to[0]).toBeCloseTo(x - PERSONNEL_DOOR.walkWidth / 2, 5);
    expect(second.from[0]).toBeCloseTo(x + PERSONNEL_DOOR.walkWidth / 2, 5);
    expect(openRuns(TROUGH_ROUTES.yard)).toHaveLength(TROUGH_ROUTES.yard.length - 1);
  });

  it('lie level with the paving wherever a person or a lorry crosses them', () => {
    for (const geometry of [receivingTroughGeometry(), yardTroughGeometry()]) {
      const position = geometry.getAttribute('position');
      for (let i = 0; i < position.count; i += 1) {
        const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
        const inside = GRAIN_ELEVATOR_SOLIDS.some(
          (s) => x > s.minX - 0.6 && x < s.maxX + 0.95 && z > s.minZ - 0.7 && z < s.maxZ + 0.7
        );
        if (!inside) expect(y, `${x}, ${z}`).toBeLessThan(TROUGH.top + 0.013);
      }
    }
  });
});
