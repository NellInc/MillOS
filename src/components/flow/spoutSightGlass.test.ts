import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { canonicalProcessMachines } from '../../simulation/materialTransport';
import { createMaterialFlowStore } from '../../stores/materialFlowStore';
import { spoutRouteRadii } from '../SpoutingSystem';
import { buildSpoutRoutes, createSpoutTubeGeometry } from './spoutRoutes';
import { createSightAssembly, fitSightPort } from './spoutSightGlass';
import { hasPipeTransfer, readSpoutPort, spoutTravel } from './spoutTraffic';

const routes = buildSpoutRoutes(canonicalProcessMachines());
const radii = spoutRouteRadii(routes);

describe('inspection ports', () => {
  it('advances the glass and pipe signal forwards at rates which alias on half-second ticks', () => {
    for (const rate of [0.8, 1.5, 2]) {
      let travel = 0;
      for (let frame = 0; frame < 120; frame++) {
        const step = spoutTravel(1 / 60, rate);
        expect(step).toBeGreaterThan(0);
        expect(step).toBeLessThan(0.5);
        travel += step;
      }
      expect(travel).toBeCloseTo(2 * rate, 9);
    }
    expect(spoutTravel(0.5, 8)).toBeLessThan(0.5);
    expect(spoutTravel(0, 2)).toBe(0);
    expect(spoutTravel(1 / 60, 0)).toBe(0);
    expect(spoutTravel(1 / 60, Number.NaN)).toBe(0);
  });

  it('opens the steel only in the socket at each working end and preserves the shared path', () => {
    expect(routes).toHaveLength(11);
    for (const detail of [8, 12]) {
      const ports = routes.map((route, i) => {
        const { curve, length } = route;
        const closed = createSpoutTubeGeometry(curve, detail, radii[i]);
        const steel = createSpoutTubeGeometry(curve, detail, radii[i]);
        const port = fitSightPort(route, radii[i], steel, true)!;
        fitSightPort(route, radii[i], closed, false);
        const ray = new THREE.Raycaster(
          port.position.clone().add(new THREE.Vector3(1, 0, 0.31)),
          new THREE.Vector3(-1, 0, -0.31).normalize(),
          0,
          1.04
        );
        expect(ray.intersectObject(new THREE.Mesh(closed))).toHaveLength(1);
        expect(ray.intersectObject(new THREE.Mesh(steel))).toHaveLength(0);
        expect(curve.getLength()).toBe(length);
        expect(port.position.y).toBeCloseTo(
          curve.getPointAt(route.family === 'pneumatic' ? 0 : 1).y + 0.59,
          5
        );
        closed.dispose();
        steel.dispose();
        return port;
      });
      const assembly = createSightAssembly(ports);
      expect(assembly.frame.count).toBe(11);
      expect(assembly.product.count).toBe(0);
      for (const port of ports) {
        expect(assembly.product.boundingSphere!.containsPoint(port.position)).toBe(true);
        port.kgPerSecond = 10;
      }
      assembly.refresh();
      expect(assembly.product.count).toBe(11);
      const matrix = new THREE.Matrix4();
      ports.forEach((port, i) => {
        assembly.product.getMatrixAt(i, matrix);
        // Positive V scroll descends. A half-turn carries meal up to the sifters.
        expect(Math.sign(matrix.elements[5])).toBe(port.route.family === 'pneumatic' ? -1 : 1);
      });
      const version = assembly.product.instanceMatrix.version;
      assembly.advance(0.125);
      assembly.advance(0);
      expect(assembly.product.material.map!.offset.y).toBeCloseTo(0.125);
      expect(assembly.product.instanceMatrix.version).toBe(version);
      assembly.dispose();
    }
  });

  it('admits a modelled delivery at the shared mill mouth without lighting the wrong silo run', () => {
    const plant = createMaterialFlowStore();
    const route = routes.find((r) => r.fromMachineId === 'silo-1' && r.toMachineId === 'rm-102')!;
    const reading = { kgPerSecond: 0, maizeFraction: 0 };
    const wheat = { sourceMaterial: 'wheat_grain', finishedMaterial: 'flour' } as const;
    const run = () => {
      const segments = plant.getState().network.segments;
      readSpoutPort(route, segments, reading);
      return hasPipeTransfer(route, segments);
    };
    for (let i = 0; i < 32; i++) {
      plant.getState().tickMaterialFlow(0.5, 1, wheat);
      expect(run()).toBe(false);
    }
    expect(reading.kgPerSecond).toBeGreaterThan(0);
    expect(reading.maizeFraction).toBe(0);
    for (let i = 0; i < 32; i++)
      plant
        .getState()
        .tickMaterialFlow(0.5, 1, { sourceMaterial: 'corn_grain', finishedMaterial: 'semolina' });
    expect(run()).toBe(true);
    expect(reading.maizeFraction).toBe(1);
    plant.getState().tickMaterialFlow(0.5, 0);
    expect(run()).toBe(false);
    expect(reading.kgPerSecond).toBe(0);
  });
});
