import { describe, expect, it } from 'vitest';
import type { PartnerProposal } from './partnerProposals';
import { proposalReasonText } from './partnerProposalText';
import { describeProposalRecord } from './shiftReview';
import type { DockRoad } from './unsettled';
import { changedMarkLine, rangeText, roadLine } from './unsettledText';

const clock = () => '14:00';
const card = (road?: DockRoad, defaultOptionId = 'take') =>
  ({
    kind: 'commitment',
    defaultOptionId,
    facts: { dock: { road } },
  }) as unknown as PartnerProposal;
const price = (net: number, lateOrders: number) => ({
  currency: 0,
  parts: {},
  kg: 0,
  minutes: lateOrders ? 90 : 0,
  quality: null,
  gradeRisk: false,
  net,
  lateOrders,
});

describe('the unsettled mill in words', () => {
  it('names the one fact a card lacks, then what was found out', () => {
    expect(roadLine(card(), clock, 'en')).toBeNull();
    expect(roadLine(card({ pace: null, until: 9 }), clock, 'en')).toBe(
      'Not known: how the road is running. Priced for trucks as booked.'
    );
    expect(roadLine(card({ pace: 'slow', until: 9 }), clock, 'en')).toBe(
      'The road is slow until 14:00. Not known: the road after that.'
    );
    expect(roadLine(card({ pace: 'slow', until: 9, next: 'ordinary' }), clock, 'en')).toBe(
      'The road is slow until 14:00, then as booked.'
    );
    expect(roadLine(card({ pace: 'quick', until: 9, next: 'quick' }), clock, 'pt-BR')).toBe(
      'A estrada está livre até 14:00 e continua assim depois.'
    );
  });

  it('says when the partner changed its mark, and only then', () => {
    const road: DockRoad = { pace: 'slow', until: 9, next: 'slow' };
    expect(changedMarkLine(card(road), 'en')).toBeNull();
    expect(changedMarkLine(card({ ...road, was: 'take' }, 'wait'), 'en')).toBe(
      'The partner had marked “Take it now”. It now marks “Wait”.'
    );
  });

  it('words a range in both languages', () => {
    const range = { net: [-400, 3900] as [number, number], lateOrders: [0, 2] as [number, number] };
    expect(rangeText(range, 'en')).toBe('could be −£400 to +£3,900 · 0 to 2 late');
    expect(rangeText(range, 'pt-BR')).toBe('pode ficar entre −£400 e +£3.900 · de 0 a 2 atrasados');
  });

  const record = (over: object) =>
    ({
      kind: 'commitment',
      facts: { programmeNumber: 3 },
      resolution: { optionId: 'take', decidedBy: 'operator', ran: true, atMinute: 0 },
      comparison: {
        atMinute: 60,
        chosenOptionId: 'take',
        bestOptionId: 'wait',
        prices: [
          { id: 'take', price: price(100, 1) },
          { id: 'wait', price: price(300, 0) },
        ],
        ...over,
      },
    }) as unknown as PartnerProposal;

  it('sets what was expected beside what happened, and says when the partner was wrong', () => {
    const settled = describeProposalRecord(record({}), 'en')!;
    expect(settled).not.toMatch(/road|expected|wrong/);
    const expected = {
      marked: 'take',
      pace: 'slow',
      option: 'take',
      net: 900,
      late: 0,
      minutes: 0,
    };
    const wrong = describeProposalRecord(record({ expected }), 'en')!;
    expect(wrong).toBe(
      `${settled} The road was slow. The partner expected “Take it now” to give: none late · net +£900. Result: 1 order late by 90 min · net +£100. The partner was wrong to mark “Take it now”.`
    );
    const right = record({ expected: { ...expected, marked: 'wait' } });
    expect(describeProposalRecord(right, 'en')).not.toMatch(/wrong/);
    expect(describeProposalRecord(record({ expected }), 'pt-BR')).toContain(
      'O parceiro errou ao marcar “Aceitar já”.'
    );
  });

  it('gives a worn unit a range of hours, and the record how long it lasted', () => {
    const facts = { machineName: 'R.M. 101', wear: 70, breakdownWear: 80, wearPerMinute: 0.01 };
    const service = (over: object) =>
      ({ kind: 'service', facts: { ...facts, ...over } }) as unknown as PartnerProposal;
    const settled = proposalReasonText(service({}), 'en');
    expect(settled).toBe('R.M. 101 is worn and will fail in about 16.7 h.');
    expect(proposalReasonText(service({ failsBetween: [74, 86] }), 'en')).toBe(
      `${settled} It could fail in 6.7 h to 26.7 h. Not known: how much wear this unit will take.`
    );
    expect(
      proposalReasonText(service({ failsBetween: [79, 81], failsRead: true }), 'pt-BR')
    ).toMatch(/Leitura na máquina: vai falhar em 15,0 h a 18,3 h\.$/);
    const lasted = { minutes: 700, from: 400, to: 1600 };
    const line = describeProposalRecord(
      {
        kind: 'service',
        facts,
        resolution: { optionId: 'run-on', decidedBy: 'operator', ran: true, atMinute: 0 },
        comparison: {
          atMinute: 700,
          chosenOptionId: 'run-on',
          bestOptionId: null,
          prices: [
            { id: 'service', price: price(0, 0) },
            { id: 'run-on', price: price(0, 0) },
          ],
          lasted,
        },
      } as unknown as PartnerProposal,
      'en'
    );
    expect(line).toMatch(/It ran on for 11\.7 h\. The partner expected 6\.7 h to 26\.7 h\.$/);
  });
});
