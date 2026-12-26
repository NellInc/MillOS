import { Fragment, useState } from 'react';
import { Download, History, Plus, type LucideIcon } from 'lucide-react';
import { useT } from '../i18n';
import { paceMessages } from '../simulation/pace.messages';
import { downloadCopy, wayBack } from '../utils/savedGame';
import { formatPlantStamp } from '../utils/timeFormatting';
import { wayBackMessages } from './WayBackButton.messages';

const focusOnMount = (node: HTMLButtonElement | null) => node?.focus();

/**
 * The ways on from a failed page, beside Reload: when the saved game itself is
 * what fails, every reload meets the same card, and Settings may be out of reach
 * behind it. One goes back to the last good save, the other opens a new game, and
 * both are always there, since the last good save can hold the same fault. The
 * failing game is set aside whole; a browser with no room for that offers it as a
 * file, and only after that a new game without it. Settings, where the mill is
 * still being played, passes `onScreen`; when neither way can keep that mill, the
 * first press says so and the second goes.
 * Nothing shows when no game is kept. It draws inside crash cards, so it reads
 * the browser's records and nothing of the scene.
 * Working if a game that fails on every load can always be left behind from the card.
 */
export function WayBackButton({ onScreen = false, reload = () => window.location.reload() }) {
  const t = useT(wayBackMessages);
  const pace = useT(paceMessages);
  const [way] = useState(() => wayBack(onScreen));
  const [step, setStep] = useState<
    'choose' | 'losing' | 'noRoom' | 'inFile' | 'changed' | 'leaving'
  >('choose');
  if (!way) return null;
  const { previous } = way;
  const leave = (gone: boolean, otherwise: 'noRoom' | 'changed') => {
    setStep(gone ? 'leaving' : otherwise);
    if (gone) reload();
  };
  const choose = (go: () => boolean) => () => {
    if (step === 'choose' && way.losing()) setStep('losing');
    else leave(go(), 'noRoom');
  };
  const alert = (text: string) => (
    <p role="alert" className="w-full text-sm text-amber-200">
      {text}
    </p>
  );
  const button = (
    Icon: LucideIcon,
    label: string,
    press: () => void,
    ref?: typeof focusOnMount
  ) => (
    <button
      ref={ref}
      type="button"
      disabled={step === 'leaving'}
      onClick={press}
      className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-400/60 px-4 py-2 text-left text-sm font-semibold text-slate-100 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-60"
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {label}
    </button>
  );
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {step === 'noRoom' || step === 'inFile' || step === 'changed' ? (
        // Drawn anew when the file has to be made again, so the focus goes to it.
        <Fragment key={step === 'changed' ? 'again' : 'file'}>
          {alert(t(step === 'changed' ? 'changed' : 'noRoom'))}
          {button(
            Download,
            t('saveToFile'),
            () => {
              downloadCopy(way.copy());
              setStep('inFile');
            },
            focusOnMount
          )}
          {step === 'inFile' &&
            button(Plus, t('startNew'), () => leave(way.startWithout(), 'changed'))}
        </Fragment>
      ) : (
        <>
          {step === 'losing' && alert(t('losing'))}
          {previous &&
            button(
              History,
              pace('loadPreviousSave', { when: formatPlantStamp(previous.clock) ?? '' }),
              choose(previous.take)
            )}
          {button(Plus, t('startAgain'), choose(way.startAgain))}
        </>
      )}
    </div>
  );
}
