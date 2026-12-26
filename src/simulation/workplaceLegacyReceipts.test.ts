import { afterEach, describe, expect, it } from 'vitest';
import { setLocale, type Locale } from '../i18n';
import { displayEventDetail } from './bilateralWorkplace';
import { bilateralWorkplaceMessages } from './bilateralWorkplace.messages';
import { restoreRelationshipEvents } from './workplaceCampaign';
import { workplaceCampaignMessages } from './workplaceCampaign.messages';
import { LEGACY_PT_RECEIPT_FUNCTIONS, LEGACY_PT_RECEIPTS } from './workplaceLegacyReceipts';

// A season saved in Portuguese before 25 December 2026 holds its receipts in
// the words of that day. They must still be found, in either language.
const catalogs = { workplace: bilateralWorkplaceMessages, campaign: workplaceCampaignMessages };
const textOf = (table: keyof typeof catalogs, locale: Locale, key: string) =>
  (catalogs[table][locale] as Record<string, unknown>)[key] as string;
/** The words around the placeholders, ids and numbers aside. */
const literal = (text: string) =>
  text
    .replace(/^\{\w+\}: /, '')
    .split(/\{\w+\}/)
    .map((part) => part.trim())
    .filter((part) => part.length > 3);
const recorded = (text: string) =>
  text
    .replace('{id}', 'briefing')
    .replace('{episode}', 'ordinary')
    .replace('{reason}', 'A carga direta de expedição não está disponível.')
    .replace(/\{\w+\}/g, '12');

describe('receipts recorded in earlier Portuguese', () => {
  afterEach(() => setLocale('en'));

  it.each(['pt-BR', 'en'] as const)('are shown in the words of today in %s', (locale) => {
    setLocale(locale);
    for (const table of ['workplace', 'campaign'] as const)
      for (const [key, old] of LEGACY_PT_RECEIPTS[table]) {
        const now = textOf(table, locale, key);
        expect(now, key).toBeTypeOf('string');
        expect(textOf(table, 'pt-BR', key), key).not.toBe(old);
        const shown = displayEventDetail(recorded(old));
        for (const part of literal(now)) expect(shown, key).toContain(part);
      }
  });

  it('finds the receipts a function wrote', () => {
    const chair = LEGACY_PT_RECEIPT_FUNCTIONS.evChairBallot({ candidate: 'quality' });
    const resolved = LEGACY_PT_RECEIPT_FUNCTIONS.objectionResolution({
      actor: 'mind',
      kind: 'authority',
    });
    expect(displayEventDetail(chair)).toBe('Recorded one replaceable member ballot for quality.');
    expect(displayEventDetail(resolved)).toMatch(/^The mind role reviewed the authority boundary/);
    setLocale('pt-BR');
    const raised = LEGACY_PT_RECEIPT_FUNCTIONS.evObjection({ kind: 'rest' });
    expect(displayEventDetail(raised)).toMatch(/^Levantou uma objeção sobre descanso;/);
    expect(displayEventDetail(chair)).toContain('em favor da função de qualidade');
    expect(displayEventDetail(resolved)).toMatch(/^A função do assessor revisou/);
  });

  it('keeps the season record of a surplus and a refusal when a save is restored', () => {
    const old = new Map(LEGACY_PT_RECEIPTS.workplace);
    const events = [
      ['members', 'surplus-left', 'evSurplusLeft'],
      ['maintenance', 'surplus-need', 'needMaintenanceMet'],
      ['maintenance', 'authored-refusal', 'declineCoverMaintenance'],
    ].map(([actorId, kind, key], i) => ({
      id: `e-${i + 1}`,
      minute: 90,
      actorId,
      kind,
      detail: old.get(key)!,
    }));
    setLocale('pt-BR');
    expect(restoreRelationshipEvents(events as never).map((event) => event.detail)).toEqual([
      bilateralWorkplaceMessages['pt-BR'].evSurplusLeft,
      bilateralWorkplaceMessages['pt-BR'].needMaintenanceMet,
      bilateralWorkplaceMessages['pt-BR'].declineCoverMaintenance,
    ]);
  });
});
