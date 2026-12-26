import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type FulfillmentStage,
  useOperationsCampaignStore as campaign,
} from '../../../stores/operationsCampaignStore';
import { useMaterialFlowStore as flow } from '../../../stores/materialFlowStore';
import { useProductionStore } from '../../../stores/productionStore';
import { useUIStore } from '../../../stores/uiStore';
import { setLocale } from '../../../i18n';
import { type MachineData, MachineType } from '../../../types';
import { FirstDeliveryJourney } from './PlayableShift';
import { FirstContracts } from './FirstOrderChoices';

const MANIFEST_ID = /shipping-\d/;
const mill = { id: 'rm-101', name: 'R.M. 101', type: MachineType.ROLLER_MILL } as MachineData;

beforeEach(() => {
  setLocale('en');
  flow.getState().resetMaterialFlow();
  campaign.getState().resetCampaign();
  useProductionStore.setState({ machines: [mill] });
  useUIStore.getState().startDeliveryJourney(campaign.getState().orders[0].id);
});

afterEach(() => {
  cleanup();
  act(() => setLocale('en'));
  useUIStore.setState(useUIStore.getInitialState(), true);
  useProductionStore.setState({ machines: [] });
  flow.getState().resetMaterialFlow();
  campaign.getState().resetCampaign();
});

const journey = () => (
  <FirstDeliveryJourney
    selectedMachine={null}
    onOpenWorkspace={vi.fn()}
    onInspectMachine={vi.fn()}
  />
);
const card = () => screen.getByRole('region', { name: /Guided delivery|Entrega guiada/ });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

/** A truck leaves with `creditKg` of the first order aboard, `totalKg` in all. */
function truckLeaves(id: string, shippedKg: number, totalKg = shippedKg) {
  const state = campaign.getState();
  const [order, ...rest] = state.orders;
  flow.setState({
    manifests: [
      ...flow.getState().manifests,
      {
        id,
        kind: 'shipping',
        dock: 'shipping',
        materials: [],
        sourceLots: [],
        productBatches: [],
        requestedKg: 5000,
        actualKg: totalKg,
        simulationTime: 1,
      },
    ],
  });
  campaign.setState({
    orders: [
      {
        ...order,
        shippedKg,
        manifestIds: [...order.manifestIds, id],
        ...(shippedKg >= order.requiredKg && {
          status: 'fulfilled' as const,
          completedAtMinute: 140,
        }),
      },
      ...rest,
    ],
    execution: { ...state.execution, orderId: order.id, stage: 'dispatched' as FulfillmentStage },
  });
}

describe.each([
  {
    locale: 'en' as const,
    inspect: 'Inspect a roller mill',
    skipInspection: 'Skip inspection',
    question: 'How much of this order will the first truck take?',
    options: ['3,000 kg', '5,000 kg', '6,000 kg'],
    skip: 'Skip prediction',
    guessed: 'Your guess: 5,000 kg.',
    right: 'You were right: the first truck took 5,000 kg.',
    wrong: 'You guessed 6,000 kg. The first truck took 5,000 kg.',
    unasked: 'The first truck took 5,000 kg.',
    left: '1,000 kg is left to send.',
  },
  {
    locale: 'pt-BR' as const,
    inspect: 'Inspecionar um moinho de rolos',
    skipInspection: 'Pular inspeção',
    question: 'Quanto deste pedido o primeiro caminhão vai levar?',
    options: ['3.000 kg', '5.000 kg', '6.000 kg'],
    skip: 'Pular previsão',
    guessed: 'Sua previsão: 5.000 kg.',
    right: 'Você acertou: o primeiro caminhão levou 5.000 kg.',
    wrong: 'Você previu 6.000 kg. O primeiro caminhão levou 5.000 kg.',
    unasked: 'O primeiro caminhão levou 5.000 kg.',
    left: 'Ainda falta expedir 1.000 kg.',
  },
])('the first card, one question at a time ($locale)', (copy) => {
  beforeEach(() => setLocale(copy.locale));

  it('asks for the inspection alone, then the guess alone, then nothing', () => {
    render(journey());
    // Inspect: the lesson, and no guess, trial, contract or pace beside it.
    expect(screen.getByRole('button', { name: copy.inspect })).toBeVisible();
    expect(screen.queryByText(copy.question)).toBeNull();
    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    // Guess: the inspection is over, whether done or passed over.
    press(copy.skipInspection);
    expect(screen.queryByRole('button', { name: copy.inspect })).toBeNull();
    const question = screen.getByRole('group', { name: copy.question });
    expect(
      within(question)
        .getAllByRole('button')
        .map((b) => b.textContent)
    ).toEqual([...copy.options, copy.skip]);
    press(copy.options[1]);
    // Wait: the answer is shown and nothing is asked.
    expect(screen.getByRole('status')).toHaveTextContent(copy.guessed);
    expect(screen.queryByRole('group')).toBeNull();
    expect(card()).not.toHaveTextContent(MANIFEST_ID);
  });

  it.each([
    ['right', copy.options[1], copy.right],
    ['wrong', copy.options[2], copy.wrong],
    ['no', copy.skip, copy.unasked],
  ])('gives a %s guess its own verdict first, and never a manifest id', (_, answer, verdict) => {
    useUIStore.getState().recordMachineInspection('rm-101');
    render(journey());
    press(answer);
    act(() => truckLeaves('shipping-0002', 5000));
    const said = screen.getByRole('status');
    expect(said.textContent).toBe(verdict + copy.left);
    // The verdict comes before the lesson of the moment.
    expect(
      said.compareDocumentPosition(screen.getByRole('heading', { level: 3 })) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(card()).not.toHaveTextContent(MANIFEST_ID);
  });
});

it('keeps the first truck figures while the card is away and a second truck leaves', () => {
  useUIStore.getState().recordMachineInspection('rm-101');
  const view = render(journey());
  press('3,000 kg');
  view.unmount();
  truckLeaves('shipping-0002', 3000, 4500);
  truckLeaves('shipping-0003', 5000);
  render(journey());
  expect(screen.getByRole('status')).toHaveTextContent(
    'You were right: the first truck took 3,000 kg.The truck carried 4,500 kg in all.1,000 kg is left to send.'
  );
});

it('says how many loads are needed only while one will not do', () => {
  useUIStore.getState().recordMachineInspection('rm-101');
  render(journey());
  press('Skip prediction');
  act(() => truckLeaves('shipping-0002', 500));
  expect(screen.getByRole('status').textContent).toBe(
    'The first truck took 500 kg.5,500 kg is left to send. At least 2 loads needed.'
  );
  act(() => truckLeaves('shipping-0003', 3000));
  expect(screen.getByRole('status')).not.toHaveTextContent('loads needed');
});

it('moves focus to the question when the inspection is skipped, and to the card when answered', async () => {
  render(journey());
  const skip = screen.getByRole('button', { name: 'Skip inspection' });
  skip.focus();
  fireEvent.click(skip);
  await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  expect(screen.getByRole('heading', { level: 3 })).toHaveFocus();
  screen.getByRole('button', { name: 'Skip prediction' }).focus();
  press('Skip prediction');
  expect(screen.getByRole('heading', { name: 'Your first delivery' })).toHaveFocus();
});

it('asks again in a new run, and touches no order, stock or contract', () => {
  useUIStore.getState().recordMachineInspection('rm-101');
  const before = campaign.getState();
  const stock = flow.getState();
  render(journey());
  press('Skip prediction');
  expect(screen.queryByRole('group')).toBeNull();
  act(() => {
    useUIStore.getState().startDeliveryJourney(before.orders[0].id);
    useUIStore.getState().recordMachineInspection('rm-101');
  });
  expect(screen.getByRole('group')).toBeVisible();
  expect(campaign.getState()).toBe(before);
  expect(flow.getState()).toBe(stock);
});

it('hands the contracts, the milling trial and the verdict to the completed card', () => {
  useUIStore.getState().recordMachineInspection('rm-101');
  render(journey());
  expect(screen.queryByText('Choose a contract or decline')).toBeNull();
  expect(screen.queryByText('Where does a tonne go?')).toBeNull();
  press('5,000 kg');
  act(() => truckLeaves('shipping-0002', 5000));
  act(() => truckLeaves('shipping-0003', 6000, 1000));
  expect(card()).toHaveAttribute('data-shift-guide', 'receipt');
  expect(screen.getByText('You were right: the first truck took 5,000 kg.')).toBeVisible();
  expect(screen.queryByText(/left to send/)).toBeNull();
  expect(screen.getByText('Where does a tonne go?')).toBeVisible();
  expect(card()).not.toHaveTextContent(MANIFEST_ID);
  fireEvent.click(screen.getByText('Choose a contract or decline'));
  fireEvent.click(screen.getByText('Decline both'));
  expect(screen.queryByText('Choose a contract or decline')).toBeNull();
});

it('signs a real grid booking during a hold, which keeps only the line rate', () => {
  const view = render(<FirstContracts held />);
  fireEvent.click(screen.getByText('Choose a contract or decline'));
  expect(screen.getByRole('slider')).toBeDisabled();
  view.rerender(<FirstContracts held={false} />);
  expect(screen.getByRole('slider')).toBeEnabled();
  view.rerender(<FirstContracts held />);
  expect(screen.getByText('Sign with Bakery group for 120 min')).toBeEnabled();
  fireEvent.click(screen.getByText('Sign with Grid operator for 120 min'));
  expect(campaign.getState().shiftMetrics.book?.active?.buyer).toBe('grid');
});
