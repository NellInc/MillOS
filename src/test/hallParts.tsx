/**
 * The hall as a person on foot meets it, ready for `mountSolids`: shell,
 * dressing, staff rooms, access fittings, machines and belts. Add a new hall
 * component here and every route is walked against it.
 */
import type { ReactNode } from 'react';
import type { WorkerMotionState } from '../components/workers/workerTypes';
import { artOn } from '../runtime/artSwitches';
import { PACKING_VACUUM_ON } from '../constants/packingVacuum';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { MachineType, type MachineData } from '../types';

/** Somebody with nothing in their hands. */
const AT_REST = {} as WorkerMotionState;

/** The machines as MillScene places them; their readings do not matter here. */
export function hallMachines(): MachineData[] {
  const { machines, machineDimensions: size } = SITE_LAYOUT;
  const banks = [
    [machines.silos, MachineType.SILO, size.silo],
    [machines.rollerMills, MachineType.ROLLER_MILL, size.rollerMill],
    [machines.sifters, MachineType.PLANSIFTER, size.sifter],
    [machines.packers, MachineType.PACKER, size.packer],
  ] as const;
  return banks.flatMap(([anchors, type, dimensions]) =>
    anchors.map(({ id, position }) => ({
      id,
      name: id,
      type,
      position: [...position] as MachineData['position'],
      size: [...dimensions] as MachineData['size'],
      rotation: type === MachineType.PACKER ? Math.PI : 0,
      status: 'running' as const,
      metrics: { rpm: 1200, temperature: 40, vibration: 1, load: 70, wear: 0, efficiency: 100 },
      lastMaintenance: '',
      nextMaintenance: '',
    }))
  );
}

/**
 * jsdom never loads a picture, so a component that waits for one would never
 * mount. Report every picture as there, one pixel wide: a route needs shapes.
 */
export function picturesArriveAtOnce() {
  const one = { value: 1, configurable: true };
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    configurable: true,
    get(this: HTMLImageElement) {
      return this.dataset.from ?? '';
    },
    set(this: HTMLImageElement, from: string) {
      this.dataset.from = from;
      Object.defineProperties(this, { width: one, height: one });
      queueMicrotask(() => this.dispatchEvent(new Event('load')));
    },
  });
}

export async function hallParts(): Promise<Record<string, ReactNode>> {
  const [shell, dressing, rooms, access, screen, machines, belts, work, wheat] = await Promise.all([
    import('../components/infrastructure/OptimizedFactoryInfrastructure'),
    import('../components/infrastructure/HallDressing'),
    import('../components/facilities/StaffFacilities'),
    import('../components/accessibility/AccessFittings'),
    import('../components/infrastructure/ProcessScreen'),
    import('../components/machines/CompactMachines'),
    import('../components/ConveyorSystem'),
    import('../components/work/PackingVacuum'),
    import('../components/machines/WheatCleaner'),
  ]);
  return {
    infra: (
      <screen.ProcessConsoles>
        <shell.OptimizedFactoryInfrastructure showZones={false} />
      </screen.ProcessConsoles>
    ),
    dressing: <dressing.HallDressing revision={0} />,
    facilities: <rooms.StaffFacilities />,
    access: <access.AccessFittings />,
    machines: (
      <screen.ProcessConsoles>
        <machines.CompactMachinesContainer initialMachines={hallMachines()} onSelect={() => {}} />
      </screen.ProcessConsoles>
    ),
    // Between the silos and the mills (ART B24).
    ...(artOn('B24') && { cleaner: <wheat.WheatCleaner /> }),
    belts: <belts.ConveyorSystem productionSpeed={0.8} />,
    // It hangs in its bay all day, but is mounted with the people who use it.
    ...(PACKING_VACUUM_ON && {
      vacuum: <work.PackingVacuum roots={{ current: [] }} user={0} motion={AT_REST} />,
    }),
  };
}
