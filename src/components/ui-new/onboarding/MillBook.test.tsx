import { render, fireEvent, screen, cleanup, act } from '@testing-library/react';
import { it, expect, afterEach, beforeEach } from 'vitest';
import { setLocale } from '../../../i18n';
import {
  buildShiftReport,
  useOperationsCampaignStore as campaign,
} from '../../../stores/operationsCampaignStore';
import { useMaterialFlowStore as flow } from '../../../stores/materialFlowStore';
import { useProductionStore } from '../../../stores/productionStore';
import { emptyBook, offer, stepBook, readBook } from '../../../simulation/millTerms';
import { mandatedChoice, type PricedOption } from '../../../simulation/partnerProposals';
import { signCapacity } from '../../../systems/millBook';
import { MillBook } from './MillBook';
import {
  capturePhysicalSession,
  encodePhysicalSession,
  decodePhysicalSession,
} from '../../../utils/physicalSession';
import {
  REQUIRED_REPLAY_PARTICIPANTS,
  registerReplayParticipant,
} from '../../../simulation/workplaceReplayRuntime';
beforeEach(() => {
  campaign.getState().resetCampaign();
  flow.getState().resetMaterialFlow();
});
afterEach(() => {
  cleanup();
  setLocale('en');
});

it('quotes, signs and follows the same contract in both languages without replacing it', async () => {
  render(<MillBook held={false} />);
  fireEvent.click(screen.getByText('Capacity contracts'));
  const pick = await screen.findByRole('combobox', { name: 'Capacity contracts' });
  fireEvent.change(pick, { target: { value: 'bakers' } });
  expect(screen.getByText('Pack 14,000 kg')).toBeVisible();
  fireEvent.change(screen.getByRole('slider'), { target: { value: '1.2' } });
  expect(useProductionStore.getState().productionSpeed).toBe(1.2);
  fireEvent.click(screen.getByRole('button', { name: 'Sign for 120 min' }));
  expect(signCapacity('grid')).toBe(false);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'reserve' } });
  act(() => setLocale('pt-BR'));
  expect(screen.getByText('Embalar 14.000 kg')).toBeVisible();
  expect(campaign.getState().shiftMetrics.book).toMatchObject({
    mandate: 'reserve',
    active: { buyer: 'bakers' },
  });
});
it('locks specialty work without installation and preserves a signed liability through a physical save', () => {
  expect(signCapacity('carriers')).toBe(false);
  expect(signCapacity('grid')).toBe(true);
  const owners = REQUIRED_REPLAY_PARTICIPANTS.map((id) =>
    registerReplayParticipant(id, { capture: () => ({ phase: 'waiting' }), restore: () => {} })
  );
  try {
    const saved = decodePhysicalSession(encodePhysicalSession(capturePhysicalSession()));
    expect(saved.operations.shiftMetrics.book?.active?.buyer).toBe('grid');
    const broken = JSON.parse(encodePhysicalSession(saved));
    broken.operations.shiftMetrics.book.active.work.power = -1;
    expect(() => decodePhysicalSession(JSON.stringify(broken))).toThrow(
      'Invalid capacity agreement'
    );
  } finally {
    owners.forEach((dispose) => dispose());
  }
});
it('counts no truck arriving after deadline, never double-pays, and reduces the next ask after a miss', () => {
  const active = offer('grid', 0, false);
  const work = { ...active.work, shipped: 5000, power: 500 };
  const book = { ...emptyBook(), active };
  expect(stepBook(book, 121, 2, work).amount).toBe(-95);
  const win = stepBook(book, 120, 120, work);
  expect(win.amount).toBe(205);
  expect(win.book.invitations).toEqual(['grid']);
  expect(stepBook(win.book, 121, 1, work).amount).toBe(0);
  const loss = stepBook({ ...win.book, active: offer('grid', 120, true) }, 240, 120, {
    ...work,
    power: 520,
  });
  expect(loss.amount).toBe(-190);
  expect(loss.book.invitations).toEqual([]);
  expect(readBook(loss.book, 240)).toEqual(loss.book);
});
it('the same offer has different answers under explicit mandates', () => {
  const option = (id: string, net: number, quality: number): PricedOption => ({
    id,
    price: { net, quality, parts: {}, kg: 0, currency: 0, minutes: null, gradeRisk: false },
  });
  const take = [option('take', 50, 0), option('wait', 0, 0)];
  expect(mandatedChoice('reserve', 'commitment', take, 'take')).toBe('wait');
  expect(mandatedChoice('surplus', 'commitment', take, 'wait')).toBe('take');
  expect(mandatedChoice('energy', 'commitment', take, 'take', true)).toBe('wait');
  expect(mandatedChoice('energy', 'commitment', take, 'take', false)).toBe('take');
  const routes = [option('accept', 0, 92), option('blend', 0, 95), option('refuse', 0, 98)];
  expect(mandatedChoice('growers', 'intake', routes, 'refuse')).toBe('blend');
  expect(mandatedChoice('quality', 'intake', routes, 'accept')).toBe('blend');
  expect(mandatedChoice('balanced', 'intake', routes, 'accept')).toBe('accept');
});

it('shows the live dispatch window and recalculates the remaining grid budget', async () => {
  render(<MillBook held={false} />);
  fireEvent.click(screen.getByText('Capacity contracts'));
  fireEvent.change(await screen.findByRole('combobox', { name: 'Capacity contracts' }), {
    target: { value: 'grid' },
  });
  expect(screen.getByText(/Next departure in about/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Sign for 120 min' }));
  expect(screen.getByText('Average power left: 305 kW')).toBeVisible();
  const s = campaign.getState();
  const active = offer('grid', s.elapsedMinutes, false);
  active.work.power = 400;
  act(() =>
    campaign.setState({
      elapsedMinutes: s.elapsedMinutes + 60,
      shiftMetrics: { ...s.shiftMetrics, book: { ...emptyBook(), active } },
    })
  );
  expect(screen.getByText('Average power left: 210 kW')).toBeVisible();
});

it('keeps the original deadline and work when raising a bid, then offers a shorter return', async () => {
  expect(signCapacity('bakers', true)).toBe(false);
  expect(signCapacity('bakers')).toBe(true);
  const s = campaign.getState();
  const active = offer('bakers', s.elapsedMinutes, false);
  active.work.packed = 7800;
  campaign.setState({
    elapsedMinutes: s.elapsedMinutes + 50,
    shiftMetrics: { ...s.shiftMetrics, book: { ...emptyBook(), active } },
  });
  render(<MillBook held={false} />);
  fireEvent.click(screen.getByText(/Capacity contracts/));
  fireEvent.click(await screen.findByRole('button', { name: /Raise the target/ }));
  expect(screen.getByText(/7,800 \/ 17,000/)).toBeVisible();
  expect(screen.getByText(/70 min left/)).toBeVisible();
  expect(screen.queryByRole('button', { name: /Raise the target/ })).toBeNull();
  const book = campaign.getState().shiftMetrics.book!;
  const settled = stepBook(book, s.elapsedMinutes + 120, 70, { ...active.work, packed: 9200 });
  expect(settled.amount).toBe(385);
  act(() =>
    campaign.setState({
      elapsedMinutes: s.elapsedMinutes + 120,
      shiftMetrics: { ...s.shiftMetrics, book: settled.book },
    })
  );
  fireEvent.change(screen.getByRole('combobox', { name: 'Capacity contracts' }), {
    target: { value: 'bakers' },
  });
  fireEvent.click(screen.getByRole('checkbox', { name: 'One-hour call' }));
  fireEvent.click(screen.getByRole('button', { name: 'Sign for 60 min' }));
  const signed = campaign.getState().shiftMetrics.book!;
  expect(readBook(signed, s.elapsedMinutes + 179)?.active?.variant).toBe('call');
  expect(readBook(signed, s.elapsedMinutes + 180)).toBeUndefined();
  expect(
    stepBook(signed, s.elapsedMinutes + 180, 60, { ...active.work, packed: 7000 }).amount
  ).toBe(172);
});

it('distinguishes a power overrun from a late load and prices the original alternative', async () => {
  const s = campaign.getState();
  const grid = offer('grid', s.elapsedMinutes, false);
  const book = stepBook(
    { ...emptyBook(), active: { ...grid, variant: 'raised' } },
    grid.start + 60,
    60,
    { ...grid.work, shipped: 5000, power: 260 }
  ).book;
  campaign.setState({ elapsedMinutes: grid.start + 60, shiftMetrics: { ...s.shiftMetrics, book } });
  render(<MillBook held={false} />);
  fireEvent.click(screen.getByText(/Capacity contracts/));
  expect(await screen.findByText('Drawing 260 kW now')).toBeVisible();
  expect(screen.getByText('Average power left: 250 kW')).toBeVisible();
  const settled = stepBook(book, grid.start + 120, 60, { ...grid.work, power: 259.7 });
  act(() =>
    campaign.setState({
      elapsedMinutes: grid.start + 120,
      shiftMetrics: { ...s.shiftMetrics, book: settled.book },
    })
  );
  expect(screen.getByText(/Power limit exceeded: £190 penalty/)).toBeVisible();
  expect(screen.getByText(/£395 better off/)).toBeVisible();
});

it.each([true, false])('spends a handover opening once, after a grid win: %s', async (win) => {
  const s = campaign.getState();
  const previous = offer('grid', 360, false);
  previous.work.shipped = win ? 5000 : 0;
  const book = stepBook(
    { ...emptyBook(), active: previous },
    480,
    120,
    offer('grid', 0, false).work
  ).book;
  const report = buildShiftReport({
    id: 'period-report-0001',
    shiftKey: 'day-1-morning',
    shiftLabel: 'Morning',
    startedAtMinute: 0,
    endedAtMinute: 480,
    metrics: { ...s.shiftMetrics, book },
    orders: s.orders,
    logbook: s.logbook,
    risks: [],
    incidents: [],
  });
  campaign.setState({
    reports: [report],
    elapsedMinutes: 480,
    shiftStartedAtMinute: 480,
    shiftMetrics: { ...s.shiftMetrics, book: { ...book, closed: [] } },
  });
  const buyer = win ? 'bakers' : 'grid';
  expect(signCapacity(buyer, false, 'old')).toBe(false);
  expect(signCapacity(win ? 'grid' : 'bakers', false, report.id)).toBe(false);
  render(<MillBook held={false} />);
  fireEvent.click(screen.getByText('Capacity contracts'));
  fireEvent.click(
    await screen.findByRole('button', {
      name: win ? /One-hour trial · Bakery/ : /One-hour trial · Grid/,
    })
  );
  fireEvent.click(screen.getByRole('button', { name: 'Sign for 60 min' }));
  const signed = campaign.getState().shiftMetrics.book!;
  expect(signed.active).toMatchObject({ buyer, repeat: false, variant: 'trial' });
  const saved = readBook(JSON.parse(JSON.stringify(signed)), 490)!;
  expect(saved.active).toEqual(signed.active);
  const settled = stepBook(saved, 540, 60, signed.active!.work);
  expect(settled.amount).toBe(-115);
  act(() =>
    campaign.setState({
      elapsedMinutes: 540,
      shiftMetrics: { ...s.shiftMetrics, book: settled.book },
    })
  );
  expect(signCapacity(buyer, false, report.id)).toBe(false);
  expect(screen.queryByRole('button', { name: /One-hour trial/ })).toBeNull();
});

it('separates a held load from a truck that has already left', async () => {
  const s = campaign.getState();
  function truck(status: 'held' | 'departed') {
    campaign.setState({
      execution: {
        ...s.execution,
        dispatchLoad: { ...s.execution.dispatchLoad, status, loadedKg: 4000 },
      },
    });
  }
  truck('held');
  render(<MillBook held={false} />);
  fireEvent.click(screen.getByText('Capacity contracts'));
  fireEvent.change(await screen.findByRole('combobox', { name: 'Capacity contracts' }), {
    target: { value: 'grid' },
  });
  expect(screen.getByText('Dispatch held · 4,000 kg on the truck')).toBeVisible();
  act(() => truck('departed'));
  expect(screen.getByText('On the truck: 0 kg')).toBeVisible();
});

it('keeps a quote unsigned while its linked agreement is under review', async () => {
  render(<MillBook held />);
  fireEvent.click(screen.getByText('Capacity contracts'));
  expect(await screen.findByRole('button', { name: /Signing opens after/ })).toBeDisabled();
  expect(screen.queryByRole('button', { name: /Sign for/ })).toBeNull();
  expect(campaign.getState().shiftMetrics.book?.active).toBeUndefined();
});
