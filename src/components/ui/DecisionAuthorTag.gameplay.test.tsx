import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { AICommandCenter } from '../AICommandCenter';
import { MobilePanel } from '../mobile/MobilePanel';
import { DecisionHistoryPanel } from './DecisionHistoryPanel';
import { DecisionReplay } from './DecisionReplay';
import { useProductionStore } from '../../stores/productionStore';
import { useAIConfigStore } from '../../stores/aiConfigStore';
import { setLocale } from '../../i18n';
import type { AIDecision } from '../../types';

vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));

// LS5: the history and the replay showed a confidence percentage that was a
// constant per kind of card, and nothing said whether a rule or a model wrote
// one. Working if no surface shows a percentage of confidence and every one of
// them names the author.
const card = (id: string, action: string): AIDecision => ({
  id,
  timestamp: new Date(),
  type: 'maintenance',
  action,
  reasoning: 'Worn bearings',
  confidence: 78.33,
  impact: 'Less risk',
  status: 'pending',
  priority: 'medium',
});
const rule = card('plant-maintenance-1', 'Return RM-101 to warning');
const model = card('strategic-1-abc', 'Protect the mill');

describe('who wrote a decision card', () => {
  const previous = useProductionStore.getState().aiDecisions;
  const config = useAIConfigStore.getState();
  afterEach(() => {
    cleanup();
    act(() => setLocale('en'));
    useProductionStore.setState({ aiDecisions: previous });
    useAIConfigStore.setState(config);
  });

  const surfaces: [string, () => React.ReactElement][] = [
    ['the AI panel', () => <AICommandCenter isOpen onClose={() => undefined} embedded />],
    ['the phone sheet', () => <MobilePanel isVisible content="ai" onClose={() => undefined} />],
    ['the decision history', () => <DecisionHistoryPanel />],
  ];

  it.each(surfaces)('%s says Rule or Model, and no confidence', (_name, surface) => {
    useProductionStore.setState({ aiDecisions: [rule, model] });
    render(surface());
    const authors = [...document.querySelectorAll('[data-decision-author]')];
    expect(authors.map((tag) => tag.textContent).sort()).toEqual(['Model', 'Rule']);
    expect(document.body).not.toHaveTextContent(/78|confidence/i);
    act(() => setLocale('pt-BR'));
    expect(
      [...document.querySelectorAll('[data-decision-author]')].map((tag) => tag.textContent).sort()
    ).toEqual(['Modelo', 'Regra']);
    expect(document.body).not.toHaveTextContent(/78|confiança/i);
  });

  it.each(surfaces)('%s keeps filed advice out of completed work', (_name, surface) => {
    useProductionStore.setState({ aiDecisions: [{ ...model, status: 'completed' }] });
    render(surface());
    expect(screen.queryByRole('img', { name: 'Completed' })).toBeNull();
    const mobileCard = document.getElementById(`mobile-ai-card-${model.id}`);
    if (mobileCard) expect(mobileCard.querySelector('svg.text-green-400')).toBeNull();
    const filters = screen.queryByTestId('decision-history-filters');
    if (filters) {
      expect(filters).toHaveTextContent('Advice (1)');
      expect(filters).toHaveTextContent('Completed (0)');
    }
  });

  it.each([
    [rule, 'Rule'],
    [model, 'Model'],
  ])('the replay names the author of %s', (decision, author) => {
    render(<DecisionReplay decision={decision} onClose={() => undefined} />);
    expect(document.querySelector('[data-decision-author]')).toHaveTextContent(author);
    expect(document.body).not.toHaveTextContent(/78|confidence/i);
  });

  it('says why the last request gave no plan, and leads to the settings', () => {
    useAIConfigStore.setState({
      modelFailure: {
        message: 'stored text',
        copy: { catalog: 'aiEngine', key: 'modelUnreadable' },
      },
    });
    render(<AICommandCenter isOpen onClose={() => undefined} embedded />);
    const line = screen.getByTestId('model-failure');
    expect(line).not.toHaveTextContent('stored text');
    const english = line.textContent;
    act(() => setLocale('pt-BR'));
    expect(screen.getByTestId('model-failure').textContent).not.toBe(english);
    act(() => setLocale('en'));
    fireEvent.click(screen.getByRole('button', { name: 'AI settings' }));
    expect(screen.getByRole('dialog', { name: 'AI Settings' })).toBeInTheDocument();
  });

  it('takes the line away with the next plan', () => {
    useAIConfigStore.setState({ modelFailure: { message: 'Rate limit.', copy: null } });
    render(<AICommandCenter isOpen onClose={() => undefined} embedded />);
    expect(screen.getByTestId('model-failure')).toHaveTextContent('Rate limit.');
    act(() => useAIConfigStore.getState().setStrategicPriorities(['Protect the mill']));
    expect(screen.queryByTestId('model-failure')).toBeNull();
  });

  it('dates the plan by the plant’s clock and puts the protocol readout last', () => {
    useAIConfigStore.getState().setStrategicPriorities(['Protect the mill'], {
      asOf: { day: 1, hour: 14.5 },
    });
    render(<AICommandCenter isOpen onClose={() => undefined} embedded />);
    fireEvent.click(screen.getByRole('tab', { name: /strategic/i }));
    expect(screen.getByTestId('plan-as-of')).toHaveTextContent(/^As of .*14:30/);
    expect(useAIConfigStore.getState().showVCLDebug).toBe(true);
    const panel = screen.getByRole('tabpanel');
    const text = panel.textContent ?? '';
    expect(text.lastIndexOf('Value Context')).toBeGreaterThan(text.indexOf('Protect the mill'));
    act(() => setLocale('pt-BR'));
    expect(screen.getByTestId('plan-as-of')).toHaveTextContent(/^Situação no Dia .*14:30/);
  });
});
