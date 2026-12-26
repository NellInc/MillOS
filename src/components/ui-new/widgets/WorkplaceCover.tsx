import { useEffect, useState } from 'react';
import { dispatchOpenWorkspace } from '../../../utils/millosNavigation';
import { useT, formatFixed } from '../../../i18n';
import {
  ABSENCE_MINUTES,
  crewAway,
  qualifiedToCover,
  shiftAbsentee,
} from '../../../simulation/workplaceCampaign';
import { shipmentOrdersFrom } from '../../../simulation/shipmentPlan';
import { useMaterialFlowStore } from '../../../stores/materialFlowStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { benchQueue, operatorBenchTests, useQCLabStore } from '../../../stores/qcLabStore';
import type { WorkplaceState } from '../../../types/workplace';
import { workplaceLabMessages } from './WorkplaceLab.messages';

function BatchEvidence() {
  const t = useT(workplaceLabMessages);
  return (
    <button
      type="button"
      className="min-h-11 font-medium text-cyan-200 underline underline-offset-4 hover:text-white focus-visible:outline-cyan-300"
      onClick={() => dispatchOpenWorkspace('overview')}
    >
      {t('batchEvidence')}
    </button>
  );
}

// Only subscribe to the fast plant stores during the opening absence.
function CoverBench({ waiting }: { waiting: boolean }) {
  const t = useT(workplaceLabMessages);
  const running = useQCLabStore((s) => s.qcLab.bench?.batchId);
  const first = useQCLabStore((s) => s.qcLab.benchFirst);
  const orders = useOperationsCampaignStore((s) => s.orders);
  const next = useMaterialFlowStore(
    (flow) =>
      benchQueue(
        flow.productionBatches,
        shipmentOrdersFrom(orders),
        (packerId, material) => {
          const buffer = flow.machineBuffers.get(packerId);
          return (
            flow.currentPackerFlowRate > 0 &&
            !!buffer?.isProcessing &&
            buffer.inputBuffer.some((entry) => entry.type === material && entry.amount > 1)
          );
        },
        first,
        operatorBenchTests(useQCLabStore.getState().qcLab, flow.productionBatches)
      ).find((batch) => batch.id !== running)?.id
  );
  return (
    <>
      {running && <p>{t('benchUnderTest', { batch: running })}</p>}
      {next && <p>{t(waiting ? 'benchOnHold' : 'benchNext', { batch: next })}</p>}
      {!running && !next && <p>{t('benchEmpty')}</p>}
      {(running || next) && <BatchEvidence />}
    </>
  );
}

export function WorkplaceCover({ state }: { state: WorkplaceState }) {
  const t = useT(workplaceLabMessages);
  const c = state.campaign;
  // A running test is an observation, never proof of release or of who
  // began it. Only retain it for the observed shift in this plant session.
  const observing =
    state.phase === 'active' &&
    state.minute < ABSENCE_MINUTES &&
    shiftAbsentee(state) === 'quality' &&
    crewAway(state, 'maintenance');
  const batch = useQCLabStore((s) => (observing ? s.qcLab.bench?.batchId : undefined));
  const session = useMaterialFlowStore((s) => s.sessionId);
  const [seen, setSeen] = useState<{
    batch: string;
    session: string;
    seed: number;
    season?: number;
  }>();
  useEffect(() => {
    if (batch) setSeen({ batch, session, seed: state.seed, season: c?.season });
  }, [batch, session, state.seed, c?.season]);
  if (!c || !c.draw || state.improvement || state.mode !== 'game') return null;
  const opening = state.phase === 'active' && state.minute < ABSENCE_MINUTES;
  const qualityAway = shiftAbsentee(state) === 'quality';
  if (opening && qualityAway && state.planId === 'cover') {
    const waiting = crewAway(state, 'quality');
    return (
      <div className="break-words text-cyan-100">
        <p className="font-semibold">
          {t(waiting ? 'qualityWaiting' : 'qualityCovered', {
            minute: formatFixed(ABSENCE_MINUTES, 0),
          })}
        </p>
        <CoverBench waiting={waiting} />
      </div>
    );
  }

  // Read the finished shift itself, including after moving to the next
  // deliberation. Consent can have expired or been withdrawn by review.
  const previous = c.history.at(-1);
  const record =
    state.phase === 'review' || (state.phase === 'active' && !opening)
      ? state
      : state.phase === 'deliberating'
        ? previous
        : undefined;
  if (!record || record.planId !== 'cover') return null;
  const volunteer = record.members.find((member) => member.extraMinutes > 0);
  const moved =
    (record === state
      ? qualityAway
      : previous &&
        shiftAbsentee({ ...state, campaign: { ...c, shift: previous.shift } }) === 'quality') &&
    volunteer?.id === 'maintenance' &&
    state.members.some((m) => m.id === volunteer.id && qualifiedToCover(m, 'quality'));
  if (!moved && !record.refusalsRespected && !record.promisesKept) return null;
  return (
    <div className="text-slate-200">
      <h4 className="font-semibold text-white">{t('coverHandover')}</h4>
      {moved && <p>{t('benchHandover', { minutes: formatFixed(volunteer.extraMinutes, 1) })}</p>}
      {moved &&
        seen &&
        seen.session === session &&
        seen.seed === record.seed &&
        seen.season === c.season && (
          <>
            <p>{t('benchObserved', { batch: seen.batch })}</p>
            <BatchEvidence />
          </>
        )}
      {record.refusalsRespected > 0 && <p>{t('coverDeclined')}</p>}
      {record.promisesKept > 0 && <p>{t('recoveryKept')}</p>}
      {volunteer && volunteer.recoveryOwedMinutes > 0 && (
        <p>{t('recoveryDue', { minutes: formatFixed(volunteer.recoveryOwedMinutes, 1) })}</p>
      )}
    </div>
  );
}
