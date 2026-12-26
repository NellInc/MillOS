import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlertTriangle, Download, RotateCcw, X } from 'lucide-react';
import { useT } from '../i18n';
import { isBenchmarkRuntime } from '../runtime/runtimeMode';
import { useGraphicsStore } from '../stores/graphicsStore';
import { clearPageTrouble, usePageTrouble } from '../stores/pageTroubleStore';
import { watchPlantFaults } from '../systems/plantFaultWatch';
import { startQuietPanelFetch } from '../utils/quietPanelFetch';
import { copyThisGame, downloadCopy } from '../utils/savedGame';
import { pageTroubleMessages } from './PageTroubleCard.messages';
import { WayBackButton } from './WayBackButton';

const PRIMARY =
  'mx-auto flex min-h-11 items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950 hover:bg-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400';

/** The one way to keep a mill the browser cannot save; none when it cannot be copied either. */
function SaveCopyButton() {
  const t = useT(pageTroubleMessages);
  const [copy] = useState(copyThisGame);
  if (copy === null) return null;
  return (
    <button type="button" onClick={() => downloadCopy(copy)} className={`${PRIMARY} mb-2`}>
      <Download className="h-4 w-4" aria-hidden="true" />
      {t('saveCopy')}
    </button>
  );
}

/**
 * The page looking after itself: the card for trouble only a reload mends, the
 * watch on the plant's update, and the quiet fetch of panel files. Nothing in a
 * benchmark or capture run.
 *
 * A native modal dialog, so it stands over anything already open (the camera
 * tour is one too), takes focus on its first button and gives it back. When the
 * saved shift itself is what fails, a reload meets the same card, so a game
 * error also has the way back to the last good save, and Close. A mill that
 * cannot be saved can be taken as a copy before the reload loses it.
 * Working if the card can be answered from the keyboard with a tour, a panel or
 * a decision open behind it.
 */
export function PageTroubleCard({ reload = () => window.location.reload() }) {
  const t = useT(pageTroubleMessages);
  const { trouble, unsaved } = usePageTrouble();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (isBenchmarkRuntime()) return;
    const stopWatching = watchPlantFaults();
    const stopFetching = startQuietPanelFetch();
    return () => {
      stopWatching();
      stopFetching();
    };
  }, []);

  useLayoutEffect(() => {
    if (!trouble) return;
    const node = dialog.current;
    // A walking player's mouse is held by the view; the button needs it.
    document.exitPointerLock?.();
    node?.showModal();
    return () => node?.close();
  }, [trouble]);

  if (!trouble) return null;
  const canClose = trouble === 'gameError';
  return (
    <dialog
      ref={dialog}
      aria-labelledby="page-trouble-title"
      aria-describedby="page-trouble-body"
      className="fixed inset-0 m-auto h-fit w-[calc(100%-2rem)] max-w-sm rounded-xl border border-amber-500/50 bg-slate-900 p-6 text-center text-white backdrop:bg-slate-950/65"
      onCancel={(event) => {
        if (!canClose) event.preventDefault();
      }}
      // A browser may close a dialog on a second Escape whatever cancel says.
      // The event comes late, so one trouble giving way to another has already
      // opened the dialog again.
      onClose={(event) => {
        const node = event.currentTarget;
        if (node.open || !node.isConnected) return;
        if (canClose) clearPageTrouble(trouble);
        else node.showModal();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-amber-500" aria-hidden="true" />
      <h2 id="page-trouble-title" className="mb-2 text-lg font-bold">
        {t(`${trouble}Title`)}
      </h2>
      <p id="page-trouble-body" className="mb-4 text-slate-300">
        {t(unsaved ? 'unsavedBody' : `${trouble}Body`)}
      </p>
      {unsaved && <SaveCopyButton />}
      {trouble === 'viewUnsteady' && (
        <button
          type="button"
          onClick={() => {
            useGraphicsStore.getState().setGraphicsQuality('low');
            reload();
          }}
          className={`${PRIMARY} mb-2`}
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {t('reloadLow')}
        </button>
      )}
      <button type="button" onClick={reload} className={PRIMARY}>
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
        {t('reload')}
      </button>
      {trouble === 'gameError' && (
        <div className="mt-3">
          <WayBackButton reload={reload} />
        </div>
      )}
      {canClose && (
        <button
          type="button"
          onClick={() => clearPageTrouble(trouble)}
          aria-label={t('close')}
          className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-lg text-slate-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      )}
    </dialog>
  );
}
