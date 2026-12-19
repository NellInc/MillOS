import { create } from 'zustand';
import { useSyncExternalStore } from 'react';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import { useWorldCardStore } from '../worldCard/worldCardStore';
import type { Display } from './processDisplay';

export const useProcessReadout = create<{ display: Display | null }>(() => ({ display: null }));

const subscribe = (notify: () => void) => onVisualTerm('journeyInstruments', notify);
const readScales = () => visualTerm('journeyInstruments').value > 0;

const ink = { normal: 'text-teal-200', warning: 'text-amber-200', fault: 'text-rose-200' };

/** Same formatted sample as the glass in front of the player. Never trap a
 * movement key or make a screen reader announce every updated digit. */
export function ProcessReadout() {
  const display = useProcessReadout((s) => s.display);
  const card = useWorldCardStore((s) => s.card);
  const scales = useSyncExternalStore(subscribe, readScales, readScales);
  if (!display || card) return null;
  return (
    <section
      aria-label={display.title}
      className="pointer-events-none absolute bottom-[62%] w-[min(21rem,94vw)] overflow-hidden rounded-lg border border-teal-200/40 bg-slate-950/95 text-sm leading-tight text-slate-100 shadow-lg md:right-4 md:bottom-auto md:w-[min(21rem,36vw)] [@media(max-height:500px)]:bottom-auto [@media(max-height:500px)]:right-1 [@media(max-height:500px)]:top-1 [@media(max-height:500px)]:w-[min(19rem,42vw)]"
    >
      <header className="flex items-center justify-between gap-2 bg-teal-950 px-3 py-2">
        <strong>{display.title}</strong>
        <span className="text-xs font-semibold uppercase tracking-wide text-teal-100">
          {display.source}
        </span>
      </header>
      {display.state && (
        <div className={`px-3 pt-1.5 font-semibold ${ink[display.tone]}`}>{display.state}</div>
      )}
      <dl className="divide-y divide-slate-600/60 px-3">
        {display.rows.map((row) => (
          <div
            className="relative flex items-baseline justify-between gap-1 py-1.5"
            key={row.label}
          >
            <dt>{row.label}</dt>
            <dd
              className={`flex flex-wrap items-baseline justify-end gap-x-2 text-right ${ink[row.tone]}`}
            >
              {row.state && <span className="text-xs">{row.state}</span>}
              <span
                className={
                  scales
                    ? 'font-mono text-base font-bold leading-5 tabular-nums'
                    : 'font-semibold tabular-nums'
                }
              >
                {row.value}
              </span>
              {scales && row.span !== undefined && (
                <span
                  aria-hidden
                  className="absolute inset-x-0 bottom-0 h-[3px] overflow-hidden bg-slate-700"
                >
                  <span
                    className="block h-full origin-left bg-current"
                    style={{ transform: `scaleX(${row.span})` }}
                  />
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
