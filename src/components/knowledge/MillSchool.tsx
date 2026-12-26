import { useKnowledgeStore } from '../../stores/knowledgeStore';
import { cases, type Case } from './caseList';
import { MillSchoolCases, type PracticeBookmark } from './MillSchoolCases';
import { PracticeClock } from './PracticeClock';
import { rememberFinding } from './ReceiptPractice';

export type { PracticeBookmark };

/** Mill School inside the mill: the live shift's clock beside each case, solved cases kept. */
export function MillSchool({
  openNote,
  initialCase,
  bookmark,
  onBookmark,
  onReturn,
}: {
  openNote: (id: string) => void;
  initialCase?: Case;
  bookmark?: PracticeBookmark | null;
  onBookmark?: (bookmark: PracticeBookmark | null) => void;
  onReturn?: () => void;
}) {
  const completed = useKnowledgeStore((s) => s.completedChecks);
  function solve(id: Case) {
    if (id === 'bakers' || id === 'dispatch') rememberFinding(id);
    if (id !== 'dispatch') useKnowledgeStore.getState().recordCheckCompleted('school:' + id);
  }
  return (
    <MillSchoolCases
      openNote={openNote}
      initialCase={initialCase}
      bookmark={bookmark}
      onBookmark={onBookmark}
      solved={new Set(cases.filter((id) => completed.has('school:' + id)))}
      onSolved={solve}
      aside={() => <PracticeClock onReturn={onReturn} />}
    />
  );
}
