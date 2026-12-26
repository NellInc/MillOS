import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../../i18n';
import { createWorkplace } from '../../../simulation/bilateralWorkplace';
import { useMaterialFlowStore } from '../../../stores/materialFlowStore';
import {
  useOperationsCampaignStore as campaign,
  type CampaignTickContext,
} from '../../../stores/operationsCampaignStore';
import { useWorkplaceStore } from '../../../stores/workplaceStore';
import { expectAccessible } from '../../../test/axe';
import { MillBook } from './MillBook';
import { copy } from './MillBook.messages';
import { ShiftDebrief } from './PlayableShift';

const tick = (minutes: number, shiftKey: string, shiftLabel: string) => {
  const context: CampaignTickContext = {
    shiftKey,
    shiftLabel,
    manifests: [],
    productionBatches: [],
    totalEnergyKw: 450,
    averageQuality: 99,
    wasteKg: 0,
    storageUtilization: 0.5,
    shippingDocked: false,
    receivingDocked: false,
    dispatchReleased: true,
    sourceInventoryKg: 50000,
    finishedAvailableKg: 0,
    releasedFinishedKg: 0,
    dispatchLoad: {
      cycleId: 'shipping-0',
      status: 'away',
      loadedKg: 0,
      capacityKg: 5000,
      materialType: 'flour',
      blockReason: null,
      lastDispatchKg: 0,
    },
    openWorkOrders: 0,
  };
  campaign.getState().tickCampaign(minutes * 60, context);
};

beforeEach(() => {
  setLocale('en');
  useWorkplaceStore.setState({ workplace: createWorkplace() });
  useMaterialFlowStore.getState().resetMaterialFlow();
  campaign.getState().resetCampaign();
  campaign.getState().initializeCampaign();
});
afterEach(cleanup);

describe('the shift, by axe', () => {
  it('passes the contracts book, before and after signing', async () => {
    render(<MillBook held={false} />);
    fireEvent.click(screen.getByText(copy.en.title));
    await screen.findByRole('combobox', { name: copy.en.title });
    const book = screen.getByText(copy.en.title, { selector: 'summary' }).closest('details')!;
    await expectAccessible(book);
    fireEvent.click(screen.getByRole('button', { name: /^Sign / }));
    expect(campaign.getState().shiftMetrics.book?.active).toBeTruthy();
    await expectAccessible(book);
  });

  it('passes the debrief after two closed shifts', async () => {
    tick(250, 'day-0-morning', 'Morning');
    tick(480, 'day-0-afternoon', 'Afternoon');
    tick(1, 'day-0-night', 'Night');
    expect(campaign.getState().reports).toHaveLength(2);
    render(<ShiftDebrief />);
    await expectAccessible(
      screen.getByRole('heading', { name: 'Shift debrief' }).closest('section')!
    );
  });
});
