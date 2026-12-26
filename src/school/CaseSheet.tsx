import { createPortal } from 'react-dom';
import { useLocale, useT } from '../i18n';
import { CASE_FILES, caseFile } from '../components/knowledge/caseFiles';
import { SCHOOL_ADDRESS, schoolSearch } from '../components/knowledge/caseList';
import {
  checks,
  decisionKey,
  evidenceKey,
  figures,
  recordKey,
  type Run,
} from '../components/knowledge/millPractice';
import { schoolCopy } from '../components/knowledge/MillSchool.messages';
import { schoolPageMessages } from './School.messages';

/**
 * Room for a handwritten answer: as much as leaves the longest list of sources, The
 * Wrong Wheat's in Portuguese, on the same sheet. Ruled with borders: browsers don't
 * print backgrounds.
 */
const ANSWER_LINES = 6;

/**
 * One case on paper: its evidence, the two decisions, room to answer and where
 * the facts come from. Hidden on screen. It is given the run and nothing else,
 * so what the learner opened, chose or took time over cannot reach the paper
 * (D-008, D-100; docs/MILL_SCHOOL.md).
 */
export function CaseSheet({ run }: { run: Run }) {
  const t = useT(schoolCopy);
  const p = useT(schoolPageMessages);
  const locale = useLocale();
  const { id } = run;
  const params = figures(run);
  const notes = CASE_FILES[id].map(caseFile);
  const sources = [...new Set(notes.flatMap((note) => note.sources))];
  const day = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
    dateStyle: 'long',
    timeZone: 'UTC',
  });
  const part = 'mb-1 mt-5 break-after-avoid text-[12pt] font-semibold';
  return createPortal(
    <article
      data-case-sheet={id}
      className="hidden bg-white text-[10.5pt] leading-snug text-black print:block"
    >
      <h1 className="text-[17pt] font-semibold">
        {t(id)}
        {run.transfer ? ' · ' + t('transfer') : run.second ? ' · ' + t('variant') : ''}
      </h1>
      <p className="mt-2">{t(`${id}Brief`)}</p>

      <h2 className={part}>{t('evidence')}</h2>
      <dl>
        {checks.map((key, i) => (
          <div key={key} className="break-inside-avoid border-t border-neutral-400 py-1.5">
            <dt className="font-semibold">{t(recordKey(id, i))}</dt>
            <dd>{t(evidenceKey(run, i), params)}</dd>
          </div>
        ))}
      </dl>

      <h2 className={part}>{t('decision')}</h2>
      <ul>
        {[0, 1].map((i) => (
          <li key={i} className="flex items-center gap-2 py-1">
            <span className="size-[4mm] shrink-0 border border-black" />
            {t(decisionKey(id, i))}
          </li>
        ))}
      </ul>

      <div className="break-inside-avoid">
        <h2 className={part}>{p('reasons')}</h2>
        {Array.from({ length: ANSWER_LINES }, (_, i) => (
          <div key={i} className="h-[9mm] border-b border-neutral-400" />
        ))}
      </div>

      <h2 className={part}>{p('sources')}</h2>
      <div className="space-y-1 text-[9pt]">
        <p>{p('invented')}</p>
        {notes.map((note) => (
          <p key={note.title} className="break-inside-avoid">
            <strong>{note.title}.</strong> {note.brief}
          </p>
        ))}
        {sources.length > 0 ? (
          <ul className="list-disc space-y-1 pl-[5mm]">
            {sources.map((source) => (
              <li key={source.url} className="break-inside-avoid">
                {source.title}. {source.publisher}. <span className="break-all">{source.url}</span>{' '}
                ({p('read', { date: day.format(new Date(source.fetched)) })})
              </li>
            ))}
          </ul>
        ) : (
          <p>{p('noSource')}</p>
        )}
        <p>{p('standing')}</p>
        <p className="break-all">{SCHOOL_ADDRESS + schoolSearch(id, locale)}</p>
      </div>
    </article>,
    document.body
  );
}
