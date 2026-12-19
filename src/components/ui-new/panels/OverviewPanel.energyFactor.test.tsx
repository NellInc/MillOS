import { cleanup, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { useOperationsCampaignStore as campaign } from '../../../stores/operationsCampaignStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useProductionStore } from '../../../stores/productionStore';
import { getSiteDemandKw } from '../../../utils/energyCalculations';
import { selectClockMinuteOfDay } from '../../../utils/timeFormatting';
import { EnergyTariffSection } from './OverviewPanel';

it('charges the Overview demand at the incident-adjusted rate', () => {
  const original = campaign.getState().getIncidentEffect;
  const { machines, productionSpeed } = useProductionStore.getState();
  const clock = useGameSimulationStore.getState();
  const kw = getSiteDemandKw(
    machines,
    selectClockMinuteOfDay(clock) / 60,
    clock.emergencyActive,
    productionSpeed
  );
  expect(kw).toBeGreaterThan(0);
  try {
    campaign.setState({ getIncidentEffect: () => ({ ...original(), energyMultiplier: 1.25 }) });
    render(<EnergyTariffSection />);
    expect(screen.getByText(Math.round(kw * 1.25) + ' kW')).toBeInTheDocument();
  } finally {
    cleanup();
    campaign.setState({ getIncidentEffect: original });
  }
});
