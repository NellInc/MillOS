import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  buildSpoutHangers,
  createSpoutTubeGeometry,
  getSpoutRouteMaterials,
  HANGER_CLAMP,
  spoutRouteRadii,
  SPOUT_REFLECT,
  SPOUT_REFLECT_GLSL,
  SPOUT_UV,
  spoutTubeArcLengthUvs,
} from './SpoutingSystem';
import { visualTerm } from '../runtime/visualTerms';
import {
  SITE_LAYOUT,
  MILL_PROCESS_PORTS,
  SIFTER_LAYOUT,
  PACKER_HOPPER_LAYOUT,
  PROCESS_MACHINE_INSTALL_SCALE,
  installMachinePoint,
} from '../constants/siteLayout';
import { MachineType, type MachineData } from '../types';
import { MACHINE_PART_GEOMETRY } from './machines/CompactMachines';
import { buildSpoutRoutes, SPOUT_PIPE_RADIUS } from './flow/spoutRoutes';
import { ORM_MEAN_ROUGHNESS, PIPE_MATERIALS } from '../utils/sharedMaterials';
import { generateMachinePanelNormal, generateProceduralNormal } from '../textures/normalGenerator';

describe('process spouting finishes', () => {
  it('keeps distinct paint and galvanised metal finishes at their intended final roughness', () => {
    const materials = getSpoutRouteMaterials();
    // Weathered galvanised intake and stainless product lines (SPOUT_FINISH).
    for (const [family, expected] of Object.entries({
      intake: 0.5,
      pneumatic: 0.38,
      finished: 0.36,
    })) {
      const material = materials[family as keyof typeof materials];
      expect(material.roughness * ORM_MEAN_ROUGHNESS).toBeCloseTo(expected, 5);
      expect(material.roughnessMap).toBeDefined();
      expect(material.roughness).toBeLessThanOrEqual(1);
      expect(material.metalness).toBe(family === 'pneumatic' ? 0 : 1);
      expect(material.map).toBeNull();
      expect(material.name).toBe(`process-spout-${family}`);
    }
  });

  it('shares one fine rolled-sheet normal without mutating the global pipe library', () => {
    const materials = getSpoutRouteMaterials();
    const normal = materials.intake.normalMap!;
    expect(normal).toBe(materials.pneumatic.normalMap);
    expect(normal).toBe(materials.finished.normalMap);
    expect(normal.colorSpace).toBe(THREE.NoColorSpace);
    expect(normal.repeat.toArray()).toEqual([6, 1]);
    expect(normal.source).toBe(generateProceduralNormal(256, 0.12, 16).source);
    expect(normal).not.toBe(generateProceduralNormal(256, 0.12, 16));
    expect(normal.source).not.toBe(generateMachinePanelNormal(256, 4, 6).source);
    expect(materials.intake).not.toBe(PIPE_MATERIALS.lightPipe);
    expect(materials.finished).not.toBe(PIPE_MATERIALS.lightPipe);
    expect(PIPE_MATERIALS.lightPipe.color.getHexString()).toBe('c5d0cf');
    expect(PIPE_MATERIALS.lightPipe.roughness).toBe(0.72);
    expect(PIPE_MATERIALS.whitePipe.color.getHexString()).toBe('dde2dc');
    expect(getSpoutRouteMaterials()).toBe(materials);
  });

  it('straps every run a trapeze carries, on the run itself (knobs in mid-air in packing)', () => {
    const routes = buildSpoutRoutes(siteMachines);
    const radii = spoutRouteRadii(routes);
    const { beams, clamps } = buildSpoutHangers(routes, radii);
    expect(beams.length).toBeGreaterThan(0);
    expect(clamps.length).toBeGreaterThanOrEqual(beams.length);
    const samples = routes.flatMap((route, index) =>
      route.curve.getSpacedPoints(4000).map((point) => ({ point, radius: radii[index] }))
    );
    for (const { start, end, radius } of clamps) {
      const centre = new THREE.Vector3(...start).add(new THREE.Vector3(...end)).multiplyScalar(0.5);
      const nearest = samples.reduce((best, sample) =>
        sample.point.distanceTo(centre) < best.point.distanceTo(centre) ? sample : best
      );
      expect(nearest.point.distanceTo(centre)).toBeLessThan(0.05);
      expect(radius).toBeGreaterThan(nearest.radius);
      expect(new THREE.Vector3(...start).distanceTo(new THREE.Vector3(...end))).toBeCloseTo(
        HANGER_CLAMP.width,
        6
      );
    }
  });

  it('lays u along the tube by length, not by sweep station (pale band per spool)', () => {
    // A 10 m straight then a tight bend: the bend gets many stations, the straight two.
    const path = new THREE.CurvePath<THREE.Vector3>();
    path.add(new THREE.LineCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(10, 0, 0)));
    path.add(
      new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(10, 0, 0),
        new THREE.Vector3(10.5, 0, 0),
        new THREE.Vector3(10.5, -0.5, 0)
      )
    );
    const tube = spoutTubeArcLengthUvs(createSpoutTubeGeometry(path, 8));
    const uv = tube.getAttribute('uv');
    const position = tube.getAttribute('position');
    const { tubularSegments, radialSegments } = tube.parameters;
    const ring = radialSegments + 1;
    // Along the bottom line of vertices, u per metre is the same everywhere.
    for (let i = 1; i <= tubularSegments; i++) {
      const a = (i - 1) * ring;
      const b = i * ring;
      const du = uv.getX(b) - uv.getX(a);
      const dx = new THREE.Vector3()
        .fromBufferAttribute(position, b)
        .distanceTo(new THREE.Vector3().fromBufferAttribute(position, a));
      expect(du).toBeGreaterThan(0);
      if (dx > 0.5) expect(du * SPOUT_UV.metresPerU).toBeCloseTo(dx, 1);
    }
    expect(uv.getX(tubularSegments * ring) * SPOUT_UV.metresPerU).toBeGreaterThan(10);
    tube.dispose();
  });

  it('mirrors the hall, not the grass or the night sky, on top of the world-surface finish', () => {
    // `packing` at noon: an olive band under every run; at night cyan patches.
    const materials = getSpoutRouteMaterials();
    for (const material of Object.values(materials)) {
      const shader = {
        uniforms: THREE.UniformsUtils.clone(THREE.ShaderLib.standard.uniforms),
        vertexShader: THREE.ShaderLib.standard.vertexShader,
        fragmentShader: THREE.ShaderLib.physical.fragmentShader,
      };
      material.onBeforeCompile(
        shader as unknown as THREE.WebGLProgramParametersWithUniforms,
        null as unknown as THREE.WebGLRenderer
      );
      expect(shader.uniforms.uMchSpoutReflect).toBe(visualTerm('mchSpoutReflect'));
      expect(shader.fragmentShader).toContain(SPOUT_REFLECT_GLSL);
      // The world surface is still there underneath.
      expect(material.userData.millosWorldSurface).toBeDefined();
      expect(material.customProgramCacheKey()).toMatch(new RegExp(`_${SPOUT_REFLECT.cacheKey}$`));
      expect(material.customProgramCacheKey().length).toBeGreaterThan(
        SPOUT_REFLECT.cacheKey.length + 1
      );
    }
  });
});

const siteMachineGroups = [
  [SITE_LAYOUT.machines.silos, MachineType.SILO, SITE_LAYOUT.machineDimensions.silo],
  [
    SITE_LAYOUT.machines.rollerMills,
    MachineType.ROLLER_MILL,
    SITE_LAYOUT.machineDimensions.rollerMill,
  ],
  [SITE_LAYOUT.machines.sifters, MachineType.PLANSIFTER, SITE_LAYOUT.machineDimensions.sifter],
  [SITE_LAYOUT.machines.packers, MachineType.PACKER, SITE_LAYOUT.machineDimensions.packer],
] as const;
const siteMachines = siteMachineGroups.flatMap(([anchors, type, size]) =>
  anchors.map((anchor) => ({ ...anchor, position: [...anchor.position], type, size: [...size] }))
) as MachineData[];

describe('shared service-rack routes', () => {
  it('preserves every real source and destination port and status-only cache identity', () => {
    const routes = buildSpoutRoutes(siteMachines);
    expect(routes).toHaveLength(11);
    const assertPort = (index: number, start: readonly number[], end: readonly number[]) => {
      expect(routes[index].curve.getPointAt(0).toArray()).toEqual(start);
      expect(
        routes[index].curve
          .getPointAt(1)
          .distanceTo(new THREE.Vector3(...(end as [number, number, number])))
      ).toBeLessThan(1e-8);
    };
    SITE_LAYOUT.machines.rollerMills.forEach((mill, index) => {
      const silo = SITE_LAYOUT.machines.silos[index % SITE_LAYOUT.machines.silos.length];
      const sifter = SITE_LAYOUT.machines.sifters[index % SITE_LAYOUT.machines.sifters.length];
      // Ports are authored on the machine and installed with it.
      const millMachine = siteMachines.find((m) => m.id === mill.id)!;
      const sifterMachine = siteMachines.find((m) => m.id === sifter.id)!;
      assertPort(
        index,
        [silo.position[0], 3, silo.position[2]],
        installMachinePoint(millMachine, MILL_PROCESS_PORTS.intake)
      );
      assertPort(
        4 + index,
        installMachinePoint(millMachine, MILL_PROCESS_PORTS.pneumatic),
        installMachinePoint(sifterMachine, [
          0,
          SIFTER_LAYOUT.inletCentreY + SIFTER_LAYOUT.inletHeight / 2,
          0,
        ])
      );
    });
    SITE_LAYOUT.machines.packers.forEach((packer, index) => {
      const sifter = SITE_LAYOUT.machines.sifters[index];
      assertPort(
        8 + index,
        [sifter.position[0], sifter.position[1] - 2, sifter.position[2]],
        installMachinePoint(siteMachines.find((m) => m.id === packer.id)!, [
          0,
          PACKER_HOPPER_LAYOUT.centreY + PACKER_HOPPER_LAYOUT.scale[1] / 2,
          0,
        ])
      );
    });
    expect(
      buildSpoutRoutes(
        siteMachines.map((machine) => ({
          ...machine,
          status: 'OFFLINE',
        })) as unknown as MachineData[]
      )
    ).toBe(routes);
  });

  it('seats every finished-product pipe on the real hopper cap rather than floating above it', () => {
    const material = new THREE.MeshBasicMaterial();
    const hopper = new THREE.Mesh(MACHINE_PART_GEOMETRY.hopper, material);
    // The hopper as installed: authored layout times the packer's install scale.
    const k = PROCESS_MACHINE_INSTALL_SCALE.packer;
    hopper.scale.set(...(PACKER_HOPPER_LAYOUT.scale.map((s) => s * k) as [number, number, number]));
    const finished = buildSpoutRoutes(siteMachines).filter((route) => route.family === 'finished');
    try {
      SITE_LAYOUT.machines.packers.forEach((packer, index) => {
        hopper.position.set(
          packer.position[0],
          packer.position[1] + PACKER_HOPPER_LAYOUT.centreY * k,
          packer.position[2]
        );
        hopper.updateMatrixWorld(true);
        const end = finished[index].curve.getPointAt(1);
        expect(end.y - packer.position[1]).toBeCloseTo(6.47 * k, 6);
        // Raycast the emitted tube's terminal ring, not a copied bore radius.
        const tube = createSpoutTubeGeometry(finished[index].curve, 12);
        const positions = tube.getAttribute('position');
        try {
          for (let vertex = positions.count - 13; vertex < positions.count; vertex++) {
            const rim = new THREE.Vector3().fromBufferAttribute(positions, vertex);
            const origin = rim.clone().add(new THREE.Vector3(0, 1, 0));
            const hit = new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0)).intersectObject(
              hopper
            )[0];
            expect(hit).toBeDefined();
            expect(hit.point.y).toBeCloseTo(rim.y, 5);
          }
        } finally {
          tube.dispose();
        }
      });
    } finally {
      material.dispose();
    }
  });

  it('contains the full grain-flow network in shared bounds, including bore jitter', () => {
    for (const route of buildSpoutRoutes(siteMachines)) {
      for (const point of route.curve.getPoints(40)) {
        for (const axis of ['x', 'y', 'z'] as const) {
          expect(point[axis] - SPOUT_PIPE_RADIUS).toBeGreaterThanOrEqual(
            route.bounds.min[axis] - 1e-8
          );
          expect(point[axis] + SPOUT_PIPE_RADIUS).toBeLessThanOrEqual(
            route.bounds.max[axis] + 1e-8
          );
        }
      }
    }
  });

  it('keeps bends tangent and wide enough for the physical bore', () => {
    for (const route of buildSpoutRoutes(siteMachines)) {
      expect(Number.isFinite(route.length)).toBe(true);
      for (const [index, curve] of route.curve.curves.entries()) {
        expect(
          curve instanceof THREE.LineCurve3 || curve instanceof THREE.QuadraticBezierCurve3
        ).toBe(true);
        if (curve instanceof THREE.QuadraticBezierCurve3) {
          // A quadratic quarter bend has minimum radius setback / sqrt(2).
          expect(
            Math.min(curve.v0.distanceTo(curve.v1), curve.v1.distanceTo(curve.v2)) / Math.SQRT2
          ).toBeGreaterThan(SPOUT_PIPE_RADIUS);
        }
        if (index > 0) {
          const previous = route.curve.curves[index - 1];
          expect(previous.getPoint(1).distanceTo(curve.getPoint(0))).toBeLessThan(1e-8);
          expect(previous.getTangent(1).dot(curve.getTangent(0))).toBeGreaterThan(0.999);
        }
      }
    }
  });

  it('sweeps the same grain-flow bore with bounded vertices across quality tiers', () => {
    for (const radial of [6, 8, 12]) {
      let triangles = 0;
      for (const route of buildSpoutRoutes(siteMachines)) {
        const geometry = createSpoutTubeGeometry(route.curve, radial);
        const positions = geometry.attributes.position,
          normals = geometry.attributes.normal;
        const centres: THREE.Vector3[] = [];
        let maximumNormalError = 0;
        for (let ring = 0; ring <= geometry.parameters.tubularSegments; ring++) {
          const centre = new THREE.Vector3();
          for (let segment = 0; segment < radial; segment++) {
            const index = ring * (radial + 1) + segment;
            centre.add(new THREE.Vector3().fromBufferAttribute(positions, index));
            maximumNormalError = Math.max(
              maximumNormalError,
              Math.abs(new THREE.Vector3().fromBufferAttribute(normals, index).length() - 1)
            );
          }
          centres.push(centre.divideScalar(radial));
        }
        expect(maximumNormalError).toBeLessThan(1e-6);
        expect(centres[0].distanceTo(route.curve.getPointAt(0))).toBeLessThan(1e-5);
        expect(centres[centres.length - 1].distanceTo(route.curve.getPointAt(1))).toBeLessThan(
          1e-5
        );
        const segments = centres
          .slice(1)
          .map((point, index) => new THREE.Line3(centres[index], point));
        const closest = new THREE.Vector3();
        let maximumError = 0;
        for (let sample = 0; sample <= 250; sample++) {
          const particle = route.curve.getPointAt(sample / 250);
          const distance = Math.min(
            ...segments.map((segment) =>
              segment.closestPointToPoint(particle, true, closest).distanceTo(particle)
            )
          );
          maximumError = Math.max(maximumError, distance);
        }
        expect(maximumError, route.family).toBeLessThan(SPOUT_PIPE_RADIUS * 0.1);
        triangles += geometry.index!.count / 3;
        geometry.dispose();
      }
      // The rejected uniform sweep was 41,256 triangles. Elbow-aware sampling
      // stays near the prior 8,448-triangle network while resolving each turn.
      expect(triangles).toBeLessThan(10_000);
    }
  });
});
