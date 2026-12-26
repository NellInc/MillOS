import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OperationsPlayCard, ShiftDebrief } from './PlayableShift';
import { useUIStore } from '../../../stores/uiStore';
import {
  useOperationsCampaignStore,
  type CampaignTickContext,
} from '../../../stores/operationsCampaignStore';
import { useWorkplaceStore } from '../../../stores/workplaceStore';
import { createWorkplace } from '../../../simulation/bilateralWorkplace';
import type { MaterialManifest, ProductionBatch } from '../../../stores/materialFlowStore';
import { setLocale } from '../../../i18n';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { signCapacity } from '../../../systems/millBook';
import { takeContractsBook } from './contractsBookFocus';
import { usePartnerProposalStore } from '../../../stores/partnerProposalStore';
import {
  compareProposal,
  raiseProposals,
  resolveProposal,
  type PartnerProposal,
  type PlantWorld,
} from '../../../simulation/partnerProposals';
import { capacityOffer } from '../../../simulation/capacityProposal';
import { offer, type Booking } from '../../../simulation/millTerms';
vi.mock('../../knowledge/LearningNote', () => ({ LearningNote: () => null }));

// The debrief rendered from reports the real tickCampaign wrote.

function shipment(id: string, kg: number): [MaterialManifest, ProductionBatch] {
  const batch: ProductionBatch = {
    id: `batch-${id}`,
    packerId: 'packer-0',
    materialType: 'flour',
    producedKg: kg,
    availableKg: 0,
    simulationTime: 10,
    sourceContributions: [{ lotId: 'lot-0001', amount: kg, path: ['silo-0', 'packer-0'] }],
    disposition: 'shipped',
    dispositionReason: 'Fully dispatched',
    qcTestIds: ['qc-1'],
    dispatchManifestIds: [id],
    sealed: true,
  };
  return [
    {
      id,
      kind: 'shipping',
      dock: 'shipping',
      requestedKg: kg,
      actualKg: kg,
      materials: [{ type: 'flour', amount: kg }],
      sourceLots: [{ lotId: 'lot-0001', amount: kg, path: ['silo-0', 'packer-0'] }],
      productBatches: [{ batchId: batch.id, amount: kg }],
      simulationTime: 20,
    },
    batch,
  ];
}

function context(overrides: Partial<CampaignTickContext> = {}): CampaignTickContext {
  return {
    shiftKey: 'day-0-morning',
    shiftLabel: 'Morning',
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
    ...overrides,
  };
}
const tick = (minutes: number, overrides: Partial<CampaignTickContext> = {}) =>
  useOperationsCampaignStore.getState().tickCampaign(minutes * 60, context(overrides));

/** A Morning in which the bakery order arrives ten minutes late. */
function lateMorning() {
  // To the due minute first: the late rate is booked over the whole tick an
  // order turns late in, so one 249-minute step charged 249 minutes of
  // lateness and, with grain now priced (plan 3.8), a negative margin.
  tick(240);
  tick(9);
  const [manifest, batch] = shipment('shipping-0001', 6000);
  tick(1, { manifests: [manifest], productionBatches: [batch] });
  tick(1, { shiftKey: 'day-0-afternoon', shiftLabel: 'Afternoon' });
}

beforeEach(() => {
  setLocale('en');
  useWorkplaceStore.setState({ workplace: createWorkplace() });
  useUIStore.setState(useUIStore.getInitialState(), true);
  useOperationsCampaignStore.getState().resetCampaign();
  useOperationsCampaignStore.getState().initializeCampaign();
});
afterEach(() => {
  cleanup();
  setLocale('en');
  usePartnerProposalStore.getState().reset();
  useGameSimulationStore.setState({ gameTime: 10 });
});

describe('shift debrief', () => {
  it('says which orders were on time, what held the grade back and what to try next', () => {
    lateMorning();
    render(<ShiftDebrief />);
    expect(screen.getByRole('heading', { name: 'Morning: grade B' })).toBeInTheDocument();
    expect(
      screen.getByText("Riverside Bakers' Cooperative: 6,000 of 6,000 kg, delivered 10m late.")
    ).toBeInTheDocument();
    expect(
      screen.getByText('Grade A needs every delivery on time; 1 arrived late.')
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^Try next: serve the earliest-due customer first/)
    ).toBeInTheDocument();
    // The headline is not the reasons again.
    expect(screen.getAllByText(/6,000 kg dispatched; net contribution/)).toHaveLength(1);
  });

  it('keeps a loss on one line with its sign', () => {
    // Costs and no delivery: the first reason is a sentence that wraps in a narrow panel.
    tick(240);
    tick(9, { shiftKey: 'day-0-afternoon', shiftLabel: 'Afternoon' });
    render(<ShiftDebrief />);
    const line = screen.getAllByText(/net contribution/)[0].textContent ?? '';
    expect(line).toMatch(/−\u2060£[\d,.]+ after/);
    expect(line).not.toContain('−£');
  });

  it('offers one picture, of the newest closed shift, and none of the shift still open', () => {
    const picture = () => screen.queryAllByRole('button', { name: 'Save picture', hidden: true });
    tick(240);
    const { unmount } = render(<ShiftDebrief />);
    expect(picture()).toHaveLength(0);
    unmount();
    act(() => {
      lateMorning();
      tick(480, { shiftKey: 'day-0-night', shiftLabel: 'Night' });
    });
    expect(useOperationsCampaignStore.getState().reports.length).toBeGreaterThan(1);
    render(<ShiftDebrief />);
    expect(picture()).toHaveLength(1);
    expect(picture()[0].closest('details')).toBeNull();
  });

  it('reads the same saved report in Brazilian Portuguese', () => {
    lateMorning();
    act(() => setLocale('pt-BR'));
    render(<ShiftDebrief />);
    expect(screen.getByRole('heading', { name: 'Manhã: nota B' })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Riverside Bakers' Cooperative: 6.000 de 6.000 kg, entregue com 10min de atraso."
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText('Nota A exige todas as entregas no prazo; 1 chegou atrasada.')
    ).toBeInTheDocument();
    expect(screen.getByText(/^Tente a seguir: /)).toBeInTheDocument();
  });
});

describe('decisions in the debrief', () => {
  it('lists the operator choice under its own heading and plant narration apart', () => {
    tick(1);
    useOperationsCampaignStore.getState().activateOrder('order-002', 'operator');
    for (let i = 0; i < 10; i++)
      tick(1, {
        dispatchLoad: { ...context().dispatchLoad, status: i % 2 ? 'ready' : 'loading' },
      });
    tick(1, { shiftKey: 'day-0-afternoon' });
    render(<ShiftDebrief />);
    expect(screen.getByRole('heading', { name: 'Your decisions this shift' })).toBeInTheDocument();
    expect(
      screen.getByText('Community Polenta Kitchen: Cornmeal is now the active commitment.')
    ).toBeVisible();
    const narration = screen.getByText('What the mill did');
    expect(narration.closest('details')).not.toHaveAttribute('open');
    expect(screen.getAllByText('Shipping load is 0 of 5,000 kg.')[0].closest('details')).toBe(
      narration.closest('details')
    );
  });
});

describe('an answer given on a card in the shift', () => {
  /** The grid's contract as a card raised at minute 200, inside the late Morning. */
  const plant = (unsigned: Booking[] = []): PlantWorld => ({
    sessionId: 'session-1',
    minute: 200,
    units: [],
    programme: { canAccept: false, programmeCount: 2, lastAcceptedBy: null, offer: null },
    capacity: {
      shiftStart: 0,
      offers: [capacityOffer(offer('grid', 0, false), { kg: 5000, kwh: 400 })],
      settledAt: null,
      active: null,
    },
    capacitySettled: { signed: [], unsigned },
  });
  const card = () => raiseProposals(plant(), [], () => 'card-1')[0];
  const show = (proposal: PartnerProposal) =>
    act(() => usePartnerProposalStore.getState().setProposals([proposal], 1));
  const NONE = /No choices were recorded this shift/;

  it('is there with the time its result is due, and then with the result', () => {
    const declined = resolveProposal(card(), 'no-contract', 'operator', 210, true);
    lateMorning();
    // The plant's clock as this campaign has it: day 1 begins at 10:00.
    const { elapsedMinutes } = useOperationsCampaignStore.getState();
    useGameSimulationStore.setState({ gameTime: 10 + elapsedMinutes / 60 });
    render(<ShiftDebrief />);
    expect(screen.getAllByText(NONE).length).toBeGreaterThan(0);
    show(declined);
    expect(
      screen.getByText(
        'You chose Sign nothing for the contract with Grid operator. The result is due at 15:30.'
      )
    ).toBeVisible();
    expect(screen.queryByText(NONE)).toBeNull();
    act(() => setLocale('pt-BR'));
    expect(
      screen.getByText(/^Você escolheu Não assinar .* O resultado sai às 15:30\.$/)
    ).toBeVisible();
    act(() => setLocale('en'));
    const work = { grain: 0, packed: 0, shipped: 5000, power: 400, screened: 0, premium: 0 };
    show(compareProposal(declined, plant([{ ...offer('grid', 210, false), work }]), 330));
    expect(
      screen.getByText('You turned down Grid operator. Signing would have earned £205.')
    ).toBeVisible();
    expect(screen.queryByText(/result is due/)).toBeNull();
  });

  it('says before that what stands if nobody answers', () => {
    tick(200);
    render(<ShiftDebrief />);
    show(card());
    expect(screen.getByRole('button', { name: /unless you answer in/ })).toHaveTextContent(
      /^The contract with Grid operator · “Sign nothing” unless you answer in 24/
    );
    expect(screen.queryByText(/Partner plans/)).toBeNull();
    act(() => setLocale('pt-BR'));
    expect(screen.getByRole('button', { name: /se você não responder em/ })).toBeVisible();
  });

  it("claims none of the partner's own answers, nor one from another shift", () => {
    lateMorning();
    render(<ShiftDebrief />);
    show(resolveProposal(card(), 'no-contract', 'nobody', 210, true));
    expect(screen.queryByText(/result is due/)).toBeNull();
    expect(screen.getAllByText(NONE).length).toBeGreaterThan(0);
    const { endedAtMinute } = useOperationsCampaignStore.getState().reports[0];
    show(resolveProposal(card(), 'no-contract', 'operator', endedAtMinute + 200, true));
    expect(screen.queryByText(/result is due/)).toBeNull();
  });
});

it("tags a customer switch in the commitment card as the operator's choice", () => {
  render(<OperationsPlayCard />);
  fireEvent.change(screen.getByLabelText('Active customer commitment', { exact: false }), {
    target: { value: 'order-002' },
  });
  expect(useOperationsCampaignStore.getState().logbook.at(-1)).toMatchObject({
    actor: 'operator',
    relatedId: 'order-002',
  });
});

describe('this shift so far (row 22)', () => {
  it('shows the deliveries of the window still open when the programme completes', () => {
    tick(1);
    tick(250, { shiftKey: 'day-0-afternoon', shiftLabel: 'Afternoon' });
    const [flour, flourBatch] = shipment('shipping-0001', 14000);
    const [semolina, semolinaBatch] = shipment('shipping-0002', 4000);
    const semolinaManifest = {
      ...semolina,
      materials: [{ type: 'semolina' as const, amount: 4000 }],
    };
    tick(1, {
      shiftKey: 'day-0-afternoon',
      shiftLabel: 'Afternoon',
      manifests: [flour, semolinaManifest],
      productionBatches: [flourBatch, { ...semolinaBatch, materialType: 'semolina' }],
    });
    expect(
      useOperationsCampaignStore.getState().orders.every((o) => o.status === 'fulfilled')
    ).toBe(true);
    render(<ShiftDebrief />);
    expect(
      screen.getByRole('heading', { name: /^Afternoon so far: provisional grade [A-F]$/ })
    ).toBeVisible();
    // D14: the heading says the shift is open; no note under it repeats that.
    expect(screen.queryByText(/This shift is still open/)).not.toBeInTheDocument();
    expect(
      screen.getByText('Community Polenta Kitchen: 4,000 of 4,000 kg, delivered on time.')
    ).toBeVisible();
    expect(
      screen.getByText('County School Meals: 8,000 of 8,000 kg, delivered on time.')
    ).toBeVisible();
  });
});

describe('the end of a shift is in view (row 21)', () => {
  it('shows the newest saved report open and keeps older ones collapsed', () => {
    lateMorning();
    tick(480, { shiftKey: 'day-0-afternoon', shiftLabel: 'Afternoon' });
    tick(1, { shiftKey: 'day-0-night', shiftLabel: 'Night' });
    render(<ShiftDebrief />);
    expect(screen.getByRole('heading', { name: /^Afternoon: / })).toBeVisible();
    expect(screen.getByText('Read 1 earlier report')).toBeVisible();
    expect(
      screen.getByRole('heading', { name: 'Morning: grade B', hidden: true })
    ).not.toBeVisible();
    fireEvent.click(screen.getByText('Read 1 earlier report'));
    expect(screen.getByRole('heading', { name: 'Morning: grade B' })).toBeVisible();
  });

  it('names the time the open shift closes before any report exists', () => {
    useGameSimulationStore.getState().setGameTime(10);
    render(<ShiftDebrief />);
    expect(
      screen.getByText(/Morning report is saved when the shift closes at 14:00/)
    ).toBeVisible();
    // D14: the empty state names the state, not what to do meanwhile.
    expect(screen.queryByText(/Keep operating/)).not.toBeInTheDocument();
    cleanup();
    act(() => setLocale('pt-BR'));
    render(<ShiftDebrief />);
    expect(screen.getByText(/fecha às 14:00/)).toBeVisible();
  });
});

describe('the review persists across reload', () => {
  // The store's own persist storage (in-memory under test), and its own
  // migrate and merge, exactly as a page load would run them.
  const KEY = 'millos-autonomous-operations';
  const storage = () => useOperationsCampaignStore.persist.getOptions().storage!;
  afterEach(() => storage().removeItem(KEY));

  it('rehydrates a version 2 save and still renders its reports', async () => {
    const metrics = { ...useOperationsCampaignStore.getState().shiftMetrics } as Record<
      string,
      number
    >;
    delete metrics.commitmentMinutes;
    storage().setItem(
      KEY,
      JSON.parse(
        JSON.stringify({
          version: 2,
          state: {
            initialized: true,
            elapsedMinutes: 300,
            shiftMetrics: metrics,
            currentShiftKey: 'day-0-afternoon',
            currentShiftLabel: 'Afternoon',
            shiftStartedAtMinute: 240,
            logbook: [
              {
                id: 'log-0001',
                simulationMinute: 10,
                source: 'Order scheduler',
                category: 'operation',
                message: 'Old line without an actor.',
                relatedId: null,
              },
            ],
            reports: [
              {
                id: 'period-report-0007',
                shiftKey: 'day-0-morning',
                shiftLabel: 'Morning',
                startedAtMinute: 0,
                endedAtMinute: 240,
                metrics,
                completedOrderIds: ['order-001'],
                openRisks: [],
                grade: 'C',
                summary: 'Saved summary.',
                gradeReasons: ['Saved reason one.', 'Saved reason two.'],
                decisions: ['Shipping load is 0 of 5,000 kg.'],
              },
            ],
          },
        })
      )
    );
    await useOperationsCampaignStore.persist.rehydrate();
    const state = useOperationsCampaignStore.getState();
    expect(state.reports.map((report) => report.id)).toEqual(['period-report-0007']);
    expect(state.shiftMetrics.commitmentMinutes).toBe(0);
    render(<ShiftDebrief />);
    expect(screen.getByRole('heading', { name: 'Morning: grade C' })).toBeVisible();
    expect(screen.getByText('Saved summary.')).toBeVisible();
    expect(screen.getByText('Saved reason two.')).toBeVisible();
    fireEvent.click(screen.getByText('Shift log'));
    expect(screen.getByText('Shipping load is 0 of 5,000 kg.')).toBeVisible();
    // An old untagged entry is narration, never the player's decision.
    tick(1, { shiftKey: 'day-0-night', shiftLabel: 'Night' });
    expect(useOperationsCampaignStore.getState().reports.at(-1)?.choices).toEqual([]);
  });

  it('saves a version 3 report and renders the same review after reload', async () => {
    lateMorning();
    const before = useOperationsCampaignStore.getState().reports.at(-1)!;
    // The real persist write, then a fresh store state read back from it.
    useOperationsCampaignStore.setState({});
    const saved = JSON.parse(JSON.stringify(await storage().getItem(KEY)));
    expect(saved.version).toBe(3);
    useOperationsCampaignStore.getState().resetCampaign();
    storage().setItem(KEY, saved);
    await useOperationsCampaignStore.persist.rehydrate();
    expect(useOperationsCampaignStore.getState().reports.at(-1)).toEqual(before);
    act(() => setLocale('pt-BR'));
    render(<ShiftDebrief />);
    expect(screen.getByRole('heading', { name: 'Manhã: nota B' })).toBeVisible();
    expect(
      screen.getByText(
        "Riverside Bakers' Cooperative: 6.000 de 6.000 kg, entregue com 10min de atraso."
      )
    ).toBeVisible();
  });
});

it.each(['mixed', 'incident'] as const)(
  'renders a real closed %s review truthfully when the reader changes language',
  async (mode) => {
    tick(249);
    if (mode === 'incident')
      useOperationsCampaignStore.getState().triggerIncident('bearing_overheat');
    const [manifest, batch] = shipment('shipping-0001', 6000);
    const constraints = {
      sourceInventoryKg: 0,
      ...(mode === 'incident'
        ? { averageQuality: 80, storageUtilization: 0.96, openWorkOrders: 1 }
        : {}),
    };
    tick(1, { ...constraints, manifests: [manifest], productionBatches: [batch] });
    tick(1, constraints);
    tick(1, { ...constraints, shiftKey: 'day-0-afternoon' });
    const report = useOperationsCampaignStore.getState().reports.at(-1)!;
    expect(report.gradeBasis!.lateDeliveries).toBe(1);
    // Re-pinned for plan item 3.4 (D6): flour under an order's minimum is not
    // credited to it, so quality 80 no longer books failing kilograms (the F
    // cap); the open serious incident caps the window at D.
    expect(report.grade).toBe(mode === 'mixed' ? 'C' : 'D');
    if (mode === 'mixed') expect(report.gradeBasis!.risks).toHaveLength(1);
    else expect(report.gradeBasis!.unsafeTitles.length).toBeGreaterThan(0);
    const view = render(<ShiftDebrief />),
      samples: Record<string, string> = {};
    for (const locale of ['en', 'pt-BR'] as const) {
      act(() => setLocale(locale));
      const heading = screen.getByRole('heading', {
          name: locale === 'en' ? `Morning: grade ${report.grade}` : `Manhã: nota ${report.grade}`,
        }),
        article = heading.closest('article')!,
        section = article.closest('section')!;
      samples[locale] = article.textContent!;
      // Optional artifact from this existing real-reducer fixture. It is an
      // isolated DOM render, never an injected state in the native game.
      if (process.env.MILLOS_REVIEW_RENDER_DIR) {
        const { writeFileSync, mkdirSync } = await import('node:fs');
        const root = process.env.MILLOS_REVIEW_RENDER_DIR;
        mkdirSync(root, { recursive: true });
        writeFileSync(
          `${root}/${mode}-${locale}.json`,
          JSON.stringify(
            {
              mode,
              locale,
              report,
              html: `<section class="${section.className}">${article.outerHTML}</section>`,
            },
            null,
            2
          )
        );
      }
    }
    if (mode === 'mixed') {
      expect(samples.en).toContain('Grade B allows 1 issue across open risks and late deliveries');
      expect(samples['pt-BR']).toContain(
        'Nota B permite 1 problema no total entre riscos abertos e entregas atrasadas'
      );
    } else {
      expect(samples.en).toMatch(/Try next: acknowledge and mitigate Roller mill bearing overheat/);
      expect(samples['pt-BR']).toMatch(/Tente a seguir: reconheça e mitigue/);
    }
    view.unmount();
  }
);

describe('a contract on offer beside the debrief', () => {
  const contract = () => screen.queryByRole('button', { name: /^Contract on offer:/ });
  const nextShift = () => tick(1, { shiftKey: 'day-0-night', shiftLabel: 'Night' });

  it('waits for the second shift report, then names the buyer, the work and the fee', () => {
    lateMorning();
    render(<ShiftDebrief />);
    expect(contract()).toBeNull();
    act(nextShift);
    expect(contract()).toHaveTextContent(
      /^Contract on offer: .+\. .+ [\d,]+ kg in 120 min for £\d+\.$/
    );
    act(() => setLocale('pt-BR'));
    expect(screen.getByRole('button', { name: /^Oferta de contrato:/ })).toBeInTheDocument();
  });

  it('opens the contracts book at that buyer', () => {
    lateMorning();
    nextShift();
    render(<ShiftDebrief />);
    const opened = vi.fn();
    window.addEventListener('millos:open-operations-workspace', opened);
    try {
      fireEvent.click(contract()!);
      expect(opened).toHaveBeenCalledTimes(1);
      const buyer = takeContractsBook();
      expect(buyer).not.toBeNull();
      expect(signCapacity(buyer!)).toBe(true);
    } finally {
      window.removeEventListener('millos:open-operations-workspace', opened);
    }
  });

  it('goes while a contract runs', () => {
    lateMorning();
    nextShift();
    render(<ShiftDebrief />);
    expect(contract()).not.toBeNull();
    act(() => void signCapacity('grid'));
    expect(contract()).toBeNull();
  });
});
