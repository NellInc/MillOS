import { create } from 'zustand';
import { BAKERY, MEADOW_HOME_START } from '../constants/meadowWay';
import { isWorkplaceReplayActive } from '../simulation/workplaceReplayRuntime';
import { firstPersonPose } from '../utils/firstPersonPose';
import { useForkliftDriveStore } from './forkliftDriveStore';
import { useGameSimulationStore } from './gameSimulationStore';
import { useGraphicsStore } from './graphicsStore';
import { useMaterialFlowStore } from './materialFlowStore';
import { route42 } from './route42Ride';

export const servingZ = (BAKERY.left + BAKERY.end) / 2;

// A staff loaf is collected in kind. It is never a second shipment of
// the mill's flour. Keep this visit in memory, outside campaign accounts.
type Receipt = { session: string; day: number; place: 'bag' | 'home' };
const receipt = create<{ loaf: Receipt | null }>(() => ({ loaf: null }));

function place(loaf: Receipt | null, session: string, day: number) {
  if (!loaf || loaf.session !== session || day < loaf.day) return 'tray';
  if (loaf.place === 'bag') return 'bag';
  return day === loaf.day ? 'home' : 'tray';
}

export function useLoafPlace() {
  const session = useMaterialFlowStore((s) => s.sessionId);
  const day = useGameSimulationStore((s) => s.gameDay);
  return receipt((s) => place(s.loaf, session, day));
}

export function loafAction(): 'deliver' | 'carrying' | 'delivered' | 'collect' | null {
  const game = useGameSimulationStore.getState();
  const { x, z, active } = firstPersonPose;
  if (
    !active ||
    !game.isTabVisible ||
    game.emergencyActive ||
    game.emergencyDrillMode ||
    route42.riding ||
    useForkliftDriveStore.getState().drivenId ||
    useGraphicsStore.getState().graphics.perfDebug.disableCommunityLife ||
    isWorkplaceReplayActive()
  )
    return null;
  const current = place(
    receipt.getState().loaf,
    useMaterialFlowStore.getState().sessionId,
    game.gameDay
  );
  const home = Math.hypot(x - MEADOW_HOME_START[0], z - MEADOW_HOME_START[1]) < 1.5;
  const counter = x > BAKERY.counter && x < BAKERY.counter + 1.5 && Math.abs(z - servingZ) < 1.5;
  if (current === 'bag') return home ? 'deliver' : counter ? 'carrying' : null;
  if (current === 'home') return home || counter ? 'delivered' : null;
  return counter ? 'collect' : null;
}

export function exchangeLoaf(expected: 'collect' | 'deliver') {
  if (loafAction() !== expected) return false;
  receipt.setState({
    loaf: {
      session: useMaterialFlowStore.getState().sessionId,
      day: useGameSimulationStore.getState().gameDay,
      place: expected === 'collect' ? 'bag' : 'home',
    },
  });
  return true;
}
