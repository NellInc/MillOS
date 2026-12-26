import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useT } from '../../i18n';
import { keyedText } from '../../i18n/alertCopy';
import { useAIConfigStore } from '../../stores/aiConfigStore';
import { modelFailureLineMessages } from './ModelFailureLine.messages';

/**
 * Why the last request to the AI model gave no plan, and the way to its
 * settings. Without it a refused or unreadable answer looked like an AI with
 * nothing to say. Gone as soon as a plan arrives (aiConfigStore modelFailure).
 */
export const ModelFailureLine: React.FC<{ onOpenSettings: () => void }> = ({ onOpenSettings }) => {
  const t = useT(modelFailureLineMessages);
  const failure = useAIConfigStore((state) => state.modelFailure);
  if (!failure) return null;
  return (
    <div
      role="status"
      data-testid="model-failure"
      className="flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 pl-3 text-xs text-amber-200"
    >
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 break-words py-2">
        {keyedText(failure.copy ?? undefined, failure.message)}
      </span>
      <button
        type="button"
        onClick={onOpenSettings}
        className="min-h-11 min-w-11 shrink-0 rounded-xl px-3 font-medium text-amber-100 underline underline-offset-2 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
      >
        {t('settings')}
      </button>
    </div>
  );
};
