import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_CHARTER } from '../../chronicle/charter';
import { createInitialState, type ChronicleState } from '../../chronicle/engine';
import { CHARACTERS, localizedCharacterTitle } from '../../chronicle/record';
import { RANKS } from '../../chronicle/scoring';
import { useRankLabel } from '../../components/chronicle/results';
import { resultsMessages } from '../../components/chronicle/results.messages';
import { createTranslator, setLocale, translate } from '../../i18n';
import type { ProposalRecord } from '../../simulation/shiftReview';
import { CUSTOMER_DISPLAY_KEYS } from '../../stores/customerNames';
import type { ShiftCampaignReport } from '../../stores/operationsCampaignStore';
import type { PartnerProposal } from '../../simulation/partnerProposals';
import { chroniclePictureWords, pictureText, shiftPictureWords } from '../pictureWords';
import { pictureWordsMessages } from '../pictureWords.messages';
import {
  layoutPicture,
  paintPicture,
  PICTURE_COLOURS,
  PICTURE_MIN_HEIGHT,
  PICTURE_STYLES,
  PICTURE_WIDTH,
  pictureFont,
  type Measure,
} from '../resultPicture';

const mark = (id: string, shift: number, actor = 'player') => [
  id,
  { id, shift, eventId: 'event', choiceId: 'choice', actor },
];
const ended = (actor = 'player') =>
  ({
    ...createInitialState(),
    status: 'ended',
    shift: 27,
    era: 'village',
    charter: { ...DEFAULT_CHARTER, length: 'short', seed: 21 },
    marks: Object.fromEntries([
      mark('grower-advanced', 4, actor),
      mark('granary-village', 8, actor),
      mark('haulier-sheltered', 15, actor),
    ]),
  }) as unknown as ChronicleState;

const order = (id: string, customer: string, completedAtMinute: number | null) => ({
  id,
  customer,
  requiredKg: 6000,
  shippedKg: 6000,
  dueAtMinute: 400,
  completedAtMinute,
  qualityFailureKg: 0,
});
const shift = (changes: Partial<ShiftCampaignReport> = {}): ShiftCampaignReport => ({
  id: 'report',
  shiftKey: 'day-2-morning',
  shiftLabel: 'Morning',
  startedAtMinute: 0,
  endedAtMinute: 480,
  metrics: {
    revenue: 12000,
    energyCost: 900,
    automationCost: 200,
    wasteCost: 100,
    maintenanceCost: 300,
    demurrageCost: 0,
    latePenalties: 0,
    grainCost: 2300,
    dispatchedKg: 15600,
    qualityFailureKg: 0,
    incidentsResolved: 0,
    automaticActions: 0,
    commitmentMinutes: 480,
  },
  completedOrderIds: [],
  openRisks: [],
  grade: 'B',
  summary: '',
  orderOutcomes: [
    order('1', "Riverside Bakers' Cooperative", 300),
    order('2', 'Community Pasta Works', 350),
    order('3', 'County School Meals', 420),
  ],
  choices: [],
  proposals: [],
  ...changes,
});
const priced = (currency: number, net?: number) => ({
  currency,
  parts: {},
  kg: 0,
  minutes: null,
  quality: null,
  gradeRisk: false,
  ...(net === undefined ? {} : { net }),
});
/** The player let the next orders wait; an hour on, taking them would have been better. */
const waited = (decidedBy = 'operator') =>
  ({
    id: 'waited',
    kind: 'commitment',
    facts: { programmeNumber: 4 },
    resolution: { optionId: 'wait', decidedBy, atMinute: 100, ran: true },
    comparison: {
      atMinute: 160,
      prices: [
        { id: 'take', price: priced(0, 1240) },
        { id: 'wait', price: priced(0, 0) },
      ],
      chosenOptionId: 'wait',
      bestOptionId: 'take',
    },
  }) as unknown as ProposalRecord;

beforeEach(() => setLocale('en'));
afterEach(() => setLocale('en'));

describe('the words of an ended Chronicle', () => {
  it('says what it is, what the valley called the mill, and what came of the player’s choices', () => {
    const words = chroniclePictureWords(ended(), 'Score 31, as wise as a millwright of renown');
    expect(words.intro).toBe('A game about a flour mill run with an AI partner');
    expect(words.headline).toBe('The Valley’s Mill');
    expect(words.lines).toEqual([
      'What the valley called it after 27\u00a0shifts',
      'Score 31, as wise as a millwright of renown',
    ]);
    expect(words.heading).toBe('The player’s choices');
    expect(words.deeds).toHaveLength(3);
    expect(words.deeds[0].did).toBe('Advanced the hail-struck farm next year’s contract');
    expect(words.deeds[0].then).toMatch(/repaid its advance/);
  });

  it('says the same in Brazilian Portuguese', () => {
    setLocale('pt-BR');
    const words = chroniclePictureWords(ended(), 'Pontuação 31');
    expect(words.intro).toBe('Um jogo sobre um moinho e seu parceiro de IA');
    expect(words.headline).toBe('O Moinho do Vale');
    expect(words.lines[0]).toBe('Como o vale o chamava após 27\u00a0turnos');
    expect(words.heading).toBe('As escolhas de quem jogou');
    expect(words.deeds[0].did).toMatch(/^Adiantou à fazenda/);
    expect(words.deeds[0].then).toMatch(/quitou o adiantamento/);
  });

  it('credits the partner, and no player, where the partner made every ruling', () => {
    const words = chroniclePictureWords(ended('ai-partner'), 'Score 31');
    expect(words.heading).toBeUndefined();
    expect(words.deeds[0].did).toMatch(/^The AI partner made every one/);
    expect(pictureText(words)).not.toMatch(/player/i);
  });
});

describe('the words of a closed shift', () => {
  it('tells a decision that turned out worse than the other answer', () => {
    const words = shiftPictureWords(shift({ proposals: [waited()] }));
    expect(words.headline).toBe('15,600\u00a0kg delivered');
    expect(words.lines).toEqual([
      '3\u00a0orders for 3\u00a0buyers, 1\u00a0late',
      'Day\u00a03, morning\u00a0shift\u00a0· Grade\u00a0B\u00a0· £8,200 made after costs',
    ]);
    expect(words.heading).toBe('The player’s choices');
    expect(words.deeds).toEqual([
      { did: 'Let the next orders wait', then: '“Take it now” would have been £1,240 better.' },
    ]);
    setLocale('pt-BR');
    const pt = shiftPictureWords(shift({ proposals: [waited()] }));
    expect(pt.headline).toBe('15.600\u00a0kg entregues');
    expect(pt.lines[0]).toBe('3\u00a0pedidos de 3\u00a0compradores, 1\u00a0com atraso');
    expect(pt.deeds).toEqual([
      {
        did: 'Deixou os próximos pedidos para depois',
        then: '“Aceitar já” teria sido £1.240 melhor.',
      },
    ]);
  });

  it('says the AI partner ran a shift in which the player decided nothing', () => {
    const quiet = shift({
      proposals: [waited('partner')],
      orderOutcomes: [order('1', 'County School Meals', 300)],
    });
    const words = shiftPictureWords(quiet);
    expect(words.lines[0]).toBe('1\u00a0order for County School Meals, on time');
    expect(words.heading).toBeUndefined();
    expect(words.deeds).toEqual([{ did: 'The AI partner ran the shift.' }]);
    setLocale('pt-BR');
    expect(shiftPictureWords(quiet).deeds).toEqual([{ did: 'O parceiro de IA conduziu o turno.' }]);
  });

  it('claims nobody’s hand where an old report cannot say who decided', () => {
    expect(shiftPictureWords(shift({ choices: undefined, proposals: undefined })).deeds).toEqual(
      []
    );
  });

  it('keeps the player’s answer whose hour is not up when the shift closes', () => {
    const { comparison: _comparison, ...answered } = waited() as unknown as PartnerProposal;
    const words = shiftPictureWords(shift(), [answered as PartnerProposal]);
    expect(words.heading).toBe('The player’s choices');
    expect(words.deeds).toEqual([{ did: 'Let the next orders wait' }]);
  });
});

/** Wider than Inter sets any line of these pictures (0.59 em at most, measured from the font). */
const wide: Measure = (text, font) => text.length * 0.7 * Number(/ (\d+)px/.exec(font)![1]);

describe('the picture', () => {
  it('sets every line whole and inside its margins, for the longest names in Portuguese', () => {
    setLocale('pt-BR');
    const t = createTranslator(pictureWordsMessages, 'pt-BR');
    const buyers = Object.keys(CUSTOMER_DISPLAY_KEYS);
    expect(buyers.length).toBeGreaterThan(1);
    const longestTitle = Object.values(CHARACTERS)
      .map(localizedCharacterTitle)
      .reduce((a, b) => (b.length > a.length ? b : a));
    const rankLabel = renderHook(() => useRankLabel()).result.current;
    const ranks = RANKS.map(({ title }) =>
      translate(resultsMessages, 'scoreAndRank', { score: '1.240', rank: rankLabel(title) })
    );
    expect(ranks[0]).toMatch(/^Pontuação/);
    const pages = [
      ...buyers.map((buyer) =>
        shiftPictureWords(
          shift({
            proposals: [waited()],
            orderOutcomes: [order('1', buyer, null), order('2', buyer, 470)],
          })
        )
      ),
      ...ranks.map((rank) => ({
        ...chroniclePictureWords(ended(), rank),
        headline: longestTitle,
      })),
    ];
    for (const words of pages)
      for (const hasScene of [true, false]) {
        const layout = layoutPicture(words, wide, hasScene);
        expect(layout.width).toBe(PICTURE_WIDTH);
        expect(layout.height).toBeGreaterThanOrEqual(PICTURE_MIN_HEIGHT);
        for (const { text, x, baseline, style } of layout.texts) {
          expect(x + wide(text, pictureFont(style))).toBeLessThanOrEqual(PICTURE_WIDTH - 72);
          expect(baseline).toBeLessThan(layout.height - 40);
          // Words are on the ground, never over the scene.
          expect(baseline - style.size).toBeGreaterThanOrEqual(layout.sceneHeight);
        }
        const set = layout.texts.map(({ text }) => text).join(' ');
        for (const line of [words.intro, words.headline, ...words.lines])
          expect(set).toContain(line);
        for (const { did, then } of layout.words.deeds) {
          expect(set).toContain(did);
          if (then) expect(set).toContain(then);
        }
        expect(layout.words.deeds.length).toBeGreaterThanOrEqual(Math.min(2, words.deeds.length));
        expect(set).toContain(t('site'));
      }
  });

  it('breaks a word wider than the picture rather than cut it', () => {
    const words = { ...shiftPictureWords(shift()), headline: 'M'.repeat(60) };
    const layout = layoutPicture(words, wide, false);
    const head = layout.texts.filter(({ style }) => style.size === 84);
    expect(head.map(({ text }) => text).join('')).toBe('M'.repeat(60));
    for (const { text, style } of head)
      expect(72 + wide(text, pictureFont(style))).toBeLessThanOrEqual(PICTURE_WIDTH - 72);
  });

  it('is legible at phone size: 56 px for the main line, 34 for the least, 4.5 to 1 for all', () => {
    const light = (hex: string) =>
      [1, 3, 5]
        .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    expect(PICTURE_STYLES.headline.size).toBeGreaterThanOrEqual(56);
    for (const { size, colour } of Object.values(PICTURE_STYLES)) {
      expect(size).toBeGreaterThanOrEqual(34);
      const ratio = (light(colour) + 0.05) / (light(PICTURE_COLOURS.ground) + 0.05);
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('paints an opaque ground first, the scene cropped to its window, then every word', () => {
    const calls: unknown[][] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, name) =>
        name in target
          ? target[name as string]
          : (...args: unknown[]) => calls.push([name, ...args]),
      set: (target, name, value) => ((target[name as string] = value), true),
    }) as unknown as CanvasRenderingContext2D;
    const layout = layoutPicture(shiftPictureWords(shift()), wide, true);
    const scene = { naturalWidth: 1600, naturalHeight: 1200 } as HTMLImageElement;
    paintPicture(ctx, layout, scene, null);
    expect(calls[0]).toEqual(['fillRect', 0, 0, layout.width, layout.height]);
    const [, , sx, sy, sw, sh, ...into] = calls.find(([name]) => name === 'drawImage')! as number[];
    expect(into).toEqual([0, 0, layout.width, layout.sceneHeight]);
    expect([sx + sw / 2, sy + sh / 2]).toEqual([800, 600]);
    expect(sw / sh).toBeCloseTo(layout.width / layout.sceneHeight);
    expect(calls.filter(([name]) => name === 'fillText')).toHaveLength(layout.texts.length);
  });
});
