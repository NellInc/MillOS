import { ArrowLeft } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useT } from '../i18n';
import { caseFile, type CaseFileId } from '../components/knowledge/caseFiles';
import { schoolPageMessages } from './School.messages';

/** A case file in full, with links to what it was written from. */
export function CaseNote({ id, onBack }: { id: CaseFileId; onBack: () => void }) {
  const t = useT(schoolPageMessages);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), [id]);
  const note = caseFile(id);
  return (
    <article className="p-4 text-sm leading-relaxed text-slate-200 sm:px-7">
      <button
        type="button"
        className="mb-3 flex min-h-11 items-center gap-2 rounded-lg border border-cyan-200/25 px-4 py-2 font-medium text-cyan-100 hover:bg-cyan-400/10"
        onClick={onBack}
      >
        <ArrowLeft size={16} aria-hidden />
        {t('backToCase')}
      </button>
      <h1 ref={title} tabIndex={-1} className="text-lg font-semibold text-white outline-none">
        {note.title}
      </h1>
      {note.article.split('\n\n').map((block) =>
        block.startsWith('## ') ? (
          <h2 key={block} className="mb-1 mt-4 font-semibold text-cyan-200">
            {block.slice(3)}
          </h2>
        ) : (
          <p key={block} className="my-2">
            {block}
          </p>
        )
      )}
      <h2 className="mb-1 mt-4 font-semibold text-cyan-200">{t('sources')}</h2>
      <ul>
        {note.sources.map(({ url, title: name, publisher }) => (
          <li key={url}>
            <a
              className="flex min-h-11 items-center text-cyan-100 underline"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {name}. {publisher}
            </a>
          </li>
        ))}
      </ul>
    </article>
  );
}
