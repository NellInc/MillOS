import React from 'react';
import { formatFixed, formatGrouped, useT } from '../i18n';
import {
  priceAll,
  PROPOSAL_KINDS,
  type PartnerProposal,
  type ProposalKind,
  type PricedOption,
} from '../simulation/partnerProposals';
import {
  formatProposalPrice,
  proposalDuration,
  proposalOptionLabel,
} from '../simulation/partnerProposalText';
import { challengeMessages } from './ProposalChallenge.messages';

type Offer = { [K in ProposalKind]: PartnerProposal<K> }[ProposalKind];

function Evidence({ offer }: { offer: Offer }) {
  const t = useT(challengeMessages);
  const { kind, facts: f } = offer;
  const preferred = offer.options.find((o) => o.id === offer.defaultOptionId);
  const kg = (value: number) => formatGrouped(Math.round(value));
  const inputs = () => {
    switch (kind) {
      case 'commitment':
        if (!f.dock) return t('noDock');
        return [
          t('dock', {
            next: formatFixed(f.dock.nextTruckInMinutes),
            kg: kg(f.dock.capacityKg),
            cycle: formatFixed(f.dock.cycleMinutes),
          }),
          (!f.dock.stock || (f.dock.lineKgPerMinute ?? 0) <= 0) && t('noStock'),
        ]
          .filter(Boolean)
          .join(' ');
      case 'intake':
        return [
          t('intake', { protein: formatFixed(f.proteinPct, 1), base: formatFixed(f.base, 1) }),
          f.openMinimums.length
            ? t('minimum', { value: formatFixed(Math.max(...f.openMinimums), 1) })
            : t('none'),
        ].join(' ');
      case 'service':
        return t('wear', { wear: formatFixed(f.wear, 1), limit: formatFixed(f.breakdownWear, 1) });
      case 'programme':
        return t('programme', {
          kg: kg(f.stockReadyKg),
          time: proposalDuration(f.firstDueMinutes),
        });
      case 'forfeit':
        return t('forfeit', { kg: kg(f.lackingKg), time: proposalDuration(f.minutesToBound) });
      case 'dispatch':
        return t('dispatch', {
          value: formatFixed(f.qualityNow, 1),
          minimum: formatFixed(f.minimumQuality, 1),
          time: proposalDuration(f.nextTruckMinutes),
        });
      case 'incident':
        return t('incident', {
          time: proposalDuration(f.minutes),
          rate: formatFixed(f.energyCostPerHour, 2),
        });
      case 'temper':
        return t('temper', {
          value: formatFixed(f.moisturePct, 1),
          energy: formatFixed(f.dryingKwh, 1),
        });
    }
  };
  const objection = () => {
    if (!preferred) return;
    const base = preferred.price;
    if (base.held) return t('held');
    if (kind === 'commitment') {
      const take = offer.options.find((o) => o.id === 'take')?.price;
      if (!f.dock || take?.lateOrders === undefined || take.net === undefined) return;
      return t(take.lateOrders > 0 ? 'risk' : take.net > 0 ? 'gain' : 'noGain');
    }
    const others = offer.options.filter((o) => o !== preferred && !o.price.held);
    const risk = others.find((o) => o.price.gradeRisk && !base.gradeRisk);
    if (risk) return t('grade', { option: proposalOptionLabel(risk.id) });
    const cost = others.find(
      (o) => o.price.currency > base.currency && o.price.gradeRisk === base.gradeRisk
    );
    if (cost)
      return t('cost', {
        option: proposalOptionLabel(cost.id),
        cost: formatFixed(cost.price.currency - base.currency, 2),
      });
    if (kind === 'programme')
      return t('delay', {
        option: proposalOptionLabel('hold'),
        time: proposalDuration(f.holdMinutes),
      });
  };
  // Stress only the offer snapshot. The real decision and its clock stay with the card.
  const scenario = () => {
    if (kind === 'commitment' && f.dock) {
      const changed = {
        ...f,
        dock: { ...f.dock, nextTruckInMinutes: f.dock.nextTruckInMinutes + f.dock.cycleMinutes },
      };
      const options = priceAll(kind, changed);
      return {
        question: t('miss'),
        options,
        choice: PROPOSAL_KINDS.commitment.chooseDefault?.(options, changed),
      };
    }
    if (kind === 'intake') {
      const changed = { ...f, base: Math.max(0, f.base - 1) };
      const options = priceAll(kind, changed);
      return {
        question: t('lower'),
        options,
        choice: PROPOSAL_KINDS.intake.chooseDefault?.(options, changed),
      };
    }
  };
  const trial = scenario();
  const dissent = objection();
  const stamp = (option: PricedOption) =>
    option.price.quality === null
      ? ''
      : t('stamp', { value: formatFixed(option.price.quality, 1) });
  return (
    <div className="millos-well space-y-1 rounded-lg p-2 text-xs leading-relaxed text-slate-200">
      <p className="font-semibold">
        {t('snapshot', { minute: formatFixed(offer.raisedAtMinute) })}
      </p>
      <p>{inputs()}</p>
      {kind === 'intake' &&
        offer.options.map((o) => (
          <p key={o.id}>
            {proposalOptionLabel(o.id)}: {stamp(o)}
          </p>
        ))}
      {dissent && <p className="text-amber-200">{dissent}</p>}
      {trial && (
        <>
          <p className="pt-1 font-semibold">{trial.question}</p>
          {trial.options.map((o) => (
            <p key={o.id}>
              {proposalOptionLabel(o.id)}:{' '}
              {[stamp(o), formatProposalPrice(o.price)].filter(Boolean).join(' · ')}
            </p>
          ))}
          {trial.choice && (
            <p className="text-cyan-200">
              {t(trial.choice === offer.defaultOptionId ? 'stand' : 'switch', {
                option: proposalOptionLabel(trial.choice),
              })}
            </p>
          )}
        </>
      )}
    </div>
  );
}

export function ProposalChallenge({ proposal }: { proposal: PartnerProposal }) {
  const t = useT(challengeMessages);
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="min-h-11 rounded text-left text-xs font-semibold text-cyan-200 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
      >
        {t('challenge')}
      </button>
      {open && <Evidence offer={proposal as Offer} />}
    </>
  );
}
