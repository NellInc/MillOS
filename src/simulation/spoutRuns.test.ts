import { describe, expect, it } from 'vitest';
import { createMachineSpoutRoute, buildSpoutRoutes } from '../components/flow/spoutRoutes';
import { canonicalProcessMachines, resolveMaterialTransport } from './materialTransport';
import { buildSpoutRuns, createSpoutRun } from './spoutRuns';

describe('spouting runs without the 3D library', () => {
  it('measures every run exactly as the drawn curve does, so no transit time moves', () => {
    const machines = canonicalProcessMachines();
    // The plant as built, then with every machine shifted off its lane.
    for (const shift of [0, 1.37, -2.61]) {
      const moved = machines.map((machine, index) => ({
        ...machine,
        position: [
          machine.position[0] + shift * (index % 3),
          machine.position[1],
          machine.position[2] + shift,
        ] as [number, number, number],
      }));
      const runs = buildSpoutRuns(moved);
      const routes = buildSpoutRoutes(moved);
      expect(runs).toHaveLength(11);
      runs.forEach((run, index) => {
        const { curve, fromMachineId, toMachineId, family } = routes[index];
        expect(run).toMatchObject({ fromMachineId, toMachineId, family });
        // toBe, not toBeCloseTo: the ledger's transit times rest on this number.
        expect(run.length).toBe(curve.getLength());
      });
      const silo = moved.find((m) => m.id === 'silo-4')!;
      for (const mill of moved.filter((m) => m.id.startsWith('rm-')))
        expect(createSpoutRun(silo, mill, 2)!.length).toBe(
          createMachineSpoutRoute(silo, mill, 2)!.curve.getLength()
        );
    }
  });

  it('hands the ledger the same lengths', () => {
    const machines = canonicalProcessMachines();
    const routes = buildSpoutRoutes(machines);
    const transport = resolveMaterialTransport(
      machines,
      routes.map(({ fromMachineId, toMachineId }) => ({ fromMachineId, toMachineId }))
    );
    expect(transport.map((route) => route.lengthMetres)).toEqual(
      routes.map((route) => route.curve.getLength())
    );
  });
});
