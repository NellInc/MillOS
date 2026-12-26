/** Finished chronicles on the charter screen (CS2), latest first. */
import type { KeptChronicle } from '../../chronicle/keptChronicles';
import { getCharterColumns, UNSTORED_CHOICES } from '../../chronicle/charter';
import { getEras } from '../../chronicle/plans';
import { CHARACTERS, localizedCharacterTitle } from '../../chronicle/record';
import { chronicleShifts } from '../../chronicle/schedule';
import { getTrials } from '../../chronicle/trials';
import { formatGrouped, upperFirst, useT } from '../../i18n';
import { resultsMessages } from './results.messages';
import { EpilogueList, MedalTag, useRankLabel } from './results';
import { BUTTON, Section, plural } from './shared';

export function KeptChronicles({
  kept,
  onUseValley,
}: {
  kept: readonly KeptChronicle[];
  onUseValley: (entry: KeptChronicle) => void;
}) {
  const t = useT(resultsMessages);
  const rankLabel = useRankLabel();
  if (!kept.length) return null;
  const columns = getCharterColumns();
  const eras = getEras();
  const trials = getTrials();
  return (
    <Section title={t('finished')}>
      <ul className="space-y-2">
        {kept
          .map((entry, index) => {
            const medals = [
              ...entry.medals.map(({ trial, medal }) => ({
                label: trials.find((definition) => definition.id === trial)?.title ?? trial,
                medal,
              })),
              ...entry.recoveryMedals.map((medal) => ({ label: t('recoveryChallenge'), medal })),
            ];
            return (
              <li key={index} className="rounded-lg border border-slate-700">
                <details>
                  <summary className="min-h-11 cursor-pointer rounded-lg px-3 py-2 text-xs leading-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
                    <span className="text-sm font-semibold text-white">
                      {upperFirst(localizedCharacterTitle(CHARACTERS[entry.character]))}
                    </span>
                    <span className="block tabular-nums text-cyan-200">
                      {t('scoreAndRank', {
                        score: formatGrouped(entry.score),
                        rank: rankLabel(entry.rank),
                      })}
                    </span>
                    <span className="block tabular-nums text-slate-300">
                      {t('keptFacts', {
                        valley: t('valleyNumbered', { number: String(entry.seed) }),
                        shifts: plural(chronicleShifts(entry.charter), 'shift'),
                        era: eras.find((era) => era.id === entry.era)?.label ?? entry.era,
                      })}
                    </span>
                  </summary>
                  <div className="space-y-3 px-3 pb-3">
                    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-200">
                      {columns.map((column) => {
                        const id = { ...UNSTORED_CHOICES, ...entry.charter }[column.key];
                        return (
                          <li key={column.key}>
                            {column.options.find((option) => option.id === id)?.label ?? id}
                          </li>
                        );
                      })}
                    </ul>
                    {medals.length > 0 && (
                      <ul className="space-y-1 text-xs">
                        {medals.map(({ label, medal }, row) => (
                          <li key={row} className="flex items-center justify-between gap-2">
                            <span className="text-white">{label}</span>
                            <MedalTag medal={medal} />
                          </li>
                        ))}
                      </ul>
                    )}
                    <EpilogueList slides={entry.epilogue} />
                    <button type="button" className={BUTTON} onClick={() => onUseValley(entry)}>
                      {t('useValley')}
                    </button>
                  </div>
                </details>
              </li>
            );
          })
          .reverse()}
      </ul>
    </Section>
  );
}
