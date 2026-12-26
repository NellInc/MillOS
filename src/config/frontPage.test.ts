import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { messages as charterScreenMessages } from '../components/chronicle/CharterScreen.messages';
import { shiftsForLength } from '../chronicle/schedule';
import { playableShiftMessages } from '../components/ui-new/onboarding/PlayableShift.messages';
import { MILL_TAGS } from '../scada/tagDatabase';
import { PROPOSAL_KIND_IDS, defaultDelegationFor } from '../simulation/partnerProposals';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';

const root = path.resolve(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('public/landing/index.html');
const script = read('public/landing/landing.js');
const page = new DOMParser().parseFromString(html, 'text/html');
const words = page.body.textContent!.replace(/\s+/g, ' ');
const playableShift = read('src/components/ui-new/onboarding/PlayableShift.tsx');

afterEach(() => {
  usePartnerProposalStore.setState(usePartnerProposalStore.getInitialState(), true);
});

/** What the front page says a player decides, and where the game gives them that. */
const PROMISES: ReadonlyArray<[promise: RegExp, kept: () => void]> = [
  [
    /choose which customer to serve first/,
    () => {
      expect(playableShiftMessages.en.chooseCustomer).toBe('Choose a customer');
      expect(playableShift).toContain("t('chooseCustomer')");
      expect(playableShift).toMatch(/activateOrder\([^)]*'operator'\)/);
    },
  ],
  [
    /asks before it takes the next programme early/,
    () => expect(defaultDelegationFor('commitment')).toBe('ask'),
  ],
  [
    /you say how much it may decide alone.*tell it to ask you about any of them/,
    () => {
      for (const kind of PROPOSAL_KIND_IDS) {
        for (const answer of ['decide', 'ask'] as const) {
          usePartnerProposalStore.getState().setDelegation(kind, answer);
          expect(usePartnerProposalStore.getState().delegation[kind], kind).toBe(answer);
        }
      }
    },
  ],
  [
    /Most things it decides itself/,
    () => {
      const decided = PROPOSAL_KIND_IDS.filter((kind) => defaultDelegationFor(kind) === 'decide');
      expect(decided.length).toBeGreaterThan(PROPOSAL_KIND_IDS.length / 2);
    },
  ],
  [
    /Sign a charter and the mill keeps a record of your next 27 or 63 shifts/,
    () => {
      expect([shiftsForLength('short'), shiftsForLength('full')]).toEqual([27, 63]);
      expect(Object.values(charterScreenMessages.en)).toContain('Sign the charter');
    },
  ],
  [/122 Live SCADA tags/, () => expect(MILL_TAGS).toHaveLength(122)],
];

describe('the front page', () => {
  it.each(PROMISES)('makes a promise the game keeps: %s', (promise, kept) => {
    expect(words).toMatch(promise);
    kept();
  });

  it('does not offer the player a choice the partner makes by default', () => {
    const everything = `${html}\n${script}`;
    expect(defaultDelegationFor('dispatch')).toBe('decide');
    expect(everything).not.toMatch(/last truck/i);
    expect(defaultDelegationFor('incident')).toBe('decide');
    expect(everything).not.toMatch(/bearing runs hot/i);
  });

  // A returning visitor's browser keeps the old file unless its address changes.
  it('names its script and stylesheet by what is in them', () => {
    for (const file of ['landing.css', 'landing.js']) {
      const hash = createHash('sha256')
        .update(read(`public/landing/${file}`))
        .digest('hex');
      expect(html).toContain(`./${file}?v=${hash.slice(0, 8)}"`);
    }
  });

  it('keeps its headline, and leads to the game in Portuguese', () => {
    expect(page.querySelector('h1')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'A living grain millin your browser.'
    );
    const portuguese = [...page.querySelectorAll('a[href="../?lang=pt-BR"]')];
    expect(portuguese.length).toBeGreaterThan(0);
    for (const link of portuguese) expect(link.getAttribute('lang')).toBe('pt-BR');
  });
});
