import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { MACHINE_FINISH_GEOMETRY } from './machineFinishGeometry';
import {
  PACKER_DOOR,
  packerDoorBlacks,
  packerDoorIronmongery,
  packerDoorPaint,
  SIFTER_DOOR,
  sifterDoorBlacks,
  sifterDoorFascia,
  sifterDoorIronmongery,
} from './machineDoorCraft';
import {
  MACHINE_MATERIALS,
  SILO_FLOOD_HEAD_ANGLES,
  siloFloodHeadDirection,
} from './machineSurfaces';
import { SMOOTH_PAINT } from './machinePaint';
import {
  addAerationDucts,
  addSiloOutlet,
  aerationBranch,
  createSiloAnchorChairs,
  createSiloPost,
  createSiloPostFeet,
  SILO_CHAIR_ANGLES,
  SILO_FOOT,
  SILO_OUTLET,
} from './siloServiceCraft';

const triangles = (g: THREE.BufferGeometry) =>
  (g.index ? g.index.count : g.getAttribute('position').count) / 3;

function sound(g: THREE.BufferGeometry, name: string) {
  const position = g.getAttribute('position');
  const normal = g.getAttribute('normal');
  for (let i = 0; i < position.count; i += 1) {
    expect(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i)), name).toBe(
      true
    );
    expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)), name).toBeCloseTo(1, 2);
  }
}

const vertices = (g: THREE.BufferGeometry) => {
  const position = g.getAttribute('position');
  return Array.from({ length: position.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(position, i)
  );
};

describe('machine paint (art B10)', () => {
  it('puts one even coat on the doors and the cabinets round them', () => {
    const { recess, packer } = MACHINE_MATERIALS;
    expect(recess.normalMap).toBe(packer.normalMap);
    expect(recess.normalScale.x).toBeCloseTo(SMOOTH_PAINT.recess.peel, 6);
    expect(packer.normalScale.x).toBeCloseTo(SMOOTH_PAINT.packer.peel, 6);
    expect(recess.roughness).toBeCloseTo(SMOOTH_PAINT.recess.roughness, 6);
  });
});

describe('machine doors (art B10)', () => {
  it('hangs real leaves with dark seams between them, clear of the placards', () => {
    // Placards lie 15 mm in front of the panel faces they were planned for.
    expect(PACKER_DOOR.face).toBeCloseTo(1.81, 6);
    expect(SIFTER_DOOR.face).toBeCloseTo(3.105, 6);
    expect(PACKER_DOOR.door[0] - PACKER_DOOR.cover[1]).toBeGreaterThan(0.015);
    expect(SIFTER_DOOR.right[0] - SIFTER_DOOR.left[1]).toBeGreaterThan(0.03);
    // Nothing of the packer's cover stands where its 0.78 x 0.26 name plate is bolted.
    const plate = new THREE.Box3(
      new THREE.Vector3(-0.39, 2.49, 1.812),
      new THREE.Vector3(0.39, 2.75, 1.9)
    );
    for (const part of [...packerDoorIronmongery(), packerDoorPaint()]) {
      const box = new THREE.Box3().setFromObject(new THREE.Mesh(part));
      if (part.name === 'packer-folded-doors-and-lands') continue;
      expect(box.intersectsBox(plate)).toBe(false);
    }
  });

  it('is sound geometry at a bounded cost', () => {
    const doors = {
      packerDoorBlacks: [packerDoorBlacks(), 500],
      packerDoorPaint: [packerDoorPaint(), 850],
      sifterDoorBlacks: [sifterDoorBlacks(), 600],
      sifterDoorFascia: [sifterDoorFascia(), 600],
    } as const;
    for (const [name, [geometry, budget]] of Object.entries(doors)) {
      sound(geometry, name);
      expect(triangles(geometry), name).toBeLessThan(budget);
    }
    const sum = (parts: THREE.BufferGeometry[]) => parts.reduce((all, g) => all + triangles(g), 0);
    expect(sum(packerDoorIronmongery())).toBeLessThan(2300);
    expect(sum(sifterDoorIronmongery())).toBeLessThan(900);
  });

  it('is what the machines wear', () => {
    const worn = MACHINE_FINISH_GEOMETRY;
    expect(worn.packerRecess.name).toBe('packer-black-door-leaves');
    expect(worn.packerCovers.name).toBe('packer-folded-doors-and-lands');
    expect(triangles(worn.sifterServiceFace)).toBe(triangles(sifterDoorFascia()));
    expect(triangles(worn.sifterServiceRecess)).toBe(triangles(sifterDoorBlacks()));
  });
});

describe('silo feet, ducts and outlets (art B10)', () => {
  const [sx, sy, sz] = SITE_LAYOUT.machineDimensions.silo.map(
    (side, axis) => side / [4.5, 16, 4.5][axis]
  );

  it('stands four posts under the collar and a chair at none of them', () => {
    const post = createSiloPost();
    post.computeBoundingBox();
    // The leg instance: 0.07 wide and 3 tall, centred at 1.5 in the silo's own metres.
    const top = (post.boundingBox!.max.y * 3 + 1.5) * sy;
    const foot = (post.boundingBox!.min.y * 3 + 1.5) * sy;
    expect(top).toBeLessThanOrEqual(SILO_FOOT.collar + 1e-4);
    expect(top).toBeGreaterThan(SILO_FOOT.collar - 0.02);
    expect(foot).toBeGreaterThanOrEqual(0);
    expect(foot).toBeLessThan(0.15);
    for (const angle of SILO_CHAIR_ANGLES) {
      // The posts stand on the diagonals.
      const off = Math.abs((((angle % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2)) - Math.PI / 4);
      expect(off * SILO_FOOT.skirt).toBeGreaterThan(0.4);
    }
    sound(post, 'post');
    sound(createSiloPostFeet(), 'post feet');
    const chairs = createSiloAnchorChairs();
    sound(chairs, 'chairs');
    expect(triangles(chairs)).toBeLessThanOrEqual(1568);
    // On the slab: nothing hangs below it, something stands on it.
    const lowest = Math.min(...vertices(chairs).map((v) => v.y * sy));
    expect(lowest).toBeGreaterThanOrEqual(-1e-6);
    expect(lowest).toBeLessThan(0.01);
    expect(sz).toBe(sx);
  });

  it('runs each round duct straight into the skirt, clear of posts and floodlights', () => {
    const [x] = SITE_LAYOUT.machines.silos[0].position;
    for (const bz of [52.5, 39.5, 26.5, 13.5]) {
      for (const side of [-1, 1] as const) {
        const path = aerationBranch(bz, side).map((p) => new THREE.Vector3(...p));
        const siloZ = bz + side * 6.5;
        const from = (p: THREE.Vector3) => Math.hypot(p.x - x, p.z - siloZ);
        const [outside, inside] = path.slice(-2);
        expect(from(outside)).toBeGreaterThan(SILO_FOOT.skirt);
        expect(from(inside)).toBeLessThan(SILO_FOOT.skirt);
        const radial = new THREE.Vector3(x - outside.x, 0, siloZ - outside.z).normalize();
        expect(inside.clone().sub(outside).normalize().dot(radial)).toBeGreaterThan(0.999);
        // The post on that diagonal, and the flood heads round the bin.
        const azimuth = Math.atan2(outside.z - siloZ, outside.x - x);
        const post = Math.sign(azimuth) * (Math.PI / 4);
        expect(Math.abs(azimuth - post) * SILO_FOOT.skirt).toBeGreaterThan(0.15 + 0.17);
      }
    }
  });

  it('keeps duct and outlet off the paths of the flood heads', () => {
    const g = new PlotGeometry();
    addAerationDucts(g, 71.55, 52.5);
    for (const { position } of SITE_LAYOUT.machines.silos)
      addSiloOutlet(g, position[0], position[2]);
    const all = g.finish({ keepIndices: true });
    sound(all, 'apron ducts');
    const points = vertices(all);
    // Above the slab, and below the hoppers' cone.
    expect(Math.min(...points.map((p) => p.y))).toBeGreaterThan(-1e-6);
    expect(Math.max(...points.map((p) => p.y))).toBeLessThan(2.6);
    const [x, , z] = SITE_LAYOUT.machines.silos[0].position;
    for (const degrees of SILO_FLOOD_HEAD_ANGLES) {
      const [dx, dz] = siloFloodHeadDirection(degrees);
      const outlet = -SILO_OUTLET.round;
      const turn = Math.abs(Math.atan2(dz, dx) - outlet);
      if (dx > 0) expect(turn * SILO_FOOT.skirt, `${degrees}`).toBeGreaterThan(0.6);
    }
    expect(Math.max(...points.filter((p) => Math.abs(p.z - z) < 3).map((p) => p.x))).toBeLessThan(
      x + 8
    );
  });
});
