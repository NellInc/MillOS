import { useState } from 'react';
import { create } from 'zustand';
import type { CustomerOrder, OrderExecutionState } from '../../../stores/operationsCampaignStore';
import { firstOrderMessages } from './FirstOrderChoices.messages';
import { useShallow } from 'zustand/react/shallow';
import { CAMERA_PRESETS, useCameraStore } from '../../CameraController';
import { cameraControllerMessages } from '../../CameraController.messages';
import { useUIStore } from '../../../stores/uiStore';
import { useMaterialFlowStore } from '../../../stores/materialFlowStore';
import { formatGrouped, useT } from '../../../i18n';
import { playableShiftMessages } from './PlayableShift.messages';

// The mill in process order, independent of the camera menu's shortcut order.
const stops = ['Silos', 'Milling', 'Sifting', 'Packing', 'Shipping'] as const;
type Stop = (typeof stops)[number];
const drawings = {
  Silos: (
    <>
      <path
        d="M3 12 10 7l7 5v13l-7 5-7-5Zm14 0 7-5 7 5v13l-7 5-7-5Z"
        fill="currentColor"
        fillOpacity=".18"
      />
      <path d="M3 12h28M3 25h28M7 15v7m14-7v7M10 7V4h14v3" />
    </>
  ),
  Milling: (
    <>
      <path d="M3 4h28l-6 8H9ZM4 27h26M7 27v4m20-4v4" fill="currentColor" fillOpacity=".25" />
      <circle cx="10" cy="19" r="6" />
      <circle cx="24" cy="19" r="6" />
      <path d="M8 21l4-4m10 0 4 4M17 5v4" />
    </>
  ),
  Sifting: (
    <>
      <path d="M3 4h28M8 4v5m18-5v5M5 9h24v15H5Z" fill="currentColor" fillOpacity=".18" />
      <path d="M5 14h24M5 19h24M8 24l6 5h6l6-5M10 11.5h1m4 5h1m5 5h1" />
    </>
  ),
  Packing: (
    <>
      <path d="M11 4h12l-3 5v3q7 6 6 16H8q-1-10 6-16V9Z" fill="currentColor" fillOpacity=".22" />
      <path d="M13 10h8M4 31h26M17 24v-6m-3 1 3 2 3-2" />
    </>
  ),
  Shipping: (
    <>
      <path d="M2 8h19v15H2Zm19 5h6l5 6v4H21Z" fill="currentColor" fillOpacity=".22" />
      <path d="M25 14v5h6M6 12h11" />
      <circle cx="8" cy="26" r="3" />
      <circle cx="26" cy="26" r="3" />
    </>
  ),
};

export function showGrainStop(stop: Stop) {
  if (useUIStore.getState().fpsMode) return false;
  const index = CAMERA_PRESETS.findIndex((p) => p.name === stop);
  if (index < 0) return false;
  useCameraStore.getState().setPreset(index);
  return true;
}

type CameraState = ReturnType<typeof useCameraStore.getState>;
const useVisit = create<{
  origin?: ReturnType<NonNullable<CameraState['readOrbit']>>;
  flight?: CameraState['targetPosition'];
  stop?: Exclude<Stop, 'Sifting'>;
}>(() => ({}));

export function ConstraintView({
  order,
  execution,
}: {
  order: CustomerOrder | null;
  execution: OrderExecutionState;
}) {
  const camera = useT(cameraControllerMessages);
  const t = useT(firstOrderMessages);
  const fps = useUIStore((s) => s.fpsMode);
  const visit = useVisit();
  const target = useCameraStore((s) => s.targetPosition);
  const active = useCameraStore((s) => s.activePreset);
  const origin = target && target === visit.flight ? visit.origin : undefined;
  if (fps || (!origin && (!order || execution.orderId !== order.id))) return null;
  const awaitingTruck =
    execution.remainingKg > 0 &&
    execution.finishedAvailableKg > 0 &&
    execution.finishedAvailableKg >= execution.remainingKg - 1;
  const stop =
    execution.stage === 'quality_hold'
      ? 'Packing'
      : (execution.stage !== 'planning' && execution.stage !== 'milling') ||
          (execution.stage === 'milling' && awaitingTruck)
        ? 'Shipping'
        : execution.sourceInventoryKg <= 0 && execution.stage === 'milling'
          ? 'Silos'
          : 'Milling';
  return (
    <div className="mt-1 text-sm text-cyan-100">
      <button
        type="button"
        className="min-h-11 w-full rounded-lg bg-cyan-900/50 px-2 font-semibold hover:bg-cyan-800 focus-visible:outline-2 focus-visible:outline-white"
        onClick={() => {
          if (useUIStore.getState().fpsMode) return;
          const state = useCameraStore.getState();
          if (origin && state.targetPosition === visit.flight) {
            useCameraStore.setState({
              ...origin,
              constraintFlight: null,
              isAnimating: true,
              lensReturning: false,
              cancelledFlight: null,
            });
            useVisit.setState({}, true);
          } else {
            const previous =
              state.readOrbit?.() ??
              (state.targetPosition && state.targetLookAt
                ? {
                    activePreset: state.activePreset,
                    targetPosition: state.targetPosition,
                    targetLookAt: state.targetLookAt,
                    targetFov: state.targetFov,
                  }
                : undefined);
            if (showGrainStop(stop)) {
              const flight = useCameraStore.getState().targetPosition;
              useCameraStore.setState({ constraintFlight: flight });
              useVisit.setState({ origin: previous, flight, stop });
            }
          }
        }}
      >
        {origin ? t('back') : t('focus', { stage: camera('presetName', { name: stop }) })}
      </button>
      {origin &&
        visit.stop === stop &&
        active !== null &&
        CAMERA_PRESETS[active]?.name === stop && <p role="status">{t(stop)}</p>}
    </div>
  );
}

export function GrainRoute() {
  const camera = useT(cameraControllerMessages);
  const t = useT(playableShiftMessages);
  const view = useCameraStore((s) =>
    s.activePreset === null ? undefined : CAMERA_PRESETS[s.activePreset]?.name
  );
  const stop = stops.find((name) => name === view);
  return (
    <div className="mt-2" role="group" aria-label={t('grainRoute')}>
      <div className="grid grid-cols-5 gap-1 rounded-xl bg-slate-950/80 p-1">
        {stops.map((name) => {
          const label = camera('presetName', { name });
          return (
            <button
              key={name}
              type="button"
              aria-label={label}
              aria-pressed={name === stop}
              onClick={() => showGrainStop(name)}
              className="flex min-h-11 items-center justify-center rounded-lg border border-transparent text-cyan-200 hover:bg-cyan-900/50 focus-visible:outline-2 focus-visible:outline-white aria-pressed:border-amber-200/80 aria-pressed:bg-amber-300/15 aria-pressed:text-amber-200"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 34 34"
                className="size-8"
                stroke="currentColor"
                fill="none"
                strokeWidth="1.65"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {drawings[name]}
              </svg>
            </button>
          );
        })}
      </div>
      <div role="status" className="mt-1 text-xs leading-5 text-slate-200">
        {stop && (
          <>
            <strong className="text-amber-200">{camera('presetName', { name: stop })}. </strong>
            {t(stop)}
          </>
        )}
      </div>
    </div>
  );
}

// A one-tonne batch through one real mill/sifter pair. Keep this experiment
// separate from production: the order may be shipping from opening stock.
export function YieldTrial({ corn }: { corn: boolean }) {
  const t = useT(playableShiftMessages);
  const [maize, setMaize] = useState(corn);
  const [guess, setGuess] = useState<number | null>(null);
  const product = maize ? 'semolina' : 'flour';
  const [mill, sifter] = useMaterialFlowStore(
    useShallow((s) => [
      s.machineBuffers
        .get('rm-101')
        ?.conversionRatios.find((c) => c.inputType === (maize ? 'corn_grain' : 'wheat_grain')),
      s.machineBuffers.get('sifter-a')?.conversionRatios.find((c) => c.inputType === product),
    ])
  );
  const extraction = mill?.outputs.find((o) => o.type === product)?.ratio;
  const pass = sifter?.outputs.find((o) => o.type === product)?.ratio;
  if (
    !mill ||
    !sifter ||
    !extraction ||
    !pass ||
    extraction >= 1 ||
    pass >= 1 ||
    Math.abs(mill.outputs.reduce((sum, o) => sum + o.ratio, 0) - 1) > 1e-6 ||
    sifter.outputs.length !== 1
  )
    return null;
  const ground = 1000 * extraction;
  const answer = ground * pass;
  const kg = (mass: number) =>
    t('trialMass', { value: formatGrouped(mass, { maximumFractionDigits: 2 }) });
  const parts = [
    [answer, t(maize ? 'trialMeal' : 'trialFlour'), 'bg-cyan-300'],
    [1000 - ground, t('trialFeed'), 'bg-amber-300'],
    [ground - answer, t('trialLoss'), 'bg-slate-400'],
  ] as const;
  return (
    <details className="mt-2 rounded-xl border border-amber-200/30 bg-slate-950/75 px-3 text-sm text-white">
      <summary className="min-h-11 cursor-pointer py-3 font-semibold text-amber-200">
        {t('trialTitle')}
      </summary>
      <fieldset className="pb-3">
        <legend>{t(maize ? 'trialCorn' : 'trialWheat')}</legend>
        <div className="mt-2 grid grid-cols-3 gap-1">
          {(maize ? [ground, answer, 1000 * pass] : [answer, 1000 * pass, ground]).map((value) => (
            <button
              key={value}
              type="button"
              className="min-h-11 rounded-lg border border-slate-500 text-xs tabular-nums hover:bg-slate-700 aria-pressed:border-amber-200 aria-pressed:text-amber-200"
              aria-pressed={guess === value}
              onClick={() => setGuess(value)}
            >
              {kg(value)}
            </button>
          ))}
        </div>
        <div role="status">
          {guess !== null && (
            <>
              <p className="mt-2">
                {t(
                  guess === answer ? 'trialRight' : guess === ground ? 'trialBefore' : 'trialWhole',
                  { ground: kg(ground), answer: kg(answer) }
                )}
              </p>
              <div aria-hidden="true" className="my-2 flex h-3 overflow-hidden rounded">
                {parts.map(([mass, name, color]) => (
                  <span key={name} className={color} style={{ width: mass / 10 + '%' }} />
                ))}
              </div>
              <dl>
                {parts.map(([mass, name, color]) => (
                  <div key={name} className="flex justify-between gap-2 text-xs leading-6">
                    <dt>
                      <span className={'mr-2 inline-block size-2 rounded-sm ' + color} />
                      {name}
                    </dt>
                    <dd className="tabular-nums">{kg(mass)}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </div>
        <button
          type="button"
          className="mt-1 min-h-11 w-full rounded-lg bg-cyan-900/50 font-semibold text-cyan-100"
          onClick={() => {
            setGuess(null);
            setMaize(!maize);
          }}
        >
          {t(maize ? 'tryWheat' : 'tryCorn')}
        </button>
      </fieldset>
    </details>
  );
}
