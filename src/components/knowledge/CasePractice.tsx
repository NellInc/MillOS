import { useT } from '../../i18n';
import { dispatchOpenDatalinks } from '../../utils/millosNavigation';
import { rememberCasePlace, type CasePlace } from './caseReturn';
import { casePracticeMessages } from './CasePractice.messages';

const CASE_FOR = { alarms: 'noise', record: 'partner' } as const;

/** Opens the Mill School case for a problem the player has just met. */
export function CasePractice({ place, row }: { place: CasePlace; row?: string }) {
  const t = useT(casePracticeMessages);
  return (
    <button
      type="button"
      data-case-link={row ? `${place}:${row}` : place}
      className="min-h-11 text-left font-medium text-cyan-200 underline underline-offset-4 hover:text-white focus-visible:ring-2 focus-visible:ring-cyan-300"
      onClick={(event) => {
        rememberCasePlace(place, event.currentTarget);
        dispatchOpenDatalinks('school:' + CASE_FOR[place]);
      }}
    >
      {t(place === 'alarms' ? 'openFromAlarms' : 'openFromRecord')}
    </button>
  );
}
