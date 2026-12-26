import { useId, useState } from 'react';
import { BadgeCheck, RotateCcw, Wheat } from 'lucide-react';
import { type GrainCard, grainCards, millingBench } from '../../simulation/millingBench';
import { formatFixed as n, useT } from '../../i18n';
import { schoolCopy } from './MillSchool.messages';

const faults = ['clear', 'gap', 'wear', 'blind', 'empty', 'heat'] as const;
const field = 'block min-h-11 w-full rounded border border-slate-600 bg-slate-900 px-2 text-white';
const soft = grainCards.soft;
const goal = millingBench('soft', soft.moisture, soft.hours, 1, 'clear', false).screened;
interface Settings {
  card: GrainCard;
  fault: (typeof faults)[number];
  moisture: number;
  hours: number;
  speed: number;
  fixed: boolean;
}
const reference: Settings = {
  card: 'soft',
  fault: 'clear',
  moisture: soft.moisture,
  hours: soft.hours,
  speed: 100,
  fixed: false,
};

function SampleShelf({ run }: { run: ReturnType<typeof millingBench> }) {
  const id = useId();
  const t = useT(schoolCopy);
  const samples = [
    ['jarsGrain', run.waiting, '#edb44c'],
    ['jarsBran', run.coProduct, '#d68b50'],
    ['jarsHeld', run.backlog, '#ff9772'],
    ['jarsPassed', run.screened, '#fff0c7'],
    ['jarsLoss', run.waste, '#94b6c5'],
  ] as const;
  // The balance below gives the full text equivalent. All five jars share a 1,100 kg scale.
  return (
    <div aria-hidden="true" className="mx-auto max-w-md rounded-lg bg-[#102532] py-2">
      <svg className="w-full" viewBox="0 0 320 82">
        <defs>
          <linearGradient id={id + 'glass'}>
            <stop stopColor="#82d8ea" stopOpacity=".35" />
            <stop offset=".22" stopColor="white" stopOpacity=".1" />
            <stop offset=".65" stopColor="#071626" stopOpacity=".02" />
            <stop offset="1" stopColor="#081622" stopOpacity=".5" />
          </linearGradient>
          <linearGradient id={id + 'lid'}>
            <stop stopColor="#92552e" />
            <stop offset=".28" stopColor="#ffe1a2" />
            <stop offset=".8" stopColor="#b77c40" />
            <stop offset="1" stopColor="#f2c377" />
          </linearGradient>
          <pattern id={id + 'flakes'} width="9" height="7" patternUnits="userSpaceOnUse">
            <path d="M1 3l3-2m2 3 2 1" stroke="#724427" strokeOpacity=".36" />
            <path d="M1 6h2m3-5h1" stroke="#fffdea" strokeOpacity=".8" />
          </pattern>
        </defs>
        <path d="M6 75h308v4H6z" fill="#835b3f" />
        <path d="M6 75h308" stroke="#e1bb80" />
        {samples.map(([key, kg, color], i) => {
          const height = (kg / 1100) * 52;
          return (
            <g key={key} transform={`translate(${32 + i * 64} 0)`}>
              <ellipse cy="73" rx="25" ry="2" fill="#06141c" />
              <rect x="-19" y={71 - height} width="38" height={height} fill={color} />
              <rect x="-19" y={71 - height} width="38" height={height} fill={`url(#${id}flakes)`} />
              <path
                d="M-16 10v4l-5 5v49q0 5 5 5h32q5 0 5-5V19l-5-5v-4Z"
                stroke="#92c5ce"
                fill={`url(#${id}glass)`}
              />
              <path d="M-16 22v32m0 3v5" stroke="#ecffff" strokeOpacity=".55" strokeWidth="2" />
              <path d="M20 24h-8m8 9h-4m4 9h-8m8 9h-4m4 9h-8" stroke="#b2dce2" />
              <rect x="-18" y="5" width="36" height="7" rx="2" fill={`url(#${id}lid)`} />
              <path d="M-16 10h32" stroke="#795024" />
            </g>
          );
        })}
      </svg>
      <div className="grid grid-cols-5 text-center text-[0.75rem] leading-tight text-cyan-100 tabular-nums [overflow-wrap:anywhere]">
        {samples.map(([key, kg]) => (
          <div key={key}>
            {t(key)}
            <b className="block text-white">{t('sampleMass', { kg: n(kg, 1) })}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MillingBench() {
  const t = useT(schoolCopy);
  // A detour through the exercise must leave the learner's own trial intact.
  const [free, setFree] = useState(reference);
  const [challenge, setChallenge] = useState<Settings | null>(null);
  const { card, fault, moisture, hours, speed, fixed } = challenge ?? free;
  function change(values: Partial<Settings>) {
    if (challenge) setChallenge({ ...challenge, ...values });
    else setFree({ ...free, ...values });
  }
  const target = grainCards[card];
  const m = millingBench(card, moisture, hours, speed / 100, fault, fixed);
  function start() {
    setChallenge({ ...reference, fault: 'blind', moisture: 17, speed: 75 });
  }
  function hint() {
    if (m.waiting > 0) return t('feedHint');
    if (fixed && m.backlog > 0) return t('wetHint');
    if (moisture !== soft.moisture) return t('moistureHint');
    if (hours !== soft.hours) return t('restHint');
    if (!fixed || m.backlog > 0 || m.screened !== goal) return t('screenHint');
    return null;
  }
  const advice = challenge && hint();
  return (
    <details className="rounded-lg bg-slate-800/80 px-3 pb-1">
      <summary className="cursor-pointer py-3 text-cyan-200">{t('bench')}</summary>
      <div className="space-y-3 pb-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="flex min-h-11 items-center gap-2 rounded bg-amber-200 px-3 font-semibold text-slate-950 hover:bg-amber-100"
            onClick={start}
          >
            {challenge ? <RotateCcw size={17} /> : <Wheat size={17} />}
            {t(challenge ? 'restartBench' : 'clearScreen')}
          </button>
          {challenge && (
            <button
              type="button"
              className="min-h-11 px-2 text-cyan-200 hover:underline"
              onClick={() => setChallenge(null)}
            >
              {t('freePlay')}
            </button>
          )}
        </div>
        {challenge ? (
          <p className="font-semibold text-amber-100">
            {t(card)} · {t('screenGoal', { kg: n(goal, 1) })}
          </p>
        ) : (
          <label className="block">
            {t('grainCard')}
            <select
              className={field}
              value={card}
              onChange={(e) => change({ card: e.target.value as GrainCard })}
            >
              {(Object.keys(grainCards) as GrainCard[]).map((c) => (
                <option key={c} value={c}>
                  {t(c)}
                </option>
              ))}
            </select>
          </label>
        )}
        <p>
          {t('targetCard', {
            moisture: n(target.moisture, 1),
            hours: n(target.hours),
            stages: n(target.stages),
          })}
        </p>
        {(
          [
            ['water', moisture, 'moisture', 12, 18, 0.5],
            ['benchRest', hours, 'hours', 2, 24, 1],
            ['benchRate', speed, 'speed', 0, 150, 5],
          ] as const
        ).map(([key, v, setting, min, max, step]) => (
          <label className="block" key={key}>
            {t(key, { value: n(v, step === 0.5 ? 1 : 0) })}
            <input
              type="range"
              className="block h-11 w-full accent-cyan-300"
              min={min}
              max={max}
              step={step}
              value={v}
              onChange={(e) => change({ [setting]: e.target.valueAsNumber })}
            />
          </label>
        ))}
        {!challenge && (
          <label className="block">
            {t('fault')}
            <select
              className={field}
              value={fault}
              onChange={(e) => change({ fault: e.target.value as typeof fault, fixed: false })}
            >
              {faults.map((f) => (
                <option key={f} value={f}>
                  {t(f)}
                </option>
              ))}
            </select>
          </label>
        )}
        {fault !== 'clear' && (
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={fixed}
              onChange={(e) => change({ fixed: e.target.checked })}
            />
            {t(challenge ? 'cleanMesh' : 'correct')}
          </label>
        )}
        {challenge && (
          <p
            role="status"
            className={
              advice ? 'text-amber-200' : 'flex items-center gap-2 font-semibold text-emerald-200'
            }
          >
            {advice ?? (
              <>
                <BadgeCheck className="shrink-0" />
                {t('benchWin', { kg: n(m.screened, 1) })}
              </>
            )}
          </p>
        )}
        <SampleShelf run={m} />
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
