import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';
import { captureUnifiedTickState, unifiedGameTick, useUnifiedGameTick } from '../UnifiedGameTick';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useTruckScheduleStore } from '../../stores/truckScheduleStore';

afterEach(() => {
  cleanup();
  useTruckScheduleStore.getState().resetTruckSchedule();
  useMaterialFlowStore.getState().resetMaterialFlow();
  useOperationsCampaignStore.getState().resetCampaign();
});

// The scene is drawn again after a view error, and its tick with it, while the
// plant stays as it was. Working if the lorries that left before the error are
// not dispatched again and the grain at the dock is not delivered twice.
it('counts no lorry twice when the scene is drawn again', () => {
  useOperationsCampaignStore.getState().initializeCampaign();
  const { truckSchedule } = useTruckScheduleStore.getState();
  useTruckScheduleStore.setState({
    truckSchedule: {
      receiving: { ...truckSchedule.receiving, truckDocked: true, transferReady: true },
      shipping: { ...truckSchedule.shipping, departureCount: 3, nextArrivalMinutes: 60 },
    },
  });
  const { receivedKg } = useMaterialFlowStore.getState();
  renderHook(() => useUnifiedGameTick()).unmount();
  renderHook(() => useUnifiedGameTick());
  unifiedGameTick({
    deltaSeconds: 0.5,
    gameTime: 10,
    gameSpeed: STANDARD_GAME_SPEED,
    elapsedTime: 0.5,
    tickCount: 1,
  });
  expect(useMaterialFlowStore.getState().receivedKg).toBe(receivedKg);
  expect(captureUnifiedTickState().shippingLoad).toMatchObject({
    status: 'away',
    blockCode: null,
  });
});
