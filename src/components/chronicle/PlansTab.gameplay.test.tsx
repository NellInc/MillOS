import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { setLocale } from '../../i18n';
import { effectSummary, linkSummary, PlansTab } from './PlansTab';
import { improvementById } from '../../chronicle/plans';
import { DEFAULT_CHARTER } from '../../chronicle/charter';
import { createInitialState, signCharter, type ChronicleState } from '../../chronicle/engine';
import type { ChronicleMode } from '../../chronicle/types';

const baseline = { reportId: null, qcTestIds: [], challengeIds: [], orders: [] };

describe('Plans tab after the chronicle ends', () => {
  it('offers no plan or contractor the engine would refuse', () => {
    const signed = signCharter(createInitialState(), DEFAULT_CHARTER, 11, baseline).state;
    const ended: ChronicleState = {
      ...signed,
      status: 'ended',
      ledger: {
        ...signed.ledger,
        fund: { ...signed.ledger.fund, charter: 5000 },
        knowHow: { ...signed.ledger.knowHow, grades: 500 },
      },
    };
    render(<PlansTab state={ended} />);
    for (const button of screen.getAllByRole('button', { name: /Draw up the plan/ }))
      expect(button).toBeDisabled();
    for (const button of screen.getAllByRole('button', { name: /Retain/ }))
      expect(button).toBeDisabled();
  });
});

describe('Plan cards state forecast relief in the units the forecast uses', () => {
  it('reads drainage works as points off the storm front, as the forecast button does', () => {
    const summary = effectSummary(improvementById('drainage-works')!);
    expect(summary).toContain('storm front -25 points');
    expect(summary).not.toContain('%');
  });
});

describe('The protective works say what else they count towards (CS5)', () => {
  afterEach(() => {
    cleanup();
    setLocale('en');
  });
  const signed = (mode: ChronicleMode) =>
    signCharter(createInitialState(), { ...DEFAULT_CHARTER, mode }, 11, baseline).state;

  it('prints each on its card, with no upkeep to pay', () => {
    render(<PlansTab state={signed('historical')} />);
    const card = (name: string) => screen.getByRole('article', { name });
    expect(card('Yard drainage works')).toHaveTextContent(
      'storm front -25 points, no upkeep, prepares the intake and grain stores for the long night, answers “The culvert mason”'
    );
    expect(card('Standby generator')).toHaveTextContent(
      'grid strain -30 points, no upkeep, prepares the roller floor for the long night'
    );
    expect(card('Aspiration upgrade')).toHaveTextContent(
      'dust load building -30 points, no upkeep, opens Plansifter retrofit'
    );
    const haulage = card('Haulage agreement');
    expect(haulage).toHaveTextContent('road works -30 points, no upkeep');
    expect(within(haulage).getByText('Opens contracts with Haulage firm')).toBeInTheDocument();
  });

  it('says the same in Portuguese', () => {
    setLocale('pt-BR');
    render(<PlansTab state={signed('historical')} />);
    expect(screen.getByRole('article', { name: 'Drenagem do pátio' })).toHaveTextContent(
      /sem custo de manutenção, prepara .+ para a longa noite, responde a “O pedreiro do bueiro”/
    );
    expect(screen.getByRole('article', { name: 'Modernização da aspiração' })).toHaveTextContent(
      'sem custo de manutenção, libera Modernização do plansifter'
    );
    expect(screen.getByRole('article', { name: 'Acordo de transporte' })).toHaveTextContent(
      'Libera contratos com Transportadora'
    );
  });

  it('promises neither the long night nor an event in a sandbox, which has none', () => {
    expect(linkSummary(improvementById('drainage-works')!, true)).toBe('');
    expect(linkSummary(improvementById('aspiration-upgrade')!, true)).toBe(
      ', opens Plansifter retrofit'
    );
  });
});
