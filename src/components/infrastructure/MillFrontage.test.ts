import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { PERSONNEL_DOOR, PERSONNEL_DOORS } from '../../constants/accessibilityLayout';
import { FRONT_DOOR } from '../../constants/frontEntrance';
import { DockLabelBoard } from './OpenDockOpening';
import { millSignGeometry, type SignSpec } from '../truckbay/millSigns';
import { MachineType } from '../../types';
import { type SpoutMachine, buildSpoutRoutes, SPOUT_PIPE_RADIUS } from '../flow/spoutRoutes';
import { buildMillFrontage, buildGalleryCastings } from './MillFrontage';
import {
  buildFactoryGlazing,
  buildFactoryFacadeFrames,
  buildFactoryGlazingBars,
  buildFactoryRoofGlazing,
  ROOF_SKYLIGHT_LAYOUT,
  ROOF_HALF_CENTRE,
} from './OptimizedFactoryInfrastructure';

describe('mill frontage', () => {
  const { brick, trim, lamps } = buildMillFrontage();
  it('retains the corner attributes of both indexed castings and flat plates', () => {
    const build = () => {
      const faces = new PlotGeometry();
      faces.box([2, 1, 1], [0, 0, 0], '#4e4639');
      faces.add(new THREE.PlaneGeometry(1, 2).toNonIndexed().translate(0, 0, 1), '#cead7f');
      return faces;
    };
    const flat = build().finish();
    const indexed = build().finish({ keepIndices: true });
    expect(flat.index).toBeNull();
    expect(indexed.index?.count).toBe(flat.getAttribute('position').count);
    expect(indexed.getAttribute('position').count).toBeLessThan(
      flat.getAttribute('position').count
    );
    const expanded = indexed.toNonIndexed();
    for (const k of ['position', 'normal', 'uv', 'color']) {
      expect(expanded.getAttribute(k).array).toEqual(flat.getAttribute(k).array);
    }
    flat.dispose();
    indexed.dispose();
    expanded.dispose();
  });

  // Check every triangle, including trim that crosses the opening without a
  // vertex inside it. A non-pickable mesh still obstructs a person visually.
  function intrusions(volume: THREE.Box3) {
    const hits = new THREE.Box3();
    const triangle = new THREE.Triangle();
    for (const mesh of [brick, trim, lamps]) {
      const p = mesh.getAttribute('position');
      const count = mesh.index?.count ?? p.count;
      for (let i = 0; i < count; i += 3) {
        triangle.a.fromBufferAttribute(p, mesh.index?.getX(i) ?? i);
        triangle.b.fromBufferAttribute(p, mesh.index?.getX(i + 1) ?? i + 1);
        triangle.c.fromBufferAttribute(p, mesh.index?.getX(i + 2) ?? i + 2);
        if (volume.intersectsTriangle(triangle)) {
          hits.expandByPoint(triangle.a).expandByPoint(triangle.b).expandByPoint(triangle.c);
        }
      }
    }
    return hits.isEmpty() ? null : [hits.min.toArray(), hits.max.toArray()];
  }

  it.each([SITE_LAYOUT.portals.shipping, SITE_LAYOUT.portals.receiving])(
    'anchors both $id boards to the frame and leaves both faces readable',
    ({ centre, normal, height, label }) => {
      const group = DockLabelBoard({ height, label }).props;
      const sign = new THREE.Vector3(...centre).addScaledVector(
        new THREE.Vector3(...normal),
        group.position[2] - 2
      );
      sign.y = group.position[1];
      const parts = group.children.flat() as Array<{
        props: {
          position?: THREE.Vector3Tuple;
          geometry?: THREE.BufferGeometry;
          scale?: THREE.Vector3Tuple;
          sign?: SignSpec;
        };
      }>;
      const solids: THREE.Box3[] = [],
        faces: number[] = [];
      for (const {
        props: { position = [0, 0, 0], scale, geometry, sign: painted },
      } of parts) {
        const at = sign
          .clone()
          .add(new THREE.Vector3(position[0] * normal[2], position[1], position[2] * normal[2]));
        if (geometry && scale) {
          geometry.computeBoundingBox();
          solids.push(
            geometry
              .boundingBox!.clone()
              .applyMatrix4(new THREE.Matrix4().makeScale(...scale))
              .translate(at)
          );
        } else if (painted) {
          // A signwritten board (A15): its letters lie on the side away from the glass.
          const board = millSignGeometry(painted);
          board.computeBoundingBox();
          const out = Math.sign(position[2] * normal[2]);
          const plate = board.boundingBox!.clone();
          if (out < 0) plate.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI));
          solids.push(plate.translate(at));
          faces.push(out > 0 ? plate.max.z + 0.001 : plate.min.z - 0.001);
          board.dispose();
        }
      }
      const panes = buildFactoryGlazing();
      const frames = [...buildFactoryFacadeFrames(panes), ...buildFactoryGlazingBars(panes)].map(
        ({ position, scale }) =>
          new THREE.Box3().setFromCenterAndSize(
            new THREE.Vector3(...position),
            new THREE.Vector3(...scale)
          )
      );
      const plates = solids.filter((s) => s.getSize(new THREE.Vector3()).x > 5);
      const bolts = solids.filter((s) => !plates.includes(s));
      expect(plates).toHaveLength(2);
      expect(bolts).toHaveLength(2);
      for (const bolt of bolts) {
        const seated = (target: THREE.Box3) => {
          const span = target.clone().intersect(bolt).getSize(new THREE.Vector3());
          return Math.min(span.x, span.y, span.z) > 0.004;
        };
        expect(frames.some(seated)).toBe(true);
        expect(plates.every(seated)).toBe(true);
      }
      expect(faces).toHaveLength(2);
      for (const z of faces) {
        const direction = Math.sign(z - sign.z);
        const view = new THREE.Box3().setFromCenterAndSize(
          new THREE.Vector3(0, sign.y, z + direction * 0.7),
          new THREE.Vector3(6.06, 1.24, 1.4)
        );
        expect([...frames, ...solids].some((box) => view.intersectsBox(box))).toBe(false);
        expect(intrusions(view)).toBeNull();
      }
    }
  );

  it.each(PERSONNEL_DOORS)(
    'keeps the whole $id level landing and door clear',
    ({ x, wallZ, outward }) => {
      const { openingTop, landing } = PERSONNEL_DOOR;
      const clear = (width: number, top: number, from = 0, foot = 0) => {
        const [depth, middle] = [landing.depth - from, (landing.depth + from) / 2];
        const centre = new THREE.Vector3(x, (foot + top) / 2, wallZ + outward * middle);
        const size = new THREE.Vector3(width, top - foot, depth);
        expect(intrusions(new THREE.Box3().setFromCenterAndSize(centre, size))).toBeNull();
      };
      if (wallZ < 0) return clear(landing.width, openingTop);
      // The front door's porch stands on its landing: 2 m wide and 2.2 m high through it, and the
      // whole landing before it. Its mat is let in and stands 4 mm proud: no lip for a wheel.
      clear(2 * FRONT_DOOR.half - 0.01, FRONT_DOOR.height - 0.01, 0, 0.005);
      clear(landing.width, openingTop, FRONT_DOOR.porch.front + 0.1, 0.005);
    }
  );

  it.each(Object.values(SITE_LAYOUT.portals))(
    'leaves $id clear across the full width and height',
    ({ centre, height, halfWidth, normal }) => {
      const point = new THREE.Vector3(...centre).addScaledVector(new THREE.Vector3(...normal), 1);
      point.y = height / 2;
      const size = new THREE.Vector3(
        normal[0] ? 2 : 2 * halfWidth,
        height,
        normal[2] ? 2 : 2 * halfWidth
      );
      expect(intrusions(new THREE.Box3().setFromCenterAndSize(point, size))).toBeNull();
    }
  );
});

it('keeps every pane centre open to the sky through the assembled lanterns', () => {
  const lights = buildFactoryRoofGlazing();
  const facade = buildMillFrontage({
    lights,
    ridgeY: ROOF_SKYLIGHT_LAYOUT.deckPoint(1, -ROOF_HALF_CENTRE).y,
  });
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const opaque = [facade.trim, facade.lamps].map((g) => new THREE.Mesh(g, material));
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 10.25);
  try {
    expect(lights).toHaveLength(6);
    expect(facade.glazing).toBeDefined();
    const glass = new THREE.Mesh(facade.glazing!, material);
    for (const {
      position: [x, y, z],
      scale: [w, , d],
    } of lights) {
      for (const dx of [-w / 3, 0, w / 3])
        for (const dz of [-d / 3, 0, d / 3]) {
          ray.ray.origin.set(x + dx, y + 10, z + dz);
          expect(ray.intersectObjects(opaque)).toHaveLength(0);
          expect(ray.intersectObject(glass)[0]?.point.y).toBeGreaterThan(y + 1.75);
        }
      // Positive controls: both crown rails stand on the lines of the lower ties.
      for (const dx of [-w / 6, w / 6]) {
        ray.ray.origin.set(x + dx, y + 10, z + 0.5);
        expect(ray.intersectObjects(opaque)[0]?.point.y).toBeGreaterThan(y + 3.5);
      }
    }
  } finally {
    material.dispose();
    for (const g of Object.values(facade)) g.dispose();
  }
});

describe('gallery castings', () => {
  it('keeps the eleven spouting runs open, including the three holes beside the north posts', () => {
    const { silos, rollerMills, sifters, packers } = SITE_LAYOUT.machines;
    const dims = SITE_LAYOUT.machineDimensions;
    const routes = buildSpoutRoutes(
      (
        [
          [silos, MachineType.SILO, dims.silo],
          [rollerMills, MachineType.ROLLER_MILL, dims.rollerMill],
          [sifters, MachineType.PLANSIFTER, dims.sifter],
          [packers, MachineType.PACKER, dims.packer],
        ] as const
      ).flatMap(([anchors, type, size]) =>
        anchors.map(
          ({ position, id }): SpoutMachine => ({
            id,
            type,
            position: [...position],
            size: [...size],
          })
        )
      )
    );
    expect(routes).toHaveLength(11);
    const cast = buildGalleryCastings();
    const triangle = new THREE.Triangle();
    const box = new THREE.Box3();
    for (const mesh of Object.values(cast)) {
      const bounds = mesh.boundingBox!.clone().expandByScalar(SPOUT_PIPE_RADIUS);
      const p = mesh.getAttribute('position');
      const samples = routes.flatMap(({ curve, length }) =>
        curve
          .getSpacedPoints(Math.ceil(length / 0.08))
          .filter(
            (v) =>
              bounds.containsPoint(v) &&
              Math.abs(Math.abs(v.z - SITE_LAYOUT.factory.zones.sifting) - 4.8) < 1.1
          )
      );
      for (let i = 0; i < p.count; i += 3) {
        triangle.a.fromBufferAttribute(p, i);
        triangle.b.fromBufferAttribute(p, i + 1);
        triangle.c.fromBufferAttribute(p, i + 2);
        box
          .setFromPoints([triangle.a, triangle.b, triangle.c])
          .expandByScalar(SPOUT_PIPE_RADIUS + 0.006);
        if (samples.some((v) => box.containsPoint(v)))
          throw new Error('Spout contact at ' + box.getCenter(new THREE.Vector3()).toArray());
      }
      mesh.dispose();
    }
  });
});
