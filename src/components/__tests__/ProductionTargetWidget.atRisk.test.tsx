import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductionTargetWidget } from '../ProductionTargetWidget';
import { StatusHUD } from '../ui-new/hud/StatusHUD';
import { useAIConfigStore } from '../../stores/aiConfigStore';
import { useAnnouncementsStore } from '../../stores/announcementsStore';
import { useUIStore } from '../../stores/uiStore';
import { useProductionStore } from '../../stores/productionStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useTruckScheduleStore } from '../../stores/truckScheduleStore';
import { createWorkplace } from '../../simulation/bilateralWorkplace';
import { useWorkplaceStore } from '../../stores/workplaceStore';
import { useMobileControlStore } from '../../stores/mobileControlStore';
import { programmeRiskNow } from '../../systems/dockOutlookRuntime';
import * as runtimeMode from '../../runtime/runtimeMode';
import * as projection from '../../simulation/partnerProposals';
import { setLocale } from '../../i18n';

const campaign = () => useOperationsCampaignStore.getState();
/** The next truck drives in after `minutes`, and leaves 62 later. */
const nextTruckIn = (minutes: number) => {
  const { truckSchedule } = useTruckScheduleStore.getState();
  useTruckScheduleStore.setState({
    truckSchedule: {
      ...truckSchedule,
      shipping: {
        ...truckSchedule.shipping,
        truckActive: false,
        lifecyclePhase: 'scheduled',
        nextArrivalMinutes: minutes,
      },
    },
  });
};
const truckLoading = () => {
  const { truckSchedule } = useTruckScheduleStore.getState();
  useTruckScheduleStore.setState({
    truckSchedule: {
      ...truckSchedule,
      shipping: { ...truckSchedule.shipping, truckActive: true, lifecyclePhase: 'servicing' },
    },
  });
};
/** The guided first order, a truckload left, `minute` minutes in (due at 240). */
const at = (minute: number) =>
  useOperationsCampaignStore.setState({
    elapsedMinutes: minute,
    orders: campaign().orders.map((order) =>
      order.id === 'order-001' ? { ...order, shippedKg: 1000 } : order
    ),
  });
const figures = () => screen.getByLabelText(/^(Programme commitment|Compromisso do programa):/);

// GP7: an order went from on track to behind with no warning, though the
// partner's dock forecast already knew.
describe('the goal tracker warns before an order is late', () => {
  beforeEach(() => {
    setLocale('en');
    campaign().resetCampaign();
    useWorkplaceStore.setState({ workplace: createWorkplace() });
    useMobileControlStore.getState().closeMobilePanel();
    useAIConfigStore.getState().setShowProductionTarget(true);
    useAnnouncementsStore.getState().setContext({ onboarding: false });
    useUIStore.setState({ alerts: [], journeyVisible: false });
    useGameSimulationStore.setState({ gameSpeed: 30 });
    // The dock alone binds: with the line stopped the forecast reads no packing.
    useProductionStore.setState({ productionSpeed: 0 });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    setLocale('en');
    campaign().resetCampaign();
    useTruckScheduleStore.getState().resetTruckSchedule();
    const production = useProductionStore.getInitialState();
    useProductionStore.setState({ productionSpeed: production.productionSpeed });
    useGameSimulationStore.setState({
      gameSpeed: useGameSimulationStore.getInitialState().gameSpeed,
    });
  });

  it('names the customer and how late, in one colour with the main bar, and clears', () => {
    // Leaves at 200 + 30 + 62 = 292, 52 minutes past its due time.
    nextTruckIn(30);
    at(200);
    render(
      <>
        <ProductionTargetWidget />
        <StatusHUD />
      </>
    );
    expect(screen.getByText('AT RISK')).toHaveClass('text-amber-300');
    expect(screen.getByText("Riverside Bakers' Cooperative: about 50 min late")).toHaveClass(
      'text-amber-300'
    );
    expect(figures()).toHaveClass('text-amber-300');
    expect(figures()).toHaveAccessibleName(
      "Programme commitment: 1.0 of 18.0 tonnes shipped. Riverside Bakers' Cooperative: about 50 min late"
    );
    // The truck is at the door and leaves in time: on track again.
    act(() => {
      truckLoading();
      at(205);
    });
    expect(screen.queryByText('AT RISK')).toBeNull();
    expect(screen.getByText('ON TRACK')).toBeInTheDocument();
    expect(figures()).toHaveClass('text-slate-200');
    expect(screen.queryByText(/min late/)).toBeNull();
  });

  it('gives way to behind once the order is late', () => {
    nextTruckIn(30);
    at(200);
    useOperationsCampaignStore.setState({
      elapsedMinutes: 241,
      orders: campaign().orders.map((order) =>
        order.id === 'order-001' ? { ...order, status: 'late' as const } : order
      ),
    });
    render(
      <>
        <ProductionTargetWidget />
        <StatusHUD />
      </>
    );
    expect(screen.getByText('BEHIND SCHEDULE')).toBeInTheDocument();
    expect(screen.queryByText('AT RISK')).toBeNull();
    expect(figures()).toHaveClass('text-red-300');
  });

  it('reads in Portuguese', () => {
    nextTruckIn(30);
    at(200);
    setLocale('pt-BR');
    render(<ProductionTargetWidget />);
    expect(screen.getByText('EM RISCO DE ATRASO')).toBeInTheDocument();
    expect(screen.getByText(/: cerca de 50 min de atraso$/)).toBeInTheDocument();
  });

  // At the interface's smallest text size the time due no longer fits beside
  // the title. It shared its row with the close button, so the button went with
  // it to the left, against the figure. Working if only the time drops a line.
  it('keeps the close button in its corner, apart from the words that wrap', () => {
    at(0);
    render(<ProductionTargetWidget />);
    const close = screen.getByRole('button', { name: 'Close production target tracker' });
    const header = document.querySelector('[data-drag-handle]')!;
    expect(close.parentElement).toBe(header);
    expect(header.className).not.toMatch(/\bflex-wrap\b/);
    const words = screen.getByText('Due in 4.0h').closest('.flex-wrap')!;
    expect(words).toContainElement(screen.getByText('Production Target'));
    expect(words).not.toContainElement(close);
  });

  it('shows nothing in a benchmark run', () => {
    nextTruckIn(30);
    at(200);
    vi.spyOn(runtimeMode, 'isBenchmarkRuntime').mockReturnValue(true);
    expect(programmeRiskNow()).toBeNull();
    render(<ProductionTargetWidget />);
    expect(screen.queryByText('AT RISK')).toBeNull();
  });

  it('works the forecast out once a game minute, not on every read', () => {
    nextTruckIn(30);
    at(210);
    const projected = vi.spyOn(projection, 'projectDock');
    const first = programmeRiskNow();
    expect(first?.orderId).toBe('order-001');
    for (let i = 1; i < 20; i++) {
      useOperationsCampaignStore.setState({ elapsedMinutes: 210 + i / 25 });
      expect(programmeRiskNow()).toBe(first);
    }
    expect(projected).toHaveBeenCalledTimes(1);
  });
});
