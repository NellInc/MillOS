import { useId } from 'react';
import { formatFixed, useT } from '../../../i18n';
import { LOOK_SPEED, useLookSettings } from '../../../stores/lookSettings';
import { lookSettingsMessages } from './LookSettings.messages';

/** How the view turns on a walk, by mouse, drag, arrow keys and touch alike. */
export function LookSettings() {
  const t = useT(lookSettingsMessages);
  const id = useId();
  const { speed, invertVertical, setSpeed, setInvertVertical } = useLookSettings();
  const value = t('speedValue', { value: formatFixed(speed, 1) });
  return (
    <div className="mt-3 border-t border-white/5 pt-3 text-xs text-slate-200">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id}>{t('speed')}</label>
        <output htmlFor={id} className="font-mono tabular-nums text-cyan-300">
          {value}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={LOOK_SPEED.min}
        max={LOOK_SPEED.max}
        step={LOOK_SPEED.step}
        value={speed}
        onChange={(event) => setSpeed(Number(event.target.value))}
        aria-valuetext={value}
        className="h-11 w-full cursor-pointer rounded accent-cyan-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
      />
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          checked={invertVertical}
          onChange={(event) => setInvertVertical(event.currentTarget.checked)}
          className="size-4 accent-cyan-400"
        />
        {t('invert')}
      </label>
    </div>
  );
}
