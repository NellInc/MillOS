import React from 'react';
import { Bot, ListChecks } from 'lucide-react';
import { useT } from '../../i18n';
import type { AIDecision } from '../../types';
import { decisionAuthorMessages } from './DecisionAuthorTag.messages';

/**
 * Who wrote a decision card: a language model wrote the strategic ones
 * (aiEngine runStrategicDecision, whose ids say so), a fixed rule every other.
 */
export const decisionAuthor = (decision: Pick<AIDecision, 'id'>): 'model' | 'rule' =>
  decision.id.startsWith('strategic-') ? 'model' : 'rule';

export const DecisionAuthorTag: React.FC<{
  decision: Pick<AIDecision, 'id'>;
  className?: string;
}> = ({ decision, className = 'text-[0.6875rem] text-slate-300' }) => {
  const t = useT(decisionAuthorMessages);
  const author = decisionAuthor(decision);
  const Icon = author === 'model' ? Bot : ListChecks;
  return (
    <span data-decision-author={author} className={`inline-flex items-center gap-1 ${className}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {t(author)}
    </span>
  );
};
