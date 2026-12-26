import { readFileSync } from 'node:fs';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createTranslator, type Locale } from '../../i18n';
import { statusHudMessages } from '../ui-new/hud/StatusHUD.messages';
import { hudResultMessages } from '../ui-new/hud/HudResult.messages';
import { emergencyOverlayMessages } from '../EmergencyOverlay.messages';
import { PA_BESIDE_CLOCK_REM, PHONE_LONG_LINE } from '../game/PAAnnouncementSystem';
import { sharedMessages } from '../game/shared.messages';
import { unifiedGameTickMessages } from '../../systems/UnifiedGameTick.messages';
import { onDeviceOperatorMessages } from '../../utils/onDeviceOperator.messages';
import { workplaceParticipationMessages } from '../ui-new/widgets/WorkplaceParticipation.messages';
import { PROPOSAL_KIND_IDS } from '../../simulation/partnerProposals';
import { proposalKindLabel } from '../../simulation/partnerProposalText';
import { incidentTitle } from '../../stores/incidentText';
import { UPRIGHT, useUprightLayout } from './uprightLayout';

const STYLES = readFileSync('src/index.css', 'utf8');

/*
 * The upright screen, added up. No browser lays it out here, so each box is
 * worked out from the measures the page is laid out by (UPRIGHT) and from the
 * longest words each row can carry, at 6.5 px a character for 12 px text (on
 * the wide side for the interface font).
 * Working if nothing meets anything at any of the sizes, in either language,
 * with every row of the column up at once, and a stop's words are never among
 * the rows that find no room above the dock or a card.
 */
const REM = 16;
const px = (rem: number) => rem * REM;
const CHARACTER = 6.5;
/** Rows a sentence takes at `width`, broken at its spaces as the page breaks it. */
const rows = (text: string, width: number, character = CHARACTER): number => {
  let count = 1;
  let used = 0;
  for (const word of text.split(' ')) {
    const size = word.length * character;
    expect(size, `"${word}" fits its row`).toBeLessThanOrEqual(width);
    if (used > 0 && used + character + size > width) {
      count += 1;
      used = size;
    } else used += (used > 0 ? character : 0) + size;
  }
  return count;
};
const most = (texts: string[], width: number) =>
  Math.max(...texts.map((text) => rows(text, width)));

const CUSTOMER = "Riverside Bakers' Cooperative";
const MACHINES = ['R.M. 101', 'Silo Epsilon', 'Sifter A', 'Pack Line 1'];
const INCIDENTS = [
  'bearing_overheat',
  'dust_filter_pressure',
  'power_sag',
  'delayed_truck',
  'supplier_contamination',
  'packaging_shortage',
  'severe_rain',
  'control_network_degraded',
];
const HOLDS = Object.keys(statusHudMessages.en).filter((key) =>
  key.startsWith('pausedBy_')
) as Extract<keyof typeof statusHudMessages.en, `pausedBy_${string}`>[];

const paLines = (locale: Locale): string[] => {
  const shared = createTranslator(sharedMessages, locale);
  const tick = createTranslator(unifiedGameTickMessages, locale);
  const operator = createTranslator(onDeviceOperatorMessages, locale);
  const lines = (Object.keys(sharedMessages.en) as (keyof typeof sharedMessages.en)[]).flatMap(
    (key) => MACHINES.map((machine) => shared(key, { machine }))
  );
  for (const variant of ['graded', 'incident', 'nothingDue', 'none'])
    lines.push(
      tick('shiftClosedCaption', { variant, shift: 'afternoon', grade: 'A' } as Parameters<
        (typeof unifiedGameTickMessages.en)['shiftClosedCaption']
      >[0])
    );
  for (const key of ['paHandled', 'paLeftForYou', 'paOpen', 'paStandingBy'] as const)
    for (const kind of INCIDENTS)
      lines.push(operator(key, { incident: incidentTitle({ kind, title: '' }, locale) }));
  return lines;
};

/** Its sides and border, the cross and the gap before it. */
const PA_SIDES = 16 + 2 + 12 + 4;
const paRows = (line: string, width: number) =>
  rows(line, width, line.length > PHONE_LONG_LINE ? (CHARACTER * 11) / 12 : CHARACTER);

interface Box {
  name: string;
  top: number;
  bottom: number;
}

type StopTitle = 'drillTitle' | 'forkliftStopTitle' | 'facilityStopTitle';
type StopGuidance = Exclude<
  keyof typeof emergencyOverlayMessages.en,
  StopTitle | 'liveRegion' | 'releaseForkliftStop'
>;
/** What a stop puts under the top row. A Chronicle decision leaves its title alone. */
interface Stop {
  title: StopTitle;
  guidance?: StopGuidance;
}
const STOPS: (Stop | null)[] = [
  null,
  { title: 'forkliftStopTitle', guidance: 'forkliftStopGuidance' },
  { title: 'drillTitle', guidance: 'drillGuidance' },
  { title: 'facilityStopTitle', guidance: 'facilityStopGuidance' },
  { title: 'facilityStopTitle', guidance: 'deliberateStopGuidance' },
  { title: 'facilityStopTitle', guidance: 'chronicleFireGuidance' },
  { title: 'facilityStopTitle', guidance: 'chronicleFireCleaningGuidance' },
  { title: 'facilityStopTitle' },
];

/**
 * Every box of the screen, and the rows that found no room: the column ends
 * above the dock, or at the middle while a card is up, and a row that would pass
 * the end goes, with those after it.
 */
function screen(locale: Locale, width: number, height: number, stop: Stop | null, card: boolean) {
  const hud = createTranslator(statusHudMessages, locale);
  const result = createTranslator(hudResultMessages, locale);
  const words = createTranslator(emergencyOverlayMessages, locale);
  const inner = width - 2 * px(UPRIGHT.edge);
  const boxes: Box[] = [];
  const gone: string[] = [];
  const dock = height - px(UPRIGHT.dock) - 8;
  const noticeBottom = dock - px(UPRIGHT.clear);
  const cards = noticeBottom - px(UPRIGHT.notice);
  const end = card ? height / 2 - px(UPRIGHT.clear) : cards;
  let y = px(0.75);
  const add = (name: string, tall: number) => {
    if (gone.length > 0 || y + tall > end) {
      gone.push(name);
      return;
    }
    boxes.push({ name, top: y, bottom: y + tall });
    y += tall + px(UPRIGHT.gap);
  };

  // The top row: the programme, the clock (or the pause named in its place), the bell.
  const chip = width * 0.4;
  const goal = inner - 48 - chip - 2 * 8;
  const programme = hud('programmeTargetValue', { shipped: '125.5', committed: '180.0' });
  const figures = hud('programmeTargetFigures', { shipped: '125.5', committed: '180.0' });
  const goalRows = rows(
    programme.replace(figures, figures.replace(/ /g, '_')),
    goal - 2 * 10 - 2,
    // Narrower than the interface average: figures, points and spaces.
    6.2
  );
  const chipRows = most(
    HOLDS.map((key) => hud(key)),
    chip - 2 * 12 - 2
  );
  add('top row', Math.max(48, goalRows * 15 + 10, chipRows * 15 + 10));
  if (stop) {
    // 16 px bold capitals between two icons, then Release, then 14 px words.
    add('stop title', rows(words(stop.title), inner - 34 - 56, 11.5) * 22.4 + 18);
    if (stop.title === 'forkliftStopTitle') add('release', 44);
    if (stop.guidance)
      add('guidance', rows(words(stop.guidance), Math.min(inner, 448) - 34, 7.6) * 19.6 + 18);
  }

  // Questions and results: 14 px icon, 6 px gap, 12 px sides.
  const chipText = inner - 2 * 13 - 20;
  const questions = PROPOSAL_KIND_IDS.map(
    (kind) => `${proposalKindLabel(kind, locale)}: ${CUSTOMER} · 120_min`
  );
  add('question', Math.max(44, most(questions, chipText) * 18 + 14));
  const late = result('withQualityFailure', {
    result: result('fulfilledLate', { customer: CUSTOMER, kg: '18,000', duration: '12 h 30 min' }),
    kg: '18,000',
  });
  add('result', Math.max(44, rows(late, chipText) * 18 + 14));
  add('music and camera', 58);
  // The public address steps aside for a stop.
  if (!stop) {
    for (const line of paLines(locale))
      expect(paRows(line, inner - PA_SIDES), line).toBeLessThanOrEqual(2);
    add('public address', 46);
  }
  const stack = y - px(UPRIGHT.gap);

  const season = createTranslator(workplaceParticipationMessages, locale);
  for (const key of ['takeOverCompact', 'debriefOpen'] as const)
    expect(season(key).length * CHARACTER + 26).toBeLessThanOrEqual(inner);
  boxes.push({ name: 'card', top: stack + px(UPRIGHT.clear), bottom: cards });
  boxes.push({ name: 'season notice', top: noticeBottom - 44, bottom: noticeBottom });
  boxes.push({ name: 'dock', top: dock, bottom: height - 24 });
  return { boxes, gone };
}

const SIZES: [number, number][] = [
  [360, 740],
  [390, 844],
  [430, 932],
  // Safari's bars on a 390 by 844 phone, and a small tablet.
  [390, 664],
  [744, 1133],
];

describe.each<Locale>(['en', 'pt-BR'])('the upright screen in %s', (locale) => {
  it.each(SIZES)('holds everything at once at %i by %i, none over another', (width, height) => {
    for (const stop of STOPS)
      for (const card of [false, true]) {
        const { boxes, gone } = screen(locale, width, height, stop, card);
        boxes.slice(1).forEach((box, index) => {
          expect(box.top, `${box.name} under ${boxes[index].name}`).toBeGreaterThanOrEqual(
            boxes[index].bottom
          );
        });
        // A card keeps a heading and an answer in reach; it scrolls.
        const sheet = boxes.find((box) => box.name === 'card')!;
        if (card) expect(sheet.bottom - sheet.top).toBeGreaterThanOrEqual(120);
        // Without a stop every row has its place; with one, its words do.
        if (!stop) expect(gone, `${card}`).toEqual([]);
        else if (!card || !stop.guidance)
          for (const name of ['top row', 'stop title', 'release', 'guidance'])
            expect(gone).not.toContain(name);
      }
  });
});

// The rows above are in this order because the page says so, and a stop's title
// and Release come before anything that could take their room.
it('orders the column by what must not be missed', () => {
  const order = (selector: string) =>
    Number(
      new RegExp(`html\\[data-upright\\] ${selector} \\{\\s*order: (-?\\d+);`).exec(STYLES)?.[1]
    );
  const banner = "\\[data-testid='emergency-banner'\\]";
  const places = [
    order('\\[data-compact-hud\\]'),
    order(banner),
    order(`${banner} \\+ div > button`),
    order(`${banner} \\+ div > div`),
    0,
  ];
  expect(places).toEqual([...places].sort((a, b) => a - b));
  expect(new Set(places).size).toBe(places.length);
});

// The one case where the column can reach the target button above the dock is a
// stop at large text on a short screen: the button lay half under the player.
it('holds the target button back while the column reaches it', () => {
  const stack = document.createElement('div');
  const target = document.createElement('button');
  target.dataset.targetTracker = 'launcher';
  document.body.append(stack, target);
  let end = 400;
  stack.getBoundingClientRect = () => ({ bottom: end }) as DOMRect;
  target.getBoundingClientRect = () => ({ top: 500 }) as DOMRect;
  const held = () => document.documentElement.hasAttribute('data-upright-full');
  const { unmount } = renderHook(() => useUprightLayout(true, { current: stack }));
  expect(held()).toBe(false);
  end = 520;
  act(() => void window.dispatchEvent(new Event('resize')));
  expect(held()).toBe(true);
  unmount();
  expect(held()).toBe(false);
  stack.remove();
  target.remove();
});

// A landscape phone's line runs from its left edge to the clock, centred with
// the bell: 65 px of clock, 8 px, 48 px of bell.
describe.each<Locale>(['en', 'pt-BR'])('the landscape public address line in %s', (locale) => {
  it.each([
    [844, 0],
    [844, 47],
    [932, 59],
  ])('fits two rows before the clock at %i wide with a %i px notch', (width, notch) => {
    const clock = (width - 121) / 2;
    for (const line of paLines(locale))
      expect(paRows(line, clock - notch - 2 * 8 - PA_SIDES), line).toBeLessThanOrEqual(2);
    // Over in the row's own height, so it never reaches the music player at 64 px.
    expect(4 + 46).toBeLessThan(64);
  });

  // The least room it takes there, in a small window or beside a long named
  // pause, and the whole width it has under the row with less.
  it.each([
    ['before the clock', px(PA_BESIDE_CLOCK_REM)],
    ['under it at 320 px', 320],
  ])('fits three rows %s', (_place, room) => {
    for (const line of paLines(locale))
      expect(paRows(line, room - 2 * 8 - PA_SIDES), line).toBeLessThanOrEqual(3);
    // Three rows of 12 px text, 1.375 apart, and the border: still above 64 px.
    expect(4 + 3 * 16.5 + 2).toBeLessThan(64);
  });
});
