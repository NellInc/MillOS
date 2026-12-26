import { expect, it } from 'vitest';
import { extractDockPredicates, extractRoster, LINE_RATE, type Policy } from './plantDriver';
import { runWithDefaultSeason } from './seasonDriver';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { openQuestions, usePartnerProposalStore } from '../../stores/partnerProposalStore';
import { useChronicleStore } from '../../stores/chronicleStore';
import { useWorkplaceStore, workplaceHoldsNow } from '../../stores/workplaceStore';
import { useWorkplaceAutoplay } from '../../simulation/workplaceAutoplay';
import { closesAtMinute, type PartnerProposal } from '../../simulation/partnerProposals';
import { restoreWorkplace, saveWorkplace } from '../../simulation/bilateralWorkplace';
import { campaignOutcomes } from '../../simulation/workplaceCampaign';
import { debriefLayers, deriveOperationsPlay } from '../../simulation/operationsPlay';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';

const noInput: Policy = {
  label: 'season',
  accepts: false,
  repairs: false,
  lineRate: LINE_RATE,
  service: false,
  proposals: 'leave',
};

// FH2, FH3 and SC4 on the real tick, nobody touching anything: the default
// season starts itself and the plant, the partner and the player's controls
// carry on around it. The run is the half opening shift and one whole shift.
it('runs the default season with the partner asking, the programmes following on and one lock', () => {
  const asked = new Map<string, { raised: number; seenOpen: number; proposal: PartnerProposal }>();
  const locks = { onBoundOrder: 0, elsewhere: 0, missing: 0, other: 0 };
  let questionAtStart: number | null = null;
  let firstClosedAt: number | null = null;
  let accepted = 0;
  let programmes = 0;
  let minutesWithNoOrder = 0;
  let badEvidence = 0;
  let previousMinute = 0;
  let missionBefore = '';
  let missionMoved = 0;
  let restored: ReturnType<typeof restoreWorkplace> | null = null;
  let debriefGaps = 0;
  let programmeOfferTicks = 0;
  // What the season is bound to, less what the plant has since shipped to it.
  const binding = () => {
    const mission = useWorkplaceStore.getState().workplace.campaign?.mission;
    return mission
      ? JSON.stringify([mission.orderId, mission.startingShippedKg, mission.originalTargetKg])
      : '';
  };

  let seasonOutcome: ReturnType<typeof campaignOutcomes> | null = null;
  const run = runWithDefaultSeason(
    noInput,
    STANDARD_GAME_SPEED,
    1,
    [extractRoster(), extractDockPredicates()],
    {
      onTick: () => {
        const campaign = useOperationsCampaignStore.getState();
        const minute = campaign.elapsedMinutes;
        const step = minute - previousMinute;
        previousMinute = minute;
        const first = campaign.orders.find((order) => order.id === 'order-001');
        firstClosedAt ??= first?.completedAtMinute ?? null;
        if (campaign.reports.length > 0) {
          const unsigned = useChronicleStore.getState().chronicle.status === 'unsigned';
          if (!debriefLayers(campaign.reports.length, unsigned).includes('chronicle'))
            debriefGaps++;
          if (deriveOperationsPlay(campaign).nextLayers.length > 0) programmeOfferTicks++;
        }
        const { workplace } = useWorkplaceStore.getState();
        const newProgrammes = campaign.programmeCount - programmes;
        programmes = campaign.programmeCount;
        if (!useWorkplaceAutoplay.getState().running) {
          missionBefore = '';
          if (workplace.campaign?.shift === 2 && workplace.phase === 'review')
            seasonOutcome ??= campaignOutcomes(workplace);
          return;
        }
        const questions = openQuestions(usePartnerProposalStore.getState().proposals);
        questionAtStart ??= questions.length;
        for (const proposal of usePartnerProposalStore.getState().proposals) {
          if (proposal.kind !== 'commitment') continue;
          const entry = asked.get(proposal.id) ?? { raised: minute, seenOpen: 0, proposal };
          if (proposal.status === 'open') entry.seenOpen += step;
          entry.proposal = proposal;
          asked.set(proposal.id, entry);
        }
        const open = campaign.orders.filter(
          (order) => order.status !== 'fulfilled' && order.status !== 'cancelled'
        );
        if (open.length === 0) minutesWithNoOrder += step;
        accepted += newProgrammes;
        // The one lock: on the order in hand while it is one the season measures.
        const held = workplaceHoldsNow();
        const links = [workplace.campaign?.mission, workplace.campaign?.followOn];
        const boundInHand = links.some(
          (link) =>
            link?.orderId === campaign.activeOrderId && open.some((o) => o.id === link?.orderId)
        );
        if (held.programme || held.lineRate) locks.other++;
        if (held.customer) locks[boundInHand ? 'onBoundOrder' : 'elsewhere']++;
        else if (boundInHand && !(workplace.campaign?.shift === 2 && workplace.phase === 'review'))
          locks.missing++;
        if (links.some((link) => link && link.evidence !== 'current')) badEvidence++;
        const now = binding();
        if (missionBefore && now !== missionBefore) missionMoved++;
        missionBefore = now;
        // A save taken in the middle of it, as the workplace store writes one.
        if (!restored && workplace.phase === 'active' && workplace.campaign?.shift === 1)
          restored = restoreWorkplace(JSON.parse(JSON.stringify(saveWorkplace(workplace))));
      },
    }
  );

  // SC4: at the first shift boundary after the delivery, or the calm moment after it.
  expect(run.started).toHaveLength(1);
  expect(firstClosedAt).toBeLessThan(240);
  expect(run.started[0]).toBeGreaterThanOrEqual(240);
  expect(run.started[0]).toBeLessThan(330);
  expect(questionAtStart).toBe(0);
  // It ran to its own end.
  expect(run.ended).toHaveLength(1);
  expect(seasonOutcome).toMatchObject({ agreement: { status: 'honoured' } });

  // FH2: the early programme is asked mid-season and stands its whole window.
  const inSeason = [...asked.values()].filter(({ raised }) => raised > run.started[0]);
  const settled = inSeason.filter(({ proposal }) => proposal.status !== 'open');
  expect(settled.length).toBeGreaterThan(0);
  expect(settled.map(({ proposal }) => proposal.status)).not.toContain('withdrawn');
  for (const { proposal, seenOpen } of settled)
    expect(seenOpen).toBeGreaterThanOrEqual(closesAtMinute(proposal) - proposal.raisedAtMinute - 1);
  // The next programmes are taken during it, with never a minute without an order.
  expect(accepted).toBeGreaterThan(0);
  expect(minutesWithNoOrder).toBe(0);
  // Only the bound order's customer is locked, whenever it is the one in hand.
  expect(locks).toEqual({ onBoundOrder: expect.any(Number), elsewhere: 0, missing: 0, other: 0 });
  expect(locks.onBoundOrder).toBeGreaterThan(0);
  // Taking a programme moves nothing the season measures.
  expect(missionMoved).toBe(0);
  expect(badEvidence).toBe(0);
  expect(run.result.totals.ordersLate).toBe(0);

  // A save from the middle of it loads with the same season.
  expect(restored).toMatchObject({
    campaign: { shift: 1, mission: { orderId: expect.any(String) } },
  });

  // FH3: the programme's own offer lasts next to no time; the debrief's never lapses.
  expect(debriefGaps).toBe(0);
  expect(programmeOfferTicks).toBeLessThan(5);
}, 600_000);
