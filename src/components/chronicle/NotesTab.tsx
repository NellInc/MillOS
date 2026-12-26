import { formatGrouped, useLocale } from '../../i18n';
import { getHistoryNotes } from '../../chronicle/history';
import { dealQuizRound, presentQuizQuestion, quizPool } from '../../chronicle/quiz';
import { localizedMarkLabel } from '../../chronicle/record';
import { localizedNotice } from '../../chronicle/presentation';
import { useT } from '../../i18n';
import { messages } from './NotesTab.messages';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  Bookmark,
  BookOpen,
  CloudRain,
  Crown,
  Bot,
  ScrollText,
  Trophy,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { ChronicleState } from '../../chronicle/engine';
import { isFiledOutcome, recordEntries } from '../../chronicle/record';
import type { NoticeKind } from '../../chronicle/types';
import { useChronicleStore } from '../../stores/chronicleStore';
import { useKnowledgeStore } from '../../stores/knowledgeStore';
import { BUTTON, BUTTON_PRIMARY, ProgressBar, Section } from './shared';

const ACTOR_LABELS = { player: 'm0', 'ai-partner': 'm1', chronicle: 'm2' } as const;

const NOTICE_ICON: Record<NoticeKind, LucideIcon> = {
  history: BookOpen,
  event: ScrollText,
  forecast: CloudRain,
  trial: Trophy,
  era: Crown,
  ledger: Wallet,
  initiative: Bot,
};

function Article({ markdown }: { markdown: string }) {
  return (
    <div className="space-y-2 text-xs leading-5 text-slate-200">
      {markdown
        .split(/\n\s*\n/)
        .map((block) => block.trim())
        .filter(Boolean)
        .map((block, index) =>
          block.startsWith('## ') ? (
            <h5 key={index} className="font-semibold text-white">
              {block.slice(3)}
            </h5>
          ) : (
            <p key={index}>{block}</p>
          )
        )}
    </div>
  );
}

export function NotesTab({ state }: { state: ChronicleState }) {
  const t = useT(messages);
  const readNote = useChronicleStore((s) => s.readNote);
  const markRead = useKnowledgeStore((s) => s.markAsRead);
  const [open, setOpen] = useState<string | null>(null);
  const notesRef = useRef<HTMLDivElement>(null);
  const notes = getHistoryNotes().filter((note) => state.unlockedNotes.includes(note.id));
  const record = recordEntries(state);
  const openSourceNote = (noteId: string) => {
    setOpen(noteId);
    readNote(noteId);
    markRead(noteId);
    requestAnimationFrame(() => {
      const summary = notesRef.current?.querySelector<HTMLElement>(
        `summary[data-note-summary="${noteId}"]`
      );
      summary?.scrollIntoView?.({ block: 'nearest' });
      summary?.focus();
    });
  };
  return (
    <div className="space-y-3">
      {record.length > 0 && (
        <Section title={t('m3')}>
          <ul className="space-y-1 text-xs">
            {record.map((entry) => (
              <li key={entry.id} className="flex items-start gap-2">
                <Bookmark
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-300"
                  aria-hidden="true"
                />
                <span className="text-white tabular-nums">
                  {t('m4')} {entry.shift}: {localizedMarkLabel(entry.id)}
                  {/* What the year filed (a return, the reserve) was nobody's ruling, lapsed or not. */}
                  {!isFiledOutcome(entry) && (
                    <span className="text-slate-300">
                      {' '}
                      ·{' '}
                      {t(
                        Object.prototype.hasOwnProperty.call(ACTOR_LABELS, entry.actor)
                          ? ACTOR_LABELS[entry.actor]
                          : 'm2'
                      )}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title={t('m14')}>
        {state.notices.length === 0 ? (
          <p className="text-xs text-slate-300">{t('m5')}</p>
        ) : (
          <ol className="space-y-2">
            {[...state.notices].reverse().map((savedEntry) => {
              const entry = localizedNotice(savedEntry);
              const Icon = Object.prototype.hasOwnProperty.call(NOTICE_ICON, entry.kind)
                ? NOTICE_ICON[entry.kind]
                : ScrollText;
              return (
                <li key={entry.id} className="flex gap-2 text-xs">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
                  <div>
                    <div className="text-white">
                      <span className="tabular-nums text-slate-300">
                        {t('m4')} {entry.shift} ·{' '}
                      </span>
                      {entry.title}
                    </div>
                    <div className="text-slate-300">{entry.body}</div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Section>

      <div ref={notesRef}>
        <Section title={t('p16', { count: notes.length, total: getHistoryNotes().length })}>
          {notes.map((note) => (
            <details
              key={note.id}
              open={open === note.id}
              onToggle={(event) => {
                if ((event.target as HTMLDetailsElement).open) {
                  setOpen(note.id);
                  readNote(note.id);
                  markRead(note.id);
                } else {
                  setOpen((current) => (current === note.id ? null : current));
                }
              }}
              className="rounded-lg border border-slate-700 px-2"
            >
              <summary
                data-note-summary={note.id}
                className="min-h-11 cursor-pointer rounded py-3 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {note.title}
                {!state.readNotes.includes(note.id) && (
                  <span className="ml-2 text-[0.6875rem] text-cyan-300">{t('m6')}</span>
                )}
              </summary>
              <div className="pb-3">
                <Article markdown={note.article} />
              </div>
            </details>
          ))}
        </Section>
      </div>

      <QuizSection state={state} notes={notes} onOpenNote={openSourceNote} />
    </div>
  );
}

function QuizSection({
  state,
  notes,
  onOpenNote,
}: {
  state: ChronicleState;
  notes: readonly { id: string; title: string }[];
  onOpenNote: (noteId: string) => void;
}) {
  const locale = useLocale();
  const t = useT(messages);
  const quiz = useChronicleStore((s) => s.quiz);
  const actions = useChronicleStore(
    useShallow((s) => ({
      start: s.startQuiz,
      pick: s.pickQuizAnswer,
      next: s.nextQuizQuestion,
    }))
  );
  const round = useChronicleStore((s) => s.quizRound);
  // Each step replaces the control that took it; move focus to the next one
  // so a keyboard player is not dropped at the top of the page.
  const sectionRef = useRef<HTMLDivElement>(null);
  const [focusPending, setFocusPending] = useState(false);
  useEffect(() => {
    if (!focusPending) return;
    setFocusPending(false);
    sectionRef.current?.querySelector<HTMLElement>('[data-quiz-focus]')?.focus();
  }, [focusPending, quiz]);
  // The record's questions and the unlocked notes', in the language shown now.
  const pool = useMemo(() => quizPool(state), [state, locale]);
  const masteredCount = useMemo(
    () => pool.filter((q) => state.quizAnswered.includes(q.id)).length,
    [pool, state.quizAnswered]
  );
  const seed = state.charter?.seed ?? 1;
  const best = state.quizBest === null ? '' : t('p17', { best: state.quizBest });

  if (pool.length < 4)
    return (
      <Section title={t('m15')}>
        <p className="text-xs text-slate-300">
          {t('m7')} {4 - pool.length} {t('m8')}
        </p>
      </Section>
    );

  const begin = () => {
    // The round's questions are fixed when it starts, so a note unlocking
    // mid-round never reshuffles them.
    // The round count is this session's; the saved attempts and history key it
    // too, so a reload does not deal the round the player already sat again.
    setFocusPending(true);
    actions.start(dealQuizRound(state, round));
  };

  const dealt =
    quiz && !quiz.finished ? pool.find((q) => q.id === quiz.questionIds[quiz.index]) : undefined;
  const question = dealt ? presentQuizQuestion(dealt, seed) : undefined;
  if (!quiz || quiz.finished || !question)
    return (
      <div ref={sectionRef}>
        <Section title={t('p19', { best })}>
          <div data-testid="quiz-mastery" className="space-y-1">
            <div className="flex items-center justify-between text-[0.6875rem] text-slate-300 tabular-nums">
              <span>{t('quizMasteryLabel')}</span>
              <span>
                {t('quizMasteryCount', {
                  answered: formatGrouped(masteredCount),
                  total: formatGrouped(pool.length),
                })}
              </span>
            </div>
            <ProgressBar
              value={pool.length > 0 ? masteredCount / pool.length : 0}
              label={t('quizMasteryLabel')}
            />
          </div>
          {quiz?.finished && (
            <p className="tabular-nums text-white">
              {quiz.score} / {quiz.questionIds.length} {t('m9')}
            </p>
          )}
          <button type="button" className={BUTTON_PRIMARY} onClick={begin} data-quiz-focus>
            {quiz?.finished ? t('m10') : t('m11')}
          </button>
        </Section>
      </div>
    );

  const picked = quiz.picked;
  const last = quiz.index + 1 >= quiz.questionIds.length;
  const sourceNote =
    picked !== null && typeof dealt?.noteId === 'string'
      ? notes.find((note) => note.id === dealt.noteId)
      : undefined;
  return (
    <div ref={sectionRef}>
      <Section title={t('p18', { index: quiz.index + 1, total: quiz.questionIds.length })}>
        <p className="text-white">{question.prompt}</p>
        <div className="grid gap-2">
          {question.options.map((option, optionIndex) => {
            const chosen = picked === optionIndex;
            const correct = optionIndex === question.correctIndex;
            return (
              <button
                type="button"
                key={optionIndex}
                disabled={picked !== null}
                data-quiz-focus={picked === null && optionIndex === 0 ? true : undefined}
                onClick={() => {
                  setFocusPending(true);
                  actions.pick(optionIndex, correct);
                }}
                className={`min-h-11 rounded-lg border px-3 py-2 text-left text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  picked === null
                    ? 'border-slate-700 hover:border-slate-500'
                    : correct
                      ? 'border-emerald-400 text-emerald-200'
                      : chosen
                        ? 'border-rose-400 text-rose-200'
                        : 'border-slate-800 opacity-60'
                }`}
              >
                {option}
              </button>
            );
          })}
        </div>
        {picked !== null && (quiz.repeat || quiz.earned) && (
          <p
            className={`text-xs ${quiz.earned ? 'text-emerald-200' : 'text-slate-300'}`}
            data-testid="quiz-credit"
          >
            {quiz.earned ? t('m16') : t('m17')}
          </p>
        )}
        {sourceNote && (
          <button
            type="button"
            data-testid="quiz-source-note"
            onClick={() => onOpenNote(sourceNote.id)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-cyan-400/30 bg-cyan-950/30 px-2.5 py-1 text-left text-xs text-cyan-200 hover:bg-cyan-900/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t('p20', { title: sourceNote.title })}</span>
          </button>
        )}
        {picked !== null && (
          <button
            type="button"
            className={BUTTON}
            data-quiz-focus
            onClick={() => {
              setFocusPending(true);
              actions.next();
            }}
          >
            {last ? t('m12') : t('m13')}
          </button>
        )}
      </Section>
    </div>
  );
}
