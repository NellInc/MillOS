import { useState } from 'react';
import { SITE_LAYOUT } from '../../../constants/siteLayout';
import { useT } from '../../../i18n';
import { dustInspectionMessages } from './DustInspection.messages';

const stops = [
  { area: 'silos', observation: 'siloCase', report: 'siloReport' },
  { area: 'rollerMills', observation: 'millCase', report: 'millReport' },
  { area: 'sifters', observation: 'sifterCase', report: 'sifterReport' },
  { area: 'packers', observation: 'packerCase', report: 'packerReport' },
] as const;

// Project the same X/Z anchors as MillScene. The four controls stay large enough
// for touch even where adjacent packers are only a few screen pixels apart.
export function DustInspection() {
  const t = useT(dustInspectionMessages);
  const [stop, setStop] = useState<(typeof stops)[number]>(stops[0]);

  return (
    <details className="border-t border-slate-700 text-xs leading-5 text-slate-200">
      <summary className="min-h-11 cursor-pointer py-3 font-semibold text-cyan-200 focus-visible:ring-2 focus-visible:ring-cyan-400">
        {t('title')}
      </summary>
      <svg
        role="img"
        aria-label={t('plan', { area: t(stop.area) })}
        viewBox="-46 -56 124 126"
        className="millos-well w-full max-h-56 rounded-lg"
      >
        <rect
          x={SITE_LAYOUT.factory.bounds.minX}
          y={SITE_LAYOUT.factory.bounds.minZ}
          width={SITE_LAYOUT.factory.floor.width}
          height={SITE_LAYOUT.factory.floor.depth}
          rx="2"
          fill="none"
          stroke="#475569"
          strokeWidth=".6"
        />
        {stops.map(({ area }) =>
          SITE_LAYOUT.machines[area].map(({ id, position: [x, , z] }) => (
            <g
              key={id}
              transform={`translate(${x} ${z})`}
              className={stop.area === area ? 'text-cyan-300' : 'text-slate-500'}
            >
              {area === 'silos' ? (
                <circle r="5" fill="currentColor" />
              ) : (
                <rect x="-3" y="-2" width="6" height="4" rx=".6" fill="currentColor" />
              )}
              {stop.area === area && (
                <circle
                  r={area === 'silos' ? 6 : 3.85}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth=".6"
                />
              )}
            </g>
          ))
        )}
      </svg>
      <div className="my-2 grid grid-cols-2 gap-1">
        {stops.map((item) => (
          <button
            key={item.area}
            type="button"
            aria-pressed={item === stop}
            onClick={() => setStop(item)}
            className="min-h-11 rounded-md border border-slate-600 px-1 hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-cyan-400 aria-pressed:border-cyan-300 aria-pressed:bg-cyan-400/15 aria-pressed:font-bold aria-pressed:text-cyan-100"
          >
            {t(item.area)}
          </button>
        ))}
      </div>
      <p aria-live="polite">{t(stop.observation)}</p>
      <details key={stop.area}>
        <summary className="min-h-11 cursor-pointer py-3 font-semibold text-cyan-200 focus-visible:ring-2 focus-visible:ring-cyan-400">
          {t('report')}
        </summary>
        <p>{t(stop.report)}</p>
      </details>
      <a
        href="https://www.hse.gov.uk/food/safety-hazards/dustexplosion.htm"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center text-cyan-200 underline underline-offset-4"
      >
        {t('source')}
      </a>
    </details>
  );
}
