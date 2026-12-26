import { Suspense, useLayoutEffect, useRef } from 'react';
import { useDiningCarOpen } from '../../../hooks/useWalkLesson';
import { useT } from '../../../i18n';
import { isBenchmarkRuntime } from '../../../runtime/runtimeMode';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { recoverableLazy } from '../../../utils/recoverableLazy';
import { RecoverableFeatureBoundary } from '../../ErrorBoundary';
import { riversideMessages } from './Riverside.messages';

const Player = recoverableLazy(() => import('./Riverside'));
// Both boarding and the direct screening can read the shift. Keep the
// downloadable player independent of the mill and its persisted stores.
export function RiversidePlayer({ onLeave }: { onLeave?: () => void }) {
  return <Player onLeave={onLeave} simulation={useGameSimulationStore} />;
}
export const useBoarded = useDiningCarOpen;
export function boardCarriage() {
  if (isBenchmarkRuntime()) return;
  useBoarded.setState(true);
}
function leaveCarriage() {
  useBoarded.setState(false);
}

// Open over the live shift. Only release the exact pause acquired here.
// The modal owns keyboard focus, including while the film chunk is loading.
function CarriageDialog() {
  const modal = useRef<HTMLDialogElement>(null);
  const t = useT(riversideMessages);
  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    const before = useGameSimulationStore.getState();
    before.holdClock('tour');
    const hold = useGameSimulationStore.getState().clockHolds.at(-1);
    return () => {
      if (hold?.holder === 'tour' && hold !== before.clockHolds.at(-1))
        before.releaseClock('tour', hold);
      dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={modal}
      role="dialog"
      aria-modal="true"
      aria-label={t('title')}
      onCancel={leaveCarriage}
      className="fixed inset-0 m-auto max-h-none max-w-none h-dvh w-screen bg-slate-950 p-0 text-white"
    >
      <RecoverableFeatureBoundary featureName={t('title')} onDismiss={leaveCarriage}>
        <Suspense
          fallback={
            <button type="button" onClick={leaveCarriage}>
              {t('loading')} · {t('back')}
            </button>
          }
        >
          <RiversidePlayer onLeave={leaveCarriage} />
        </Suspense>
      </RecoverableFeatureBoundary>
    </dialog>
  );
}

export function CarriageHost() {
  return useBoarded() ? <CarriageDialog /> : null;
}
