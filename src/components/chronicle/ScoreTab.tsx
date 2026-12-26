import { localizedMillCharacter } from '../../chronicle/record';
import { localizedEpilogue } from '../../chronicle/epilogue';
import { getTrials } from '../../chronicle/trials';
import { trialsFor } from '../../chronicle/schedule';
import { formatGrouped, useT } from '../../i18n';
import { messages } from './ScoreTab.messages';
import { useEffect, useRef, useState } from 'react';
import { Medal as MedalIcon } from 'lucide-react';
import { currentScore, type ChronicleState } from '../../chronicle/engine';
import { gradeSetback, RANKS } from '../../chronicle/scoring';

import type { Medal } from '../../chronicle/types';
import { useChronicleStore } from '../../stores/chronicleStore';
import { BUTTON, CHIP, ProgressBar, Section } from './shared';

const MEDAL_CLASS: Record<Medal, string> = {
  gold: 'text-amber-300',
  silver: 'text-slate-200',
  bronze: 'text-orange-300',
};
const MEDAL_KEY: Record<Medal, 'm22' | 'm23' | 'm24'> = {
  gold: 'm22',
  silver: 'm23',
  bronze: 'm24',
};
const medalClass = (medal: Medal) =>
  Object.prototype.hasOwnProperty.call(MEDAL_CLASS, medal) ? MEDAL_CLASS[medal] : 'text-slate-200';
const medalKey = (medal: Medal): 'm22' | 'm23' | 'm24' =>
  Object.prototype.hasOwnProperty.call(MEDAL_KEY, medal) ? MEDAL_KEY[medal] : 'm24';

export function ScoreTab({ state }: { state: ChronicleState }) {
  const t = useT(messages);
  const abandon = useChronicleStore((s) => s.abandon);
  const [confirming, setConfirming] = useState(false);
  // Asking and declining swap the buttons out from under the focus: follow it.
  const askRef = useRef<HTMLButtonElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const swapped = useRef(false);
  useEffect(() => {
    if (!swapped.current) return;
    swapped.current = false;
    (confirming ? keepRef : askRef).current?.focus();
  }, [confirming]);
  const confirm = (next: boolean) => {
    swapped.current = true;
    setConfirming(next);
  };
  const score = state.finalScore ?? currentScore(state);
  const recovery = state.finalScore ? 0 : gradeSetback(state.gradeHistory);
  const lines: Array<[string, number]> = [
    [t('m0'), score.trials],
    [t('m1'), score.challenges],
    [t('m2'), score.era],
    [recovery ? t('gradeRecovery', { count: recovery }) : t('m3'), score.grades],
    [t('m4'), score.charter],
    [t('m5'), score.standing ?? 0],
    [t('m6'), score.longNight ?? 0],
    [t('m7'), score.training],
  ];
  const character = localizedMillCharacter(state);
  const rankLabels: Record<string, string> = {
    'a sack-carrier': t('x25'),
    'an apprentice miller': t('x26'),
    'a journeyman miller': t('x27'),
    'a master miller': t('x28'),
    'a millwright of renown': t('x29'),
    'a steward of the cooperative': t('x30'),
    'a founder of the federation': t('x31'),
    'the keeper of the millstream': t('x32'),
    'the spirit of the millstream': t('x33'),
  };
  const rankLabel = Object.prototype.hasOwnProperty.call(rankLabels, score.rank)
    ? rankLabels[score.rank]
    : score.rank;
  const currentRankIndex = RANKS.findIndex((entry) => entry.title === score.rank);
  const currentRankMin = currentRankIndex >= 0 ? RANKS[currentRankIndex].min : 0;
  const nextRank =
    currentRankIndex >= 0 && currentRankIndex + 1 < RANKS.length
      ? RANKS[currentRankIndex + 1]
      : null;
  const nextRankLabel = nextRank
    ? Object.prototype.hasOwnProperty.call(rankLabels, nextRank.title)
      ? rankLabels[nextRank.title]
      : nextRank.title
    : null;
  const largestLine = Math.max(1, ...lines.map(([, value]) => Math.abs(value)));
  return (
    <div className="space-y-3">
      <Section title={state.status === 'ended' ? t('m8') : t('m9')}>
        <p className="text-lg font-semibold tabular-nums text-white">{score.total}</p>
        <p className="text-sm text-cyan-200">{t('m10', { rank: rankLabel })}</p>
        {state.status !== 'ended' && (
          <p className="text-sm text-violet-200">{t('m11', { title: character.title })}</p>
        )}
        {state.status !== 'ended' && nextRank && nextRankLabel && (
          <div data-testid="score-next-rank" className="mt-2 space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-[11px] tabular-nums text-slate-300">
              <span>{t('nextRankTarget', { rank: nextRankLabel })}</span>
              <span className="shrink-0 text-cyan-200">
                {formatGrouped(score.total)} / {formatGrouped(nextRank.min)}
              </span>
            </div>
            <ProgressBar
              value={
                nextRank.min > currentRankMin
                  ? (score.total - currentRankMin) / (nextRank.min - currentRankMin)
                  : 1
              }
              label={t('nextRankLabel')}
            />
          </div>
        )}
        <table className="mt-2 w-full text-xs">
          <caption className="sr-only">{state.status === 'ended' ? t('m8') : t('m9')}</caption>
          <tbody>
            {lines.map(([label, value]) => (
              <tr key={label}>
                <th scope="row" className="py-1 pr-2 text-left font-normal text-slate-200">
                  {label}
                  <div className="mt-0.5 h-1 w-full rounded bg-slate-800" aria-hidden="true">
                    <div
                      className={`h-1 rounded ${value >= 0 ? 'bg-cyan-400' : 'bg-rose-400'}`}
                      style={{
                        width: `${Math.min(100, Math.max(0, (Math.abs(value) / largestLine) * 100))}%`,
                      }}
                    />
                  </div>
                </th>
                <td className="py-1 text-right align-top tabular-nums text-white">{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      {state.status === 'ended' && (
        <Section title={t('m12')}>
          <ol className="space-y-2 text-xs leading-5">
            {localizedEpilogue(state).map((entry) => (
              <li key={entry.id}>
                <span className="font-semibold text-white">{entry.title}. </span>
                <span className="text-slate-200">{entry.text}</span>
              </li>
            ))}
          </ol>
        </Section>
      )}

      {state.trials.length > 0 && (
        <Section title={t('m0')}>
          <ul className="space-y-1 text-xs">
            {getTrials(trialsFor(state.charter)).map((trial) => {
              const progress = state.trials.find((t) => t.id === trial.id);
              return (
                <li key={trial.id} className="flex items-center justify-between gap-2">
                  <span className="text-white">{trial.title}</span>
                  {progress?.medal ? (
                    <span
                      className={`inline-flex items-center gap-1 capitalize ${medalClass(progress.medal)}`}
                    >
                      <MedalIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      {t(medalKey(progress.medal))}
                    </span>
                  ) : (
                    <span className="tabular-nums text-slate-300">
                      {progress?.phase === 'failed'
                        ? t('m13')
                        : progress?.phase === 'active'
                          ? t('m14')
                          : t('m21', { shift: trial.startShift })}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {state.challengeMedals.length > 0 && (
        <Section title={t('m15')}>
          <div className="flex flex-wrap gap-2">
            {state.challengeMedals.map((entry) => (
              <span key={entry.runId} className={`${CHIP} capitalize ${medalClass(entry.medal)}`}>
                {t(medalKey(entry.medal))}
              </span>
            ))}
          </div>
        </Section>
      )}

      <Section title={t('m4')}>
        {confirming ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BUTTON} onClick={abandon}>
              {state.status === 'ended' ? t('m16') : t('m17')}
            </button>
            <button type="button" ref={keepRef} className={BUTTON} onClick={() => confirm(false)}>
              {t('m18')}
            </button>
          </div>
        ) : (
          <button type="button" ref={askRef} className={BUTTON} onClick={() => confirm(true)}>
            {state.status === 'ended' ? t('m19') : t('m20')}
          </button>
        )}
      </Section>
    </div>
  );
}
