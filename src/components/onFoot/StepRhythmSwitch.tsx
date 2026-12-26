import { useReducedMotion } from '../../hooks/useReducedMotion';
import { defineMessages, useT } from '../../i18n';
import { useStepRhythm } from '../../stores/stepRhythm';
import { useWheelchairMode } from '../../stores/wheelchairMode';

const messages = defineMessages({
  en: { stepRhythm: 'View moves with each step' },
  'pt-BR': { stepRhythm: 'A visão acompanha os passos' },
});

/**
 * On the card shown before a walk (H2), and in Settings, where the box comes
 * first as on its neighbours. A chair has none, and reduced motion has turned
 * it off.
 */
export function StepRhythmSwitch({ inSettings = false }: { inSettings?: boolean }) {
  const t = useT(messages);
  const { on, setOn } = useStepRhythm();
  const seated = useWheelchairMode((s) => s.enabled);
  const still = useReducedMotion();
  if (seated || still) return null;
  if (inSettings)
    return (
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-xs text-slate-200">
        <input
          type="checkbox"
          checked={on}
          onChange={(event) => setOn(event.target.checked)}
          className="size-4 accent-cyan-400"
        />
        {t('stepRhythm')}
      </label>
    );
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-left text-sm text-slate-200">
      {t('stepRhythm')}
      <input
        type="checkbox"
        checked={on}
        onChange={(event) => setOn(event.target.checked)}
        className="size-5 accent-cyan-300 focus-visible:outline-2 focus-visible:outline-cyan-200"
      />
    </label>
  );
}
