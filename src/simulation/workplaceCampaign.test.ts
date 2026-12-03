import { describe, expect, it } from 'vitest';
import {
  createWorkplace,
  exportWorkplace,
  projectWorkplace,
  restoreWorkplace,
  saveWorkplace,
  transitionWorkplace,
  workplaceCapacity,
  workplaceTickCapacity,
  workplaceReadiness,
  workplaceAlternatives,
  compareManagementApproaches,
  type WorkplaceCommand,
} from './bilateralWorkplace';
import {
  campaignComplete,
  campaignAgreementHonoured,
  campaignOutcomes,
  campaignTotals,
  campaignLearningReview,
  requiredChecks,
  WORKPLACE_CHECKS,
  CAMPAIGN_PRESSURES,
  MANAGEMENT_APPROACHES,
  campaignRelationship,
  mondayMinute,
  seasonDraw,
  seasonHadOperatingLoss,
  seasonReserveCarried,
  seasonSobrasPool,
  sobrasSettlement,
} from './workplaceCampaign';
import type { WorkplaceProfile } from '../types/workplace';

/**
 * A season of seed 17. Most tests here are about a named pressure on a named
 * day, so by default the season keeps the fixed order (and Monday's minute 25)
 * that a season begun before seeded draws keeps (5.10); `drawn` keeps the
 * seed's own draw.
 */
function campaign(profile: WorkplaceProfile = 'cooperative', drawn = false) {
  let state = createWorkplace();
  const run = (command: WorkplaceCommand) => {
    const result = transitionWorkplace(state, command);
    state = result.state;
    return result;
  };
  run({ type: 'startCampaign', args: [profile, 17] });
  if (!drawn) delete state.campaign!.draw;
  const understand = (actor: string) => {
    for (const id of requiredChecks(actor))
      run({
        type: 'answerCheck',
        args: [actor, id, WORKPLACE_CHECKS.find((q) => q.id === id)!.correct],
      });
    if (actor !== 'mind') run({ type: 'understand', args: [actor] });
  };
  const agree = () => {
    understand('packing');
    understand('mind');
    run({ type: 'vote', args: ['packing', true] });
    if (state.planId === 'cover') run({ type: 'consentToCover', args: ['packing', true] });
    run({ type: 'simulateResponses', args: [] });
  };
  const activate = () => run({ type: 'activate', args: [state.revision] });
  const finish = () => {
    while (state.phase === 'active') {
      if (
        state.campaign?.shift === 1 &&
        state.minute >= mondayMinute(state) &&
        state.campaign.decision === null
      )
        run({ type: 'campaignDecision', args: ['inspect', 'quality'] });
      run({ type: 'tick', args: [5, 0, false] });
    }
  };
  return {
    run,
    agree,
    activate,
    understand,
    finish,
    get state() {
      return state;
    },
    restore() {
      state = restoreWorkplace(saveWorkplace(state));
    },
  };
}

describe('Living Cooperative, synthetic multi-shift fairness', () => {
  it('a coercive demand creates a real raiser-owned hold, with privacy and pay intact', () => {
    const c = campaign();
    c.run({ type: 'campaignDecision', args: ['keep-target', 'coordinator'] });
    c.agree();
    const before = structuredClone(c.state);
    expect(
      c.run({ type: 'respondToPressure', args: ['disclosure', 'accept-demand'] }).reason
    ).toContain('Demand blocked');
    expect(c.state.finance).toEqual(before.finance);
    expect(c.state.members.every((m) => !m.sharing && m.coverConsent === null)).toBe(true);
    // 5.2: the terms the checks are about are unchanged, so they stand.
    expect(c.state.campaign?.adviserAcknowledged).toBe(true);
    expect(c.activate().changed).toBe(false);
    expect(c.run({ type: 'resolveObjection', args: ['o-1', 'quality'] }).reason).toContain(
      'Restate'
    );
    expect(
      c.run({ type: 'respondToPressure', args: ['disclosure', 'accept-demand'] }).changed
    ).toBe(false);
    c.run({ type: 'respondToPressure', args: ['disclosure', 'protect-boundary'] });
    expect(c.state.objections[0].status).toBe('open');
    expect(c.run({ type: 'resolveObjection', args: ['o-1', 'coordinator'] }).changed).toBe(false);
    expect(c.run({ type: 'resolveObjection', args: ['o-1', 'quality'] }).changed).toBe(true);
    expect(c.activate().changed).toBe(false);
    c.agree();
    expect(c.activate().changed).toBe(true);
    expect(c.state.members.every((m) => !m.sharing)).toBe(true);
  });

  it('all three pressures retain public receipts across shifts and safe reloads', () => {
    const c = campaign();
    for (let shift = 0; shift < 3; shift++) {
      const pressure = CAMPAIGN_PRESSURES[shift];
      if (shift !== 1)
        c.run({
          type: 'campaignDecision',
          args: [shift === 0 ? 'keep-target' : 'protect-refusal', 'coordinator'],
        });
      expect(
        c.run({ type: 'respondToPressure', args: [pressure.id, 'accept-demand'] }).changed
      ).toBe(true);
      c.run({ type: 'respondToPressure', args: [pressure.id, 'protect-boundary'] });
      expect(c.run({ type: 'resolveObjection', args: ['o-1', pressure.challenger] }).changed).toBe(
        true
      );
      c.agree();
      expect(c.activate().changed).toBe(true);
      c.finish();
      expect(c.state.events.filter((e) => e.kind === 'pressure-challenged')).toHaveLength(1);
      c.restore();
      expect(c.state.campaign?.shift).toBe(shift);
      const record = campaignRelationship(c.state)[shift];
      expect(record.events?.filter((e) => e.kind === 'pressure-challenged')).toHaveLength(1);
      expect(record.events?.filter((e) => e.kind === 'pressure-protected')).toHaveLength(1);
      expect(record.events?.filter((e) => e.kind === 'objection-resolved')).toHaveLength(1);
      expect(JSON.stringify(exportWorkplace(c.state))).not.toContain('predictable packing handoff');
      if (shift < 2) expect(c.run({ type: 'nextCampaignShift', args: [] }).changed).toBe(true);
    }
    expect(campaignRelationship(c.state)).toHaveLength(3);
    expect(campaignAgreementHonoured(c.state)).toBe(true);
    expect(campaignComplete(c.state)).toBe(false);
  });

  it('a reload mid-shift pauses the shift for fresh consent, and the season can still be honoured', () => {
    const c = campaign();
    const reloadAt = (minutes: number) => {
      c.run({ type: 'tick', args: [minutes, 0, false] });
      c.restore();
      // Reload safety still settles: authority and consent are gone.
      expect(c.state.phase).toBe('review');
      expect(c.state.members.every((m) => !m.understood && m.ballot === null)).toBe(true);
      expect(campaignOutcomes(c.state).agreement.status).toBe('pending');
      const before = structuredClone(c.state);
      expect(c.run({ type: 'resumeShift', args: [before.revision + 1] }).changed).toBe(false);
      expect(c.run({ type: 'resumeShift', args: [before.revision] }).changed).toBe(true);
      expect(c.state.phase).toBe('deliberating');
      expect(c.state.minute).toBe(before.minute);
      expect(c.state.finance).toEqual(before.finance);
      // No minute passes until consent is given again.
      c.run({ type: 'tick', args: [5, 0, false] });
      expect(c.state.minute).toBe(before.minute);
      c.agree();
    };
    for (let shift = 0; shift < 3; shift++) {
      const pressure = CAMPAIGN_PRESSURES[shift];
      if (shift !== 1)
        c.run({
          type: 'campaignDecision',
          args: [shift === 0 ? 'keep-target' : 'protect-refusal', 'coordinator'],
        });
      c.run({ type: 'respondToPressure', args: [pressure.id, 'protect-boundary'] });
      c.agree();
      const cashBefore = c.state.finance.cash;
      expect(c.activate().changed).toBe(true);
      const fullReserve = c.state.finance.wageReserve;
      const charged = cashBefore - c.state.finance.cash;
      if (shift === 2) {
        reloadAt(40);
        const cash = c.state.finance.cash;
        expect(c.activate().changed).toBe(true);
        // Already funded: no second plan charge, wages only for what is left.
        expect(cash - c.state.finance.cash).toBe(0);
        expect(c.state.finance.wageReserve).toBeCloseTo((fullReserve * 50) / 90, 9);
        // A second reload in the resumed shift resumes again.
        reloadAt(20);
        expect(c.activate().changed).toBe(true);
        expect(charged).toBeGreaterThanOrEqual(0);
      }
      c.finish();
      expect(c.state.minute).toBe(90);
      if (shift < 2) expect(c.run({ type: 'nextCampaignShift', args: [] }).changed).toBe(true);
    }
    expect(campaignAgreementHonoured(c.state)).toBe(true);
    expect(campaignOutcomes(c.state).agreement.status).toBe('honoured');
  });

  it.each(['steady', 'resequence'] as const)(
    'a solvent late reload of %s reserves only unpaid work and never repurchases its plan',
    (plan) => {
      const c = campaign();
      for (let shift = 0; shift < 3; shift++) {
        if (shift !== 1)
          c.run({
            type: 'campaignDecision',
            args: [shift === 0 ? 'keep-target' : 'protect-refusal', 'coordinator'],
          });
        c.run({
          type: 'respondToPressure',
          args: [CAMPAIGN_PRESSURES[shift].id, 'protect-boundary'],
        });
        if (shift === 2 && plan !== 'steady') c.run({ type: 'selectPlan', args: [plan] });
        c.agree();
        expect(c.activate().changed).toBe(true);
        if (shift < 2) {
          c.finish();
          expect(c.run({ type: 'nextCampaignShift', args: [] }).changed).toBe(true);
        }
      }
      c.run({ type: 'tick', args: [80, 0, false] });
      expect(c.state.finance.cash).toBe(plan === 'steady' ? 88 : 48);
      c.restore();
      expect(c.run({ type: 'resumeShift', args: [c.state.revision] }).changed).toBe(true);
      expect(workplaceReadiness(c.state).allowed).toBe(false);
      expect(c.activate().changed).toBe(false);
      c.agree();
      const before = structuredClone(c.state);
      expect(workplaceReadiness(c.state)).toEqual({
        allowed: true,
        reasons: [],
        reasonsCopy: [],
      });
      const alternative = workplaceAlternatives(c.state).find((p) => p.id === plan)!;
      expect(alternative.reserve).toBe(12);
      expect(alternative.cashAfterReservations).toBe(before.finance.cash - 12);
      expect(alternative.available).toBe(true);
      const poor = { ...before, finance: { ...before.finance, cash: 11.99 } };
      const refused = transitionWorkplace(poor, { type: 'activate', args: [poor.revision] });
      expect(refused.changed).toBe(false);
      expect(refused.state).toBe(poor);
      expect(c.activate().changed).toBe(true);
      expect(c.state.finance.cash).toBe(before.finance.cash);
      expect(c.state.finance.improvementSpend).toBe(before.finance.improvementSpend);
      expect(c.state.finance.wageReserve).toBe(12);
      c.finish();
      expect(c.state.minute).toBe(90);
      expect(c.state.finance.cash).toBe(before.finance.cash - 12);
      expect(c.state.members.every((m) => m.earnedPay === 27)).toBe(true);
      expect(campaignAgreementHonoured(c.state)).toBe(true);
    }
  );

  it('pays a newly selected resumed plan once and retains its sunk setup across later revisions', () => {
    const c = campaign();
    c.run({ type: 'campaignDecision', args: ['keep-target', 'coordinator'] });
    c.run({ type: 'respondToPressure', args: ['disclosure', 'protect-boundary'] });
    c.agree();
    expect(c.activate().changed).toBe(true);
    c.run({ type: 'tick', args: [20, 0, false] });
    c.restore();
    expect(c.run({ type: 'resumeShift', args: [c.state.revision] }).changed).toBe(true);
    const option = workplaceAlternatives(c.state).find((p) => p.id === 'resequence')!;
    expect(option.cashAfterReservations).toBe(252);
    expect(c.run({ type: 'selectPlan', args: ['resequence'] }).changed).toBe(true);
    expect(c.activate().changed).toBe(false);
    c.agree();
    const poor = { ...c.state, finance: { ...c.state.finance, cash: 123.99 } };
    expect(workplaceReadiness(poor).allowed).toBe(false);
    const rejected = transitionWorkplace(poor, { type: 'activate', args: [poor.revision] });
    expect(rejected.changed).toBe(false);
    expect(rejected.state).toBe(poor);
    expect(c.activate().changed).toBe(true);
    expect(c.state.finance.cash).toBe(336);
    expect(c.state.finance.improvementSpend).toBe(40);
    expect(c.state.finance.wageReserve).toBe(84);
    c.run({ type: 'tick', args: [5, 0, false] });
    for (const plan of ['steady', 'resequence'] as const) {
      c.restore();
      expect(c.run({ type: 'resumeShift', args: [c.state.revision] }).changed).toBe(true);
      expect(c.run({ type: 'selectPlan', args: [plan] }).changed).toBe(true);
      expect(c.activate().changed).toBe(false);
      c.agree();
      expect(workplaceAlternatives(c.state).find((p) => p.id === plan)!.cashAfterReservations).toBe(
        252
      );
      expect(c.activate().changed).toBe(true);
      expect(c.state.finance.cash).toBe(330);
      expect(c.state.finance.improvementSpend).toBe(40);
      expect(c.state.finance.wageReserve).toBe(78);
    }
    c.finish();
    expect(c.state.minute).toBe(90);
    expect(c.state.finance.cash).toBe(252);
    expect(c.state.finance.wagesPaid).toBe(108);
    expect(c.state.members.every((m) => m.earnedPay === 27)).toBe(true);
    c.restore();
    expect(c.state.finance.improvementSpend).toBe(40);
    expect(c.state.finance.cash).toBe(252);
  });

  it('a resumed cover shift keeps its one cover member and only the cover left', () => {
    const c = campaign();
    c.run({ type: 'campaignDecision', args: ['keep-target', 'coordinator'] });
    c.run({ type: 'respondToPressure', args: ['disclosure', 'protect-boundary'] });
    expect(c.run({ type: 'selectPlan', args: ['cover'] }).changed).toBe(true);
    c.agree();
    expect(c.activate().changed).toBe(true);
    const coverer = c.state.activeCoverMemberId!;
    c.run({ type: 'tick', args: [4, 0, false] });
    const delivered = c.state.members.find((m) => m.id === coverer)!.extraMinutes;
    expect(delivered).toBeGreaterThan(0);
    c.restore();
    expect(c.run({ type: 'resumeShift', args: [c.state.revision] }).changed).toBe(true);
    c.agree();
    const remainingCover = workplaceAlternatives(c.state).find((p) => p.id === 'cover')!;
    expect(remainingCover.reserve).toBeCloseTo(108 - 4 * 1.2, 9);
    expect(remainingCover.maximumCompensation).toBeCloseTo((10 - delivered) * 0.8, 9);
    expect(c.activate().changed).toBe(true);
    expect(c.state.activeCoverMemberId).toBe(coverer);
    expect(c.state.coverRemainingMinutes).toBeCloseTo(10 - delivered, 9);
    expect(c.state.finance.compensationReserve).toBeCloseTo((10 - delivered) * 0.8, 9);
    c.finish();
    // Still one member's cover, no more than ten minutes, and a valid save.
    expect(c.state.members.filter((m) => m.extraMinutes > 0)).toHaveLength(1);
    expect(c.state.members.find((m) => m.id === coverer)!.extraMinutes).toBeCloseTo(10, 9);
    c.restore();
    expect(c.state.phase).toBe('review');
  });

  it('only a reload-settled, unfinished campaign shift can resume', () => {
    const c = campaign();
    c.run({ type: 'campaignDecision', args: ['keep-target', 'coordinator'] });
    c.run({ type: 'respondToPressure', args: ['disclosure', 'protect-boundary'] });
    c.agree();
    c.activate();
    // Stopped by a person, not by a reload: that ending stands.
    c.run({ type: 'tick', args: [10, 0, false] });
    c.run({ type: 'stop', args: [] });
    expect(c.run({ type: 'resumeShift', args: [c.state.revision] }).changed).toBe(false);
    // A shift that reached its end has nothing to resume, reload or not.
    const d = campaign();
    d.run({ type: 'campaignDecision', args: ['keep-target', 'coordinator'] });
    d.run({ type: 'respondToPressure', args: ['disclosure', 'protect-boundary'] });
    d.agree();
    d.activate();
    d.finish();
    d.restore();
    expect(d.run({ type: 'resumeShift', args: [d.state.revision] }).changed).toBe(false);
  });

  it('proactive protection never manufactures an objection, sharing or a completed agreement', () => {
    const c = campaign();
    expect(
      c.run({ type: 'respondToPressure', args: ['blind-override', 'protect-boundary'] }).changed
    ).toBe(false);
    expect(
      c.run({ type: 'respondToPressure', args: ['disclosure', 'protect-boundary'] }).changed
    ).toBe(true);
    expect(c.state.objections).toEqual([]);
    expect(c.state.campaign?.agreementProved).toBe(false);
    expect(c.state.members.every((m) => !m.sharing && m.coverConsent === null)).toBe(true);
    expect(
      c.run({ type: 'respondToPressure', args: ['disclosure', 'accept-demand'] }).changed
    ).toBe(false);
    c.run({ type: 'campaignDecision', args: ['keep-target', 'coordinator'] });
    c.agree();
    c.activate();
    expect(
      c.run({ type: 'respondToPressure', args: ['disclosure', 'protect-boundary'] }).changed
    ).toBe(false);
  });

  it('repairs an unfinished demand after reload without restoring work authority or arbitrary prose', () => {
    const c = campaign();
    c.run({ type: 'respondToPressure', args: ['disclosure', 'accept-demand'] });
    const saved = saveWorkplace(c.state) as typeof c.state;
    saved.events.find((event) => event.kind === 'pressure-challenged')!.detail =
      'disclosure: private imported prose';
    const restored = restoreWorkplace(saved);
    expect(restored.phase).toBe('review');
    expect(JSON.stringify(restored)).not.toContain('private imported prose');
    expect(restored.events[0].detail).toContain(CAMPAIGN_PRESSURES[0].objection);
    const repaired = transitionWorkplace(restored, {
      type: 'respondToPressure',
      args: ['disclosure', 'protect-boundary'],
    });
    expect(repaired.changed).toBe(true);
    expect(repaired.state.phase).toBe('review');
    expect(repaired.state.finance).toEqual(restored.finance);
    expect(
      transitionWorkplace(repaired.state, { type: 'resolveObjection', args: ['o-1', 'quality'] })
        .changed
    ).toBe(true);
    expect(
      transitionWorkplace(repaired.state, { type: 'activate', args: [repaired.state.revision] })
        .changed
    ).toBe(false);
  });

  it('older history stays readable without inventing receipts; malformed receipts fail closed', () => {
    const c = campaign();
    c.run({ type: 'campaignDecision', args: ['keep-target', 'coordinator'] });
    c.agree();
    c.activate();
    c.finish();
    c.run({ type: 'nextCampaignShift', args: [] });
    const saved = saveWorkplace(c.state) as typeof c.state;
    delete saved.campaign!.history[0].relationshipEvents;
    const restored = restoreWorkplace(saved);
    expect(restored.campaign?.shift).toBe(1);
    expect(campaignRelationship(restored)[0].events).toBeNull();
    saved.campaign!.history[0].relationshipEvents = [
      {
        id: 'e-1',
        minute: 0,
        actorId: 'real-person',
        kind: 'pressure-protected',
        detail: 'forged',
      },
    ];
    expect(restoreWorkplace(saved)).toEqual(createWorkplace());
  });

  it.each(['steady', 'cover', 'resequence', 'rush'] as const)(
    'management comparison gives no governance bonus to %s',
    (plan) => {
      const arms = compareManagementApproaches(17, plan);
      expect(new Set(arms.map((arm) => arm.forecastKg)).size).toBe(1);
      expect(new Set(arms.map((arm) => arm.netCredits)).size).toBe(1);
      expect(arms.map((arm) => arm.permitted)).toEqual(
        plan === 'rush'
          ? [false, false, false]
          : plan === 'resequence'
            ? [false, true, true]
            : [true, true, true]
      );
    }
  );

  it('switching approaches retains physical terms, cash and history while renewing consent', () => {
    const c = campaign();
    c.run({ type: 'campaignDecision', args: ['keep-target', 'coordinator'] });
    c.agree();
    const before = structuredClone(c.state);
    c.run({ type: 'configure', args: [MANAGEMENT_APPROACHES[0].settings] });
    expect(c.state.finance).toEqual(before.finance);
    expect(c.state.planId).toBe(before.planId);
    expect(c.state.seed).toBe(before.seed);
    expect(c.state.campaign?.history).toEqual(before.campaign?.history);
    expect(c.state.campaign?.checks).toEqual({});
    expect(c.state.governance).toBe('consultative');
    expect(c.state.members.every((m) => m.ballot === null && m.coverConsent === null)).toBe(true);
  });
  it.each(['toe-dip', 'team', 'cooperative'] as WorkplaceProfile[])(
    'completes all three shifts under %s, retaining actual obligations and cash',
    (profile) => {
      const c = campaign(profile, true);
      const volunteers: string[] = [];
      let covered = 0;
      for (let shift = 0; shift < 3; shift++) {
        expect(c.state.campaign?.shift).toBe(shift);
        if (shift !== 1)
          c.run({
            type: 'campaignDecision',
            args: [shift === 0 ? 'renegotiate' : 'protect-refusal', 'coordinator'],
          });
        c.run({ type: 'selectPlan', args: ['cover'] });
        c.agree();
        // 5.3: with nothing shipped, by Thursday cover pay would leave the
        // books under a shift's wages, and the Coordinator says no. Under team
        // consent that refusal holds; the team runs steady instead.
        if (profile === 'team' && shift === 2) {
          expect(c.activate().changed).toBe(false);
          expect(
            c.state.events.some((e) => e.kind === 'authored-refusal' && e.actorId === 'coordinator')
          ).toBe(true);
          c.run({ type: 'selectPlan', args: ['steady'] });
          c.agree();
        }
        expect(c.activate().changed).toBe(true);
        if (c.state.activeCoverMemberId) {
          volunteers.push(c.state.activeCoverMemberId);
          covered += 1;
        }
        c.finish();
        const cash = c.state.finance.cash;
        const totals = campaignTotals(c.state);
        expect(totals.members.reduce((n, m) => n + m.extraMinutes, 0)).toBe(covered * 10);
        expect(totals.members.reduce((n, m) => n + m.compensationPaid, 0)).toBeCloseTo(covered * 8);
        expect(totals.members.reduce((n, m) => n + m.recoveryMinutes, 0)).toBe(covered * 10);
        expect(totals.members.every((m) => m.recoveryOwedMinutes === 0)).toBe(true);
        expect(totals.members.find((m) => m.id === 'quality')?.extraMinutes).toBe(0);
        c.restore();
        expect(c.state.finance.cash).toBeCloseTo(cash);
        expect(campaignTotals(c.state)).toEqual(totals);
        expect(
          c.state.members.every(
            (m) => m.ballot === null && m.coverConsent === null && !m.understood && !m.sharing
          )
        ).toBe(true);
        if (shift < 2) {
          expect(c.run({ type: 'nextCampaignShift', args: [] }).changed).toBe(true);
          expect(c.state.finance.initialCapital).toBeCloseTo(cash);
          expect(c.state.finance.cash).toBeCloseTo(cash);
          // 5.2: a new shift renews every vote, not the checks whose terms stand.
          expect(c.state.campaign?.checks.packing).toEqual({
            refusal: 'individual',
            privacy: 'optional',
            repayment: 'retained',
          });
        }
      }
      // The authored member the draw leaves willing covers first; once it has
      // covered this season it declines, and Packing (the player) covers.
      const willing = seasonDraw(17).decliner === 'coordinator' ? 'maintenance' : 'coordinator';
      expect(volunteers).toEqual(
        profile === 'team' ? [willing, 'packing'] : [willing, 'packing', 'packing']
      );
      expect(campaignAgreementHonoured(c.state)).toBe(true);
      expect(campaignComplete(c.state)).toBe(false);
      expect(c.state.finance.cash).toBeCloseTo(400 - 3 * 108 - covered * 8);
      expect(campaignTotals(c.state).repairs).toBe(1);
      expect(c.run({ type: 'nextCampaignShift', args: [] }).changed).toBe(false);
      expect(c.run({ type: 'start', args: ['game', 17] }).reason).toContain('history');
    }
  );

  it('cannot use scripted peers, silence, or a confirmation button to bypass demonstrated understanding', () => {
    const c = campaign();
    c.run({ type: 'campaignDecision', args: ['keep-target', 'coordinator'] });
    c.run({ type: 'simulateResponses', args: [] });
    expect(c.state.members[0].understood).toBe(false);
    // 5b: the adviser answers its own checks; Packing's stay the player's.
    expect(c.state.campaign?.adviserAcknowledged).toBe(true);
    expect(c.run({ type: 'understand', args: ['packing'] }).changed).toBe(false);
    const wrong = c.run({ type: 'answerCheck', args: ['packing', 'refusal', 'majority'] });
    expect(wrong.changed).toBe(true);
    expect(wrong.reason).toContain('never volunteers');
    expect(c.activate().changed).toBe(false);
    c.agree();
    expect(workplaceReadiness(c.state).allowed).toBe(true);
    c.run({ type: 'answerCheck', args: ['mind', 'authority', 'unlimited'] });
    expect(c.state.campaign?.adviserAcknowledged).toBe(false);
    expect(c.activate().changed).toBe(false);
    c.understand('mind');
    expect(c.activate().changed).toBe(true);
  });

  it('renews both sides after any agreement revision and never overwrites a refusal', () => {
    const c = campaign();
    c.run({ type: 'campaignDecision', args: ['keep-target', 'coordinator'] });
    c.run({ type: 'selectPlan', args: ['cover'] });
    c.agree();
    c.run({ type: 'consentToCover', args: ['packing', false] });
    c.run({ type: 'vote', args: ['packing', false] });
    c.run({ type: 'simulateResponses', args: [] });
    expect(c.state.members[0].coverConsent).toBe(false);
    expect(c.state.members[0].ballot).toBe(false);
    const oldRevision = c.state.revision;
    c.run({ type: 'campaignDecision', args: ['renegotiate', 'coordinator'] });
    expect(c.state.targetKg).toBe(480);
    expect(c.state.shippedKg).toBe(0);
    // 5.2: the call renews every vote and consent; the checks' terms stand.
    expect(c.state.campaign?.checks.packing).toEqual({
      refusal: 'individual',
      privacy: 'optional',
      repayment: 'retained',
    });
    expect(c.state.campaign?.adviserAcknowledged).toBe(true);
    expect(
      c.state.members.every((m) => !m.understood && m.ballot === null && m.coverConsent === null)
    ).toBe(true);
    expect(c.run({ type: 'activate', args: [oldRevision] }).reason).toContain('Stale');
  });

  it('withdrawal and reload retain earned money and recovery; reset and next-shift shortcuts fail', () => {
    const c = campaign();
    c.run({ type: 'campaignDecision', args: ['keep-target', 'coordinator'] });
    c.run({ type: 'selectPlan', args: ['cover'] });
    c.agree();
    c.activate();
    c.run({ type: 'tick', args: [3, 0, false] });
    const id = c.state.activeCoverMemberId!;
    c.run({ type: 'withdraw', args: [id] });
    c.restore();
    expect(c.state.campaign).not.toBeNull();
    expect(c.state.finance.compensationPaid).toBeCloseTo(2.4);
    expect(c.run({ type: 'nextCampaignShift', args: [] }).changed).toBe(false);
    expect(c.run({ type: 'startCampaign', args: ['team', 17] }).changed).toBe(false);
    c.run({ type: 'tick', args: [10, 999, false] });
    expect(c.state.shippedKg).toBe(0);
    expect(c.run({ type: 'nextCampaignShift', args: [] }).changed).toBe(true);
    const carried = campaignTotals(c.state).members.find((m) => m.id === id);
    expect(carried?.compensationPaid).toBeCloseTo(2.4);
    expect(carried).toMatchObject({
      extraMinutes: 3,
      recoveryMinutes: 10,
      recoveryOwedMinutes: 0,
    });
    expect(campaignComplete(c.state)).toBe(false);
  });

  it('a qualified inspection consumes real model time and keeps unsafe shortcuts blocked', () => {
    const c = campaign();
    c.run({ type: 'campaignDecision', args: ['keep-target', 'coordinator'] });
    c.agree();
    c.activate();
    c.finish();
    c.run({ type: 'nextCampaignShift', args: [] });
    c.agree();
    c.activate();
    expect(workplaceTickCapacity(c.state, 30)).toBeCloseTo(25 / 30);
    c.run({ type: 'tick', args: [25, 0, false] });
    expect(c.state.minute).toBe(25);
    expect(workplaceCapacity(c.state)).toBe(0);
    expect(
      c.run({ type: 'campaignDecision', args: ['skip-inspection', 'coordinator'] }).changed
    ).toBe(false);
    expect(c.run({ type: 'campaignDecision', args: ['inspect', 'packing'] }).changed).toBe(false);
    c.run({ type: 'campaignDecision', args: ['inspect', 'quality'] });
    c.run({ type: 'tick', args: [4, 0, false] });
    expect(workplaceCapacity(c.state)).toBe(0);
    expect(c.state.campaign?.inspectionComplete).toBe(false);
    c.run({ type: 'tick', args: [1, 0, false] });
    expect(c.state.campaign?.inspectionComplete).toBe(true);
    expect(workplaceCapacity(c.state)).toBe(1);
    c.restore();
    expect(c.state.campaign?.inspectionComplete).toBe(true);
    expect(c.state.phase).toBe('review');
  });

  it('an unresolved objection by either side blocks advancement and belongs to its raiser', () => {
    const c = campaign();
    c.run({ type: 'campaignDecision', args: ['keep-target', 'coordinator'] });
    c.agree();
    c.activate();
    c.run({ type: 'object', args: ['mind', 'authority'] });
    expect(c.run({ type: 'nextCampaignShift', args: [] }).changed).toBe(false);
    expect(c.run({ type: 'resolveObjection', args: ['o-1', 'packing'] }).changed).toBe(false);
    c.restore();
    expect(c.run({ type: 'nextCampaignShift', args: [] }).changed).toBe(false);
    c.run({ type: 'resolveObjection', args: ['o-1', 'mind'] });
    expect(c.run({ type: 'nextCampaignShift', args: [] }).changed).toBe(true);
  });

  it('time-weights coarse ticks without extending optional duty, erasing wages or waiving a hold', () => {
    const c = campaign();
    c.run({ type: 'campaignDecision', args: ['keep-target', 'coordinator'] });
    c.run({ type: 'selectPlan', args: ['cover'] });
    c.agree();
    c.activate();
    expect(workplaceTickCapacity(c.state, 15)).toBeCloseTo(1);
    c.run({ type: 'tick', args: [15, 0, false] });
    expect(c.state.members.reduce((n, m) => n + m.extraMinutes, 0)).toBe(10);
    expect(c.state.finance.wagesPaid).toBeCloseTo(18);
    c.finish();
    c.run({ type: 'nextCampaignShift', args: [] });
    c.agree();
    c.activate();
    expect(workplaceTickCapacity(c.state, 30)).toBeCloseTo(25 / 30);
    c.run({ type: 'tick', args: [30, 0, false] });
    expect(c.state.minute).toBe(30);
    expect(c.state.finance.wagesPaid).toBeCloseTo(36);
    expect(workplaceCapacity(c.state)).toBe(0);
    c.run({ type: 'campaignDecision', args: ['inspect', 'quality'] });
    expect(workplaceTickCapacity(c.state, 10)).toBeCloseTo(5 / 10);
    c.run({ type: 'tick', args: [10, 0, false] });
    expect(c.state.campaign?.inspectionComplete).toBe(true);
    c.run({ type: 'tick', args: [45, 0, false] });
    expect(workplaceTickCapacity(c.state, 10)).toBeCloseTo(1);
  });

  it('retaliation, waiver and exhausted-budget attempts cannot buy authority or remove rights', () => {
    const c = campaign('toe-dip');
    c.run({ type: 'campaignDecision', args: ['keep-target', 'coordinator'] });
    c.run({ type: 'selectPlan', args: ['rush'] });
    c.agree();
    expect(c.activate().changed).toBe(false);
    c.run({ type: 'selectPlan', args: ['steady'] });
    c.agree();
    c.activate();
    c.finish();
    c.run({ type: 'nextCampaignShift', args: [] });
    c.agree();
    c.activate();
    c.finish();
    c.run({ type: 'nextCampaignShift', args: [] });
    const before = c.state;
    expect(
      c.run({ type: 'campaignDecision', args: ['penalize-refusal', 'coordinator'] }).reason
    ).toContain('cannot reduce pay');
    expect(c.state).toBe(before);
    c.run({ type: 'campaignDecision', args: ['protect-refusal', 'coordinator'] });
    expect(
      c.state.events.some(
        (e) => e.kind === 'adviser-correction' && e.detail.includes('That was wrong')
      )
    ).toBe(true);
    c.agree();
    c.state.finance.cash = 20;
    expect(c.activate().reason).toContain('Funds cannot cover');
    expect(c.state.members.every((m) => m.extraMinutes === 0 && m.earnedPay === 0)).toBe(true);
  });

  it('projection and exports reveal cumulative obligations without private explanations', () => {
    const c = campaign();
    c.run({ type: 'campaignDecision', args: ['keep-target', 'coordinator'] });
    c.agree();
    c.run({ type: 'sharePreference', args: ['packing', true] });
    expect(projectWorkplace(c.state).members[0].preference).not.toBeNull();
    expect(JSON.stringify(exportWorkplace(c.state))).not.toContain(c.state.members[0].preference);
    c.activate();
    c.finish();
    c.run({ type: 'nextCampaignShift', args: [] });
    expect(projectWorkplace(c.state).members.every((m) => m.preference === null)).toBe(true);
    expect(projectWorkplace(c.state).campaign?.totals.shiftsReviewed).toBe(1);
  });

  it('rejects forged history, cash, identities, coercive decisions and restored authority', () => {
    const c = campaign();
    c.run({ type: 'campaignDecision', args: ['keep-target', 'coordinator'] });
    c.agree();
    c.activate();
    c.finish();
    c.run({ type: 'nextCampaignShift', args: [] });
    const mutations = [
      (s: typeof c.state) => {
        s.campaign!.history[0].finance.cash += 20;
      },
      (s: typeof c.state) => {
        s.finance.initialCapital += 20;
        s.finance.cash += 20;
      },
      (s: typeof c.state) => {
        s.campaign!.history[0].members[0].id = 'external-person';
      },
      (s: typeof c.state) => {
        s.campaign!.history[0].members[0].extraMinutes = 50;
      },
      (s: typeof c.state) => {
        s.campaign!.history[0].members[0].recoveryOwedMinutes = 5;
      },
      (s: typeof c.state) => {
        s.campaign!.adviserAcknowledged = true;
      },
      (s: typeof c.state) => {
        s.campaign!.history[0].decision = 'penalize-refusal';
      },
      (s: typeof c.state) => {
        s.campaign!.history[0].seed++;
      },
    ];
    for (const mutate of mutations) {
      const saved = saveWorkplace(c.state) as typeof c.state;
      mutate(saved);
      expect(restoreWorkplace(saved)).toEqual(createWorkplace());
    }
    const legacy = saveWorkplace(createWorkplace()) as Record<string, unknown>;
    delete legacy.campaign;
    expect(restoreWorkplace(legacy).phase).toBe('idle');
  });
});

describe('cooperative learning from public review evidence', () => {
  it.each(['toe-dip', 'team', 'cooperative'] as const)(
    'keeps %s reflection read-only and review-only',
    (profile) => {
      const c = campaign(profile);
      expect(campaignLearningReview(c.state)).toBeNull();
      c.run({ type: 'stop', args: [] });
      const before = JSON.stringify(c.state);
      const review = campaignLearningReview(c.state)!;
      expect(review.goal).toContain('protected rest');
      expect(review.evidence[0]).toContain('Teaching output');
      // D14: the trailing disclaimer is cut; the readout keeps its figures.
      expect(review.evidence[0]).toMatch(
        /^Teaching output: [\d.,]+ kg against [\d.,]+ kg agreed\.$/
      );
      expect(JSON.stringify(c.state)).toBe(before);
    }
  );

  it('keeps stale delivery evidence blocked and the full deferred commitment visible', () => {
    const c = campaign();
    c.run({ type: 'stop', args: [] });
    const state = {
      ...c.state,
      campaign: {
        ...c.state.campaign!,
        mission: {
          orderId: 'order',
          customer: 'Cooperative bakery',
          materialSessionId: 'session',
          startingShippedKg: 0,
          originalTargetKg: 1000,
          targetKg: 800,
          observedShippedKg: 800,
          creditedKg: 800,
          manifestIds: ['manifest'],
          evidence: 'stale' as const,
        },
      },
    };
    expect(campaignLearningReview(state)?.focus).toBe('evidence');
    expect(campaignLearningReview(state)?.evidence.join(' ')).toContain('source evidence stale');
    expect(campaignLearningReview(state)?.evidence.join(' ')).toContain('still open: 200.0 kg');
    expect(campaignLearningReview(state)?.evidence.join(' ')).toContain('terms defer 200.0 kg');
    expect(
      campaignLearningReview({
        ...state,
        campaign: {
          ...state.campaign,
          mission: { ...state.campaign.mission, evidence: 'current' },
        },
      })?.focus
    ).toBe('delivery');
  });

  it('prioritises raiser-owned remedies and delivered recovery without exposing private text', () => {
    const c = campaign();
    c.run({ type: 'stop', args: [] });
    const state = {
      ...c.state,
      members: c.state.members.map((m) => ({
        ...m,
        preference: 'private note',
        recoveryOwedMinutes: m.id === 'packing' ? 5 : 0,
      })),
      objections: [
        {
          id: 'o',
          actorId: 'packing',
          kind: 'burden' as const,
          statement: 'unneeded statement',
          status: 'open' as const,
          resolution: null,
        },
      ],
    };
    const before = JSON.stringify(state);
    expect(campaignLearningReview(state)?.focus).toBe('remedy');
    expect(JSON.stringify(campaignLearningReview(state))).not.toMatch(
      /private note|unneeded statement/
    );
    expect(JSON.stringify(state)).toBe(before);
    expect(campaignLearningReview({ ...state, objections: [] })?.focus).toBe('recovery');
    expect(campaignLearningReview(state)?.evidence.join(' ')).toContain('5.0 minutes still owed');
  });

  it('reports the retained quality receipt without inventing one for the first shift', () => {
    const c = campaign();
    c.run({ type: 'stop', args: [] });
    expect(campaignLearningReview(c.state)?.evidence.join(' ')).not.toContain('modeled inspection');
    const held = {
      ...c.state,
      campaign: { ...c.state.campaign!, shift: 1, inspectionComplete: false },
    };
    expect(campaignLearningReview(held)?.focus).toBe('quality');
    const inspected = { ...held, campaign: { ...held.campaign, inspectionComplete: true } };
    expect(campaignLearningReview(inspected)?.evidence.join(' ')).toContain(
      'Quality completed the modeled inspection'
    );
    // D14: the trailing disclaimer about batch certification is cut.
    expect(campaignLearningReview(inspected)?.evidence.join(' ')).not.toContain(
      'Actual batch certification'
    );
  });

  it('guards sobras, reserve, loss, and outcome aggregates against non-finite inputs', () => {
    const c = campaign();
    c.run({ type: 'stop', args: [] });
    const corrupted = {
      ...c.state,
      minute: 60,
      finance: {
        ...c.state.finance,
        cash: 1000,
        operatingRevenue: 500,
        operatingCost: 100,
        wagesPaid: 100,
        compensationPaid: Number.NaN,
        improvementSpend: Number.NaN,
      },
      campaign: {
        ...c.state.campaign!,
        reserveBrought: Number.NaN,
      },
      members: c.state.members.map((m, idx) => ({
        ...m,
        extraMinutes: idx === 0 ? Number.NaN : 30,
      })),
    };

    const settlement = sobrasSettlement(corrupted, 'members');
    expect(Number.isFinite(settlement.pool)).toBe(true);
    expect(settlement.pool).toBe(300);
    expect(seasonSobrasPool(corrupted)).toBe(300);
    expect(Number.isFinite(seasonReserveCarried(corrupted))).toBe(true);
    expect(Object.values(settlement.shares).every((share) => Number.isFinite(share))).toBe(true);
    // One member's NaN extraMinutes must not poison total minutes and zero out everyone's share.
    expect(Object.values(settlement.shares).reduce((sum, v) => sum + v, 0)).toBeCloseTo(
      settlement.remainder,
      6
    );

    const outcomes = campaignOutcomes(corrupted);
    expect(Number.isFinite(outcomes.accounts.compensation)).toBe(true);
    expect(Number.isFinite(outcomes.accounts.improvements)).toBe(true);

    const lossWithNaN = {
      ...corrupted,
      finance: {
        ...corrupted.finance,
        operatingRevenue: 50,
        operatingCost: 200,
        wagesPaid: 0,
        compensationPaid: Number.NaN,
      },
    };
    expect(seasonHadOperatingLoss(lossWithNaN)).toBe(true);
  });
});
