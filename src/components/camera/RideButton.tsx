import { Video } from 'lucide-react';
import { useT } from '../../i18n';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { useUIStore } from '../../stores/uiStore';
import { rideMessages } from './Ride.messages';
import { rideAlong } from './rideStore';
import { rideButtonClass as button } from './rideStyle';
import { rideKind } from './rideSubjects';

/** "Ride along", for the card of anything that moves. Draws nothing while H3 is off. */
export function RideButton({ id, className = '' }: { id: string; className?: string }) {
  const t = useT(rideMessages);
  const on = useArtSwitch('H3');
  const walking = useUIStore((s) => s.fpsMode);
  if (!on || !rideKind(id)) return null;
  return (
    <button
      type="button"
      data-ride-keep
      onClick={() => rideAlong(id)}
      className={`${button} bg-white/10 text-slate-100 hover:bg-white/15 ${className}`}
    >
      <Video size={16} aria-hidden="true" />
      {t('rideAlong')}
      {walking && (
        <kbd className="hidden rounded bg-slate-700 px-1.5 py-0.5 font-mono text-xs pointer-fine:inline">
          Enter
        </kbd>
      )}
    </button>
  );
}
