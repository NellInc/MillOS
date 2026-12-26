import { useEffect, useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { setLocale } from '../../i18n';
import {
  useGameSimulationStore as clock,
  SHIFT_CLOSING_TIME,
} from '../../stores/gameSimulationStore';
import { useKnowledgeStore } from '../../stores/knowledgeStore';
import { MILLOS_NAV_EVENTS, parseDatalinksDetail } from '../../utils/millosNavigation';
import { ReceiptPractice } from './ReceiptPractice';
import { Datalinks } from './Datalinks';
import { schoolCopy } from './MillSchool.messages';

vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
const t = schoolCopy.en;
const original = clock.getState();
afterEach(() => {
  cleanup();
  clock.setState(original);
  setLocale('en');
});

function Host() {
  const [entry, request] = useState<string | null>(null);
  const [open, show] = useState(false);
  useEffect(() => {
    function launch(e: Event) {
      request(parseDatalinksDetail((e as CustomEvent).detail));
      show(true);
    }
    window.addEventListener(MILLOS_NAV_EVENTS.openDatalinks, launch);
    return () => window.removeEventListener(MILLOS_NAV_EVENTS.openDatalinks, launch);
  }, []);
  return (
    <>
      <aside>
        <ReceiptPractice topic="dispatch" />
        <ReceiptPractice topic="quality" />
      </aside>
      <Datalinks
        isOpen={open}
        requestedEntryId={entry}
        onRequestedEntryHandled={() => request(null)}
        onClose={() => show(false)}
      />
    </>
  );
}

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
it('returns to the interrupted truck variant and brings the rule back without grading the receipt', async () => {
  const before = useKnowledgeStore.getState().completedChecks;
  render(<Host />);
  click(t.practiceDispatch);
  click(t.dispatchA);
  click(t.dispatchY);
  click(t.variant);
  click(t.dispatchB);
  click(t.returnLive);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  click(t.practiceDispatch);
  expect(screen.getByText(t.dispatch2)).toBeVisible();
  click(t.dispatchA);
  click(t.dispatchC);
  click(t.dispatchY);
  expect(screen.getByText(t.dispatchS)).toBeVisible();
  click(t.returnLive);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(within(screen.getByRole('complementary')).getByText(t.dispatchFinding)).toBeVisible();
  expect(useKnowledgeStore.getState().completedChecks).toEqual(before);
  // Two whole visits to the School: on a busy machine the default runs out.
}, 120_000);

it('opens buyer practice and respects a feature hold stacked over the player pause', () => {
  clock.setState({ gameSpeed: 60, clockHolds: [] });
  render(<Host />);
  click(t.practiceQuality);
  expect(screen.getByText(t.bakersBrief)).toBeVisible();
  expect(
    screen.getByText(new RegExp(SHIFT_CLOSING_TIME[clock.getState().currentShift]))
  ).toBeVisible();
  click(t.pauseLive);
  expect(clock.getState().gameSpeed).toBe(0);
  act(() => clock.getState().holdClock('tour'));
  expect(screen.queryByText(t.resumeLive)).toBeNull();
  act(() => setLocale('pt-BR'));
  expect(screen.getByText(schoolCopy['pt-BR'].bakersBrief)).toBeVisible();
  act(() => {
    clock.getState().releaseClock('tour');
  });
  click(schoolCopy['pt-BR'].resumeLive);
  expect(clock.getState().gameSpeed).toBe(60);
});
