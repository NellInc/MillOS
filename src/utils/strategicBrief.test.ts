import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../i18n';
import { useOperationsCampaignStore, type CustomerOrder } from '../stores/operationsCampaignStore';
import { customerDisplayName } from '../stores/customerNames';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import { mockMachines } from '../test/fixtures/mockMachines';
import { openQuestion } from '../test/openQuestion';
import { STRATEGIC_SEVERITY_LINE, strategicPrompt } from './aiEngine';
import { MAX_BRIEF_ORDERS, strategicBrief } from './strategicBrief';

const orders = () => useOperationsCampaignStore.getInitialState().orders;
const read = <T>(lines: string[], heading: string): T => {
  const line = lines.find((entry) => entry.startsWith(`${heading}: `))!;
  return JSON.parse(line.slice(heading.length + 2, -1)) as T;
};
type BriefOrder = { customer: string; kgLeft: number; dueInMinutes: number };
type BriefCard = { options: { id: string; label: string }[]; partnerChoice: string };

afterEach(() => {
  setLocale('en');
  usePartnerProposalStore.getState().reset();
});

describe('what a cloud model is told about the floor', () => {
  // LS2: with an order due inside two hours and a card open, the prompt holds
  // that order's customer and the card's option ids.
  it('names the soonest order first, and every answer of an open card', () => {
    const [first, ...rest] = orders();
    const minute = first.dueAtMinute - 90;
    const question = openQuestion('session-1', minute);
    const lines = strategicBrief({ orders: [...rest, first], proposals: [question], minute });

    const open = read<BriefOrder[]>(lines, 'Open orders');
    expect(open[0]).toMatchObject({
      customer: customerDisplayName(first.customer),
      kgLeft: first.requiredKg - first.shippedKg,
      dueInMinutes: 90,
    });
    const [card] = read<BriefCard[]>(lines, 'Open decision cards');
    expect(card.options.map(({ id }) => id)).toEqual(question.options.map(({ id }) => id));
    // Labels as the buttons read, never the ids again.
    for (const { id, label } of card.options) expect(label).not.toBe(id);
    expect(card.partnerChoice).toBe(question.defaultOptionId);
    expect(read(lines, 'Running programme')).toMatchObject({ late: false });
  });

  it('leaves out closed orders, answered cards and cards past their window', () => {
    const [first, second, third] = orders();
    const question = openQuestion('session-1', 0);
    const closed: CustomerOrder[] = [
      { ...first, status: 'fulfilled' },
      { ...second, status: 'cancelled' },
      third,
    ];
    const lines = strategicBrief({
      orders: closed,
      proposals: [{ ...question, status: 'resolved' }, question],
      minute: question.windowMinutes + 1,
    });
    expect(read<BriefOrder[]>(lines, 'Open orders')).toHaveLength(1);
    expect(lines.join('\n')).not.toContain('Open decision cards');
  });

  it('says nothing when there is nothing open, and stays short when there is a lot', () => {
    expect(strategicBrief({ orders: [], proposals: [], minute: 0 })).toEqual([]);
    const many = Array.from({ length: 30 }, (_, i) => ({ ...orders()[0], id: `order-${i}` }));
    const lines = strategicBrief({ orders: many, proposals: [], minute: 0 });
    expect(read<BriefOrder[]>(lines, 'Open orders')).toHaveLength(MAX_BRIEF_ORDERS);
    expect(lines.join('\n').length).toBeLessThan(2500);
  });

  it('uses the names on the player’s screen in Portuguese', () => {
    const [first] = orders();
    const question = openQuestion('session-1', 0);
    const say = () =>
      read<BriefCard[]>(
        strategicBrief({ orders: [first], proposals: [question], minute: 0 }),
        'Open decision cards'
      )[0].options.map(({ label }) => label);
    const english = say();
    setLocale('pt-BR');
    expect(say()).not.toEqual(english);
  });
});

// D-028's severity line was measured on the prompt as it stands, in a window
// with little room, so nothing about orders or cards may reach it.
describe('the on-device prompt', () => {
  it('stays exactly as it was measured, whatever is open', () => {
    const before = strategicPrompt(mockMachines, { severityRanking: true });
    usePartnerProposalStore
      .getState()
      .setProposals([
        openQuestion('session-1', useOperationsCampaignStore.getState().elapsedMinutes),
      ]);
    const now = strategicPrompt(mockMachines, { severityRanking: true });
    expect(now).toBe(before);
    expect(now.split('\n').map((line) => line.split(/[:.]/)[0])).toEqual([
      'You are the strategic controller for a staffed grain mill digital twin with autonomous logistics',
      'Return one JSON object only',
      'Prioritize safety interlocks, stable material flow, quality, energy, condition maintenance, and autonomous logistics',
      STRATEGIC_SEVERITY_LINE.split(/[:.]/)[0],
      'Plant period',
      'Production',
      'Equipment telemetry',
    ]);
  });

  it('is the cloud prompt without the floor lines and with the severity line', () => {
    const cloud = strategicPrompt(mockMachines, { floor: true });
    expect(cloud).toContain('Open orders: ');
    expect(cloud).not.toContain(STRATEGIC_SEVERITY_LINE);
  });
});
