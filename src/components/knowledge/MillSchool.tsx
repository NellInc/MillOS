import { useKnowledgeStore } from '../../stores/knowledgeStore';
import { cases } from './caseList';
import { MillSchoolCases } from './MillSchoolCases';

export function MillSchool({ openNote }: { openNote: (id: string) => void }) {
  const completed = useKnowledgeStore((s) => s.completedChecks);
  return (
    <MillSchoolCases
      openNote={openNote}
      solved={new Set(cases.filter((id) => completed.has('school:' + id)))}
      onSolved={(id) => useKnowledgeStore.getState().recordCheckCompleted('school:' + id)}
    />
  );
}
