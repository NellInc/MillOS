/**
 * A finished work (GW8), a trial medal and a new era, told where a player looks
 * (CS1): one line on the HUD and one bell row each. Read from the Chronicle
 * before and after a shift close, so the engine's state and commands stay as
 * they were, and only a close tells anything: a load, a signing or a replay
 * never does.
 */
import type { ChronicleState } from '../chronicle/engine';
import { improvementById } from '../chronicle/plans';
import { MEDAL_KNOW_HOW } from '../chronicle/trials';
import { workSite, worksFinishedBetween } from '../chronicle/workSites';
import { registerAlertCatalog } from '../i18n/alertCopy';
import { chronicleResultMessages } from './chronicleResults.messages';
import { announceResult } from './resultNotice';

const CATALOG = 'chronicleResults';
registerAlertCatalog(CATALOG, chronicleResultMessages);

export function announceChronicleResults(before: ChronicleState, after: ChronicleState): void {
  const seed = after.charter?.seed ?? 0;
  for (const { id, shift } of worksFinishedBetween(before, after))
    announceResult({
      id: `chronicle-work-${seed}-${id}`,
      catalog: CATALOG,
      line: 'work',
      title: 'work',
      message: 'workMessage',
      params: { work: id, shift: shift ?? after.shift, upkeep: improvementById(id)?.upkeep ?? 0 },
      win: true,
      // One with nothing to go and see opens the Chronicle, which lists it.
      ...(workSite(id) ? { work: id } : { open: 'chronicle' as const }),
    });
  for (const { id, phase, medal } of after.trials) {
    if (phase !== 'passed' || !medal) continue;
    if (before.trials.some((trial) => trial.id === id && trial.phase === 'passed')) continue;
    announceResult({
      id: `chronicle-medal-${seed}-${id}`,
      catalog: CATALOG,
      line: 'medal',
      title: 'medal',
      message: 'medalMessage',
      params: { trial: id, medal, knowHow: MEDAL_KNOW_HOW[medal] },
      win: true,
      open: 'chronicle',
    });
  }
  if (after.era !== before.era)
    announceResult({
      id: `chronicle-era-${seed}-${after.era}`,
      catalog: CATALOG,
      line: 'era',
      title: 'era',
      message: 'eraMessage',
      params: { era: after.era },
      open: 'chronicle',
    });
}
