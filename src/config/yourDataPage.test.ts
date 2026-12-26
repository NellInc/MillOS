import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { settingsPanelMessages } from '../components/ui-new/panels/SettingsPanel.messages';
import { noteDialogMessages } from '../components/feedback/NoteDialog.messages';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import { useWorkplaceStore } from '../stores/workplaceStore';
import { mockMachines } from '../test/fixtures/mockMachines';
import { openQuestion } from '../test/openQuestion';
import { strategicPrompt } from '../utils/aiEngine';
import { STRATEGIC_HEARTBEAT_MS, STRATEGIC_INTERVAL_SECONDS } from '../utils/strategicCadence';

const root = path.resolve(__dirname, '../..');
const landing = path.join(root, 'public/landing');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

const pages = [
  ['en', 'your-data.html'],
  ['pt-BR', 'your-data.pt-BR.html'],
] as const;

/** Every address outside the site that the game's own security policy lets it reach. */
function allowedAddresses(): string[] {
  const policy = parse(read('index.html'))
    .querySelector('meta[http-equiv="Content-Security-Policy"]')!
    .getAttribute('content')!;
  const addresses = new Set(
    [...policy.matchAll(/(?:https?:\/\/[^\s;]+|\bwss?:(?!\/)|\bhttps?:(?!\/))/g)].map(([a]) => a)
  );
  // The site's own address, which the page names first.
  addresses.delete('https://www.millos.net');
  return [...addresses].sort();
}

describe('the page about what leaves the visitor’s computer', () => {
  it('finds a policy to compare with', () => {
    expect(allowedAddresses()).toContain('https://huggingface.co');
    expect(allowedAddresses()).toContain('wss:');
  });

  it.each(pages)(
    'names every address the game may contact, and no other, in %s',
    (locale, file) => {
      const page = parse(fs.readFileSync(path.join(landing, file), 'utf8'));
      expect(page.documentElement.lang).toBe(locale);
      const named = [...page.querySelectorAll('[data-address]')].map((node) => ({
        address: node.getAttribute('data-address')!,
        shown: node.textContent!.trim(),
      }));
      expect(
        named
          .map(({ address }) => address)
          .filter((address) => address !== 'self')
          .sort()
      ).toEqual(allowedAddresses());
      // What the reader sees is the address the check compared, not only a hidden label.
      for (const { address, shown } of named) {
        expect(shown).toBe(
          address === 'self' ? 'www.millos.net' : address.replace(/^https:\/\/(?:\*\.)?/, '')
        );
      }
    }
  );

  it.each(pages)('uses the game’s own names and only files that exist, in %s', (locale, file) => {
    const page = parse(fs.readFileSync(path.join(landing, file), 'utf8'));
    const text = page.body.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain(settingsPanelMessages[locale].resetSimulation);
    expect(text).toContain(noteDialogMessages[locale].sendNote);
    expect(text).toContain(noteDialogMessages[locale].openIssue);
    for (const node of page.querySelectorAll('[href^="./"], [src^="./"]')) {
      const target = (node.getAttribute('href') ?? node.getAttribute('src'))!;
      expect(fs.existsSync(path.join(landing, target)), target).toBe(true);
    }
    // The page keeps its own word: it loads nothing from anywhere else.
    expect(page.querySelectorAll('script, iframe, [src^="http"], link[href^="http"]')).toHaveLength(
      0
    );
  });

  it('is linked from the front page', () => {
    const front = parse(read('public/landing/index.html'));
    expect(front.querySelector('.site-footer a[href="./your-data.html"]')).not.toBeNull();
  });

  /** The fullest message a connected AI gets: orders open and the partner asking. */
  function cloudPrompt(): string {
    const minute = useOperationsCampaignStore.getState().elapsedMinutes;
    usePartnerProposalStore.getState().setProposals([openQuestion('session-1', minute)]);
    return strategicPrompt(mockMachines, { floor: true });
  }

  it.each([
    ['your-data.html', `at most every ${STRATEGIC_INTERVAL_SECONDS} seconds`],
    ['your-data.pt-BR.html', `no máximo uma vez a cada ${STRATEGIC_INTERVAL_SECONDS} segundos`],
    ['your-data.html', `every ${STRATEGIC_HEARTBEAT_MS / 60_000} minutes if nothing does`],
    ['your-data.pt-BR.html', `a cada ${STRATEGIC_HEARTBEAT_MS / 60_000} minutos se nada mudar`],
    ['index.html', `at most every ${STRATEGIC_INTERVAL_SECONDS} seconds`],
    ['landing.js', `at most every ${STRATEGIC_INTERVAL_SECONDS} seconds`],
  ])('gives the pace a connected AI is really asked at, in %s', (file, pace) => {
    const text = fs.readFileSync(path.join(landing, file), 'utf8').replace(/\s+/g, ' ');
    expect(text).toContain(pace);
  });

  // Each heading in the message a connected AI gets, and the words the page has for it.
  const SAID: readonly (readonly [heading: RegExp, en: string, pt: string])[] = [
    [/^Equipment telemetry$/, 'machine readings', 'leituras das máquinas'],
    [/^Production$/, 'production', 'produção'],
    [/^Weather$/, 'weather', 'clima'],
    [/^Plant period$/, 'the time of the shift', 'a hora do turno'],
    [/^People on shift/, 'the crew’s totals', 'os totais da equipe'],
    [/order/i, 'orders', 'pedidos'],
    [/programme/i, 'programme', 'programa'],
    [/card|question|decision/i, 'the partner’s open question', 'a pergunta aberta do parceiro'],
  ];
  // Instructions to the model, which say nothing about the mill.
  const INSTRUCTIONS = ['Return one JSON object only', 'People come first'];

  it.each(pages)('says everything a connected AI is told about the mill, in %s', (locale, file) => {
    const { workplace } = useWorkplaceStore.getState();
    const member = {
      ...workplace.members[0],
      extraMinutes: 5,
      restMinutes: 5,
      recoveryOwedMinutes: 5,
    };
    useWorkplaceStore.setState({
      workplace: { ...workplace, phase: 'active', members: [member] },
    });
    try {
      const headings = [...cloudPrompt().matchAll(/(?:^|\. )([A-Z][^.:{}"]*): /gm)].map(
        ([, heading]) => heading.trim()
      );
      const told = headings.filter((heading) => !INSTRUCTIONS.includes(heading));
      expect(told).toEqual(
        expect.arrayContaining([
          'Equipment telemetry',
          'Production',
          'Weather',
          'Plant period',
          'Open orders',
          'Running programme',
          'Open decision cards',
        ])
      );
      expect(told.some((heading) => heading.startsWith('People on shift'))).toBe(true);

      const page = parse(fs.readFileSync(path.join(landing, file), 'utf8'));
      const text = page.body.textContent!.replace(/\s+/g, ' ');
      for (const heading of told) {
        const said = SAID.find(([known]) => known.test(heading));
        expect(said, `the page has no words for "${heading}"`).toBeDefined();
        expect(text).toContain(locale === 'en' ? said![1] : said![2]);
      }
    } finally {
      useWorkplaceStore.setState({ workplace });
      usePartnerProposalStore.getState().reset();
    }
  });
});
