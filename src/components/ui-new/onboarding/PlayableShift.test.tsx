import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  OperationsPlayCard,
  FirstDeliveryJourney,
  ShiftDebrief,
  TeachingPace,
} from './PlayableShift';
import { CAMERA_PRESETS, useCameraStore } from '../../CameraController';
import { useUIStore } from '../../../stores/uiStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useWorkplaceStore } from '../../../stores/workplaceStore';
import { useMaterialFlowStore } from '../../../stores/materialFlowStore';
import { useProductionStore } from '../../../stores/productionStore';
import { createWorkplace } from '../../../simulation/bilateralWorkplace';
import { useWorkplaceAutoplay } from '../../../simulation/workplaceAutoplay';
import { fulfilFirstDelivery } from '../../../test/firstDelivery';
import {
  campaignRecord,
  requiredChecks,
  WORKPLACE_CHECKS,
} from '../../../simulation/workplaceCampaign';
import { setLocale } from '../../../i18n';
import { MachineType } from '../../../types';
import type { MachineData } from '../../../types';
import type { OperationalIncident } from '../../../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../../../stores/partnerProposalStore';
import { PROPOSAL_KIND_IDS } from '../../../simulation/partnerProposals';

// Written with every proposal kind asking; a kind's default now follows the
// delegation rule, so "ask me" is set here, as the card's toggle sets it.
beforeEach(() => {
  usePartnerProposalStore.getState().reset();
  for (const kind of PROPOSAL_KIND_IDS)
    usePartnerProposalStore.getState().setDelegation(kind, 'ask');
});
vi.mock('../../knowledge/LearningNote', () => ({ LearningNote: () => null }));

beforeEach(() => {
  useCameraStore.setState(useCameraStore.getInitialState(), true);
  useWorkplaceStore.setState({ workplace: createWorkplace() });
  useMaterialFlowStore.setState(useMaterialFlowStore.getInitialState(), true);
  useUIStore.setState(useUIStore.getInitialState(), true);
  useOperationsCampaignStore.setState(useOperationsCampaignStore.getInitialState(), true);
  useOperationsCampaignStore.getState().initializeCampaign();
});
afterEach(cleanup);

describe('playable shift UI', () => {
  // D4: the season is a layer offered after the first delivery.
  it('offers no season opt-in while the first delivery is open', () => {
    render(<OperationsPlayCard />);
    expect(
      screen.queryByRole('button', { name: 'Start 3-shift cooperative season on this order (1x)' })
    ).not.toBeInTheDocument();
    expect(useWorkplaceStore.getState().workplace.phase).toBe('idle');
  });
  it('starts an opt-in campaign bound to the actual customer and opens Autonomy', () => {
    fulfilFirstDelivery();
    const before = useOperationsCampaignStore.getState();
    const order = before.orders.find((item) => item.id === before.activeOrderId)!;
    const handler = vi.fn();
    window.addEventListener('millos:open-operations-workspace', handler);
    render(<OperationsPlayCard />);
    fireEvent.change(screen.getByLabelText('Working agreement profile'), {
      target: { value: 'team' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Start 3-shift cooperative season on this order (1x)' })
    );
    const campaign = useWorkplaceStore.getState().workplace.campaign!;
    expect(campaign.profile).toBe('team');
    expect(campaign.mission?.orderId).toBe(order.id);
    // 5b (D5): the Coordinator makes Friday's call itself as the season opens,
    // and in solo play it is always an installment: 80% of the order now.
    expect(campaign.mission?.originalTargetKg).toBe(order.requiredKg - order.shippedKg);
    expect(campaign.mission?.targetKg).toBe((order.requiredKg - order.shippedKg) * 0.8);
    expect(campaign.mission?.creditedKg).toBe(0);
    expect(useOperationsCampaignStore.getState().orders).toBe(before.orders);
    expect(useOperationsCampaignStore.getState().economics).toBe(before.economics);
    expect(useGameSimulationStore.getState().gameSpeed).toBe(30);
    expect(handler.mock.calls[0][0].detail).toBe('autonomy');
    expect(screen.getByLabelText('Active customer commitment', { exact: false })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Review working agreement' }));
    expect(handler.mock.calls[1][0].detail).toBe('autonomy');
    window.removeEventListener('millos:open-operations-workspace', handler);
  });
  it.each(['no-order', 'quality', 'challenge'] as const)('holds campaign opt-in for %s', (gate) => {
    fulfilFirstDelivery();
    const state = useOperationsCampaignStore.getState();
    if (gate === 'no-order') useOperationsCampaignStore.setState({ activeOrderId: null });
    if (gate === 'quality')
      useOperationsCampaignStore.setState({
        orders: state.orders.map((order) => ({ ...order, qualityFailureKg: 1 })),
      });
    if (gate === 'challenge') {
      useOperationsCampaignStore.setState({
        execution: {
          ...state.execution,
          orderId: state.activeOrderId,
          stage: 'milling',
          sourceInventoryKg: 10000,
          qualityReleased: true,
        },
      });
      useOperationsCampaignStore.getState().startChallenge('power_recovery');
      expect(useOperationsCampaignStore.getState().activeChallenge).not.toBeNull();
    }
    render(<OperationsPlayCard />);
    // Inert rather than disabled (a tick can block it under focus); a press starts nothing.
    const start = screen.getByRole('button', {
      name: 'Start 3-shift cooperative season on this order (1x)',
    });
    expect(start).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(start);
    expect(useWorkplaceStore.getState().workplace.phase).toBe('idle');
  });
  it('keeps an existing laboratory run separate from ordinary play', () => {
    fulfilFirstDelivery();
    useWorkplaceStore.getState().startCampaign('toe-dip', 17);
    render(<OperationsPlayCard />);
    expect(
      screen.queryByRole('button', { name: 'Start 3-shift cooperative season on this order (1x)' })
    ).not.toBeInTheDocument();
    expect(
      screen.getByLabelText('Active customer commitment', { exact: false })
    ).not.toBeDisabled();
  });
  it.each([
    [
      'en',
      'Reload safety: future authority and consent revoked; earned pay retained.',
      'Working agreement: pending',
      'Paused by a reload at minute 76: the shift carries on once everyone consents again, in Autonomy.',
    ],
    [
      'pt-BR',
      'Reload safety: future authority and consent revoked; earned pay retained.',
      'Acordo de trabalho: pendente',
      'Pausado por uma recarga da página no minuto 76: o turno continua quando todos consentirem de novo, em Autonomia.',
    ],
    [
      'en',
      'Emergency stop or drill: this shift paused; earned obligations retained.',
      'Working agreement: pending',
      'Paused by an emergency stop or drill at minute 76: the shift carries on once everyone consents again, in Autonomy.',
    ],
    [
      'pt-BR',
      'Emergency stop or drill: this shift paused; earned obligations retained.',
      'Acordo de trabalho: pendente',
      'Pausado por uma parada de emergência ou um simulado no minuto 76: o turno continua quando todos consentirem de novo, em Autonomia.',
    ],
    [
      'en',
      'Paused safely for an objection; earned obligations retained.',
      'Working agreement: pending',
      'Paused by an objection at minute 76, now resolved: the shift carries on once everyone consents again, in Autonomy.',
    ],
    ['en', 'Stopped by the team.', 'Working agreement: incomplete', 'Why: Stopped by the team.'],
    [
      'pt-BR',
      'Stopped by the team.',
      'Acordo de trabalho: incompleto',
      'Motivo: Stopped by the team.',
    ],
  ] as const)(
    'debrief (%s) tells a reload pause (resumable) from an ending (%s)',
    (locale, reason, status, line) => {
      fulfilFirstDelivery();
      useWorkplaceStore.getState().startMission('team');
      const state = useWorkplaceStore.getState().workplace;
      const record = campaignRecord({ ...state, minute: 90 });
      useWorkplaceStore.setState({
        workplace: {
          ...state,
          // The third shift settled at minute 76, short of its 90.
          phase: 'review',
          minute: 76,
          reviewReason: reason,
          campaign: {
            ...state.campaign!,
            shift: 2,
            decision: 'protect-refusal',
            repairs: 1,
            history: [
              { ...record, shift: 0, agreementProved: true },
              { ...record, shift: 1, agreementProved: true, inspectionComplete: true },
            ],
          },
        },
      });
      setLocale(locale);
      try {
        render(<ShiftDebrief />);
        expect(screen.getByText(new RegExp(status))).toBeInTheDocument();
        expect(screen.getByText(line)).toBeInTheDocument();
      } finally {
        act(() => setLocale('en'));
      }
    }
  );
  it.each([0, 80, 100])(
    'debrief separates delivery, deferral and agreement outcomes at %s kg',
    (delivered) => {
      fulfilFirstDelivery();
      useWorkplaceStore.getState().startMission('team');
      const state = useWorkplaceStore.getState().workplace;
      const members = state.members.map((member) => ({ ...member, restMinutes: 15 }));
      const record = campaignRecord({ ...state, minute: 90, members });
      useWorkplaceStore.setState({
        workplace: {
          ...state,
          phase: 'review',
          minute: 90,
          members,
          campaign: {
            ...state.campaign!,
            shift: 2,
            decision: 'protect-refusal',
            repairs: 1,
            agreementProved: true,
            history: [
              { ...record, shift: 0, agreementProved: true },
              { ...record, shift: 1, agreementProved: true, inspectionComplete: true },
            ],
            mission: {
              ...state.campaign!.mission!,
              targetKg: 80,
              originalTargetKg: 100,
              creditedKg: delivered,
            },
          },
        },
      });
      useOperationsCampaignStore.setState({
        orders: useOperationsCampaignStore
          .getState()
          .orders.map((order) => ({ ...order, status: 'fulfilled' as const })),
      });
      render(<ShiftDebrief />);
      expect(
        screen.getByText(new RegExp(`Delivery: ${delivered ? 'met' : 'shortfall'}`))
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          new RegExp(
            `Working agreement: honoured. Combined outcome: ${delivered ? 'complete' : 'unfinished'}`
          )
        )
      ).toBeInTheDocument();
      expect(screen.getByText(/Agreed deferral: 20 kg/)).toBeInTheDocument();
      expect(
        screen.getByText(new RegExp(`Remaining full customer commitment: ${100 - delivered} kg`))
      ).toBeInTheDocument();
      if (delivered === 100)
        expect(screen.getByText(/Full customer commitment dispatched/)).toBeInTheDocument();
      else
        expect(screen.queryByText(/Full customer commitment dispatched/)).not.toBeInTheDocument();
      // D14: the accounts line is a readout; its disclaimer is About's one line.
      expect(screen.getByText(/^Workplace credits: closing cash/)).toBeInTheDocument();
      expect(screen.queryByText(/Illustrative workplace credits/)).not.toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Accept next delivery programme' })
      ).not.toHaveAttribute('aria-disabled');
      act(() =>
        useWorkplaceStore.setState({
          workplace: {
            ...useWorkplaceStore.getState().workplace,
            members: members.map((member, index) => ({
              ...member,
              recoveryOwedMinutes: index === 0 ? 5 : 0,
            })),
          },
        })
      );
      // Rest owed to someone is the season's to see to: the next programme is
      // the player's to take whatever the season is owed (workplaceHolds).
      const owed = useWorkplaceStore.getState().workplace;
      const accept = screen.getByRole('button', { name: 'Accept next delivery programme' });
      expect(accept).not.toHaveAttribute('aria-disabled');
      fireEvent.click(accept);
      expect(
        useOperationsCampaignStore.getState().orders.some((order) => order.status !== 'fulfilled')
      ).toBe(true);
      const after = useWorkplaceStore.getState().workplace;
      expect(after.campaign?.mission).toEqual(owed.campaign?.mission);
      expect(after.members).toEqual(owed.members);
    }
  );
  it('replays a real commitment and keeps production untouched', () => {
    const before = useOperationsCampaignStore.getState();
    render(<OperationsPlayCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Replay guided delivery' }));
    expect(useUIStore.getState().journeyOrderId).toBe(before.activeOrderId);
    expect(useUIStore.getState().journeyVisible).toBe(true);
    expect(useOperationsCampaignStore.getState()).toBe(before);
    expect(screen.getByText('Adjust the challenge').closest('details')).not.toHaveAttribute('open');
  });
  it('records real machine selection and does not call packed output a delivery', () => {
    const campaign = useOperationsCampaignStore.getState();
    useUIStore.getState().startDeliveryJourney(campaign.activeOrderId);
    const onOpen = vi.fn();
    const { rerender } = render(
      <FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={onOpen} />
    );
    expect(screen.getByRole('heading', { name: 'Inspect the line' })).toBeInTheDocument();
    rerender(
      <FirstDeliveryJourney
        selectedMachine={{ id: 'mill-1', type: MachineType.ROLLER_MILL } as MachineData}
        onOpenWorkspace={onOpen}
      />
    );
    expect(useUIStore.getState().inspectedMachineIds).toEqual(['mill-1']);
    expect(screen.queryByRole('heading', { name: 'Delivery fulfilled' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open SCADA' }));
    expect(onOpen).toHaveBeenCalledWith('scada');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(useUIStore.getState().journeyVisible).toBe(false);
  });

  it('leaves Escape to an open context sidebar before closing the guide', () => {
    const campaign = useOperationsCampaignStore.getState();
    useUIStore.getState().startDeliveryJourney(campaign.activeOrderId);
    const sidebarEscape = vi.fn();
    render(<FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={vi.fn()} />);
    // Mirrors ContextSidebar: role="complementary" aside, bubble-phase document listener.
    const sidebar = document.createElement('aside');
    sidebar.id = 'context-sidebar';
    sidebar.setAttribute('role', 'complementary');
    document.body.appendChild(sidebar);
    document.addEventListener('keydown', sidebarEscape);
    try {
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(useUIStore.getState().journeyVisible).toBe(true);
      expect(sidebarEscape).toHaveBeenCalledOnce();
      sidebar.remove();
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(useUIStore.getState().journeyVisible).toBe(false);
      expect(sidebarEscape).toHaveBeenCalledOnce();
    } finally {
      sidebar.remove();
      document.removeEventListener('keydown', sidebarEscape);
    }
  });

  it('ends the first card on its pinned actions, with no pace or Skip around them', () => {
    const campaign = useOperationsCampaignStore.getState();
    useUIStore.getState().startDeliveryJourney(campaign.activeOrderId);
    useUIStore.getState().recordMachineInspection('mill-1');
    render(<FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={vi.fn()} />);
    const card = screen.getByRole('region', { name: 'Guided delivery' });
    const footer = screen.getByRole('button', { name: 'Show milling line' }).closest('.sticky');
    // Last in the card's own scroll box, over its bottom padding: at 1366x768
    // it covers nothing, and in a shorter window it stays in view (SC3).
    expect(card.lastElementChild).toBe(footer);
    expect(footer).toHaveClass('bottom-[-1rem]', '-mb-4', 'pb-4', '-mx-4', 'px-4', 'bg-slate-950');
    expect(footer).toContainElement(screen.getByRole('button', { name: 'Open SCADA' }));
    expect(screen.queryByRole('combobox', { name: 'Shift pace' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Skip guided delivery' })).toBeNull();
  });

  it('pins the view and workspace actions in a sticky footer on a later delivery', () => {
    const campaign = useOperationsCampaignStore.getState();
    const later = campaign.orders[1].id;
    useOperationsCampaignStore.setState({
      activeOrderId: later,
      execution: { ...campaign.execution, orderId: later },
    });
    useUIStore.getState().startDeliveryJourney(later);
    useUIStore.getState().recordMachineInspection('mill-1');
    render(<FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={vi.fn()} />);
    const card = screen.getByRole('region', { name: 'Guided delivery' });
    const show = screen.getByRole('button', { name: 'Show milling line' });
    const open = screen.getByRole('button', { name: 'Open SCADA' });
    const footer = show.closest('.sticky');
    expect(footer).not.toBeNull();
    // Sticky resolves against the nearest scroll box, which must be the card itself.
    expect(footer?.parentElement).toBe(card);
    expect(footer).toHaveClass('bottom-[-1rem]', 'pb-7', '-mx-4', 'px-4', 'bg-slate-950');
    expect(footer).toContainElement(open);
    expect(show.compareDocumentPosition(open) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const pace = screen.getByRole('combobox', { name: 'Shift pace' });
    const skip = screen.getByRole('button', { name: 'Skip guided delivery' });
    expect(footer).not.toContainElement(pace);
    expect(footer).not.toContainElement(skip);
    // Pace sits above the lesson, beside the deadline; Skip stays below.
    expect(pace.compareDocumentPosition(footer!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(footer!.compareDocumentPosition(skip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows the actual truck load separately from dispatched customer credit', () => {
    const campaign = useOperationsCampaignStore.getState();
    useUIStore.getState().startDeliveryJourney(campaign.activeOrderId);
    useUIStore.getState().recordMachineInspection('mill-1');
    useOperationsCampaignStore.setState({
      execution: {
        ...campaign.execution,
        orderId: campaign.activeOrderId,
        stage: 'loading',
        dispatchLoad: { ...campaign.execution.dispatchLoad, loadedKg: 1500, capacityKg: 6000 },
      },
    });
    const before = useOperationsCampaignStore.getState();
    render(<FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={vi.fn()} />);
    // The guess is asked alone; the load reads once it is out of the way.
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Skip prediction' }));
    expect(screen.getByRole('heading', { name: 'Loading the shipping truck' })).toBeInTheDocument();
    const progress = screen.getByRole('progressbar', { name: 'Shipping truck load' });
    expect(progress).toHaveAttribute('value', '1500');
    expect(progress).toHaveAttribute('max', '6000');
    expect(progress).toHaveAttribute('aria-valuetext', '1,500 of 6,000 kilograms on the truck');
    expect(screen.getByText(/Delivery: 0 kg dispatched/)).toBeInTheDocument();
    expect(useOperationsCampaignStore.getState()).toBe(before);
    act(() =>
      useOperationsCampaignStore.setState({
        execution: {
          ...before.execution,
          stage: 'dispatched',
          dispatchLoad: { ...before.execution.dispatchLoad, lastDispatchKg: 1500 },
        },
      })
    );
    expect(screen.getByRole('heading', { name: 'Truck departed' })).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });
  it('yields a fulfilled introduction to the live next action without changing receipts', () => {
    const state = useOperationsCampaignStore.getState();
    const first = state.orders[0];
    useUIStore.getState().startDeliveryJourney(first.id);
    useUIStore.getState().recordMachineInspection('mill-1');
    useOperationsCampaignStore.setState({
      orders: state.orders.map((order) => ({
        ...order,
        status: 'fulfilled' as const,
        shippedKg: order.requiredKg,
      })),
      execution: { ...state.execution, qualityReleased: true },
    });
    const before = useOperationsCampaignStore.getState();
    const onOpen = vi.fn();
    render(<FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={onOpen} />);
    expect(screen.queryByRole('heading', { name: 'Your first delivery' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Delivery fulfilled' })).toBeInTheDocument();
    expect(screen.getByText('Programme complete, review your shift')).toBeInTheDocument();
    expect(
      screen.getByText('Delivery receipt and learning').closest('details')
    ).not.toHaveAttribute('open');
    fireEvent.click(screen.getByRole('button', { name: 'Review shift and next programme' }));
    expect(onOpen).toHaveBeenCalledWith('overview');
    expect(useOperationsCampaignStore.getState()).toBe(before);
  });
  it('keeps the first receipt but puts the current order and its next step in front', () => {
    const state = useOperationsCampaignStore.getState();
    const [first, second] = state.orders;
    useUIStore.getState().startDeliveryJourney(first.id);
    useUIStore.getState().recordMachineInspection('mill-1');
    useOperationsCampaignStore.setState({
      orders: state.orders.map((order) =>
        order.id === first.id
          ? {
              ...order,
              status: 'fulfilled' as const,
              shippedKg: order.requiredKg,
              completedAtMinute: 142,
            }
          : order.id === second.id
            ? { ...order, status: 'active' as const, shippedKg: 1000 }
            : order
      ),
      activeOrderId: second.id,
      elapsedMinutes: second.dueAtMinute - 60,
      execution: {
        ...state.execution,
        orderId: second.id,
        stage: 'loading',
        qualityReleased: true,
        // deriveExecution reads 'loading' only while the truck holds this
        // order's own product (semolina for Community Pasta Works).
        dispatchLoad: {
          ...state.execution.dispatchLoad,
          status: 'loading' as const,
          materialType: 'semolina' as const,
          loadedKg: 2000,
        },
      },
    });
    const before = useOperationsCampaignStore.getState();
    render(<FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Delivery fulfilled' })).toBeInTheDocument();
    expect(
      screen.getByText(/^Riverside Bakers' Cooperative: 6,000 of 6,000 kg/)
    ).toBeInTheDocument();
    expect(
      screen.getByText('Now: Community Polenta Kitchen, 1,000 of 4,000 kg shipped. Due in 1h 0m.')
    ).toBeInTheDocument();
    expect(screen.getByText('Check shipping in SCADA')).toBeInTheDocument();
    // One next-step line (D-012): the step's explanation, cut from the play
    // card, was still here and ran under the pinned action, clipped.
    expect(screen.queryByText(/Only material recorded/)).toBeNull();
    const card = screen.getByRole('heading', { name: 'Delivery fulfilled' }).closest('section')!;
    expect(card.querySelector('p.text-xs.text-slate-300')).toBeNull();
    // The action stays pinned in the card's scroll box however long the lines.
    expect(screen.getByRole('button', { name: 'Open SCADA' }).closest('.sticky')).toHaveClass(
      'bottom-[-1rem]',
      'pb-7'
    );
    // Compacted for the scene, the card keeps the current goal, not the first
    // delivery's inspection status or deadline.
    fireEvent.click(screen.getByRole('button', { name: 'Compact delivery guide' }));
    expect(
      screen.getByText('Now: Community Polenta Kitchen, 1,000 of 4,000 kg shipped. Due in 1h 0m.')
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Inspection: /)).not.toBeInTheDocument();
    expect(useOperationsCampaignStore.getState()).toBe(before);
    cleanup();
    // Once every order is in, the programme-complete state takes over.
    useOperationsCampaignStore.setState({
      orders: before.orders.map((order) => ({
        ...order,
        status: 'fulfilled' as const,
        shippedKg: order.requiredKg,
      })),
      activeOrderId: null,
    });
    render(<FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={vi.fn()} />);
    expect(screen.getByText('Programme complete, review your shift')).toBeInTheDocument();
    expect(screen.queryByText(/^Now: /)).not.toBeInTheDocument();
  });
  it('names the current order in Brazilian Portuguese', () => {
    const state = useOperationsCampaignStore.getState();
    const [first, second] = state.orders;
    useUIStore.getState().startDeliveryJourney(first.id);
    useOperationsCampaignStore.setState({
      orders: state.orders.map((order) =>
        order.id === first.id
          ? {
              ...order,
              status: 'fulfilled' as const,
              shippedKg: order.requiredKg,
              completedAtMinute: 142,
            }
          : order.id === second.id
            ? { ...order, status: 'active' as const, shippedKg: 1000 }
            : order
      ),
      activeOrderId: second.id,
      elapsedMinutes: second.dueAtMinute - 60,
    });
    setLocale('pt-BR');
    try {
      render(<FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={vi.fn()} />);
      expect(
        screen.getByText(
          'Agora: Community Polenta Kitchen, 1.000 de 4.000 kg expedidos. Vence em 1h 0min.'
        )
      ).toBeInTheDocument();
    } finally {
      act(() => setLocale('en'));
    }
  });
  it('shows one read-only deadline on both guidance surfaces, pauses with the clock and drops completed countdowns', () => {
    const campaign = useOperationsCampaignStore.getState();
    const order = campaign.orders.find((item) => item.id === campaign.activeOrderId)!;
    useUIStore.getState().startDeliveryJourney(order.id);
    useOperationsCampaignStore.setState({ elapsedMinutes: order.dueAtMinute - 65 });
    const before = useOperationsCampaignStore.getState();
    render(
      <>
        <FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={vi.fn()} />
        <OperationsPlayCard />
      </>
    );
    expect(screen.getAllByLabelText('Delivery deadline')).toHaveLength(2);
    expect(screen.getAllByText('Due in 1h 5m')).toHaveLength(2);
    expect(useOperationsCampaignStore.getState()).toBe(before);
    fireEvent.change(screen.getAllByLabelText('Shift pace')[0], { target: { value: '0' } });
    expect(screen.getAllByText('Due in 1h 5m')).toHaveLength(2);
    act(() => useOperationsCampaignStore.setState({ elapsedMinutes: order.dueAtMinute + 0.1 }));
    expect(screen.getAllByText('Overdue by 1m')).toHaveLength(2);
    act(() =>
      useOperationsCampaignStore.setState({
        orders: before.orders.map((item) =>
          item.id === order.id
            ? { ...item, status: 'fulfilled' as const, shippedKg: item.requiredKg }
            : item
        ),
      })
    );
    expect(screen.queryByLabelText('Delivery deadline')).not.toBeInTheDocument();
  });
  it('switches the real recipe from the shared desktop and compact commitment card', () => {
    const before = useOperationsCampaignStore.getState();
    render(<OperationsPlayCard />);
    fireEvent.change(screen.getByLabelText('Active customer commitment', { exact: false }), {
      target: { value: before.orders[1].id },
    });
    const after = useOperationsCampaignStore.getState();
    expect(after.activeOrderId).toBe(before.orders[1].id);
    expect(after.getActiveProductionPlan()?.sourceMaterial).toBe(
      before.orders[1].recipe.sourceMaterial
    );
    expect(after.orders.map((order) => order.shippedKg)).toEqual(
      before.orders.map((order) => order.shippedKg)
    );
    expect(after.economics).toBe(before.economics);
    // Inert rather than disabled, so a tick that blocks it keeps keyboard focus.
    expect(screen.getByRole('button', { name: 'Recover from a power sag' })).toHaveAttribute(
      'aria-disabled',
      'true'
    );
  });
  it('routes the current blocker to its real workspace', () => {
    const state = useOperationsCampaignStore.getState();
    useOperationsCampaignStore.setState({
      execution: { ...state.execution, qualityReleased: false, stage: 'quality_hold' },
    });
    const handler = vi.fn();
    window.addEventListener('millos:open-operations-workspace', handler);
    render(<OperationsPlayCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Review the quality hold in Overview' }));
    expect(handler.mock.calls[0][0].detail).toBe('overview');
    window.removeEventListener('millos:open-operations-workspace', handler);
  });
  it('recovers only an applied, mitigated challenge and leaves delivery unfinished', () => {
    const state = useOperationsCampaignStore.getState();
    useOperationsCampaignStore.setState({
      execution: {
        ...state.execution,
        stage: 'milling',
        sourceInventoryKg: 10000,
        qualityReleased: true,
      },
    });
    render(<OperationsPlayCard />);
    fireEvent.click(screen.getByText('Adjust the challenge'));
    // D14: the challenge's terms are a readout, not a paragraph of rules.
    expect(screen.queryByText(/New challenges allow/)).not.toBeInTheDocument();
    expect(screen.getByText('6 h to recover · up to 1,000 kg to dispatch')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Recover from a power sag' }));
    const run = useOperationsCampaignStore.getState().activeChallenge!;
    expect(run).not.toBeNull();
    expect(screen.getByLabelText('Active customer commitment', { exact: false })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge incident' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply incident mitigation' }));
    expect(
      screen.queryByRole('button', { name: 'Restore challenge controller' })
    ).not.toBeInTheDocument();
    act(() => useOperationsCampaignStore.getState().markIncidentEffectApplied(run.incidentId));
    fireEvent.click(screen.getByRole('button', { name: 'Restore challenge controller' }));
    const after = useOperationsCampaignStore.getState();
    expect(after.incidents.find((incident) => incident.id === run.incidentId)?.phase).toBe(
      'resolved'
    );
    expect(after.activeChallenge?.status).toBe('active');
    expect(after.orders.find((order) => order.id === run.orderId)?.shippedKg).toBe(0);
  });
  it('changes pace only by explicit choice', () => {
    useGameSimulationStore.setState({ gameSpeed: 180 });
    render(<TeachingPace />);
    expect(useGameSimulationStore.getState().gameSpeed).toBe(180);
    fireEvent.change(screen.getByLabelText('Shift pace'), { target: { value: '30' } });
    expect(useGameSimulationStore.getState().gameSpeed).toBe(30);
  });
  it('shows saved causal decisions and retains next-programme gate', () => {
    useOperationsCampaignStore.setState({
      reports: [
        {
          id: 'report',
          shiftKey: 'day-1',
          shiftLabel: 'Day one',
          startedAtMinute: 0,
          endedAtMinute: 480,
          metrics: useOperationsCampaignStore.getState().shiftMetrics,
          completedOrderIds: [],
          openRisks: ['Batch still held'],
          grade: 'C',
          summary: 'Delivery remained open.',
          gradeReasons: ['No qualifying dispatch'],
          decisions: ['Operator mitigated a power sag'],
        },
      ],
    });
    render(<ShiftDebrief />);
    fireEvent.click(screen.getByText('Shift log'));
    expect(screen.getByText('Operator mitigated a power sag')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Accept next delivery programme' })).toHaveAttribute(
      'aria-disabled',
      'true'
    );
  });
});

it('shows the actual line or shipping camera without changing production or awarding an inspection', () => {
  const campaign = useOperationsCampaignStore.getState();
  useUIStore.getState().startDeliveryJourney(campaign.activeOrderId);
  render(<FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Show milling line' }));
  const milling = CAMERA_PRESETS.findIndex((preset) => preset.name === 'Milling');
  expect(useCameraStore.getState().activePreset).toBe(milling);
  expect(useCameraStore.getState().targetPosition?.toArray()).toEqual(
    CAMERA_PRESETS[milling].position
  );
  expect(useUIStore.getState().inspectedMachineIds).toEqual([]);
  expect(useOperationsCampaignStore.getState()).toBe(campaign);
  act(() => {
    useUIStore.getState().recordMachineInspection('mill-1');
    useOperationsCampaignStore.setState({
      execution: { ...campaign.execution, orderId: campaign.activeOrderId, stage: 'loading' },
    });
  });
  const loading = useOperationsCampaignStore.getState();
  fireEvent.click(screen.getByRole('button', { name: 'Expand delivery guide' }));
  fireEvent.click(screen.getByRole('button', { name: 'Show shipping bay' }));
  expect(useCameraStore.getState().activePreset).toBe(
    CAMERA_PRESETS.findIndex((preset) => preset.name === 'Shipping')
  );
  expect(useOperationsCampaignStore.getState()).toBe(loading);
  fireEvent.click(screen.getByRole('button', { name: 'Expand delivery guide' }));
  act(() => useUIStore.setState({ fpsMode: true }));
  act(() => useCameraStore.getState().cancelAnimation());
  const walking = useCameraStore.getState();
  fireEvent.click(screen.getByRole('button', { name: 'Show shipping bay' }));
  expect(useCameraStore.getState()).toBe(walking);
});

it('keeps real inspection tracking mounted in the compact scene guide and restores its lesson', () => {
  const campaign = useOperationsCampaignStore.getState();
  useUIStore.getState().startDeliveryJourney(campaign.activeOrderId);
  const onOpen = vi.fn();
  const { rerender } = render(
    <FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={onOpen} />
  );
  const deadline = screen.getByLabelText('Delivery deadline').textContent;
  fireEvent.click(screen.getByRole('button', { name: 'Show milling line' }));
  expect(screen.getByLabelText('Delivery deadline')).toHaveTextContent(deadline!);
  expect(screen.getByRole('button', { name: 'Expand delivery guide' })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Shift pace' })).toBeInTheDocument();
  // D14: the Inspect a roller mill button (when the host can fly to a mill)
  // is the instruction; no hint sits above it.
  expect(screen.queryByText('Select a machine to record your inspection.')).not.toBeInTheDocument();
  expect(useUIStore.getState().journeyVisible).toBe(true);
  rerender(
    <FirstDeliveryJourney
      selectedMachine={{ id: 'mill-1', type: MachineType.ROLLER_MILL } as MachineData}
      onOpenWorkspace={onOpen}
    />
  );
  expect(useUIStore.getState().inspectedMachineIds).toEqual(['mill-1']);
  expect(screen.getByText(/Inspection: recorded/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Expand delivery guide' }));
  expect(
    screen.getByRole('heading', { name: 'How much of this order will the first truck take?' })
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Open SCADA' })).toBeInTheDocument();
  expect(useOperationsCampaignStore.getState()).toBe(campaign);
});

it.each(['mounted', 'lazy-mount', 'resolved', 'fps'] as const)(
  'reveals the existing response control for %s without performing it',
  async (mode) => {
    const incident: OperationalIncident = {
      id: 'response-navigation',
      kind: 'power_sag',
      title: 'Site power dip',
      description: 'A voltage dip reduces throughput.',
      phase: mode === 'resolved' ? 'resolved' : 'raised',
      severity: 'high',
      startedAtMinute: 0,
      acknowledgedAtMinute: null,
      resolvedAtMinute: mode === 'resolved' ? 0 : null,
      affectedMachineId: null,
      effectApplied: false,
    };
    useOperationsCampaignStore.setState({ incidents: [incident] });
    useUIStore.setState({ fpsMode: mode === 'fps' });
    const before = useOperationsCampaignStore.getState(),
      stock = useMaterialFlowStore.getState(),
      clock = useGameSimulationStore.getState();
    const scrollDescriptor = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'scrollIntoView'
    );
    const scroll = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scroll,
    });
    try {
      if (mode === 'lazy-mount') useUIStore.getState().setOperationalFocusId(incident.id);
      render(<OperationsPlayCard />);
      if (mode !== 'lazy-mount')
        act(() => useUIStore.getState().setOperationalFocusId(incident.id));
      await waitFor(() => expect(useUIStore.getState().operationalFocusId).toBeNull());
      if (mode === 'mounted' || mode === 'lazy-mount') {
        expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior: 'instant' });
        expect(screen.getByRole('button', { name: 'Acknowledge incident' })).toHaveFocus();
      } else expect(scroll).not.toHaveBeenCalled();
      expect(useUIStore.getState().operationalFocusId).toBeNull();
      expect(useOperationsCampaignStore.getState()).toBe(before);
      expect(useMaterialFlowStore.getState()).toBe(stock);
      expect(useGameSimulationStore.getState()).toBe(clock);
    } finally {
      if (scrollDescriptor)
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', scrollDescriptor);
      else delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    }
  }
);

it('reads one remaining challenge minute in the singular, and a part minute as one', () => {
  const state = useOperationsCampaignStore.getState();
  useOperationsCampaignStore.setState({
    execution: {
      ...state.execution,
      stage: 'milling',
      sourceInventoryKg: 10000,
      qualityReleased: true,
    },
  });
  expect(useOperationsCampaignStore.getState().startChallenge('power_recovery')).toBe(true);
  const run = useOperationsCampaignStore.getState().activeChallenge!;
  useOperationsCampaignStore.setState({ elapsedMinutes: run.deadlineMinute - 0.4 });
  render(<OperationsPlayCard />);
  const progress = screen.getByRole('group', { name: 'Recovery challenge progress' });
  expect(progress).toHaveTextContent('1 simulation minute left');
  cleanup();
  setLocale('pt-BR');
  try {
    render(<OperationsPlayCard />);
    expect(screen.getByText(/falta 1 minuto de simulação/)).toBeInTheDocument();
  } finally {
    act(() => setLocale('en'));
  }
});

it.each(['responding', 'recovering'] as const)(
  'keeps %s challenge progress outside collapsed setup without advancing it',
  (phase) => {
    const state = useOperationsCampaignStore.getState();
    useOperationsCampaignStore.setState({
      execution: {
        ...state.execution,
        stage: 'milling',
        sourceInventoryKg: 10000,
        qualityReleased: true,
      },
    });
    expect(useOperationsCampaignStore.getState().startChallenge('power_recovery')).toBe(true);
    if (phase === 'recovering') {
      const campaign = useOperationsCampaignStore.getState();
      useOperationsCampaignStore.setState({
        incidents: campaign.incidents.map((incident) => ({
          ...incident,
          phase: 'resolved' as const,
        })),
      });
    }
    const before = useOperationsCampaignStore.getState(),
      stock = useMaterialFlowStore.getState(),
      clock = useGameSimulationStore.getState();
    render(<OperationsPlayCard />);
    const progress = screen.getByRole('group', { name: 'Recovery challenge progress' });
    expect(progress.closest('details')).toBeNull();
    expect(progress).toHaveTextContent('0 / 1,000 kg');
    expect(progress).toHaveTextContent('360 simulation minutes left');
    expect(progress).toHaveTextContent(
      phase === 'responding'
        ? 'Acknowledge the incident, then apply mitigation.'
        : 'Controller restored. Dispatch fresh, quality-released goods through the shipping bay.'
    );
    expect(useOperationsCampaignStore.getState()).toBe(before);
    expect(useMaterialFlowStore.getState()).toBe(stock);
    expect(useGameSimulationStore.getState()).toBe(clock);
  }
);

function queueControllerResponse() {
  const state = useOperationsCampaignStore.getState();
  useOperationsCampaignStore.setState({
    execution: {
      ...state.execution,
      // The active order's run: order-002 once the first delivery is in (D4).
      orderId: state.activeOrderId ?? state.execution.orderId,
      stage: 'milling',
      sourceInventoryKg: 10000,
      qualityReleased: true,
    },
  });
  expect(useOperationsCampaignStore.getState().startChallenge('power_recovery')).toBe(true);
  const run = useOperationsCampaignStore.getState().activeChallenge!;
  useOperationsCampaignStore.getState().acknowledgeIncident(run.incidentId);
  useOperationsCampaignStore.getState().mitigateIncident(run.incidentId);
  return useOperationsCampaignStore.getState();
}
// D-106: only the notice that names a refused save lets it go.
it('leaves the stop for a refused save alone when the shift is resumed', () => {
  queueControllerResponse();
  const clockHolds = [{ holder: 'restoreFailed' as const, resumeSpeed: 30 }];
  useGameSimulationStore.setState({ gameSpeed: 0, clockHolds });
  render(<OperationsPlayCard />);
  fireEvent.click(screen.getByRole('button', { name: 'Resume shift for controller response' }));
  expect(useGameSimulationStore.getState()).toMatchObject({ gameSpeed: 0, clockHolds });
  useGameSimulationStore.setState({ clockHolds: [] });
});
it.each([0, 30, 180])(
  'resumes the whole paused shift only on explicit choice, retaining a running %s pace',
  (speed) => {
    const campaign = queueControllerResponse(),
      stock = useMaterialFlowStore.getState();
    useGameSimulationStore.setState({ gameSpeed: speed });
    const clock = useGameSimulationStore.getState();
    render(<OperationsPlayCard />);
    const action = screen.getByRole('button', {
      name: speed === 0 ? 'Resume shift for controller response' : 'Awaiting simulation update',
    });
    expect(useGameSimulationStore.getState()).toBe(clock);
    // D14: while the response waits, no advice replaces the effect line.
    if (speed === 0)
      expect(screen.getByText(/Resumes the whole shift at standard pace/)).toBeInTheDocument();
    expect(screen.queryByText(/The shift is running at your chosen pace/)).not.toBeInTheDocument();
    expect(
      screen
        .getByRole('group', { name: 'Recovery challenge progress' })
        .compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Abandon challenge' }).closest('details')
    ).not.toHaveAttribute('open');
    if (speed) expect(action).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(action);
    expect(useGameSimulationStore.getState().gameSpeed).toBe(speed || 30);
    expect(useOperationsCampaignStore.getState()).toBe(campaign);
    expect(useMaterialFlowStore.getState()).toBe(stock);
    expect(
      screen.queryByRole('button', { name: 'Restore challenge controller' })
    ).not.toBeInTheDocument();
  }
);
it.each(['deliberating', 'active', 'review'] as const)(
  'keeps explicit resume separate from programme eligibility during linked %s',
  (phase) => {
    const w = useWorkplaceStore.getState();
    fulfilFirstDelivery();
    expect(w.startMission('team').changed).toBe(true);
    if (phase !== 'deliberating') {
      w.campaignDecision('keep-target', 'coordinator');
      w.selectPlan('steady');
      for (const actor of ['packing', 'mind'])
        for (const id of requiredChecks(actor))
          w.answerCheck(actor, id, WORKPLACE_CHECKS.find((q) => q.id === id)!.correct);
      w.understand('packing');
      w.vote('packing', true);
      w.simulateResponses();
      expect(w.activate(useWorkplaceStore.getState().workplace.revision).changed).toBe(true);
      if (phase === 'review') w.tick(90, 0, false);
    }
    expect(useWorkplaceStore.getState().workplace.phase).toBe(phase);
    const campaign = queueControllerResponse(),
      agreement = useWorkplaceStore.getState().workplace,
      stock = useMaterialFlowStore.getState();
    useGameSimulationStore.setState({ gameSpeed: 0 });
    render(<OperationsPlayCard />);
    const action = screen.getByRole('button', { name: 'Resume shift for controller response' });
    expect(action).not.toBeDisabled();
    expect(screen.getByLabelText('Active customer commitment', { exact: false })).toBeDisabled();
    fireEvent.click(action);
    expect(useGameSimulationStore.getState().gameSpeed).toBe(30);
    expect(useOperationsCampaignStore.getState()).toBe(campaign);
    expect(useWorkplaceStore.getState().workplace).toBe(agreement);
    expect(useMaterialFlowStore.getState()).toBe(stock);
  }
);
it('routes completed-delivery response guidance to Overview without advancing the simulation', () => {
  const state = queueControllerResponse(),
    run = state.activeChallenge!;
  useUIStore.getState().startDeliveryJourney(run.orderId);
  useUIStore.getState().recordMachineInspection('mill-1');
  useOperationsCampaignStore.setState({
    orders: state.orders.map((order) => ({
      ...order,
      status: 'fulfilled',
      shippedKg: order.requiredKg,
    })),
  });
  const before = useOperationsCampaignStore.getState(),
    clock = useGameSimulationStore.getState(),
    onOpen = vi.fn();
  render(<FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={onOpen} />);
  fireEvent.click(screen.getByRole('button', { name: 'Open Overview' }));
  expect(onOpen).toHaveBeenCalledWith('overview');
  expect(useOperationsCampaignStore.getState()).toBe(before);
  expect(useGameSimulationStore.getState()).toBe(clock);
});

it('compacts directly without moving the camera or changing customer/inspection credit', () => {
  const campaign = useOperationsCampaignStore.getState();
  useUIStore.getState().startDeliveryJourney(campaign.activeOrderId);
  render(<FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={vi.fn()} />);
  const camera = useCameraStore.getState(),
    deadline = screen.getByLabelText('Delivery deadline').textContent;
  fireEvent.click(screen.getByRole('button', { name: 'Compact delivery guide' }));
  expect(screen.getByRole('button', { name: 'Expand delivery guide' })).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Expand delivery guide' })).toHaveAttribute(
    'aria-expanded',
    'false'
  );
  expect(screen.getByLabelText('Delivery deadline')).toHaveTextContent(deadline!);
  expect(useCameraStore.getState()).toBe(camera);
  expect(useOperationsCampaignStore.getState()).toBe(campaign);
  expect(useUIStore.getState().inspectedMachineIds).toEqual([]);
  fireEvent.change(screen.getByRole('combobox', { name: 'Shift pace' }), {
    target: { value: '0' },
  });
  expect(useGameSimulationStore.getState().gameSpeed).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Expand delivery guide' }));
  expect(screen.getByRole('button', { name: 'Compact delivery guide' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Compact delivery guide' }));
  fireEvent.click(screen.getByRole('button', { name: 'Close guided delivery' }));
  expect(useUIStore.getState().journeyVisible).toBe(false);
  expect(useOperationsCampaignStore.getState()).toBe(campaign);
});

it('keeps fulfilled receipts reachable after compacting without granting new customer credit', () => {
  const before = useOperationsCampaignStore.getState(),
    order = before.orders[0];
  useOperationsCampaignStore.setState({
    orders: before.orders.map((o) =>
      o.id === order.id ? { ...o, status: 'fulfilled', shippedKg: o.requiredKg } : o
    ),
  });
  useUIStore.getState().startDeliveryJourney(order.id);
  useUIStore.getState().recordMachineInspection('mill-1');
  const state = useOperationsCampaignStore.getState();
  render(<FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Compact delivery guide' }));
  expect(screen.getByRole('heading', { name: 'Delivery fulfilled' })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Shift pace' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Expand delivery guide' }));
  expect(screen.getByText('Delivery receipt and learning')).toBeInTheDocument();
  expect(useOperationsCampaignStore.getState()).toBe(state);
});

it.each([
  ['planning', 'Open SCADA', 'scada'],
  ['quality_hold', 'Review delivery and QC', 'overview'],
] as const)(
  'opens the actual %s workspace from compact guidance without producing credit',
  (stage, label, workspace) => {
    const initial = useOperationsCampaignStore.getState();
    useOperationsCampaignStore.setState({ execution: { ...initial.execution, stage } });
    useUIStore.getState().startDeliveryJourney(initial.activeOrderId);
    useUIStore.getState().recordMachineInspection('rm-101');
    const before = useOperationsCampaignStore.getState(),
      camera = useCameraStore.getState(),
      open = vi.fn();
    render(<FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={open} />);
    fireEvent.click(screen.getByRole('button', { name: 'Compact delivery guide' }));
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(open).toHaveBeenCalledWith(workspace);
    expect(useOperationsCampaignStore.getState()).toBe(before);
    expect(useCameraStore.getState()).toBe(camera);
    expect(screen.getByRole('combobox', { name: 'Shift pace' })).toBeInTheDocument();
  }
);

it('offers the shared paces, each scaling the whole plant, with no deadline caveat', () => {
  useGameSimulationStore.setState({ gameSpeed: 30, clockHolds: [] });
  render(<TeachingPace />);
  const pace = screen.getByRole('combobox', { name: 'Shift pace' });
  expect(pace).toHaveValue('30');
  expect(screen.getByRole('option', { name: 'Standard, 1x' })).toHaveValue('30');
  expect(screen.getByRole('option', { name: 'Fast, 2x' })).toHaveValue('60');
  expect(screen.getByRole('option', { name: 'Fastest, 4x' })).toHaveValue('120');
  expect(screen.getByRole('option', { name: 'Slow, 1/2x' })).toHaveValue('15');
  expect(screen.queryByRole('option', { name: /deadlines/ })).not.toBeInTheDocument();
});

it('names who holds the clock when something other than the player paused it', () => {
  useGameSimulationStore.setState({ gameSpeed: 30, clockHolds: [] });
  useGameSimulationStore.getState().holdClock('tour');
  render(<TeachingPace />);
  expect(screen.getByText(/Paused for the tour/)).toBeInTheDocument();
  act(() => useGameSimulationStore.getState().setGameSpeed(0));
  expect(screen.queryByText(/Paused for the tour/)).not.toBeInTheDocument();
});

it('shows fulfilment even when no machine inspection was recorded', () => {
  const state = useOperationsCampaignStore.getState();
  const first = state.orders[0];
  useUIStore.getState().startDeliveryJourney(first.id);
  useOperationsCampaignStore.setState({
    orders: state.orders.map((order) =>
      order.id === first.id ? { ...order, status: 'fulfilled', shippedKg: order.requiredKg } : order
    ),
  });
  const before = useOperationsCampaignStore.getState();
  render(<FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={vi.fn()} />);
  expect(screen.queryByRole('heading', { name: 'Inspect the line' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Delivery fulfilled' })).toBeInTheDocument();
  expect(useUIStore.getState().inspectedMachineIds).toEqual([]);
  expect(useOperationsCampaignStore.getState()).toBe(before);
});

it.each([
  ['warning only', ['order-due'], 'Attention: Commitment due soon.'],
  [
    'warning ahead of a hard block',
    ['storage-high', 'dispatch-isolated'],
    'Blocked: Dispatch isolated.',
  ],
  ['overdue only', ['order-overdue'], 'Attention: Commitment overdue.'],
] as const)('names constraints honestly for %s', (_case, ids, text) => {
  const defs = {
    'order-due': {
      id: 'order-due-order-001',
      severity: 'warning',
      label: 'Commitment due soon',
      detail: '85 minutes remain.',
      relatedId: null,
    },
    'order-overdue': {
      id: 'order-due-order-001',
      severity: 'critical',
      label: 'Commitment overdue',
      detail: 'Overdue.',
      relatedId: null,
    },
    'storage-high': {
      id: 'storage-high',
      severity: 'warning',
      label: 'Storage capacity',
      detail: '88% of material capacity is occupied.',
      relatedId: null,
    },
    'dispatch-isolated': {
      id: 'dispatch-isolated',
      severity: 'critical',
      label: 'Dispatch isolated',
      detail: 'An active incident requires the shipping quality gate to remain closed.',
      relatedId: null,
    },
  } as const;
  useOperationsCampaignStore.setState({ constraints: ids.map((id) => ({ ...defs[id] })) });
  render(<OperationsPlayCard />);
  expect(screen.getByText(new RegExp(`^${text.replace('.', '\\.')}`))).toBeInTheDocument();
  if (text.startsWith('Attention')) expect(screen.queryByText(/^Blocked:/)).not.toBeInTheDocument();
});

it('locks only the customer the season is measuring, and names the way out', () => {
  fulfilFirstDelivery();
  useWorkplaceStore.getState().startMission('toe-dip');
  render(<OperationsPlayCard />);
  expect(screen.getByLabelText('Active customer commitment', { exact: false })).toBeDisabled();
  // It says whose order, and names the button that ends it, on the same card.
  expect(
    screen.getByText(
      /^The season is measuring the order for .+ until it is delivered\. To switch sooner, choose "Leave this season" between shifts\.$/
    )
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Leave this season' })).toBeInTheDocument();
  expect(screen.queryByText(/Review working agreement opens Autonomy/)).not.toBeInTheDocument();
});

it('routes a stopped machine to Mill Overview, Maintenance as Attention, not Blocked', () => {
  useOperationsCampaignStore.setState({
    constraints: [
      {
        id: 'maintenance-queue',
        severity: 'warning',
        label: 'Machine stopped for repair',
        detail: 'Pack Line 1 is down on work order wo-00001.',
        relatedId: 'packer-0',
      },
    ],
  });
  const handler = vi.fn();
  window.addEventListener('millos:open-operations-workspace', handler);
  render(<OperationsPlayCard />);
  expect(screen.getByText(/^Attention: Machine stopped for repair\./)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Repair the stopped machine in Overview' }));
  expect(handler.mock.calls[0][0].detail).toBe('overview');
  expect(useUIStore.getState().maintenanceFocusRequested).toBe(true);
  window.removeEventListener('millos:open-operations-workspace', handler);
});

it('shows on the shift card what each failure is costing and what this shift has paid', () => {
  render(<OperationsPlayCard />);
  expect(screen.queryByRole('group', { name: 'Failure costs' })).not.toBeInTheDocument();
  act(() => {
    useOperationsCampaignStore.setState((state) => ({
      costRates: { maintenance: 90, demurrage: 120, late: 15 },
      shiftMetrics: {
        ...state.shiftMetrics,
        latePenalties: 40,
        maintenanceCost: 30,
        demurrageCost: 20,
      },
    }));
  });
  const costs = screen.getByRole('group', { name: 'Failure costs' });
  expect(costs).toHaveTextContent('Late delivery: £15.00 per game hour');
  expect(costs).toHaveTextContent('Open work orders: £90.00 per game hour');
  expect(costs).toHaveTextContent('Truck held at the dock: £120.00 per game hour');
  expect(costs).toHaveTextContent('This shift so far: £90 in');
  expect(costs).toHaveTextContent(/late and quality penalties/);
});

it('leaves a linked season from the play card, keeping its receipts and reopening customer choice', () => {
  useWorkplaceStore.setState({ leftCampaigns: [] });
  useGameSimulationStore.getState().setGameSpeed(30);
  fulfilFirstDelivery();
  expect(useWorkplaceStore.getState().startMission('toe-dip').changed).toBe(true);
  useWorkplaceAutoplay.getState().start('toe-dip');
  render(<OperationsPlayCard />);
  const customer = screen.getByLabelText('Active customer commitment', { exact: false });
  expect(customer).toBeDisabled();
  expect(screen.getByText(/Leaving keeps what was earned: 0 kg delivered to/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Leave this season' }));
  const after = useWorkplaceStore.getState();
  expect(after.workplace.phase).toBe('idle');
  expect(after.workplace.campaign).toBeNull();
  expect(after.leftCampaigns).toHaveLength(1);
  expect(after.completedCampaigns).toEqual([]);
  expect(customer).not.toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent('Season left early at shift 1 of 3');
  // Leaving stops the demo without freezing the plant, and it does not restart.
  expect(useWorkplaceAutoplay.getState()).toMatchObject({ running: false, manual: true });
  expect(useGameSimulationStore.getState().gameSpeed).toBe(30);
});

it.each([
  ['en', 'Season left early at shift 1 of 3. Its pay, recovery and receipts are kept'],
  ['pt-BR', 'Temporada encerrada antes do fim no turno 1 de 3. A remuneração'],
] as const)(
  'says in the shift debrief (%s) that the season was left and what it kept',
  (locale, said) => {
    try {
      setLocale(locale);
      useWorkplaceStore.setState({ leftCampaigns: [] });
      fulfilFirstDelivery();
      expect(useWorkplaceStore.getState().startMission('toe-dip').changed).toBe(true);
      render(<ShiftDebrief />);
      fireEvent.click(
        screen.getByRole('button', {
          name: locale === 'en' ? 'Leave this season' : 'Sair desta temporada',
        })
      );
      expect(useWorkplaceStore.getState().workplace.campaign).toBeNull();
      expect(screen.getByRole('status')).toHaveTextContent(said);
      expect(
        screen.queryByRole('button', { name: /Leave this season|Sair desta temporada/ })
      ).not.toBeInTheDocument();
    } finally {
      act(() => setLocale('en'));
    }
  }
);

describe('the guided delivery without a pointer', () => {
  const mill = { id: 'rm-101', name: 'R.M. 101', type: MachineType.ROLLER_MILL } as MachineData;
  let dock: HTMLButtonElement;
  beforeEach(() => {
    useProductionStore.setState({ machines: [mill] });
    useUIStore.getState().startDeliveryJourney(useOperationsCampaignStore.getState().activeOrderId);
    dock = document.createElement('button');
    dock.dataset.dockMode = 'overview';
    dock.textContent = 'Overview';
    document.body.appendChild(dock);
  });
  afterEach(() => {
    dock.remove();
    act(() => useProductionStore.setState({ machines: [] }));
  });

  // 'Inspect the line' asked for a click on a 3D machine and offered no other
  // route. Working if Enter on the card inspects a real roller mill, exactly
  // as selecting it in the scene does.
  it('inspects a real roller mill from the card, in full and compact form', () => {
    const onInspect = vi.fn();
    const { rerender } = render(
      <FirstDeliveryJourney
        selectedMachine={null}
        onOpenWorkspace={vi.fn()}
        onInspectMachine={onInspect}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Inspect a roller mill' }));
    expect(onInspect).toHaveBeenCalledWith('rm-101');
    // The phone-sized card keeps the same route beside its hint.
    fireEvent.click(screen.getByRole('button', { name: 'Show milling line' }));
    fireEvent.click(screen.getByRole('button', { name: 'Inspect a roller mill' }));
    expect(onInspect).toHaveBeenCalledTimes(2);
    // The host selects the machine; the receipt is the real one.
    rerender(
      <FirstDeliveryJourney
        selectedMachine={mill}
        onOpenWorkspace={vi.fn()}
        onInspectMachine={onInspect}
      />
    );
    expect(useUIStore.getState().inspectedMachineIds).toEqual(['rm-101']);
    expect(screen.queryByRole('button', { name: 'Inspect a roller mill' })).not.toBeInTheDocument();
  });

  it('names the keyboard inspection in Brazilian Portuguese', () => {
    setLocale('pt-BR');
    try {
      render(
        <FirstDeliveryJourney
          selectedMachine={null}
          onOpenWorkspace={vi.fn()}
          onInspectMachine={vi.fn()}
        />
      );
      expect(screen.getByRole('button', { name: 'Inspecionar um moinho de rolos' })).toBeVisible();
      expect(screen.getByText(/^Selecione um silo, moinho de rolos/)).toBeInTheDocument();
    } finally {
      act(() => setLocale('en'));
    }
  });

  it('takes focus on its heading when the tour hands it over, once', () => {
    const focused = vi.fn();
    render(
      <FirstDeliveryJourney
        selectedMachine={null}
        onOpenWorkspace={vi.fn()}
        focusHeadingOnMount
        onHeadingFocused={focused}
      />
    );
    expect(screen.getByRole('heading', { name: 'Your first delivery' })).toHaveFocus();
    expect(focused).toHaveBeenCalledOnce();
  });

  it.each(['Skip guided delivery', 'Close guided delivery'])(
    'returns focus to the dock when %s removes the card',
    (control) => {
      // The first card closes by its X or Escape; a later one keeps Skip too.
      useUIStore
        .getState()
        .startDeliveryJourney(useOperationsCampaignStore.getState().orders[1].id);
      render(<FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={vi.fn()} />);
      const pressed = screen.getByRole('button', { name: control });
      pressed.focus();
      fireEvent.click(pressed);
      expect(useUIStore.getState().journeyVisible).toBe(false);
      expect(dock).toHaveFocus();
    }
  );

  it('leaves focus where it was when Escape closes the card from elsewhere', () => {
    render(<FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={vi.fn()} />);
    const elsewhere = document.createElement('input');
    document.body.appendChild(elsewhere);
    try {
      elsewhere.focus();
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(useUIStore.getState().journeyVisible).toBe(false);
      expect(elsewhere).toHaveFocus();
    } finally {
      elsewhere.remove();
    }
  });
});

it.each([
  [
    'card',
    'en',
    'Review working agreement',
    'Active customer commitment',
    'Finish the handoff shift before switching customers.',
  ],
  ['debrief', 'en', 'Review working agreement', 'Accept next delivery programme', null],
  [
    'card',
    'pt-BR',
    'Revisar o acordo de trabalho',
    'Compromisso ativo com o cliente',
    'Conclua o turno do experimento antes de trocar de cliente.',
  ],
  [
    'debrief',
    'pt-BR',
    'Revisar o acordo de trabalho',
    'Aceitar o próximo programa de entregas',
    null,
  ],
] as const)(
  'routes the unresolved handoff from the %s in %s without granting progress',
  (host, locale, reviewLabel, guardedLabel, hint) => {
    setLocale(locale);
    const handler = vi.fn();
    window.addEventListener('millos:open-operations-workspace', handler);
    try {
      const store = useWorkplaceStore.getState();
      expect(store.beginImprovement('cooperative', store.workplace.revision).changed).toBe(true);
      const workplace = useWorkplaceStore.getState().workplace;
      const operations = useOperationsCampaignStore.getState();
      const game = useGameSimulationStore.getState();
      render(host === 'card' ? <OperationsPlayCard /> : <ShiftDebrief />);
      const control =
        host === 'card'
          ? screen.getByLabelText(guardedLabel, { exact: false })
          : screen.getByRole('button', { name: guardedLabel });
      // The card's select is disabled; the debrief's accept is inert, so a
      // press can say why.
      const held = () =>
        control.tagName === 'SELECT'
          ? (control as HTMLSelectElement).disabled
          : control.getAttribute('aria-disabled') === 'true';
      expect(held()).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: reviewLabel }));
      expect(handler).toHaveBeenCalledOnce();
      expect(handler.mock.calls[0][0].detail).toBe('autonomy');
      expect(useWorkplaceStore.getState().workplace).toBe(workplace);
      expect(useOperationsCampaignStore.getState()).toBe(operations);
      expect(useGameSimulationStore.getState()).toBe(game);
      expect(held()).toBe(true);
      if (hint) {
        expect(screen.getByText(new RegExp(hint.replace('.', '\\.')))).toBeInTheDocument();
        expect(
          screen.queryByText(
            /fictional demo run|Leave this season, below|demonstração fictícia executá-los|Sair desta temporada, abaixo/
          )
        ).not.toBeInTheDocument();
      }
    } finally {
      window.removeEventListener('millos:open-operations-workspace', handler);
      act(() => setLocale('en'));
    }
  }
);

// A handoff trial measures one shift. Once that shift is in, the rest still owed
// is the crew's to take and holds nothing of the player's (workplaceHolds).
it('takes the next programme while handoff recovery is still owed, and leaves the debt', () => {
  // Completed-customer fixture isolates the handoff gate from order completion.
  useOperationsCampaignStore.setState((state) => ({
    orders: state.orders.map((order) => ({
      ...order,
      status: 'fulfilled',
      shippedKg: order.requiredKg,
    })),
    activeOrderId: null,
  }));
  const store = useWorkplaceStore.getState();
  expect(store.beginImprovement('cooperative', store.workplace.revision).changed).toBe(true);
  expect(store.stop().changed).toBe(true);
  expect(store.acknowledgeImprovementReview().changed).toBe(true);
  // 5b (D5): in solo play the player casts Packing's verdict only; the other
  // roles have cast theirs from their values once the review was acknowledged.
  expect(
    Object.keys(useWorkplaceStore.getState().workplace.improvement?.ballots ?? {}).sort()
  ).toEqual(['coordinator', 'maintenance', 'quality']);
  expect(store.voteImprovementReview('packing', 'amend').changed).toBe(true);
  expect(
    store.finishImprovementReview(useWorkplaceStore.getState().workplace.revision).changed
  ).toBe(true);
  render(<ShiftDebrief />);
  const next = screen.getByRole('button', { name: 'Accept next delivery programme' });
  expect(next).not.toHaveAttribute('aria-disabled');
  // Debt fixture, not an earned-work claim.
  act(() =>
    useWorkplaceStore.setState((state) => ({
      workplace: {
        ...state.workplace,
        members: state.workplace.members.map((member, index) =>
          index === 0 ? { ...member, recoveryOwedMinutes: 4 } : member
        ),
      },
    }))
  );
  const owed = useWorkplaceStore.getState().workplace;
  expect(next).not.toHaveAttribute('aria-disabled');
  fireEvent.click(screen.getByRole('button', { name: 'Review working agreement' }));
  expect(useWorkplaceStore.getState().workplace).toBe(owed);
  fireEvent.click(next);
  expect(
    useOperationsCampaignStore.getState().orders.some((order) => order.status !== 'fulfilled')
  ).toBe(true);
  const after = useWorkplaceStore.getState().workplace;
  expect(after.members[0].recoveryOwedMinutes).toBe(4);
  expect(after.improvement).toEqual(owed.improvement);
});
