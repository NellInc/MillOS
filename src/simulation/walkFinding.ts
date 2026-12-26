import { createTranslator, formatFixed, getLocale, type Locale } from '../i18n';
import { walkShiftMessages } from '../stores/walkShift.messages';
import { millOfTag, millTagName } from './millRound';

/**
 * What a shift on foot found: two readings of one instrument, and of the one
 * beside it. Kept as tags and numbers, never as a sentence, so it reads in the
 * language of whoever reads it later. The card shown at home, the logbook and
 * the shift review all word it here.
 */
export const predictions = ['higher', 'same', 'lower'] as const;
export type Prediction = (typeof predictions)[number];
export interface PairedReading {
  tagId: string;
  unit: string;
  before: number;
  after: number;
}
export interface WalkFinding extends PairedReading {
  site: 'mill' | 'desk';
  paired?: PairedReading;
  prediction?: Prediction;
}

// Match the console's displayed precision, including comma-decimal locales.
export function readingDirection(before: number, after: number): Prediction {
  const delta = Number(formatFixed(after, 2, 'en')) - Number(formatFixed(before, 2, 'en'));
  return delta > 0 ? 'higher' : delta < 0 ? 'lower' : 'same';
}

/** What the two readings of a mill's feed and motor suggest checking next. */
export function feedAdvice(
  tag: string,
  before: number,
  after: number,
  pair?: WalkFinding['paired'],
  locale: Locale = getLocale()
): string | undefined {
  const mill = millOfTag(tag);
  if (!mill) return;
  const feed = `${millTagName(mill)}.FT001.PV`;
  const motor = `${millTagName(mill)}.IT001.PV`;
  const t = createTranslator(walkShiftMessages, locale);
  const primary = { tagId: tag, before, after };
  const flow = tag === feed ? primary : pair?.tagId === feed ? pair : undefined;
  if (!flow) return;
  const current = tag === motor ? primary : pair?.tagId === motor ? pair : undefined;
  if (flow.before > 0 && flow.after === 0) return t('stoppedFeed');
  if (flow.before === 0 && flow.after > 0) return t('returnedFeed');
  if (!current || flow.after <= 0 || flow.before <= 0) return;
  const change = readingDirection(flow.before, flow.after);
  if (readingDirection(current.before, current.after) === 'higher') {
    if (change === 'lower') return t('opposed');
    if (change === 'same') return t('loadRise');
  }
}

export function findingLine(f: WalkFinding, locale: Locale = getLocale()): string {
  const outcome = readingDirection(f.before, f.after);
  const t = createTranslator(walkShiftMessages, locale);
  const lines = [
    t('readings', {
      site: t(f.site),
      tag: f.tagId,
      unit: f.unit,
      before: formatFixed(f.before, 2, locale),
      after: formatFixed(f.after, 2, locale),
    }),
  ];
  const other = f.paired;
  if (other)
    lines.push(
      t('paired', {
        tag: other.tagId,
        before: formatFixed(other.before, 2, locale),
        after: formatFixed(other.after, 2, locale),
        unit: other.unit,
      })
    );
  const advice = feedAdvice(f.tagId, f.before, f.after, other, locale);
  if (advice) lines.push(advice);
  if (f.prediction)
    lines.push(
      t(f.prediction === outcome ? 'matched' : 'unexpected', {
        guess: t(f.prediction),
        result: t(outcome),
      })
    );
  return lines.join(' ');
}

function reading(value: unknown): PairedReading | null {
  if (!value || typeof value !== 'object') return null;
  const { tagId, unit, before, after } = value as Partial<PairedReading>;
  if (typeof tagId !== 'string' || !tagId || typeof unit !== 'string') return null;
  if (!Number.isFinite(before) || !Number.isFinite(after)) return null;
  return { tagId, unit, before: before!, after: after! };
}

/** A finding read back from a save; null for anything that is not one. */
export function readWalkFinding(value: unknown): WalkFinding | null {
  const own = reading(value);
  if (!own) return null;
  const { site, paired, prediction } = value as Partial<WalkFinding>;
  if (site !== 'mill' && site !== 'desk') return null;
  const other = reading(paired);
  return {
    ...own,
    site,
    ...(other ? { paired: other } : {}),
    ...(predictions.includes(prediction as Prediction) ? { prediction } : {}),
  };
}

/** A saved finding in words; null when this build cannot read it. */
export function walkFindingText(value: unknown, locale: Locale): string | null {
  const finding = readWalkFinding(value);
  return finding && findingLine(finding, locale);
}
