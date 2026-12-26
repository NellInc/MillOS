/**
 * What riding along shows on the screen (art entry H3): the button beside a thing
 * that was clicked, and the bar while the camera rides.
 */
import { Clapperboard, X } from 'lucide-react';
import { translate, useLocale, useT } from '../../i18n';
import { FORKLIFT_FLEET_TAGS } from '../../stores/forkliftDriveStore';
import { residentRole } from '../worldCard/WorldCard';
import { rideMessages } from './Ride.messages';
import { RideButton } from './RideButton';
import { offerPlace } from './rideOffer';
import { rideButtonClass as button } from './rideStyle';
import { letGo, playFilm, useRideStore } from './rideStore';
import { rideKind } from './rideSubjects';

const NAMES: Readonly<Record<string, keyof typeof rideMessages.en>> = {
  'shipping-truck': 'shippingTruck',
  'receiving-truck': 'receivingTruck',
  'railway-engine': 'train',
  'community-autonomous-village-bus': 'bus',
  'field-combine': 'combine',
  'valley-tractor': 'tractor',
  'bran-tractor': 'tractor',
  'valley-cyclist': 'cyclist',
  'canal-boat-under-way': 'boat',
};

function rideName(id: string): string {
  const kind = rideKind(id);
  if (kind === 'person' || id === 'village-cyclist') return residentRole(id);
  if (kind === 'sack') return translate(rideMessages, 'sack');
  if (kind === 'forklift')
    return translate(rideMessages, 'forklift', { tag: FORKLIFT_FLEET_TAGS[id] ?? '' });
  return translate(rideMessages, NAMES[id] ?? 'rideAlong');
}

const plate = 'rounded-xl border border-white/15 bg-slate-950/90 text-slate-100 shadow-xl';

export function RideControls() {
  const t = useT(rideMessages);
  useLocale();
  const { offered, riding, film } = useRideStore();
  return (
    <>
      {offered && !riding && (
        <div
          ref={offerPlace}
          data-ride-keep
          data-testid="ride-offer"
          className={`${plate} pointer-events-auto fixed left-0 top-0 z-40 flex items-center gap-1 py-0.5 pl-3 pr-0.5 text-sm will-change-transform`}
          style={{ visibility: 'hidden' }}
        >
          <span className="pr-1">{rideName(offered)}</span>
          <RideButton id={offered} />
        </div>
      )}
      {riding && (
        <section
          data-ride-keep
          data-testid="ride-bar"
          aria-label={t('ridingWith')}
          // Just above the dock.
          style={{ bottom: 'calc(7.25rem + env(safe-area-inset-bottom))' }}
          className={`${plate} pointer-events-auto fixed left-1/2 z-40 flex max-w-full -translate-x-1/2 items-center gap-1 py-0.5 pl-4 pr-0.5`}
        >
          <span aria-live="polite" className="truncate pr-2 text-sm font-semibold">
            {rideName(riding)}
          </span>
          <button
            type="button"
            aria-pressed={film}
            onClick={film ? () => useRideStore.setState({ film: false }) : playFilm}
            className={`${button} ${film ? 'bg-amber-300 text-slate-950 hover:bg-amber-200' : 'hover:bg-white/15'}`}
          >
            <Clapperboard size={16} aria-hidden="true" />
            {t('film')}
          </button>
          <button type="button" onClick={letGo} className={`${button} hover:bg-white/15`}>
            <X size={16} aria-hidden="true" />
            {t('letGo')}
          </button>
        </section>
      )}
    </>
  );
}
