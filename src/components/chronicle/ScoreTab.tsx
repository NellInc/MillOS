import { localizedMillCharacter } from '../../chronicle/record';
import { epilogueSlides } from '../../chronicle/epilogue';
import { readCharterChoice } from '../../chronicle/valley';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import {
  challengeBlockReason,
  RECOVERY_CHALLENGE_TARGET_KG,
  RECOVERY_CHALLENGE_WINDOW_MINUTES,
} from '../../simulation/operationsPlay';
import { messages as overviewMessages } from './ChronicleOverview.messages';
import { getTrials, MEDAL_POINTS } from '../../chronicle/trials';
import { trialsFor } from '../../chronicle/schedule';
import { formatGrouped, useT } from '../../i18n';
import { messages } from './ScoreTab.messages';
import { useEffect, useRef, useState } from 'react';
import { currentScore, type ChronicleState } from '../../chronicle/engine';
import { gradeSetback, RANKS } from '../../chronicle/scoring';
import { useChronicleStore } from '../../stores/chronicleStore';
import { chroniclePictureWords } from '../../utils/pictureWords';
import { ResultPictureButton } from '../ui-new/ResultPictureButton';
import {
  ConductSection,
  CopyValleyLink,
  EpilogueList,
  medalClass,
  medalKey,
  MedalTag,
  useRankLabel,
} from './results';
import { resultsMessages } from './results.messages';
import { BUTTON, CHIP, ProgressBar, Section } from './shared';

export function ScoreTab({ state }: { state: ChronicleState }) {
  const t = useT(messages);
  const overview = useT(overviewMessages);
  const results = useT(resultsMessages);
  const rankOf = useRankLabel();
  const available = useOperationsCampaignStore(
    (s) =>
      state.status === 'active' && state.challengeMedals.length === 0 && !challengeBlockReason(s)
  );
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
  const rankLabel = rankOf(score.rank);
  const currentRankIndex = RANKS.findIndex((entry) => entry.title === score.rank);
  const currentRankMin = currentRankIndex >= 0 ? RANKS[currentRankIndex].min : 0;
  const nextRank =
    currentRankIndex >= 0 && currentRankIndex + 1 < RANKS.length
      ? RANKS[currentRankIndex + 1]
      : null;
  const nextRankLabel = nextRank ? rankOf(nextRank.title) : null;
  const choice = readCharterChoice(state.charter);
  const bronzeTotal = formatGrouped(score.total + MEDAL_POINTS.bronze);
  const replay =
    score.challenges === 0
      ? t('replayChallenge', { total: bronzeTotal })
      : state.trials.some((trial) => trial.id === 'inspection' && trial.phase === 'failed')
        ? t('replayInspection')
        : state.wetPromise
          ? t(state.wetPromise.route === 'meters' ? 'replayDry' : 'replayMeters')
          : state.charter?.mode === 'historical'
            ? t('replayWet')
            : t(state.charter?.length === 'short' ? 'replayFull' : 'replayShort');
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
            <div className="flex items-baseline justify-between gap-2 text-[0.6875rem] tabular-nums text-slate-300">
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
        {available && (
          <p className="mt-2 text-xs leading-5 text-amber-200">
            {t('challenge', {
              total: bronzeTotal,
              hours: RECOVERY_CHALLENGE_WINDOW_MINUTES / 60,
              kg: formatGrouped(RECOVERY_CHALLENGE_TARGET_KG),
            })}
          </p>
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

      <ConductSection state={state} />

      {state.status === 'ended' && (
        <Section title={t('m12')}>
          <EpilogueList slides={epilogueSlides(state)} />
          <p className="mt-2 text-sm text-cyan-200">{replay}</p>
          <ResultPictureButton
            kind="chronicle"
            words={() =>
              chroniclePictureWords(
                state,
                results('scoreAndRank', { score: formatGrouped(score.total), rank: rankLabel })
              )
            }
            className={`${BUTTON} mt-2 flex w-full items-center justify-center gap-2`}
          />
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
                    <MedalTag medal={progress.medal} />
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
          {state.wetPromise && (
            <p className="mt-2 text-xs leading-5 text-cyan-200">
              {overview(state.wetPromise.route === 'meters' ? 'wetMeters' : 'wetDry', {
                kg: formatGrouped(Math.round(state.wetPromise.kg)),
                shift: state.wetPromise.shift,
              })}
            </p>
          )}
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
        {state.charter && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-auto tabular-nums text-white">
              {results('valleyNumbered', { number: String(state.charter.seed) })}
            </span>
            {choice && <CopyValleyLink seed={state.charter.seed} choice={choice} />}
          </div>
        )}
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
