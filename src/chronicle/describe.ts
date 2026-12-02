import { createTranslator, getLocale, formatGrouped, formatFixed } from '../i18n';
import { describeMessages } from './describe.messages';
import { getFronts } from './longNight';
import { getForecasts } from './forecasts';
import { localizedMarkLabel, localizedPartyName } from './record';
/**
 * Plain-language effect text, so every choice shows what it does on its own
 * button (Predynastic Egypt's choice hints) rather than in helper text.
 */
import { INCIDENT_DEFINITIONS } from '../stores/operationsCampaignStore';
import { incidentTitle } from '../stores/incidentText';
import { SUSPENSION_CUSTOMER_DELTA } from './certifier';
import { EVENT_DECK } from './eventDeck';
import { FORECASTS } from './forecasts';
import { FRONTS } from './longNight';
import { MARKS, partyName } from './record';
import type {
  ChronicleEventChoice,
  ChronicleEventDefinition,
  ChronicleEventEffect,
  ForecastKind,
  ModifierValues,
} from './types';

function signed(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe > 0 ? '+' : ''}${safe}`;
}

/** Standing moves in hundredths of a point, as Castles II's plot variables do. */
export function signedHundredths(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe > 0 ? '+' : '-'}${formatFixed(Math.abs(safe) / 100, 2, 'en')}`;
}

export function describeModifier(values: ModifierValues): string[] {
  const parts: string[] = [];
  if (values.production !== undefined) parts.push(`production x${values.production}`);
  if (values.energy !== undefined) parts.push(`energy x${values.energy}`);
  if (values.wear !== undefined) parts.push(`wear x${values.wear}`);
  if (values.qualityPenalty) parts.push(`quality ${signed(-values.qualityPenalty)}`);
  if (values.reinvestment)
    parts.push(`reinvestment ${signed(Math.round(values.reinvestment * 100))}%`);
  if (values.forecastChance)
    parts.push(`forecasts ${signed(Math.round(values.forecastChance * 100))} points`);
  if (values.upkeep !== undefined) parts.push(`upkeep x${values.upkeep}`);
  // Zero is said as the fact ("x0" read as a misprint, seen in pt-BR).
  if (values.dryingEnergy === 0) parts.push('drying books no energy');
  else if (values.dryingEnergy !== undefined) parts.push(`drying energy x${values.dryingEnergy}`);
  return parts;
}

export function describeEffect(
  effect: ChronicleEventEffect,
  /** A suspended mill's standing does not move, so its button names no change. */
  context: {
    suspended?: boolean;
    resolveRuling?: (
      event: ChronicleEventDefinition,
      conventional: ChronicleEventChoice
    ) => ChronicleEventChoice;
  } = {}
): string {
  const parts: string[] = [];
  if (effect.fund) parts.push(`fund ${signed(effect.fund)}`);
  if (effect.knowHow) parts.push(`know-how ${signed(effect.knowHow)}`);
  if (effect.modifier) {
    const { shifts, ...values } = effect.modifier;
    const text = describeModifier(values);
    if (text.length)
      parts.push(`${text.join(', ')} for ${shifts} ${shifts === 1 ? 'shift' : 'shifts'}`);
  }
  const deltas = !effect.relationship
    ? []
    : Array.isArray(effect.relationship)
      ? effect.relationship
      : [effect.relationship];
  for (const { customer, delta } of deltas) {
    const name = customer === 'all' ? 'all customers' : partyName(customer);
    parts.push(`${name} ${signed(delta)}`);
  }
  if (effect.standing && !context.suspended)
    parts.push(`standing ${signedHundredths(effect.standing)}`);
  // What a mark does at once is shown; what it leads to later is the record's to tell.
  for (const id of effect.marks ?? []) {
    const mark = Object.prototype.hasOwnProperty.call(MARKS, id) ? MARKS[id] : undefined;
    if (!mark) continue;
    for (const prepare of mark.prepares ?? []) {
      if (Object.prototype.hasOwnProperty.call(FRONTS, prepare.front)) {
        parts.push(`prepares ${FRONTS[prepare.front].subject} for the long night`);
      }
    }
    for (const [kind, relief] of Object.entries(mark.forecastRelief ?? {})) {
      if (Object.prototype.hasOwnProperty.call(FORECASTS, kind)) {
        parts.push(
          `${FORECASTS[kind as ForecastKind].title.toLowerCase()} -${Math.round((relief ?? 0) * 100)} points`
        );
      }
    }
  }
  if (effect.suspend)
    parts.push(`approval suspended; all customers ${signed(SUSPENSION_CUSTOMER_DELTA)}`);
  if (effect.reinstate) parts.push('approval restored');
  if (effect.resolveChain?.length) {
    const rulings = effect.resolveChain
      .map((id) => {
        const event = EVENT_DECK.find((candidate) => candidate.id === id);
        const conventional = event?.choices.find((c) => c.id === event.defaultChoiceId);
        const choice =
          event && conventional && context.resolveRuling
            ? context.resolveRuling(event, conventional)
            : conventional;
        // Each case's default is itself a hand-over, so name the ruling by its record entry.
        const markId = choice?.effect.marks?.[0];
        const label =
          markId && Object.prototype.hasOwnProperty.call(MARKS, markId)
            ? MARKS[markId].label
            : null;
        return label ? label.charAt(0).toLowerCase() + label.slice(1) : null;
      })
      .filter(Boolean);
    parts.push(`the AI partner rules the rest${rulings.length ? `: ${rulings.join(', ')}` : ''}`);
  }
  if (effect.treatCrop) parts.push('treats this crop year');
  if (
    effect.incident &&
    Object.prototype.hasOwnProperty.call(INCIDENT_DEFINITIONS, effect.incident)
  )
    parts.push(`raises: ${INCIDENT_DEFINITIONS[effect.incident].title.toLowerCase()}`);
  if (effect.closeInspection) parts.push('closes the inspection');
  return parts.join('; ');
}

export function localizedDescribeModifier(values: ModifierValues): string[] {
  const t = createTranslator(describeMessages, getLocale());
  const parts: string[] = [];
  if (values.production !== undefined)
    parts.push(t('m0', { value: formatGrouped(values.production) }));
  if (values.energy !== undefined) parts.push(t('m1', { value: formatGrouped(values.energy) }));
  if (values.wear !== undefined) parts.push(t('m2', { value: formatGrouped(values.wear) }));
  if (values.qualityPenalty)
    parts.push(t('m3', { value: localizedSigned(-values.qualityPenalty) }));
  if (values.reinvestment)
    parts.push(t('m4', { value: localizedSigned(Math.round(values.reinvestment * 100)) }));
  if (values.forecastChance)
    parts.push(t('m5', { value: localizedSigned(Math.round(values.forecastChance * 100)) }));
  if (values.upkeep !== undefined) parts.push(t('m6', { value: formatGrouped(values.upkeep) }));
  if (values.dryingEnergy === 0) parts.push(t('m23'));
  else if (values.dryingEnergy !== undefined)
    parts.push(t('m22', { value: formatGrouped(values.dryingEnergy) }));
  return parts;
}

export function localizedDescribeEffect(
  effect: ChronicleEventEffect,
  /** A suspended mill's standing does not move, so its button names no change. */
  context: {
    suspended?: boolean;
    resolveRuling?: (
      event: ChronicleEventDefinition,
      conventional: ChronicleEventChoice
    ) => ChronicleEventChoice;
  } = {}
): string {
  const t = createTranslator(describeMessages, getLocale());
  const parts: string[] = [];
  if (effect.fund) parts.push(t('m7', { value: localizedSigned(effect.fund) }));
  if (effect.knowHow) parts.push(t('m8', { value: localizedSigned(effect.knowHow) }));
  if (effect.modifier) {
    const { shifts, ...values } = effect.modifier;
    const text = localizedDescribeModifier(values);
    if (text.length)
      parts.push(
        t('m9', {
          effects: text.join(', '),
          shifts: formatGrouped(shifts),
          unit: shifts === 1 ? t('m10') : t('m11'),
        })
      );
  }
  const changes = localizedEffectChanges(effect, context);
  if (changes) parts.push(changes);
  // What a mark does at once is shown; what it leads to later is the record's to tell.
  let cachedFronts: ReturnType<typeof getFronts> | null = null;
  let cachedForecasts: ReturnType<typeof getForecasts> | null = null;
  for (const id of effect.marks ?? []) {
    const mark = Object.prototype.hasOwnProperty.call(MARKS, id) ? MARKS[id] : undefined;
    if (!mark) continue;
    for (const prepare of mark.prepares ?? []) {
      cachedFronts ??= getFronts();
      if (Object.prototype.hasOwnProperty.call(cachedFronts, prepare.front)) {
        parts.push(t('m14', { front: cachedFronts[prepare.front].subject }));
      }
    }
    for (const [kind, relief] of Object.entries(mark.forecastRelief ?? {})) {
      cachedForecasts ??= getForecasts();
      if (Object.prototype.hasOwnProperty.call(cachedForecasts, kind)) {
        parts.push(
          t('m15', {
            forecast: cachedForecasts[kind as ForecastKind].title.toLowerCase(),
            value: formatGrouped(Math.round((relief ?? 0) * 100)),
          })
        );
      }
    }
  }
  if (effect.suspend) parts.push(t('m16', { value: localizedSigned(SUSPENSION_CUSTOMER_DELTA) }));
  if (effect.reinstate) parts.push(t('m17'));
  if (effect.resolveChain?.length) {
    const rulings = effect.resolveChain
      .map((id) => {
        const event = EVENT_DECK.find((candidate) => candidate.id === id);
        const conventional = event?.choices.find((c) => c.id === event.defaultChoiceId);
        const choice =
          event && conventional && context.resolveRuling
            ? context.resolveRuling(event, conventional)
            : conventional;
        // Each case's default is itself a hand-over, so name the ruling by its record entry.
        const label = choice?.effect.marks?.[0] ? localizedMarkLabel(choice.effect.marks[0]) : null;
        return label ? label.charAt(0).toLowerCase() + label.slice(1) : null;
      })
      .filter(Boolean);
    parts.push(t('m18', { rulings: rulings.length ? `: ${rulings.join(', ')}` : '' }));
  }
  if (effect.treatCrop) parts.push(t('m19'));
  if (effect.incident)
    parts.push(
      t('m20', {
        incident: incidentTitle(
          { kind: effect.incident, title: effect.incident.replace(/_/g, ' ') },
          getLocale()
        ).toLowerCase(),
      })
    );
  if (effect.closeInspection) parts.push(t('m21'));
  return parts.join('; ');
}

/** The organisation, customer and standing changes alone, as the button shows them. */
export function localizedEffectChanges(
  effect: ChronicleEventEffect,
  context: { suspended?: boolean } = {}
): string {
  const t = createTranslator(describeMessages, getLocale());
  const parts: string[] = [];
  const deltas = !effect.relationship
    ? []
    : Array.isArray(effect.relationship)
      ? effect.relationship
      : [effect.relationship];
  for (const { customer, delta } of deltas) {
    const name = customer === 'all' ? t('m12') : localizedPartyName(customer);
    parts.push(`${name} ${localizedSigned(delta)}`);
  }
  if (effect.standing && !context.suspended)
    parts.push(t('m13', { value: localizedSignedHundredths(effect.standing) }));
  return parts.join('; ');
}

/**
 * Everything a result notice names in brackets: the changes above, then a
 * suspension (not repeated on a mill already suspended) or a reinstatement.
 * The localized side of the engine's `effectChanges`.
 */
export function localizedResultChanges(
  effect: ChronicleEventEffect,
  context: { suspended?: boolean } = {}
): string {
  const t = createTranslator(describeMessages, getLocale());
  const parts = [localizedEffectChanges(effect, context)].filter(Boolean);
  if (effect.suspend && !context.suspended)
    parts.push(t('m16', { value: localizedSigned(SUSPENSION_CUSTOMER_DELTA) }));
  if (effect.reinstate) parts.push(t('m17'));
  return parts.join('; ');
}

export function localizedSignedHundredths(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe > 0 ? '+' : '-'}${formatFixed(Math.abs(safe) / 100, 2)}`;
}
function localizedSigned(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe > 0 ? '+' : ''}${formatGrouped(safe)}`;
}
