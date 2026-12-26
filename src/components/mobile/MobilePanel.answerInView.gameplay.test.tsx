import { useRef, useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWorkplace } from '../../simulation/bilateralWorkplace';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useWorkplaceStore } from '../../stores/workplaceStore';
import { MobilePanel } from './MobilePanel';
import { useAnswerInView } from './useAnswerInView';

vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));
vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
  motion: { div: 'div', aside: 'aside' },
}));

const shown: { text: string | null; how: unknown }[] = [];
const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
beforeEach(() => {
  shown.length = 0;
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value(this: HTMLElement, how: unknown) {
      shown.push({ text: this.textContent, how });
    },
  });
});
afterEach(() => {
  cleanup();
  if (own) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', own);
  else delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
});
const press = (name: string) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));

// Seen on a phone held sideways (844 by 390): the season's refusal came up under
// its button, below the sheet's edge, so the press looked as if it did nothing.
describe('an answer under a press in a phone sheet', () => {
  it('brings the refusal of a season into view', async () => {
    useOperationsCampaignStore.setState(useOperationsCampaignStore.getInitialState(), true);
    useOperationsCampaignStore.getState().initializeCampaign();
    useWorkplaceStore.setState({ workplace: createWorkplace() });
    render(<MobilePanel isVisible content="management" onClose={vi.fn()} />);
    await press('Start 3-shift cooperative season (1x)');
    expect(shown).toEqual([
      {
        text: 'The cooperative season starts after the first delivery.',
        how: { block: 'nearest' },
      },
    ]);
  });

  const Sheet = () => {
    const body = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState('');
    useAnswerInView(body, true);
    return (
      <div ref={body}>
        <button onClick={() => setOpen('tab')}>Tab</button>
        <button onClick={() => setOpen('line')}>Copy</button>
        <button onClick={() => setTimeout(() => setOpen('line'), 5000)}>Later</button>
        {open === 'tab' && (
          <section>
            <h3>Quality</h3>
            <p role="alert">Far down</p>
          </section>
        )}
        {open === 'line' && (
          <span>
            <span role="alert">Copy failed</span>
          </span>
        )}
      </div>
    );
  };

  it('counts an alert in its own line, not one inside a tab that opens', async () => {
    render(<Sheet />);
    await press('Tab');
    expect(shown).toEqual([]);
    await press('Copy');
    expect(shown.map(({ text }) => text)).toEqual(['Copy failed']);
  });

  it('leaves the sheet where it is for an alert that no press brought', async () => {
    vi.useFakeTimers();
    try {
      render(<Sheet />);
      await press('Later');
      await act(async () => void (await vi.advanceTimersByTimeAsync(5001)));
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(shown).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});
