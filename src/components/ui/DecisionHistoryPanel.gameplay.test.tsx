import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { DecisionHistoryPanel } from './DecisionHistoryPanel';
import { useProductionStore } from '../../stores/productionStore';
import type { AIDecision } from '../../types';

describe('decision history and a stored confidence', () => {
  const previous = useProductionStore.getState().aiDecisions;
  afterEach(() => {
    cleanup();
    useProductionStore.setState({ aiDecisions: previous });
  });

  it('shows the card without the figure, whatever an old save holds', () => {
    // Re-pinned for LS5: the figure was a constant per kind of card and is shown
    // nowhere. Cards keep it in the record, and builds that adjusted it by
    // accept/reject outcomes saved fractions such as 78.33....
    const confidence = 78 + (2 / 3 - 0.65) * 20;
    expect(Number.isInteger(confidence)).toBe(false);
    const decision: AIDecision = {
      id: 'history-confidence',
      timestamp: new Date(),
      type: 'coordination',
      action: 'Coordinate RM-101 flow',
      reasoning: 'Load high',
      confidence,
      impact: 'Smoother flow',
      status: 'pending',
      priority: 'medium',
    };
    useProductionStore.setState({ aiDecisions: [decision] });
    render(<DecisionHistoryPanel />);
    expect(screen.getByText('Coordinate RM-101 flow')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/78|confidence/i);
  });
});
