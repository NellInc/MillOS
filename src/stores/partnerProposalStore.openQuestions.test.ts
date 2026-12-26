import { describe, expect, it } from 'vitest';
import { openQuestions } from './partnerProposalStore';
import type { PartnerProposal } from '../simulation/partnerProposals';

const card = (
  id: string,
  raisedAtMinute: number,
  windowMinutes: number,
  over: Partial<PartnerProposal> = {}
): PartnerProposal => ({
  id,
  kind: 'service',
  subject: id,
  raisedAtMinute,
  windowMinutes,
  options: [],
  defaultOptionId: 'service',
  facts: {} as PartnerProposal['facts'],
  sessionId: 'session-1',
  status: 'open',
  ...over,
});

describe('the questions still waiting for the player', () => {
  it('puts the one that closes first at the front, whatever order they were raised in', () => {
    const list = [card('late', 0, 90), card('soon', 30, 15), card('middle', 10, 60)];
    expect(openQuestions(list).map((proposal) => proposal.id)).toEqual(['soon', 'middle', 'late']);
    // The list itself keeps its order: the panel shows cards as they were raised.
    expect(list.map((proposal) => proposal.id)).toEqual(['late', 'soon', 'middle']);
  });

  it('leaves out what is settled, withdrawn or already booked', () => {
    expect(
      openQuestions([
        card('answered', 0, 30, { status: 'resolved' }),
        card('withdrawn', 0, 30, { status: 'withdrawn' }),
        // A grain route booked by the player stays open until its lot clears.
        card('booked', 0, 30, { bookedIntake: { optionId: 'bin', decidedBy: 'operator' } }),
      ])
    ).toEqual([]);
  });
});
