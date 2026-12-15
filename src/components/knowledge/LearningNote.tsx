import { KNOWLEDGE_ENTRIES, useKnowledgeStore } from '../../stores/knowledgeStore';
import { useT } from '../../i18n';
import { learningNoteMessages } from './LearningNote.messages';
import { dispatchOpenDatalinks } from '../../utils/millosNavigation';

/** Contextual, quiet teaching. The process remains authoritative and uninterrupted. */
export function LearningNote({
  entryId,
  inlineOnly = false,
}: {
  entryId: string;
  inlineOnly?: boolean;
}) {
  const t = useT(learningNoteMessages);
  const entry = KNOWLEDGE_ENTRIES.find(
    (item) => item.id === entryId && item.audience !== 'developer'
  );
  const unlocked = useKnowledgeStore(
    (state) => entry?.unlockCondition.type === 'always' || state.unlockedEntries.has(entryId)
  );
  if (!entry) return null;
  return (
    <details className="mt-2 rounded-lg border border-slate-700 bg-slate-900/60 p-3 text-xs text-slate-300">
      <summary className="min-h-11 cursor-pointer rounded py-2 font-semibold text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
        {t('whyItMatters', { title: entry.title })}
      </summary>
      <p className="mt-1 leading-5">{entry.brief}</p>
      <p className="mt-2 leading-5 text-slate-300">
        {t('seeItIn', { places: entry.seeInAction.join(', ') })}
      </p>
      {unlocked && !inlineOnly && (
        <button
          type="button"
          onClick={() => dispatchOpenDatalinks(entry.id)}
          className="mt-2 inline-flex min-h-9 items-center rounded-md border border-cyan-400/30 bg-cyan-950/30 px-2.5 py-1 text-xs font-medium text-cyan-200 hover:bg-cyan-900/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          {t('readFullEntry')}
        </button>
      )}
    </details>
  );
}
