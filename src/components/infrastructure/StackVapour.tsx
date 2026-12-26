import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { selectSafetyHoldActive, useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useProductionStore } from '../../stores/productionStore';
import { MachineType, type MachineData } from '../../types';
import { createStackSource, stepStack } from '../scenery/engine/steam';
import { joinChimneySmoke } from '../scenery/VillageChimneySmoke';
import { DUST_PLANT } from './roofDustPlant';

const working = ({ type, status }: MachineData): boolean =>
  (type === MachineType.ROLLER_MILL || type === MachineType.PLANSIFTER) &&
  (status === 'running' || status === 'warning');

/** Whether there is anything for the dust plant to draw air from: a mill or a sifter at work. */
export const lineBreathes = (): boolean => {
  const { machines, productionSpeed } = useProductionStore.getState();
  return (
    productionSpeed > 0 &&
    !selectSafetyHoldActive(useGameSimulationStore.getState()) &&
    machines.some(working)
  );
};

/**
 * The white wisp over the fan house (B21), while the line runs. It is one more plume in
 * the draw that carries the village's chimneys, in the same wind and on the same clock.
 */
export function StackVapour() {
  const source = useMemo(() => {
    const { x, top, z } = DUST_PLANT.stack;
    return createStackSource(x, top + 0.05, z);
  }, []);
  useEffect(() => joinChimneySmoke(source), [source]);
  useFrame(() => stepStack(source, lineBreathes()), -1);
  return null;
}
