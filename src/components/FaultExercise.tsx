import { useEffect, useRef, useState } from 'react';
import { upperFirst, useT } from '../i18n';
import {
  FAULT_TYPES,
  answerFaultExercise,
  chooseFault,
  endFaultExercise,
  instrumentsOf,
  startFaultExercise,
  useFaultExercise,
} from '../scada/faultExercise';
import { getTagById } from '../scada/tagDatabase';
import type { FaultType, TagDefinition, TagValue } from '../scada/types';
import { useProductionStore } from '../stores/productionStore';
import { faultExerciseMessages } from './FaultExercise.messages';
import { FAULT_LABEL_KEYS, scadaPanelMessages } from './SCADAPanel.messages';

const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-60';
const PRIMARY = `min-h-11 rounded-lg bg-cyan-700 px-4 text-sm font-medium text-white hover:bg-cyan-600 ${FOCUS}`;
const SECONDARY = `min-h-11 rounded-lg bg-slate-700/50 px-4 text-sm text-slate-200 hover:bg-slate-600/50 ${FOCUS}`;
const FIELD = `mt-1 block w-full min-h-11 rounded-lg bg-slate-800 px-3 text-sm text-white ${FOCUS}`;

/** The Simulation Lab's puzzle: which instrument of this machine is wrong, and how. */
export function FaultExercise({
  enabled,
  busy,
  values,
  format,
}: {
  enabled: boolean;
  /** A fault injected by name is running: that one is no secret. */
  busy: boolean;
  values: Map<string, TagValue>;
  format: (value: TagValue, tag: TagDefinition) => string;
}) {
  const t = useT(faultExerciseMessages);
  const tp = useT(scadaPanelMessages);
  const exercise = useFaultExercise((state) => (enabled ? state.exercise : null));
  const machines = useProductionStore((state) => state.machines);
  const [tagId, setTagId] = useState('');
  const [faultType, setFaultType] = useState<FaultType>(FAULT_TYPES[0]);
  const verdict = exercise?.verdict;
  const step = !exercise ? 'idle' : verdict ? 'answered' : 'open';

  // The pressed button goes with its step: the next one takes the focus it held.
  const head = useRef<HTMLElement | null>(null);
  const pressed = useRef(false);
  useEffect(() => {
    if (pressed.current) head.current?.focus();
    pressed.current = false;
  }, [step]);
  const press = (action: () => void) => () => {
    pressed.current = true;
    action();
  };

  if (!exercise)
    return (
      <button
        type="button"
        ref={(element) => {
          head.current = element;
        }}
        disabled={
          !enabled ||
          busy ||
          !chooseFault(
            0,
            values,
            machines.map((machine) => machine.id)
          )
        }
        onClick={press(() => {
          startFaultExercise(Date.now());
          const hidden = useFaultExercise.getState().exercise;
          if (hidden) setTagId(instrumentsOf(hidden.machineId)[0].id);
        })}
        className={`w-full text-left ${PRIMARY}`}
      >
        {t('start')}
      </button>
    );

  const faultName = (type: FaultType) => upperFirst(tp(FAULT_LABEL_KEYS[type].name));
  const tag = getTagById(exercise.tagId);
  return (
    <section
      aria-labelledby="fault-exercise-title"
      className="space-y-3 rounded-lg border border-cyan-400/40 p-3"
    >
      <h3
        id="fault-exercise-title"
        ref={(element) => {
          head.current = element;
        }}
        tabIndex={-1}
        className="text-sm font-medium text-white focus:outline-none"
      >
        {verdict && verdict.result !== 'shown'
          ? t(verdict.result)
          : t('title', {
              machine:
                machines.find((unit) => unit.id === exercise.machineId)?.name ?? exercise.machineId,
            })}
      </h3>
      {verdict && tag ? (
        <>
          <div className="text-sm text-slate-200">
            {t('was', { instrument: tag.name, fault: faultName(exercise.faultType) })}
            <div className="tabular-nums">
              {t('against', {
                shown: format(verdict.shown, tag),
                actual: format(verdict.actual, tag),
              })}
            </div>
          </div>
          <button type="button" onClick={press(endFaultExercise)} className={PRIMARY}>
            {t('clear')}
          </button>
        </>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            press(() => answerFaultExercise({ tagId, faultType }))();
          }}
        >
          <label className="block text-xs text-slate-200">
            {t('instrument')}
            <select
              value={tagId}
              onChange={(event) => setTagId(event.target.value)}
              className={FIELD}
            >
              {instrumentsOf(exercise.machineId).map((instrument) => (
                <option key={instrument.id} value={instrument.id}>
                  {instrument.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-slate-200">
            {t('fault')}
            <select
              value={faultType}
              onChange={(event) => setFaultType(event.target.value as FaultType)}
              className={FIELD}
            >
              {FAULT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {faultName(type)}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={PRIMARY}>
              {t('answer')}
            </button>
            <button
              type="button"
              onClick={press(() => answerFaultExercise(null))}
              className={SECONDARY}
            >
              {t('show')}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
