/**
 * One result, told in both places a player looks: once on the HUD's result
 * line, and in the bell, which keeps it. For outcomes that are neither an order,
 * a shift grade nor an achievement: a buyer's contract settled, a trial medal, a
 * new era. The words are keys in a catalogue the caller registered with
 * registerAlertCatalog, so both read in the language active when they show.
 *
 * A win is filed as a success (listed, never unread) and rings the cycle bell;
 * anything else is filed as information. Neither type reaches the HUD's notice
 * line, so a result shows once. Silent in benchmark runs; a caller on the tick
 * also skips it during a replay, as celebrateCampaignResults does.
 * Working if one call files one bell row and shows one line.
 */
import { isBenchmarkRuntime } from '../runtime/runtimeMode';
import { alertText, keyedText } from '../i18n/alertCopy';
import type { OperationsWorkspaceTarget } from '../utils/millosNavigation';
import { useGameSimulationStore } from './gameSimulationStore';
import { useUIStore } from './uiStore';

export interface ResultNotice {
  /** The bell keeps one row per id. */
  id: string;
  /** A catalogue registered with registerAlertCatalog. */
  catalog: string;
  /** Keys in it: the HUD's one line, and the bell row's title and message. */
  line: string;
  title: string;
  message: string;
  params?: Record<string, string | number>;
  win?: boolean;
  /** The workspace a press on the HUD line opens. */
  open?: OperationsWorkspaceTarget;
  /** Or the finished work it goes to, by plan id (chronicle/workSites.ts). */
  work?: string;
}

export function announceResult(result: ResultNotice): void {
  if (isBenchmarkRuntime()) return;
  const { catalog, params } = result;
  const copy = { catalog, title: result.title, message: result.message, params };
  const line = { catalog, key: result.line, params };
  useUIStore.getState().addAlert({
    id: result.id,
    type: result.win ? 'success' : 'info',
    ...alertText({ title: '', message: '', copy }),
    timestamp: new Date(),
    acknowledged: false,
    copy,
  });
  useGameSimulationStore.getState().triggerCelebration('result', {
    message: keyedText(line, ''),
    line,
    win: result.win === true,
    open: result.open,
    work: result.work,
  });
}
