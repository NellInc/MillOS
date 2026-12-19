import { useState } from 'react';
import { formatFixed, formatGrouped, useT } from '../i18n';
import { rollSpeedForLineRate } from '../scada/lineRateSetpoint';
import { instrumentMessages } from './InstrumentPreview.messages';

// Worksheet bounds, never alarm bands. A simulated RPM is the hypothetical
// drive input. Neither instrument has a verified physical transfer function.
const points = { idle: 0, nominal: 1, overdrive: 1.2 } as const;
const field =
  'mt-1 block min-h-11 w-full min-w-0 rounded border border-slate-600 bg-slate-800 px-2 text-sm text-white focus-visible:ring-2 focus-visible:ring-cyan-300';

function quantity(text: string, high: number, low = 0) {
  if (!/^\d+(?:[.,]\d+)?$/.test(text)) return null;
  const value = Number(text.replace(',', '.'));
  return value >= low && value <= high ? value : null;
}

function Entry({
  label,
  value,
  change,
  high,
  low = 0,
}: {
  label: string;
  value: string;
  change: (value: string) => void;
  high: number;
  low?: number;
}) {
  const t = useT(instrumentMessages);
  const invalid = value !== '' && quantity(value, high, low) === null;
  return (
    <label className="block min-w-0">
      {label}
      <input
        type="text"
        inputMode="decimal"
        maxLength={12}
        className={field}
        value={value}
        aria-invalid={invalid}
        onChange={(event) => change(event.currentTarget.value)}
      />
      {invalid && (
        <span className="text-amber-300">
          {t('bounds', { low: formatGrouped(low), high: formatGrouped(high) })}
        </span>
      )}
    </label>
  );
}

function CheckPoint({
  condition,
  ratio,
  convention,
}: {
  condition: keyof typeof points;
  ratio: number | null;
  convention: string;
}) {
  const t = useT(instrumentMessages);
  const [shaft, setShaft] = useState('');
  const [amplitude, setAmplitude] = useState('');
  const [stroke, setStroke] = useState('');
  const rpm = rollSpeedForLineRate(points[condition]);
  const speed = ratio === null ? null : rpm / ratio;
  const indicated = quantity(amplitude, 15);
  const travel =
    indicated === null || !convention ? null : indicated * (convention === 'peak' ? 2 : 1);
  function result(value: number | null, reference: number | null, unit: 'RPM' | 'mm') {
    if (value === null) return null;
    return (
      <div className="text-cyan-200 tabular-nums">
        {t(unit === 'RPM' ? 'speedResult' : 'travelResult', { value: formatFixed(value, 2) })}
        {reference !== null && (
          <div>{t('difference', { value: formatFixed(value - reference, 2), unit })}</div>
        )}
      </div>
    );
  }
  return (
    <fieldset className="min-w-0 space-y-2 border-t border-slate-600 pt-2">
      <legend className="pr-2 font-semibold text-white">
        {t('rate', { condition: t(condition), rpm: formatGrouped(rpm) })}
      </legend>
      <Entry label={t('shaft')} value={shaft} change={setShaft} high={20000} />
      {result(speed, quantity(shaft, 20000), 'RPM')}
      <div className="grid grid-cols-2 gap-2">
        <Entry label={t('reading')} value={amplitude} change={setAmplitude} high={15} />
        <Entry label={t('travel')} value={stroke} change={setStroke} high={30} />
      </div>
      {result(travel, quantity(stroke, 30), 'mm')}
    </fieldset>
  );
}

export function InstrumentPreview() {
  const t = useT(instrumentMessages);
  const [ratio, setRatio] = useState('');
  const [convention, setConvention] = useState('');
  return (
    <details className="text-xs text-slate-200">
      <summary className="min-h-11 cursor-pointer py-3 text-cyan-300">{t('preview')}</summary>
      <div className="space-y-3 px-2 pb-3">
        <Entry label={t('ratio')} value={ratio} change={setRatio} low={0.1} high={100} />
        <label className="block">
          {t('convention')}
          <select
            className={field}
            value={convention}
            onChange={(event) => setConvention(event.currentTarget.value)}
          >
            <option value="">{t('choose')}</option>
            <option value="peak">{t('peak')}</option>
            <option value="stroke">{t('stroke')}</option>
          </select>
        </label>
        {(['idle', 'nominal', 'overdrive'] as const).map((condition) => (
          <CheckPoint
            key={condition}
            condition={condition}
            ratio={quantity(ratio, 100, 0.1)}
            convention={convention}
          />
        ))}
      </div>
    </details>
  );
}
