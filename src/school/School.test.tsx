import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { detectLocale, setLocale, useLocaleStore, type Locale } from '../i18n';
import { CASE_FILES, caseFile } from '../components/knowledge/caseFiles';
import { cases, schoolSearch, type SchoolCase } from '../components/knowledge/caseList';
import {
  checks,
  decisionKey,
  evidenceKey,
  figures,
  practiceRun,
  recordKey,
  transferRun,
} from '../components/knowledge/millPractice';
import { schoolCopy } from '../components/knowledge/MillSchool.messages';
import { createTranslator } from '../i18n';
import { schoolPageMessages } from './School.messages';
import { School } from './School';

const LOCALES = ['en', 'pt-BR'] as const;
const everyCase = LOCALES.flatMap((locale) => cases.map((id) => [id, locale] as const));

let user: UserEvent;
beforeEach(() => {
  localStorage.clear();
  user = userEvent.setup({ delay: null });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  setLocale('en');
  history.replaceState(null, '', '/');
  localStorage.clear();
});

/** Arrive at an address, with the language the game's own rule gives it. */
function visit(search: string) {
  history.replaceState(null, '', '/school/' + search);
  useLocaleStore.setState({ locale: detectLocale() });
  return render(<School />);
}
const main = () => within(screen.getByRole('main'));
const focused = () => document.activeElement as HTMLElement;

/** Tab to a button and press Enter, as someone with no mouse would. */
async function press(name: string) {
  for (let step = 0; step < 80; step++) {
    if (focused().matches('button') && focused().textContent?.trim() === name) {
      await user.keyboard('{Enter}');
      return;
    }
    await user.tab();
  }
  throw new Error(`The keyboard never reached "${name}"`);
}

/**
 * What the printer gets, by the two classes that decide it: `print:hidden`
 * never prints, and `hidden` prints only with `print:block`.
 */
function printed(): HTMLElement {
  const paper = document.body.cloneNode(true) as HTMLElement;
  for (const node of paper.querySelectorAll('.print\\:hidden, .hidden:not(.print\\:block)'))
    node.remove();
  return paper;
}

describe('Mill School on its own page', () => {
  it.each(everyCase)(
    'opens %s in %s by its address and is finished by keyboard alone',
    async (id: SchoolCase, locale: Locale) => {
      const t = createTranslator(schoolCopy, locale);
      visit(schoolSearch(id, locale));
      expect(focused().textContent).toBe(t(id));
      expect(document.title).toBe(`${t(id)} | ${t('school')}`);
      expect(document.documentElement.lang).toBe(locale);
      for (const second of [false, true]) {
        const run = practiceRun(id, second);
        for (const [i] of checks.entries()) {
          await press(t(recordKey(id, i)));
          expect(focused().nextElementSibling?.textContent).toBe(
            t(evidenceKey(run, i), figures(run))
          );
        }
        await press(t(decisionKey(id, run.answer)));
        expect(focused().textContent).toContain(t('result'));
        expect(main().getByText(t('right'))).toBeTruthy();
        if (!second) await press(t('variant'));
      }
      expect(document.body.textContent).not.toMatch(/NaN|undefined|\{\w+\}/);

      await press(t('back'));
      expect(main().getByText(t('done', { count: 1, total: 8 }))).toBeTruthy();
      expect(focused().textContent).toContain(t(id));
      expect(location.search).toBe(schoolSearch(null, locale));
      // Nothing about the visit is kept: only a language the learner picks is ever stored.
      expect(localStorage.length).toBe(0);
      expect(sessionStorage.length).toBe(0);
    }
  );

  it('opens the list for a case it does not know, and tidies the address', () => {
    visit('?case=sourdough&lang=pt-BR');
    const t = schoolCopy['pt-BR'];
    expect(main().getByRole('heading', { level: 1, name: t.school })).toBeTruthy();
    for (const id of cases) expect(main().getByText(t[id])).toBeTruthy();
    expect(location.search).toBe('?lang=pt-BR');
  });

  it('keeps the address in step with the case and language, and follows the Back button', async () => {
    visit('');
    const t = schoolCopy.en;
    await press('05' + t.noise);
    expect(location.search).toBe('?case=noise');
    await user.click(screen.getByRole('button', { name: 'PT-BR' }));
    expect(location.search).toBe('?case=noise&lang=pt-BR');
    expect(focused().textContent).toBe('PT-BR');
    await user.click(screen.getByRole('button', { name: 'EN' }));
    expect(location.search).toBe('?case=noise');
    await press(t.noiseA);
    act(() => history.back());
    await waitFor(() => expect(main().getByRole('heading', { name: t.school })).toBeTruthy());
    expect(location.search).toBe('');
    expect(focused().textContent).toContain(t.noise);
    act(() => history.forward());
    await waitFor(() => expect(focused().textContent).toBe(t.noise));
    expect(main().getByRole('button', { name: t.noiseA })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  });

  it('opens a case file over the review and gives the review back', async () => {
    visit('?case=partner');
    const t = schoolCopy.en;
    for (const key of checks) await press(t[`partner${key}`]);
    await press(t.partnerY);
    await press(t.readCaseFile);
    const note = caseFile('milling-automation-bias');
    expect(focused().textContent).toBe(note.title);
    expect(main().getByRole('link', { name: /Automation bias and errors/ })).toHaveAttribute(
      'href',
      note.sources[0].url
    );
    await press(schoolPageMessages.en.backToCase);
    expect(focused().textContent).toBe(t.readCaseFile);
    expect(main().getByText(t.partnerR)).toBeTruthy();
  });

  it('links to the mill and to the teachers’ guide in the language on the page', () => {
    visit('?lang=pt-BR');
    const t = schoolPageMessages['pt-BR'];
    expect(screen.getByRole('link', { name: t.mill })).toHaveAttribute('href', '/?lang=pt-BR');
    expect(screen.getByRole('link', { name: t.teachers })).toHaveAttribute(
      'href',
      '/landing/teachers.pt-BR.html'
    );
  });
});

describe('a case on paper', () => {
  it.each(everyCase)(
    'prints %s in %s with its evidence and sources, and nothing of the learner’s',
    async (id: SchoolCase, locale: Locale) => {
      const t = createTranslator(schoolCopy, locale);
      const p = createTranslator(schoolPageMessages, locale);
      visit(schoolSearch(null, locale));
      const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
      vi.spyOn(performance, 'now').mockReturnValue(1000);
      await user.click(screen.getByRole('checkbox', { name: t('instructor') }));
      await user.click(main().getByText(t(id)));
      vi.mocked(performance.now).mockReturnValue(98_700);
      // A wrong answer with two records unread, watched by an instructor.
      const run = practiceRun(id, false);
      await user.click(main().getByRole('button', { name: t(recordKey(id, 0)) }));
      const unmarked = printed().innerHTML;
      await user.click(main().getByRole('button', { name: t(decisionKey(id, 1 - run.answer)) }));
      await user.click(main().getByRole('button', { name: p('print') }));
      expect(print).toHaveBeenCalledOnce();

      const paper = printed();
      const text = paper.textContent!;
      // What was opened and chosen changes nothing on the sheet.
      expect(paper.innerHTML).toBe(unmarked);
      expect(paper.querySelector('button, input, a, header, main')).toBeNull();
      for (const line of [
        t(id),
        t(`${id}Brief`),
        ...checks.map((_, i) => t(recordKey(id, i))),
        ...checks.map((_, i) => t(evidenceKey(run, i), figures(run))),
        t(decisionKey(id, 0)),
        t(decisionKey(id, 1)),
        p('reasons'),
        p('invented'),
        p('standing'),
        'https://www.millos.net/school/' + schoolSearch(id, locale),
      ])
        expect(text).toContain(line);
      const notes = CASE_FILES[id].map(caseFile);
      for (const note of notes) {
        expect(text).toContain(note.brief);
        for (const source of note.sources) expect(text).toContain(source.url);
      }
      expect(text.includes(p('noSource'))).toBe(notes.length === 0);
      for (const private_ of [
        t('result'),
        t('right'),
        t('wrong'),
        t('contradiction'),
        t(`${id}Cost`, figures(run)),
        t(`${id}R`, figures(run)),
        '97.7',
        '97,7',
      ])
        expect(text).not.toContain(private_);

      // Back at the list, the instructor's log is on the screen and still not on paper.
      await user.click(main().getByRole('button', { name: t('back') }));
      expect(main().getByText(/97[.,]7 s/)).toBeTruthy();
      expect(printed().textContent).not.toMatch(/97[.,]7/);
      expect(printed().textContent).not.toContain(t('contradiction'));
      expect(printed().textContent).toContain(t(id));
    }
  );

  it('prints the evidence of the shift on the screen', async () => {
    const t = schoolCopy.en;
    visit('?case=near');
    await user.click(main().getByRole('button', { name: t.nearA }));
    await user.click(main().getByRole('button', { name: t.nearX }));
    await user.click(main().getByRole('button', { name: t.variant }));
    expect(printed().textContent).toContain(`${t.near} · ${t.variant}`);
    expect(printed().textContent).toContain(t.later);
    expect(printed().textContent).not.toContain(t.near3);
    expect(evidenceKey(transferRun('near'), 2)).toBe('nearTransfer3');
  });
});
