import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HISTORY_NOTES } from '../../chronicle/history';
import { setLocale, type Locale } from '../../i18n';
import { getKnowledgeEntries, useKnowledgeStore } from '../../stores/knowledgeStore';
import { Datalinks } from './Datalinks';
import * as search from './datalinksSearch';
import { schoolCopy } from './MillSchool.messages';

vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));

const store = useKnowledgeStore.getState();
const box = () => screen.getByRole('textbox');
const type = (value: string) => fireEvent.change(box(), { target: { value } });
const found = () =>
  [...document.querySelectorAll<HTMLElement>('[data-entry-id], [data-case-id]')].map(
    (row) => row.dataset.entryId ?? 'case:' + row.dataset.caseId
  );
const open = () => render(<Datalinks isOpen onClose={() => undefined} />);

beforeEach(() => useKnowledgeStore.setState({ unlockedEntries: new Set() }));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useKnowledgeStore.setState(store);
  setLocale('en');
});

describe('Datalinks searches the articles themselves', () => {
  it.each([
    ['en', 'milling-extraction-ash', ['overnight', 'OVERNIGHT', 'óvernight']],
    ['pt-BR', 'milling-break-reduction', ['pulverizá-lo', 'pulveriza-lo', 'PULVERIZÁ']],
  ] as Array<[Locale, string, string[]]>)(
    'finds a word that is only in an article, in %s',
    (locale, id, queries) => {
      setLocale(locale);
      open();
      const entry = getKnowledgeEntries().find((item) => item.id === id)!;
      const outside = search.fold([entry.title, entry.tooltip, entry.brief].join(' '), locale);
      for (const query of queries) {
        expect(outside).not.toContain(search.fold(query, locale));
        type(query);
        expect(found(), query).toContain(id);
      }
      fireEvent.click(document.querySelector(`[data-entry-id="${id}"]`)!);
      expect(screen.getByRole('heading', { level: 3, name: entry.title })).toBeInTheDocument();
    }
  );

  it.each([
    ['en', 'alarm'],
    ['pt-BR', 'alarme'],
  ] as Array<[Locale, string]>)('lists and opens the noisy control room in %s', (locale, query) => {
    setLocale(locale);
    open();
    type(query);
    const row = document.querySelector<HTMLElement>('[data-case-id="noise"]')!;
    expect(row).toHaveAccessibleName(`${schoolCopy[locale].school}: ${schoolCopy[locale].noise}`);
    fireEvent.click(row);
    expect(screen.getByText(schoolCopy[locale].noiseBrief)).toBeVisible();
    expect(document.activeElement).toHaveTextContent(schoolCopy[locale].noise);
  });

  it('puts a title before an article, across categories and past a closed one', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /^How Flour Is Milled/, expanded: true }));
    type('ash');
    expect(found()[0]).toBe('milling-extraction-ash');
    expect(found().length).toBeGreaterThan(1);
  });

  it('keeps cases out of a category and out of the developer reference', () => {
    open();
    type('alarm');
    expect(found()).toContain('case:noise');
    fireEvent.click(screen.getByRole('button', { name: 'Developer reference' }));
    expect(found().filter((id) => id.startsWith('case:'))).toEqual([]);
  });

  it('prepares the articles once per language, not once per key', () => {
    const prepare = vi.spyOn(search, 'prepareTexts');
    open();
    for (const part of ['a', 'al', 'ala', 'alar', 'alarm']) type(part);
    act(() => setLocale('pt-BR'));
    for (const part of ['m', 'mo', 'moa']) type(part);
    expect(prepare.mock.calls.length).toBeLessThanOrEqual(2);
  });
});

describe('a locked Chronicle note', () => {
  const note = HISTORY_NOTES.find((item) => item.id === 'history-nilometer')!;

  it('is never found, by its title or by its words, and adds nothing to the count', () => {
    open();
    for (const query of [note.title, 'nilometer', 'dykes']) {
      type(query);
      expect(found(), query).not.toContain(note.id);
      expect(document.body.textContent).not.toContain(note.title + ' ');
    }
    // "dykes" is in no open article, so the search says so and nothing more.
    expect(screen.getByText('No entries match "dykes"')).toBeInTheDocument();
    expect(screen.queryByText(/Chronicle notes/)).toBeNull();

    act(() => useKnowledgeStore.setState({ unlockedEntries: new Set([note.id]) }));
    expect(found()).toEqual([note.id]);
    expect(screen.getByRole('status')).toHaveTextContent('1 result');
  });

  it('is counted in one line of the guide, the same whatever is locked', () => {
    open();
    const total = HISTORY_NOTES.length;
    const line = () => screen.getByTestId('datalinks-chronicle-notes');
    expect(line()).toHaveTextContent(`Chronicle notes: 0 of ${total}`);
    // The henhouse is locked too, and is no Chronicle note.
    act(() => useKnowledgeStore.setState({ unlockedEntries: new Set([note.id, 'farm-henhouse']) }));
    expect(line()).toHaveTextContent(`Chronicle notes: 1 of ${total}`);
    act(() => setLocale('pt-BR'));
    expect(line()).toHaveTextContent(`Notas da crônica: 1 de ${total}`);
    expect(within(screen.getByRole('dialog')).getAllByText(/Notas da crônica/)).toHaveLength(1);
  });
});
