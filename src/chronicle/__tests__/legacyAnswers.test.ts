/**
 * CS6 changed what several answers, one card and one policy step say. A save
 * keeps the English it was filed in, so each must still read in Portuguese, as
 * it was: a slower line, which is what that save's player was given (rule 7).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../i18n';
import { localizedNotice } from '../presentation';
import type { ChronicleNotice } from '../types';

const notice = (title: string, body: string, relatedId: string | null): ChronicleNotice => ({
  id: 'notice-7',
  shift: 9,
  kind: 'event',
  title,
  body,
  relatedId,
});

afterEach(() => setLocale('en'));

describe('notices filed while a slower line was the price', () => {
  const answers: Array<[string, string, RegExp]> = [
    [
      'Wet grain at the intake: Blend with stored grain',
      'The wet lots are blended down with drier stored grain; the extra handling slows the line.',
      /reduz o ritmo da linha\.$/,
    ],
    [
      'Specks in the school flour: Tighten the sifter covers',
      'The sifter covers are changed to a closer mesh, at some cost to throughput. (County School Meals +3)',
      /perda de capacidade\. \(.+\+3\)$/,
    ],
    [
      'Pest signs in the bran store: Seal the store in-house',
      'The crew seals the store between runs and the line slows while it is done.',
      /reduz o ritmo durante o serviço\.$/,
    ],
    [
      'Hill farms and valley farms: Give the hill farms priority',
      'The hill farms go first and share their trial data; the bigger valley loads wait.',
      /cargas maiores do vale aguardam\.$/,
    ],
    [
      'Test milling for the college',
      'The agricultural college is trialling new wheat varieties and asks the mill to run its sample lots through the laboratory mill and the main line. The work slows the line for a shift or two. The results come back with the college’s analysis attached.',
      /reduz o ritmo da linha por um ou dois turnos/,
    ],
  ];

  for (const [title, body, expected] of answers)
    it(`reads "${title}" in Portuguese, and as filed in English`, () => {
      const saved = notice(title, body, 'event-5');
      expect(localizedNotice(saved)).toEqual(saved);
      setLocale('pt-BR');
      const local = localizedNotice(saved);
      expect(local.title).not.toBe(saved.title);
      expect(local.body).toMatch(expected);
    });

  it('reads the intake policy as it was carried', () => {
    const effects = ['production x0.97', 'reinvestment -2%'];
    setLocale('pt-BR');
    const read = effects.map(
      (effect) =>
        localizedNotice(
          notice(
            'The assembly carries the intake change',
            `Carried 4 to 1. Intake: contracted growers only (${effect}, quality +1, growers +6 each crop year).`,
            null
          )
        ).body
    );
    expect(read[0]).toContain('produção x0,97, qualidade +1');
    expect(read[1]).toContain('reinvestimento -2%, qualidade +1');
  });
});
