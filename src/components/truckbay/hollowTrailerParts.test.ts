import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DOCK_DECK, TRAILER_BED_Y } from '../../constants/dockLoading';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { CARGO_TRAILER_DEPTH_METRES } from '../../simulation/forkliftCargoStations';
import { FORKLIFT_PALLET_REACH_METRES } from '../models/ForkliftModel';
import { TRUCK_TYRE_WIDTH, TRUCK_WHEEL_LAYOUT, TRUCK_WHEEL_RADIUS } from './OptimizedTruckBay';
import {
  HOLLOW_DOOR,
  HOLLOW_REAR_LAMPS,
  HOLLOW_TRAILER,
  hollowTrailerLining,
  hollowTrailerMatte,
  hollowTrailerMetal,
  hollowTrailerSkin,
  parkedTrailerMatte,
  parkedTrailerMetal,
  placedTrailerDoors,
  TRAILER_AXLE_Z,
  TRAILER_BODY,
  TRAILER_CARGO_SLOTS,
  TRAILER_FORK_SLOT_Z,
  TRAILER_KINGPIN,
  TRAILER_LEG_Z,
  TRAILER_WHEEL_BOX,
  trailerDaylight,
  trailerDoorLeaf,
  trailerDoorMatrix,
} from './hollowTrailerParts';
import { DOCK_BUMPER_FACE_Z, TRAILER_REAR_OVERHANG } from './truckController';

const PALLET = { halfX: 0.45, halfZ: 0.4, top: 1.32 };
const triangles = (g: THREE.BufferGeometry) => (g.index?.count ?? g.attributes.position.count) / 3;
const box = (g: THREE.BufferGeometry) =>
  new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute);
/** What a ray from an eye meets first, among the parts an open trailer shows. */
const firstHit = (from: THREE.Vector3, to: THREE.Vector3, parts: THREE.BufferGeometry[]) => {
  const ray = new THREE.Raycaster(from, to.clone().sub(from).normalize());
  const meshes = parts.map((g) => new THREE.Mesh(g, new THREE.MeshBasicMaterial()));
  return ray.intersectObjects(meshes)[0];
};

describe('hollow trailer', () => {
  it('keeps the outline of the box it replaces, standing on its frame', () => {
    const b = box(hollowTrailerSkin());
    expect(b.max.y).toBeCloseTo(4.575, 4);
    expect(b.min.z).toBeCloseTo(-11.35, 4);
    expect(b.max.z).toBeCloseTo(-0.15, 4);
    expect(Math.max(b.max.x, -b.min.x)).toBeLessThanOrEqual(1.6);
  });

  it('is open at the back: an eye on the dock sees the headboard, not a wall', () => {
    const eye = new THREE.Vector3(0.3, 1.7, -16);
    for (const [x, y] of [
      [0, 1.2],
      [-0.9, 3],
      [0.9, 2.2],
    ]) {
      const hit = firstHit(eye, new THREE.Vector3(x, y, HOLLOW_TRAILER.headboardZ), [
        hollowTrailerSkin(),
        hollowTrailerMetal(),
        hollowTrailerLining(),
      ]);
      expect(hit.object).toHaveProperty('geometry.name', 'hollow-trailer-lining');
      expect(hit.point.z).toBeGreaterThan(-0.42);
    }
  });

  it('faces every part of its lining into the trailer', () => {
    const g = hollowTrailerLining();
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const [a, b, c, u] = [0, 1, 2, 3].map(() => new THREE.Vector3());
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1).sub(a);
      c.fromBufferAttribute(p, i + 2).sub(a);
      u.fromBufferAttribute(n, i);
      const turned = b.cross(c);
      expect(turned.length(), `triangle ${i / 3} has no area`).toBeGreaterThan(1e-7);
      expect(turned.normalize().dot(u)).toBeGreaterThan(0.999);
    }
    // The floor carries, the walls face each other.
    expect(box(g).min.x).toBeGreaterThanOrEqual(-1.2601);
  });

  it('gets darker toward the headboard and into its corners', () => {
    const at = (z: number) => trailerDaylight(0, 2, z);
    expect(at(-11)).toBeGreaterThan(at(-7));
    expect(at(-7)).toBeGreaterThan(at(-3));
    expect(at(-3) / at(-11)).toBeLessThan(0.45);
    expect(trailerDaylight(1.2, 0.72, -6)).toBeLessThan(trailerDaylight(1.2, 2, -6));
  });

  it('stands a load at the height the dock deck gives it', () => {
    expect(HOLLOW_TRAILER.floorY).toBeLessThan(TRAILER_BED_Y);
    expect(TRAILER_BED_Y - HOLLOW_TRAILER.floorY).toBeLessThan(0.004);
    expect(HOLLOW_DOOR.bottom).toBeGreaterThan(DOCK_DECK.topY);
  });

  it('covers every tyre that stands inside the body', () => {
    for (const [x, y, z, isTrailer] of TRUCK_WHEEL_LAYOUT) {
      if (!isTrailer) continue;
      const inner = Math.abs(x) - TRUCK_TYRE_WIDTH / 2;
      expect(TRAILER_WHEEL_BOX.innerX).toBeLessThan(inner);
      expect(TRAILER_WHEEL_BOX.top).toBeGreaterThan(y + TRUCK_WHEEL_RADIUS);
      // Where the tyre is above the floor, along the trailer.
      const reach = Math.sqrt(TRUCK_WHEEL_RADIUS ** 2 - (HOLLOW_TRAILER.floorY - y) ** 2);
      expect(TRAILER_WHEEL_BOX.front).toBeGreaterThan(z + reach);
      expect(TRAILER_WHEEL_BOX.rear).toBeLessThan(z - reach);
    }
  });

  it('gives every pallet a place clear of the walls, the wheel boxes and each other', () => {
    const slots = [...TRAILER_CARGO_SLOTS, { x: 0, z: TRAILER_FORK_SLOT_Z }];
    // The last place in the file is what a second forklift pallet would push into.
    const together = slots.filter((_, i) => i !== TRAILER_CARGO_SLOTS.length - 1);
    for (const { x, z } of slots) {
      const wide = Math.abs(x) + PALLET.halfX;
      expect(wide).toBeLessThan(HOLLOW_TRAILER.halfWidth - 0.03);
      expect(z + PALLET.halfZ).toBeLessThan(HOLLOW_TRAILER.headboardZ);
      expect(z - PALLET.halfZ).toBeGreaterThan(HOLLOW_TRAILER.mouthZ);
      const besideWheels =
        z - PALLET.halfZ < TRAILER_WHEEL_BOX.front && z + PALLET.halfZ > TRAILER_WHEEL_BOX.rear;
      if (besideWheels) expect(wide).toBeLessThan(TRAILER_WHEEL_BOX.innerX);
    }
    together.forEach((a, i) =>
      together.slice(i + 1).forEach((b) => {
        const apartX = Math.abs(a.x - b.x) - 2 * PALLET.halfX;
        const apartZ = Math.abs(a.z - b.z) - 2 * PALLET.halfZ;
        expect(Math.max(apartX, apartZ), `${JSON.stringify([a, b])}`).toBeGreaterThan(0.02);
      })
    );
  });

  it('keeps the place where the forklift pallet’s slide from the deck ends', () => {
    // The shipping lane's dock stop, and the reach the forks set a pallet down at.
    const stop = SITE_LAYOUT.routes.forklifts.shipping.points[4][2];
    const docked = DOCK_BUMPER_FACE_Z + TRAILER_REAR_OVERHANG + 0.02;
    const rest = stop + FORKLIFT_PALLET_REACH_METRES.authored + CARGO_TRAILER_DEPTH_METRES - docked;
    expect(TRAILER_FORK_SLOT_Z).toBeCloseTo(rest, 2);
  });

  it('hangs its doors clear of the deck, the guard and the side at every angle', () => {
    const b = new THREE.Box3();
    for (const side of [-1, 1] as const) {
      const leaf = trailerDoorLeaf(side);
      for (let angle = 0; angle <= HOLLOW_DOOR.foldedAngle + 1e-9; angle += Math.PI / 24) {
        const m = trailerDoorMatrix(side, angle);
        for (const g of [leaf.panel, leaf.hardware]) {
          b.copy(box(g)).applyMatrix4(m);
          expect(b.min.y).toBeGreaterThan(TRAILER_BED_Y);
          expect(b.max.y).toBeLessThan(4.36);
        }
      }
      // Shut, it meets the middle and the hinge; folded, it lies outside the side, inside the tyres.
      b.copy(box(leaf.panel)).applyMatrix4(trailerDoorMatrix(side, 0));
      expect(Math.min(Math.abs(b.min.x), Math.abs(b.max.x))).toBeCloseTo(0.02, 5);
      expect(Math.max(Math.abs(b.min.x), Math.abs(b.max.x))).toBeCloseTo(1.28, 5);
      for (const g of [leaf.panel, leaf.hardware]) {
        b.copy(box(g)).applyMatrix4(trailerDoorMatrix(side, HOLLOW_DOOR.foldedAngle));
        expect(Math.min(Math.abs(b.min.x), Math.abs(b.max.x))).toBeGreaterThanOrEqual(1.274);
        expect(Math.max(Math.abs(b.min.x), Math.abs(b.max.x))).toBeLessThan(1.57);
        expect(b.max.z).toBeLessThan(-9.72);
      }
    }
  });

  it('leaves the rear lamps in the beam when the doors open, each lens inside its housing', () => {
    const metal = box(hollowTrailerMetal());
    expect(metal.min.z).toBeGreaterThan(-(TRAILER_REAR_OVERHANG + 0.0));
    for (const { position, scale } of HOLLOW_REAR_LAMPS) {
      expect(position[1] + scale[1] / 2).toBeLessThan(TRAILER_BODY.bottom);
      const face = position[2] - scale[2] / 2;
      const hit = firstHit(
        new THREE.Vector3(position[0], position[1], -20),
        new THREE.Vector3(...position),
        [hollowTrailerMetal()]
      );
      // Nothing of the frame stands in front of a lens.
      expect(hit.point.z).toBeGreaterThan(face);
    }
  });

  it('leaves the space over a coupling plate empty, back to the landing legs', () => {
    const g = parkedTrailerMetal();
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 1) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const nearPlate = z > TRAILER_KINGPIN.z - 0.55 && Math.abs(x) < 1.2;
      const isPin = Math.hypot(x, z - TRAILER_KINGPIN.z) < 0.07;
      if (nearPlate && !isPin) expect(y).toBeGreaterThan(0.5);
    }
    expect(TRAILER_LEG_Z).toBeLessThan(TRAILER_KINGPIN.z);
    expect(box(g).min.y).toBeGreaterThan(0.01);
    expect(TRAILER_AXLE_Z).toBeCloseTo((-7.7 - 9) / 2, 6);
  });

  it('stays one draw a part, small enough to batch', () => {
    const doors = placedTrailerDoors(HOLLOW_DOOR.foldedAngle);
    const parts = {
      skin: hollowTrailerSkin(),
      metal: hollowTrailerMetal(),
      matte: hollowTrailerMatte(),
      lining: hollowTrailerLining(),
      parkedMetal: parkedTrailerMetal(),
      parkedMatte: parkedTrailerMatte(),
      panel: doors.panel,
      hardware: doors.hardware,
    };
    for (const [name, g] of Object.entries(parts)) {
      expect(triangles(g), name).toBeLessThan(name === 'lining' ? 3000 : 2200);
      expect(g.attributes.position.array, name).toBeInstanceOf(Float32Array);
      for (const v of g.attributes.position.array) if (!Number.isFinite(v)) throw new Error(name);
    }
    const drawn = (names: (keyof typeof parts)[]) =>
      names.reduce((sum, name) => sum + triangles(parts[name]), 0);
    expect(drawn(['skin', 'metal', 'matte', 'panel', 'hardware'])).toBeLessThan(2600);
    expect(drawn(['skin', 'parkedMetal', 'parkedMatte', 'panel', 'hardware'])).toBeLessThan(3400);
  });
});
