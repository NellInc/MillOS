import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WindmillLearningCard } from './WindmillLearningCard';
import {
  useWindmillLearningStore as store,
  WINDMILL_LEARNING_SEED,
  windmillChoiceOrder,
} from '../../../stores/windmillLearningStore';
import { useKnowledgeStore } from '../../../stores/knowledgeStore';
import { setLocale } from '../../../i18n';

let release: (() => void) | undefined;
beforeEach(() => setLocale('en'));
afterEach(() => {
  cleanup();
  release?.();
  release = undefined;
  store.setState({ completed: false, runs: 0, run: 0, seed: WINDMILL_LEARNING_SEED });
  store.getState().close();
  useKnowledgeStore.setState({ completedLessons: new Set() });
  setLocale('en');
});
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name, exact: true }));
const mount = () => {
  release = store.getState().registerModel();
};

describe('windmill learning card', () => {
  it('waits for the model, focuses the lesson, retries and completes the real sequence', () => {
    render(<WindmillLearningCard />);
    expect(screen.getByRole('button', { name: 'Inside windmill' })).toBeDisabled();
    act(mount);
    click('Inside windmill');
    expect(screen.getByRole('heading', { name: 'Follow grain: Wind power' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    click('Sails');
    expect(screen.getByRole('status')).toHaveTextContent('Try again');
    click('Runner stone');
    click('Next');
    expect(screen.getByText('Hopper → shoe → central eye')).toBeInTheDocument();
    click('Next');
    click('Bed stone');
    click('Next');
    expect(screen.getByText(/Sifting is a separate step/)).toBeInTheDocument();
    expect(screen.getByText('Why it matters: The Post Mill')).toBeInTheDocument();
    click('Finish');
    expect(store.getState().open).toBe(false);
    expect(useKnowledgeStore.getState().completedLessons.has('windmill')).toBe(true);
    expect(screen.getByRole('img', { name: 'Lesson completed' })).toBeInTheDocument();
  });
  it('expands on an external start, and collapse, close and unmount exit the lesson', () => {
    mount();
    const view = render(<WindmillLearningCard />);
    act(() => {
      store.getState().start();
    });
    expect(screen.getByRole('heading', { name: /Follow grain/ })).toHaveFocus();
    fireEvent.click(screen.getByText('Windmill cutaway'));
    expect(store.getState().open).toBe(false);
    click('Inside windmill');
    click('Close cutaway');
    click('Inside windmill');
    view.unmount();
    expect(store.getState()).toMatchObject({ open: false, ready: true, stage: 'power' });
  });
  it('uses live Brazilian Portuguese copy and closes when model readiness ends', () => {
    mount();
    render(<WindmillLearningCard />);
    act(() => {
      setLocale('pt-BR');
    });
    click('Dentro do moinho de vento');
    expect(
      screen.getByRole('heading', { name: 'Siga o grão: Força do vento' })
    ).toBeInTheDocument();
    act(() => release?.());
    expect(screen.getByRole('button', { name: 'Dentro do moinho de vento' })).toBeDisabled();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });
  it('varies choice order by seed and stays deterministic for a seed', () => {
    const powerFirst = Array.from(
      { length: 24 },
      (_, seed) => windmillChoiceOrder(seed, 0, 'power')[0]
    );
    const grindFirst = Array.from(
      { length: 24 },
      (_, seed) => windmillChoiceOrder(seed, 0, 'grind')[0]
    );
    expect(new Set(powerFirst)).toEqual(new Set(['sails', 'runner']));
    expect(new Set(grindFirst)).toEqual(new Set(['runner', 'bed']));
    expect(windmillChoiceOrder(7, 0, 'power')).toEqual(windmillChoiceOrder(7, 0, 'power'));
  });
});
