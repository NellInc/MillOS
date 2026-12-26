import { create } from 'zustand';
import { useT } from '../../i18n';
import { dispatchOpenDatalinks } from '../../utils/millosNavigation';
import { schoolCopy } from './MillSchool.messages';

// Only the applicable rule travels back to receipts. No trial data, choices or
// instructor observations leave the school. This lasts until page reload.
type Topic = 'dispatch' | 'quality';
const useFindings = create<Record<Topic, boolean>>(() => ({ dispatch: false, quality: false }));

export function rememberFinding(id: 'dispatch' | 'bakers') {
  useFindings.setState(id === 'dispatch' ? { dispatch: true } : { quality: true });
}

export function ReceiptPractice({ topic }: { topic: Topic }) {
  const t = useT(schoolCopy);
  const learned = useFindings((s) => s[topic]);
  return (
    <span className="block text-xs leading-relaxed">
      {learned && (
        <span className="block text-emerald-200">
          {t(topic === 'dispatch' ? 'dispatchFinding' : 'qualityFinding')}
        </span>
      )}
      <button
        type="button"
        className="min-h-11 text-left font-medium text-cyan-200 underline underline-offset-4 hover:text-white focus-visible:ring-2 focus-visible:ring-cyan-300"
        onClick={() => dispatchOpenDatalinks('school:' + topic)}
      >
        {t(topic === 'dispatch' ? 'practiceDispatch' : 'practiceQuality')}
      </button>
    </span>
  );
}
