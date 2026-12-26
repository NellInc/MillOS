import React from 'react';
import { Check, CircleStop, FastForward, MessageCircleQuestion } from 'lucide-react';
import { useT } from '../../../i18n';
import { endRunOn } from '../../../stores/gameSimulationStore';
import { usePlayRhythmStore } from '../../../stores/playRhythmStore';
import { setPauseForQuestions, setStopAfterShift, startRunOn } from '../../../systems/playRhythm';
import { clockMenuMessages } from './ClockMenu.messages';

/**
 * The three choices that go with the pace, the same wherever a pace is chosen:
 * the clock's menu, Overview and the phone sheet. `inMenu` gives them a menu's
 * roles. A feature's hold refuses Run on; `onRefused` lets the control beside
 * them name it, as it does for a refused pace.
 */
export const PlayRhythmChoices: React.FC<{ inMenu?: boolean; onRefused: () => void }> = ({
  inMenu = false,
  onRefused,
}) => {
  const t = useT(clockMenuMessages);
  const runningOn = usePlayRhythmStore((state) => state.runOnFrom !== null);
  const stopAfterShift = usePlayRhythmStore((state) => state.stopAfterShift);
  const pauseForQuestions = usePlayRhythmStore((state) => state.pauseForQuestions);
  const choices = [
    {
      key: 'runOn',
      Icon: FastForward,
      on: runningOn,
      press: () => {
        if (runningOn) endRunOn();
        else if (startRunOn() !== null) onRefused();
      },
    },
    {
      key: 'stopAfterShift',
      Icon: CircleStop,
      on: stopAfterShift,
      press: () => setStopAfterShift(!stopAfterShift),
    },
    {
      key: 'pauseForQuestions',
      Icon: MessageCircleQuestion,
      on: pauseForQuestions,
      press: () => setPauseForQuestions(!pauseForQuestions),
    },
  ] as const;
  return (
    <div className="mt-1.5 grid gap-1" data-testid="play-rhythm">
      {choices.map(({ key, Icon, on, press }) => (
        <button
          key={key}
          type="button"
          onClick={press}
          {...(inMenu
            ? { role: 'menuitemcheckbox', 'aria-checked': on, tabIndex: -1 }
            : { 'aria-pressed': on })}
          className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
            on ? 'bg-orange-800 text-white' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'
          }`}
        >
          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t(key)}</span>
          {on && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
        </button>
      ))}
    </div>
  );
};
