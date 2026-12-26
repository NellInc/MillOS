import { GraduationCap, Printer, Wheat } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocale, useT } from '../i18n';
import { LanguageSwitcher } from '../i18n/LanguageSwitcher';
import type { CaseFileId } from '../components/knowledge/caseFiles';
import { caseFromSearch, schoolSearch, type Case } from '../components/knowledge/caseList';
import { schoolCopy } from '../components/knowledge/MillSchool.messages';
import { MillSchoolCases } from '../components/knowledge/MillSchoolCases';
import { CaseNote } from './CaseNote';
import { CaseSheet } from './CaseSheet';
import { schoolPageMessages } from './School.messages';

const link =
  'inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-cyan-100 underline-offset-4 hover:underline';

/**
 * Mill School on a page of its own, for a lesson that never opens the mill:
 * no plant clock, no sound, no account, no AI key. Solved cases are ticked
 * while the page is open and then forgotten. The mill's own knowledge record
 * is left alone on purpose: it is a saved file shared with any open game, and
 * on a classroom computer it would show the next learner the last one's work.
 */
export function School() {
  const t = useT(schoolPageMessages);
  const name = useT(schoolCopy);
  const locale = useLocale();
  const [open, setOpen] = useState<Case | null>(() => caseFromSearch(location.search));
  const [place, setPlace] = useState<{ id: Case | null }>(() => ({ id: open }));
  const [solved, setSolved] = useState<ReadonlySet<Case>>(new Set());
  const [note, setNote] = useState<CaseFileId | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  // The address always says what is on the page, language included, so it can
  // be copied from the browser as the link to this case.
  useEffect(() => {
    document.title = `${open ? name(open) + ' | ' : ''}${name('school')}`;
    const search = schoolSearch(open, locale);
    if (search !== location.search)
      history.replaceState(history.state, '', location.pathname + search);
  }, [open, locale, name]);

  // Coming back from a case file returns to the button that opened it.
  useEffect(() => {
    if (note) return;
    opener.current?.focus();
    opener.current = null;
  }, [note]);

  useEffect(() => {
    const goBack = () => {
      const id = caseFromSearch(location.search);
      opener.current = null;
      setNote(null);
      setOpen(id);
      setPlace({ id });
    };
    window.addEventListener('popstate', goBack);
    return () => window.removeEventListener('popstate', goBack);
  }, []);

  function show(id: Case | null) {
    if (caseFromSearch(location.search) !== id)
      history.pushState(null, '', location.pathname + schoolSearch(id, locale));
    setOpen(id);
  }

  const base = import.meta.env.BASE_URL;
  const guide = locale === 'pt-BR' ? 'teachers.pt-BR.html' : 'teachers.html';
  return (
    // With a case open, only its sheet goes to the printer.
    <div className={'mx-auto max-w-3xl' + (open ? ' print:hidden' : '')}>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-700 px-4 py-2 print:hidden sm:px-6">
        <a className={link} href={base + schoolSearch(null, locale)}>
          <Wheat size={16} aria-hidden />
          {t('mill')}
        </a>
        <a className={link} href={`${base}landing/${guide}`}>
          <GraduationCap size={16} aria-hidden />
          {t('teachers')}
        </a>
        <span className="flex-1" />
        <LanguageSwitcher compact />
      </header>
      <main>
        {note && <CaseNote id={note} onBack={() => setNote(null)} />}
        <div className={note ? 'hidden' : undefined}>
          <MillSchoolCases
            page
            initialCase={open ?? undefined}
            place={place}
            onCase={show}
            solved={solved}
            onSolved={(id) => setSolved((before) => new Set(before).add(id))}
            openNote={(id) => {
              opener.current = document.activeElement as HTMLElement | null;
              setNote(id);
            }}
            aside={(run) => (
              <>
                <button
                  type="button"
                  className="flex min-h-11 items-center gap-2 rounded-lg border border-cyan-200/25 px-4 py-2 text-sm font-medium text-cyan-100 hover:bg-cyan-400/10"
                  onClick={() => window.print()}
                >
                  <Printer size={16} aria-hidden />
                  {t('print')}
                </button>
                <CaseSheet run={run} />
              </>
            )}
          />
        </div>
      </main>
    </div>
  );
}
