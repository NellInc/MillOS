import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LearningNote } from './LearningNote';
import { Datalinks } from './Datalinks';
import { setLocale } from '../../i18n';
import {
  getKnowledgeEntries,
  useKnowledgeStore,
  FARM_LESSON_UNLOCK,
  HISTORY_ENTRY_UNLOCK,
  WINDMILL_NOTE_UNLOCK,
  KNOWLEDGE_ENTRIES,
} from '../../stores/knowledgeStore';
import { useChronicleStore } from '../../stores/chronicleStore';
import { createInitialState, signCharter } from '../../chronicle/engine';
import { DEFAULT_CHARTER } from '../../chronicle/charter';

vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
afterEach(() => {
  cleanup();
  setLocale('en');
});

describe('contextual operating guide', () => {
  it.each(['en', 'pt-BR'] as const)(
    'distinguishes batch isolation from plant-wide quality release in %s',
    (locale) => {
      setLocale(locale);
      render(<LearningNote entryId="batch-quality" />);
      const entry = KNOWLEDGE_ENTRIES.find((item) => item.id === 'batch-quality')!;
      const expected =
        locale === 'en'
          ? [
              'Batch holds isolate affected material.',
              'can also block all dispatch.',
              'Releasing a batch does not clear those conditions.',
            ]
          : [
              'Retenções de lote isolam o material afetado.',
              'também podem bloquear toda a expedição.',
              'Liberar um lote não resolve essas condições.',
            ];
      fireEvent.click(
        screen.getByText(
          locale === 'en'
            ? 'Why it matters: Batch Quality and Recall'
            : 'Por que isso importa: Qualidade de lotes e recolhimento'
        )
      );
      expect(screen.getByText(entry.brief)).toBeVisible();
      expect(entry.brief).toContain(expected[0]);
      expect(entry.brief).toContain(expected[1]);
      expect(entry.article).toContain(expected[2]);
    }
  );

  it('makes deeper teaching optional and names real places to observe it', () => {
    render(<LearningNote entryId="bottlenecks-and-buffers" />);
    const summary = screen.getByText('Why it matters: Bottlenecks and Buffers');
    expect(summary.closest('details')).not.toHaveAttribute('open');
    fireEvent.click(summary);
    expect(summary.closest('details')).toHaveAttribute('open');
    expect(screen.getByText(/Follow the queue to find the limiting stage/)).toBeVisible();
    expect(screen.getByText(/SCADA Process workspace/)).toBeVisible();
  });

  it.each(['unknown-entry', 'depth-and-material-policy'])(
    'does not inject %s into contextual player teaching',
    (entryId) => {
      const { container } = render(<LearningNote entryId={entryId} />);
      expect(container).toBeEmptyDOMElement();
    }
  );

  it('keeps every entry id and related link valid while leaving all reading available', () => {
    const always = KNOWLEDGE_ENTRIES[0].unlockCondition;
    expect(always.type).toBe('always');
    const ids = KNOWLEDGE_ENTRIES.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of KNOWLEDGE_ENTRIES) {
      // Only Mill Chronicle history notes and the henhouse note (opened by its
      // farm inspection) wait to unlock; every operating explanation stays
      // readable from the start.
      expect(entry.unlockCondition).toBe(
        entry.id === 'history-windmills'
          ? WINDMILL_NOTE_UNLOCK
          : entry.id.startsWith('history-')
            ? HISTORY_ENTRY_UNLOCK
            : entry.id === 'farm-henhouse'
              ? FARM_LESSON_UNLOCK
              : always
      );
      for (const related of entry.relatedEntries) expect(ids).toContain(related);
      expect(entry.seeInAction.length).toBeGreaterThan(0);
    }
    expect(getKnowledgeEntries().some((entry) => entry.id === 'depth-and-material-policy')).toBe(
      false
    );
    // The shader-cache note joined the developer reference (report 10 F1).
    expect(getKnowledgeEntries('developer').map((entry) => entry.id)).toEqual([
      'environment-cycle',
      'depth-and-material-policy',
    ]);
  });

  it('separates developer reference and restores the operating guide', () => {
    render(<Datalinks isOpen onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Operating guide' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(
      screen.queryByRole('button', { name: 'Depth and Material Policy' })
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Developer reference' }));
    expect(screen.getByRole('button', { name: 'Depth and Material Policy' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Bottlenecks and Buffers' })
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Operating guide' }));
    expect(screen.getByRole('button', { name: 'Bottlenecks and Buffers' })).toBeInTheDocument();
  });

  it('offers a reachable article and Back to list on compact and desktop markup', () => {
    render(<Datalinks isOpen onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'The Mill and Its Neighbours' }));
    expect(
      screen.getByRole('heading', { name: 'A Delivery Has a Destination' })
    ).toBeInTheDocument();
    expect(screen.getByText(/does not create another quantity of flour/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to list' }));
    expect(
      screen.queryByRole('heading', { name: 'A Delivery Has a Destination' })
    ).not.toBeInTheDocument();
  });

  it('dispatches millos:open-datalinks from Read full entry and opens Datalinks to that article', () => {
    let requested: string | null = null;
    const onOpen = (event: Event) => {
      requested = (event as CustomEvent<{ entryId: string }>).detail.entryId;
    };
    window.addEventListener('millos:open-datalinks', onOpen);
    try {
      render(<LearningNote entryId="batch-quality" />);
      fireEvent.click(screen.getByText('Why it matters: Batch Quality and Recall'));
      fireEvent.click(screen.getByRole('button', { name: 'Read full entry' }));
      expect(requested).toBe('batch-quality');

      const entry = KNOWLEDGE_ENTRIES.find((item) => item.id === 'batch-quality')!;
      render(<Datalinks isOpen onClose={vi.fn()} requestedEntryId={requested} />);
      expect(screen.getByRole('heading', { name: entry.title })).toBeInTheDocument();
    } finally {
      window.removeEventListener('millos:open-datalinks', onOpen);
    }
  });

  it('credits Chronicle readNotes and know-how when an unlocked history note is opened in Datalinks', () => {
    const priorKnowledge = useKnowledgeStore.getState();
    const priorChronicle = useChronicleStore.getState().chronicle;
    const signed = signCharter(createInitialState(), DEFAULT_CHARTER, 3, {
      reportId: null,
      qcTestIds: [],
      challengeIds: [],
      orders: [],
    }).state;
    const id = 'history-first-grain';
    useChronicleStore.setState({
      chronicle: { ...signed, unlockedNotes: [id], readNotes: [] },
    });
    useKnowledgeStore.setState({
      unlockedEntries: new Set([...priorKnowledge.unlockedEntries, id]),
    });
    try {
      const beforeKnowHow = useChronicleStore.getState().chronicle.ledger.knowHow.notes;
      const note = KNOWLEDGE_ENTRIES.find((entry) => entry.id === id)!;
      render(<Datalinks isOpen onClose={vi.fn()} />);
      fireEvent.click(screen.getByRole('button', { name: note.title }));
      expect(useChronicleStore.getState().chronicle.readNotes).toContain(id);
      expect(useChronicleStore.getState().chronicle.ledger.knowHow.notes).toBeGreaterThan(
        beforeKnowHow
      );
    } finally {
      useChronicleStore.setState({ chronicle: priorChronicle });
      useKnowledgeStore.setState({
        unlockedEntries: priorKnowledge.unlockedEntries,
        readEntries: priorKnowledge.readEntries,
        newEntries: priorKnowledge.newEntries,
      });
    }
  });
});

it('keeps Chronicle Datalinks entries live when language changes with a selected article and search', () => {
  const prior = useKnowledgeStore.getState();
  const id = 'history-first-grain';
  const note = KNOWLEDGE_ENTRIES.find((entry) => entry.id === id)!;
  const original = { title: note.title, brief: note.brief, article: note.article };
  useKnowledgeStore.setState({ unlockedEntries: new Set([...prior.unlockedEntries, id]) });
  try {
    render(<Datalinks isOpen onClose={vi.fn()} />);
    const search = screen.getByRole('textbox');
    fireEvent.change(search, { target: { value: original.title } });
    fireEvent.click(screen.getByRole('button', { name: original.title }));
    expect(screen.getByRole('heading', { name: original.title })).toBeInTheDocument();
    act(() => setLocale('pt-BR'));
    expect(note.title).not.toBe(original.title);
    expect(note.article).not.toBe(original.article);
    expect(screen.getByRole('heading', { name: note.title })).toBeInTheDocument();
    const back = screen.getByRole('button', { name: /Voltar/ });
    fireEvent.click(back);
    // Search text is retained, so the English-only title no longer matches.
    expect(screen.queryByRole('button', { name: note.title })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: note.title } });
    expect(screen.getByRole('button', { name: note.title })).toBeInTheDocument();
    act(() => setLocale('en'));
    expect(note.title).toBe(original.title);
    expect(note.article).toBe(original.article);
    expect(screen.queryByRole('button', { name: original.title })).not.toBeInTheDocument();
  } finally {
    useKnowledgeStore.setState({
      unlockedEntries: prior.unlockedEntries,
      readEntries: prior.readEntries,
      newEntries: prior.newEntries,
    });
  }
});
