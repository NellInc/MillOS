import { useEffect, useState } from 'react';
import { useT } from '../../i18n';
import { cargoReadyForPickup, FORKLIFT_STATION_KIND } from '../../simulation/forkliftCargoStations';
import { vehicleTelemetryRegistry } from '../../simulation/vehicles/vehicleTelemetryRegistry';
import { forkliftCargoStation } from '../../stores/forkliftCargoStore';
import { FORKLIFT_FLEET_TAGS, useForkliftDriveStore } from '../../stores/forkliftDriveStore';
import { forkliftWorkMessages } from '../../stores/forkliftDriveStore.messages';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { followPallet, usePalletJob } from '../../stores/palletJob';
import { palletMessages } from './PalletJob.messages';

const button =
  'min-h-11 px-1 text-left text-cyan-100 hover:underline focus-visible:outline-2 focus-visible:outline-cyan-300';
export function PalletJob() {
  const t = useT(palletMessages);
  const work = useT(forkliftWorkMessages);
  const session = useMaterialFlowStore((s) => s.sessionId);
  const job = usePalletJob((s) => (s.job?.session === session ? s.job : undefined));
  const driver = useForkliftDriveStore((s) => s.drivenId);
  const refusal = useForkliftDriveStore((s) => s.workRefusal);
  const [expanded, setExpanded] = useState(!!job);
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!expanded) return;
    const timer = setInterval(() => refresh((n) => n + 1), 500);
    return () => clearInterval(timer);
  }, [expanded]);
  const pickup = (id: string) => t(FORKLIFT_STATION_KIND[id].pickup);
  return (
    <div
      className="w-full bg-slate-950/90 px-2 text-xs leading-relaxed text-slate-100"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className={button}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        {t('job')}
        {job && ' · ' + t(job.phase)}
      </button>
      {expanded && (
        <>
          {!job && <p>{t('guess')}</p>}
          {Object.entries(FORKLIFT_STATION_KIND).map(([id, stations]) => {
            if (job?.forklift && id !== job.forklift) return null;
            const tag = FORKLIFT_FLEET_TAGS[id];
            const source = forkliftCargoStation(id, 'pickup');
            const loaded = vehicleTelemetryRegistry.get(id)?.cargo === 'pallet';
            return (
              <div key={id} className="border-t border-cyan-200/20 py-1">
                <p>{t('route', { tag, from: pickup(id), to: t(stations.dropoff) })}</p>
                {(!job || job.phase === 'waiting') && (
                  <p className="text-amber-100">
                    {t(
                      loaded
                        ? 'aboard'
                        : source?.pose && cargoReadyForPickup(source.station)
                          ? 'ready'
                          : 'pending'
                    )}
                  </p>
                )}
                {!job && (
                  <button
                    className={button}
                    type="button"
                    onClick={() => followPallet({ prediction: id })}
                  >
                    {pickup(id)}
                  </button>
                )}
                {!job && (
                  <button
                    className={button}
                    type="button"
                    onClick={() => followPallet({ forklift: id })}
                  >
                    {t('drive', { tag })}
                  </button>
                )}
                {driver === id && refusal && (
                  <p role="alert" className="text-amber-100">
                    {work(refusal)}
                  </p>
                )}
              </div>
            );
          })}
          {job && (
            <>
              {job.prediction && <p>{t('predicted', { bay: pickup(job.prediction) })}</p>}
              <p role="status">
                {job.phase !== 'waiting' &&
                  job.forklift &&
                  t('freed', { bay: pickup(job.forklift) })}{' '}
                {t(job.phase)}
              </p>
              {job.forklift && !driver && (job.phase === 'waiting' || job.phase === 'carrying') && (
                <p>{t('guide')}</p>
              )}
              <button
                className={button}
                type="button"
                onClick={() => usePalletJob.setState({ job: undefined })}
              >
                {t(job.phase === 'waiting' || job.phase === 'carrying' ? 'stop' : 'again')}
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}
