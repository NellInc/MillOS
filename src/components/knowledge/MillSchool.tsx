import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, ClipboardList, RotateCcw } from 'lucide-react';
import { formatFixed, useT } from '../../i18n';
import { useKnowledgeStore } from '../../stores/knowledgeStore';
import { flourProfile, customerFit } from '../../simulation/flourProfile';
import { MillingBench } from './MillingBench';
import { schoolCopy } from './MillSchool.messages';
import { cases, figures, practiceRun, transferRun, type Run, type Case } from './millPractice';

const action =
  'min-h-11 rounded-lg border border-cyan-200/25 px-4 py-2 text-left text-sm font-medium text-cyan-100 hover:bg-cyan-400/10 focus-visible:ring-2 focus-visible:ring-cyan-300';
const checks = ['A', 'B', 'C'] as const;
const files = ['milling-didion', 'milling-bosley'];

interface Observation {
  id: Case;
  transfer: boolean;
  seconds: number;
  choice: number;
  contradicted: boolean;
  missing: number[];
}

export function MillSchool({ openNote }: { openNote: (id: string) => void }) {
  const t = useT(schoolCopy);
  const [run, setRun] = useState<Run | null>(null);
  const [seen, setSeen] = useState<number[]>([]);
  const [choice, setChoice] = useState<number | null>(null);
  // Nothing in this review is persisted. Leaving the School unmounts the log.
  const [log, setLog] = useState<Observation[] | null>(null);
  const started = useRef(0);
  const completed = useKnowledgeStore((s) => s.completedChecks);
  const solved = new Set(cases.filter((id) => completed.has('school:' + id)));
  const title = useRef<HTMLHeadingElement>(null);
  const last = useRef<HTMLButtonElement | null>(null);
  const review = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (choice !== null) review.current?.focus();
    else if (run) title.current?.focus();
    else last.current?.focus();
  }, [run, choice]);
  function start(next: Run | null) {
    if (log && next) started.current = performance.now();
    setChoice(null);
    setSeen([]);
    setRun(next);
  }
  const [current, setCurrent] = useState<string>('');
  function finding(row: Observation) {
    const missing = row.missing.map((i) => t(`${row.id}${checks[i]}`)).join(', ');
    return [
      row.contradicted ? t('contradiction') : !missing ? t('right') : null,
      missing ? t('unchecked', { trail: missing }) : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  const head = 'text-lg font-semibold text-white focus:outline-none';
  if (!run)
    return (
      <section className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-cyan-200">
          <h3 className={head}>{t('school')}</h3>
          {t('done', { count: formatFixed(solved.size), total: formatFixed(cases.length) })}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {cases.map((id, i) => (
            <button
              type="button"
              key={id}
              ref={id === current ? last : undefined}
              className={action + ' flex min-h-16 items-center gap-3 bg-slate-900/60'}
              onClick={() => {
                setCurrent(id);
                start(practiceRun(id, false));
              }}
            >
              <span className="font-mono text-cyan-300">{formatFixed(i + 1).padStart(2, '0')}</span>
              <span className="flex-1">{t(id)}</span>
              {solved.has(id) ? (
                <Check className="text-emerald-300" aria-label={t('right')} />
              ) : (
                <ChevronRight size={16} aria-hidden />
              )}
            </button>
          ))}
        </div>
        <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 text-sm text-cyan-100">
          <input
            type="checkbox"
            className="size-5 accent-cyan-300"
            checked={log !== null}
            onChange={(event) => setLog(event.target.checked ? [] : null)}
          />
          {t('instructor')}
        </label>
        {log && (
          <div className="space-y-3 text-sm text-slate-200">
            <p>{t('privacy')}</p>
            {cases.map((key) => {
              const rows = log.filter((row) => row.id === key);
              if (!rows.length) return null;
              return (
                <section key={key} className="border-t border-slate-600 pt-3">
                  <h4 className="mb-2 font-medium text-white">{t(key)}</h4>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {rows.map((row) => (
                      <div key={String(row.transfer)}>
                        <p className="text-cyan-200">
                          {t(row.transfer ? 'transfer' : 'first')} ·{' '}
                          {t('elapsed', { seconds: formatFixed(row.seconds, 1) })}
                        </p>
                        <p>{t(row.choice === 0 ? `${key}X` : `${key}Y`)}</p>
                        <p
                          className={
                            row.contradicted || row.missing.length
                              ? 'text-amber-200'
                              : 'text-emerald-200'
                          }
                        >
                          {finding(row)}
                        </p>
                      </div>
                    ))}
                    {rows.length === 1 && (
                      <button
                        type="button"
                        className={action}
                        onClick={() => {
                          setCurrent(key);
                          start(transferRun(key));
                        }}
                      >
                        {t('transfer')}
                      </button>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </section>
    );
  const { id, second } = run;
  if (id === 'mass' && !run.balance)
    return (
      <section className="p-4 text-white">
        <p role="status">{t('noBalance')}</p>
        <button type="button" className={action} onClick={() => start(null)}>
          {t('back')}
        </button>
      </section>
    );
  const params = figures(run);
  const pick = (i: number) => t(i === 0 ? `${id}X` : `${id}Y`);
  const inspected = (i: number) => t(`${id}${checks[i]}`);
  const unverified = checks.map((_, i) => i).filter((i) => !seen.includes(i));
  const note =
    id === 'partner' ? 'milling-automation-bias' : id === 'near' ? files[Number(second)] : null;
  const correct = choice === run.answer;
  const transferAvailable = log && !log.some((row) => row.id === id && row.transfer);
  const consequence =
    run.transfer && (id === 'noise' || id === 'wheat' || id === 'partner')
      ? t(`${id}Transfer`, params)
      : t(second ? `${id}S` : `${id}R`, params);
  return (
    <section className="min-h-0 flex-1 overflow-y-auto p-4 text-sm leading-relaxed text-slate-200 sm:px-7">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
        <button
          type="button"
          className={action + ' flex items-center gap-2'}
          onClick={() => start(null)}
        >
          <ArrowLeft size={16} />
          {t('back')}
        </button>
        {t('practice')}
      </div>
      <h3 ref={title} tabIndex={-1} className={head}>
        {t(id)}
        {run.transfer && ' · ' + t('transfer')}
      </h3>
      <p className="my-2">{t(`${id}Brief`)}</p>
      <h4 className="my-3 font-semibold text-cyan-200">{t('evidence')}</h4>
      {checks.map((key, i) => (
        <div key={key} className="border-t border-slate-600/60">
          <button
            type="button"
            className="flex min-h-11 w-full items-center gap-2 text-left focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-300"
            aria-expanded={seen.includes(i)}
            aria-disabled={seen.includes(i) || choice !== null}
            onClick={() => {
              if (choice === null && !seen.includes(i)) setSeen([...seen, i]);
            }}
          >
            {seen.includes(i) ? (
              <Check size={16} className="text-emerald-300" />
            ) : (
              <ClipboardList size={16} className="text-cyan-300" />
            )}
            {inspected(i)}
          </button>
          {seen.includes(i) && (
            <p className="pb-3 pl-6 text-cyan-100 tabular-nums">
              {t(
                id === 'near' && run.transfer
                  ? (['nearTransfer1', 'nearTransfer2', 'nearTransfer3'] as const)[i]
                  : id === 'near' && second && i === 2
                    ? 'later'
                    : `${id}${([1, 2, 3] as const)[i]}`,
                params
              )}
            </p>
          )}
        </div>
      ))}
      {choice === null ? (
        <>
          <h4 className="mb-2 mt-4 font-semibold text-cyan-200">{t('decision')}</h4>
          <div className="grid gap-2 sm:grid-cols-2">
            {[0, 1].map((i) => (
              <button
                type="button"
                key={i}
                disabled={!seen.length}
                className={action + ' bg-cyan-400/10 disabled:opacity-50'}
                onClick={() => {
                  if (log && !log.some((row) => row.id === id && row.transfer === run.transfer)) {
                    setLog([
                      ...log,
                      {
                        id,
                        transfer: run.transfer,
                        seconds: (performance.now() - started.current) / 1000,
                        choice: i,
                        contradicted: i !== run.answer,
                        missing: unverified,
                      },
                    ]);
                  }
                  setChoice(i);
                  if (i === run.answer && seen.length === 3)
                    useKnowledgeStore.getState().recordCheckCompleted('school:' + id);
                }}
              >
                {pick(i)}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="mt-3 space-y-2 rounded-xl border border-slate-600 bg-slate-950/50 p-4">
          <h4 tabIndex={-1} ref={review} className="font-semibold text-white">
            {t('result')}: {pick(choice)}
          </h4>
          <p>{t('trail', { trail: seen.map(inspected).join(' → ') })}</p>
          {unverified.length > 0 && (
            <p className="text-amber-200">
              {t('unchecked', { trail: unverified.map(inspected).join(', ') })}
            </p>
          )}
          <p className={correct && !unverified.length ? 'text-emerald-200' : 'text-amber-200'}>
            {t(correct && !unverified.length ? 'right' : 'wrong')}
          </p>
          {!correct && <p>{t(`${id}Cost`, params)}</p>}
          <p>{consequence}</p>
          {unverified.length > 0 && <p>{t('recheck', { name: inspected(unverified[0]) })}</p>}
          {['grey', 'wheat', 'bakers', 'partner'].includes(id) && (
            <Trial key={id + String(second)} run={run} />
          )}
          {['grey', 'wheat', 'mass', 'energy'].includes(id) && <MillingBench />}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={action + ' flex items-center gap-2'}
              onClick={() => start(run)}
            >
              <RotateCcw size={15} />
              {t('retry')}
            </button>
            <button
              type="button"
              className={action}
              onClick={() => start(practiceRun(id, !second))}
            >
              {t('variant')}
            </button>
            {transferAvailable && (
              <button type="button" className={action} onClick={() => start(transferRun(id))}>
                {t('transfer')}
              </button>
            )}
            {note && (
              <button type="button" className={action} onClick={() => openNote(note)}>
                {t('readCaseFile')}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

// The practice bench uses the same assay as the lab. Trying settings
// after the verdict never overwrites the observations behind the decision.
function Trial({ run }: { run: Run }) {
  const t = useT(schoolCopy);
  const [restHours, rest] = useState(run.trialInput.restHours);
  const [sieveEfficiency, sieve] = useState(run.trialInput.sieveEfficiency);
  const [speed, rate] = useState(100);
  const [strong, grain] = useState(run.trialInput.proteinPct >= 12);
  const profile = flourProfile({
    ...(strong ? run.higher : run.base),
    rate: speed / 100,
    sieveEfficiency,
    restHours,
  });
  return (
    <details className="rounded-lg bg-slate-800/80 px-3 pb-1">
      <summary className="cursor-pointer py-3 text-cyan-200">{t('trial')}</summary>
      <label className="flex items-center gap-2 py-2">
        <input type="checkbox" checked={strong} onChange={(e) => grain(e.target.checked)} />
        {t('strong')}
      </label>
      {(
        [
          ['rest', restHours, rest, 2, 24],
          ['sieve', sieveEfficiency, sieve, 65, 100],
          ['speed', speed, rate, 50, 150],
        ] as const
      ).map(([key, value, change, min, max]) => (
        <label key={key} className="block">
          {t(key, { value: formatFixed(value) })}
          <input
            type="range"
            min={min}
            max={max}
            value={value}
            onChange={(e) => change(e.target.valueAsNumber)}
            className="block h-9 w-full accent-cyan-300"
          />
        </label>
      ))}
      <output className="block pb-3 text-cyan-100 tabular-nums">
        {t('grey1', {
          protein: formatFixed(profile.proteinPct, 1),
          ash: formatFixed(profile.ashContent, 2),
          size: formatFixed(profile.particleSize),
          damage: formatFixed(profile.damagedStarch, 1),
        })}
        <br />
        {t('fits', {
          bread: t(customerFit(profile, 'bread') ? 'yes' : 'no'),
          biscuit: t(customerFit(profile, 'biscuit') ? 'yes' : 'no'),
        })}
      </output>
    </details>
  );
}
