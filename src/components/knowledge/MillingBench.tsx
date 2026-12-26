import { useState } from 'react';
import { type GrainCard, grainCards, millingBench } from '../../simulation/millingBench';
import { formatFixed as n, useT } from '../../i18n';
import { schoolCopy } from './MillSchool.messages';

const faults = ['clear', 'gap', 'wear', 'blind', 'empty', 'heat'] as const;
const field = 'block min-h-11 w-full rounded border border-slate-600 bg-slate-900 px-2 text-white';
export function MillingBench() {
  const t = useT(schoolCopy);
  const [card, select] = useState<GrainCard>('soft');
  const [fault, choose] = useState<(typeof faults)[number]>('clear');
  const [moisture, wet] = useState(14.5);
  const [hours, rest] = useState(8);
  const [speed, rate] = useState(100);
  const [fixed, fix] = useState(false);
  const target = grainCards[card];
  const m = millingBench(card, moisture, hours, speed / 100, fault, fixed);
  return (
    <details className="rounded-lg bg-slate-800/80 px-3 pb-1">
      <summary className="cursor-pointer py-3 text-cyan-200">{t('bench')}</summary>
      <div className="space-y-3 pb-3">
        <label className="block">
          {t('grainCard')}
          <select
            className={field}
            value={card}
            onChange={(e) => select(e.target.value as GrainCard)}
          >
            {(Object.keys(grainCards) as GrainCard[]).map((c) => (
              <option key={c} value={c}>
                {t(c)}
              </option>
            ))}
          </select>
        </label>
        <p>
          {t('targetCard', {
            moisture: n(target.moisture, 1),
            hours: n(target.hours),
            stages: n(target.stages),
          })}
        </p>
        {(
          [
            ['water', moisture, wet, 12, 18, 0.5],
            ['benchRest', hours, rest, 2, 24, 1],
            ['benchRate', speed, rate, 0, 150, 5],
          ] as const
        ).map(([key, v, set, min, max, step]) => (
          <label className="block" key={key}>
            {t(key, { value: n(v, step === 0.5 ? 1 : 0) })}
            <input
              type="range"
              className="block h-11 w-full accent-cyan-300"
              min={min}
              max={max}
              step={step}
              value={v}
              onChange={(e) => set(e.target.valueAsNumber)}
            />
          </label>
        ))}
        <label className="block">
          {t('fault')}
          <select
            className={field}
            value={fault}
            onChange={(e) => {
              choose(e.target.value as typeof fault);
              fix(false);
            }}
          >
            {faults.map((f) => (
              <option key={f} value={f}>
                {t(f)}
              </option>
            ))}
          </select>
        </label>
        {fault !== 'clear' && (
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={fixed} onChange={(e) => fix(e.target.checked)} />
            {t('correct')}
          </label>
        )}
        <output className="block space-y-2 tabular-nums text-cyan-100">
          <span className="block">
            {t('balanceIn', {
              water: n(m.water, 1),
              waiting: n(m.waiting, 1),
              feed: n(m.milled, 1),
            })}
          </span>
          <span className="block">
            {target.stages === 2 && (
              <span className="block">
                {t('split', { water: n(m.water / 2, 2), hours: n(hours / 2, 1) })}
              </span>
            )}
            {m.productC !== null
              ? t('offRoll', {
                  temp: n(m.productC, 1),
                  yield: n(m.extraction * 100, 1),
                  bran: n(m.coProduct, 1),
                })
              : t('disengaged')}
          </span>
          {m.limited && <span className="block text-amber-200">{t('limited')}</span>}
          <span className="block">
            {t('balanceOut', {
              waiting: n(m.backlog, 1),
              screened: n(m.screened, 1),
              loss: n(m.waste, 1),
            })}
          </span>
        </output>
      </div>
    </details>
  );
}
