import { translate } from '../i18n';
import { legacyWordingMessages } from './legacyWording.messages';

/**
 * D17: the maize-meal buyer is shown as Community Polenta Kitchen, selling
 * cornmeal (semolina is a durum wheat product; src/stores/customerNames.messages.ts
 * cites the standards). Its Chronicle copy was reworded by these substitutions,
 * old English to new, and nothing else: every event keeps its ids and effects.
 * A notice saved before the rewording holds the old English, so the
 * presentation adapter reads it through `currentWording` first and a saved
 * record is still recognised and translated (rule 7).
 *
 * "Changeover to maize" replaces "Durum on the rolls" and makes no claim about
 * how a grain mills: the choice's wear modifier stands for the changeover.
 */
export const D17_SUBSTITUTIONS: ReadonlyArray<readonly [string, string]> = [
  ['Community Pasta Works', 'Community Polenta Kitchen'],
  ['The pasta works', 'The polenta kitchen'],
  ['the pasta works', 'the polenta kitchen'],
  ['Durum on the rolls', 'Changeover to maize'],
  ['the hard durum is heavier on the rolls', 'the maize run means a changeover on the rolls'],
  ['wants semolina before', 'wants cornmeal before'],
  ['for semolina storage', 'for cornmeal storage'],
  ['granary with semolina', 'granary with cornmeal'],
];

/**
 * English put right on 25 December 2026 (a wrong word, or an "it" with nothing
 * to stand for): the same events and answers, so an older notice reads in the
 * new wording and is still recognised.
 */
export const ENGLISH_CORRECTIONS: ReadonlyArray<readonly [string, string]> = [
  [
    'three shifts: drying the wheat before it is tempered books no energy while it stands.',
    'three shifts: while it stands in the yard, drying the wheat before it is tempered books no energy.',
  ],
  ['haulage discount is paid', 'haulage discount is honoured'],
  ['can also table the motion', 'can also postpone the motion'],
  ['Table the motion', 'Postpone the motion'],
  ['The motion is tabled until', 'The motion is postponed until'],
  ['Members library', 'Members’ library'],
  ['The valley came to call it ', 'The valley came to call the mill '],
  ['shifts, it will act: relationship', 'shifts, the organisation will act: relationship'],
  ['Then it leaves.', 'Then the administrator leaves.'],
  [
    'leaves the step a standing condition needs left to clear.',
    'leaves the step that must be left to clear a standing condition.',
  ],
  ['so its fund was refunded', 'so its cost was refunded'],
  [
    'Beat the federation’s quota, which was raised',
    'Beat the federation’s quota, so it was raised',
  ],
  ['Its buyer copies the federation.', 'The kitchen’s buyer copies the federation in.'],
  ['it tests a batch put through', 'it asks for a batch put through'],
];

/** English saved before a rewording, in the wording the definitions use now. */
export function currentWording(text: string): string {
  let out = text;
  for (const [before, after] of [...D17_SUBSTITUTIONS, ...ENGLISH_CORRECTIONS])
    out = out.split(before).join(after);
  return out;
}

/**
 * Answers whose effect changed, with the result they had in older saves (review
 * 2, finding 5). Unlike D17's rewording, these are not the same event told in
 * new words: before plan item 7.7 the hired dryer lifted the wet-year penalty,
 * and a save from then must still say so. So the record is shown as written,
 * translated from its own wording, and the quiz grades a ruling on the result
 * its save records.
 */
const LEGACY_RESULTS: Readonly<
  Record<string, Readonly<Record<string, keyof typeof legacyWordingMessages.en>>>
> = {
  'evt-wet-intake': { dryer: 'wetIntakeDryer', blend: 'wetIntakeBlend' },
  'evt-school-specks': { tighten: 'schoolSpecksTighten' },
  'evt-pest-sign': { 'in-house': 'pestSignInHouse' },
  'evt-growers-weighbridge': { hill: 'weighbridgeHill' },
};

const saved = (key: keyof typeof legacyWordingMessages.en) => ({
  raw: legacyWordingMessages.en[key],
  local: translate(legacyWordingMessages, key),
});

/** An answer's older results, as saved (English) and in the language shown now. */
export function legacyResults(
  eventId: string,
  choiceId: string
): Array<{ raw: string; local: string }> {
  const key = LEGACY_RESULTS[eventId]?.[choiceId];
  return key ? [saved(key)] : [];
}

/** An event's card as older saves filed it, where its text has changed since. */
export function legacyEventTexts(eventId: string): Array<{ raw: string; local: string }> {
  return eventId === 'evt-college-test-milling' ? [saved('collegeTestMillingText')] : [];
}

/** A policy step's effect as older saves filed it, where the step has changed since. */
export function legacyRungEffects(
  ladder: string,
  rung: number
): Array<{ raw: string; local: string }> {
  return ladder === 'intake' && rung === 2 ? [saved('intakeContractedEffect')] : [];
}
