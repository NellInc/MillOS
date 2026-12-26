import { useEffect, useState } from 'react';
import { ArrowUp, Check, BusFront, ArrowUpDown, MapPin, X } from 'lucide-react';
import { formatFixed, useT } from '../../i18n';
import { useForkliftDriveStore } from '../../stores/forkliftDriveStore';
import { nearbyStop } from '../../simulation/route42';
import { galleryLift, useLiftPrompt } from '../../stores/galleryLift';
import { useGraphicsStore } from '../../stores/graphicsStore';
import {
  checkHome,
  clockIn,
  shiftOrderLine,
  findingLine,
  startWalkShift,
  useWalkShift,
} from '../../stores/walkShift';
import { useUIStore } from '../../stores/uiStore';
import { route42 } from '../../stores/route42Ride';
import { useWheelchairMode } from '../../stores/wheelchairMode';
import { isNavigationBlockedTarget } from '../../utils/cameraNavigation';
import { firstPersonPose } from '../../utils/firstPersonPose';
import { getTerrainGridSegments } from '../terrain/terrainTypes';
import { miniMapMessages } from './MiniMap.messages';
import { destinations, walkDirection, type Destination, type Direction } from './walkDirections';
import { WalkMap } from './WalkMap';

export type ChoosePlace = (p: Destination | null) => void;
const places = Object.keys(destinations) as Destination[];

function useDirection(goal: Destination | null) {
  const stage = useWalkShift((s) => s.stage);
  const desk = stage === 'investigate' || stage === 'handover' || stage === 'followDesk';
  const [sample, set] = useState<{ goal: Destination; line: Direction | null } | null>(null);
  useEffect(() => {
    if (!goal) {
      set(null);
      return;
    }
    let previous = '';
    const tick = () => {
      if (
        !firstPersonPose.active ||
        route42.riding ||
        galleryLift.moving ||
        useForkliftDriveStore.getState().drivenId
      ) {
        previous = '';
        set(null);
        return;
      }
      if (stage === 'walkHome') checkHome();
      const { x, z, yaw } = firstPersonPose;
      const { upstairs } = galleryLift;
      const chair = useWheelchairMode.getState().enabled;
      const grid = getTerrainGridSegments(useGraphicsStore.getState().graphics.quality);
      const key = [x, z, yaw, upstairs, chair, grid].join();
      if (previous === key) return;
      previous = key;
      set({ goal, line: walkDirection([x, z], yaw, goal, upstairs, chair, grid, desk) });
    };
    tick();
    const timer = setInterval(tick, 160);
    return () => clearInterval(timer);
  }, [goal, desk, stage]);
  return sample && sample.goal === goal ? sample.line : undefined;
}

function handBack() {
  document
    .querySelector<HTMLCanvasElement>('canvas[data-millos-fps-entry="true"]')
    ?.focus({ preventScroll: true });
}

export function RouteSheet({
  goal,
  choose,
  compact,
}: {
  goal: Destination | null;
  choose: ChoosePlace;
  compact: boolean;
}) {
  const t = useT(miniMapMessages);
  const line = useDirection(goal);
  const stage = useWalkShift((s) => s.stage);
  const changeShift = () => {
    if (stage) choose(null);
    else if (startWalkShift()) useUIStore.getState().setShowMiniMap(false);
    handBack();
  };
  // With pointer lock the cursor cannot reach a select. Cycle only while
  // this sheet owns the map; a native input always keeps its own keys.
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.isComposing ||
        isNavigationBlockedTarget(e.target)
      )
        return;
      if (e.code === 'KeyJ') {
        e.preventDefault();
        changeShift();
        return;
      }
      const step = e.code === 'BracketLeft' ? -1 : e.code === 'BracketRight' ? 1 : 0;
      if (!step) return;
      e.preventDefault();
      const index = goal ? places.indexOf(goal) + 1 : 0;
      const n = places.length + 1;
      choose(places[((index + step + n) % n) - 1] ?? null);
    }
    // Claim the map keys before the global J overlay shortcut bubbles.
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [goal, choose, stage]);
  return (
    <>
      <WalkMap direction={line} />
      <button
        type="button"
        aria-keyshortcuts="J"
        onClick={changeShift}
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto w-full min-h-11 px-2 text-sm bg-slate-950 text-cyan-100 focus-visible:outline-2 focus-visible:outline-cyan-200"
      >
        {!compact && <kbd aria-hidden="true">J · </kbd>}
        {t(stage ? 'endWalkShift' : 'startWalkShift')}
      </button>
      <div className="flex items-center pointer-events-auto px-2 bg-slate-950/95 border-t border-cyan-100/20 text-sm text-amber-100">
        {!compact && (
          <kbd className="px-1" aria-hidden="true">
            [
          </kbd>
        )}
        <select
          className="flex-1 min-w-0 min-h-11 px-1 bg-slate-950 text-inherit text-center focus-visible:outline-2 focus-visible:outline-cyan-200"
          aria-label={t('choose')}
          value={goal ?? ''}
          aria-keyshortcuts="[ ]"
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => {
            choose(places.find((p) => p === e.target.value) ?? null);
            handBack();
          }}
        >
          <option value="">{t(goal ? 'endRoute' : 'choose')}</option>
          {places.map((p) => (
            <option key={p} value={p}>
              {t(
                p === 'millStop'
                  ? 'stopMill'
                  : p === 'meadowStop'
                    ? 'stopMeadow'
                    : p === 'lift'
                      ? 'galleryLift'
                      : p
              )}
            </option>
          ))}
        </select>
        {!compact && (
          <kbd className="px-1" aria-hidden="true">
            ]
          </kbd>
        )}
      </div>
    </>
  );
}

// Directions survive G, not V. No camera control, simulation time, or save
// state is written here. A transfer resumes only at the new physical pose.
export function WalkGuide({
  goal,
  clear,
  compact,
}: {
  goal: Destination;
  clear: () => void;
  compact: boolean;
}) {
  const line = useDirection(goal);
  const t = useT(miniMapMessages);
  const stage = useWalkShift((s) => s.stage);
  const tag = useWalkShift((s) => s.sample?.tagId);
  const brief = useWalkShift((s) => s.brief);
  const receipt = useWalkShift((s) => s.receipt);
  const finding = useWalkShift((s) => s.finding);
  useEffect(() => {
    if (stage !== 'clockIn') return;
    const key = (e: KeyboardEvent) => {
      if (
        e.code === 'KeyJ' &&
        !e.defaultPrevented &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.isComposing &&
        !isNavigationBlockedTarget(e.target)
      ) {
        clockIn();
        if (useWalkShift.getState().stage === 'sampleMill') e.preventDefault();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [stage]);
  const lift = useLiftPrompt((s) => s.label);
  if (line === undefined || (line?.change === 'lift' && lift === 'liftHeld')) return null;
  // A circular tolerance around the pad invites boarding from the road,
  // yet walks someone already under the shelter back out into the rain.
  const reached =
    stage === 'shiftDone' ||
    (line &&
      (line.next === 'meadowStop' || line.next === 'millStop'
        ? nearbyStop(...line.path[0]) === (line.next === 'meadowStop' ? 'meadow' : 'mill')
        : line.change === 'lift'
          ? lift === 'liftUp' || lift === 'liftDown'
          : line.metres < (stage === 'clockIn' ? 1.5 : 0.43)));
  const angle = line?.turn ?? 0;
  const bearing =
    Math.abs(angle) < 0.3
      ? 'straight'
      : Math.abs(angle) > 2.63
        ? 'back'
        : angle < 0
          ? 'left'
          : 'right';
  const clock = stage === 'clockIn' && reached && line?.next === 'gate';
  const label = () => {
    if (stage === 'shiftDone') return t(stage);
    if (!line) return t('rejoin');
    if (clock) return t('clockIn');
    if (line.change === 'lift')
      return reached ? t(galleryLift.upstairs ? 'down' : 'up') : t('lift');
    if (reached && (line.change === 'bus' || stage === 'outbound' || stage === 'returnBus'))
      return t(line.next === 'millStop' ? 'boardMeadow' : 'boardMill');
    if (stage && stage !== 'clockIn' && !line.change) return t(stage, { tag: tag ?? '' });
    return reached ? t('arrived', { place: t(goal) }) : t(line.next);
  };
  const Icon = !line
    ? MapPin
    : !reached
      ? ArrowUp
      : line.change === 'bus'
        ? BusFront
        : line.change === 'lift'
          ? ArrowUpDown
          : Check;
  return (
    <div
      data-walk-guide={goal}
      className={`pointer-events-none fixed z-20 flex min-h-11 items-center gap-2 rounded-xl border border-amber-200/35 bg-slate-950/90 pl-3 text-sm font-medium text-amber-100 shadow-md ${compact ? 'top-[max(4.75rem,env(safe-area-inset-top))] left-3 max-w-[46vw] flex-wrap gap-1 text-xs landscape:left-[11.5rem] landscape:max-w-[36vw]' : 'left-4 top-5 max-w-[35vw]'}`}
    >
      <Icon
        size={20}
        aria-hidden="true"
        className="shrink-0"
        style={line && !reached ? { transform: 'rotate(' + angle + 'rad)' } : undefined}
      />
      <div className="min-w-0 flex-1 py-1">
        <span role="status">
          {clock ? (
            <button
              className="pointer-events-auto min-h-11 px-1 underline"
              type="button"
              aria-keyshortcuts="J"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                clockIn();
                handBack();
              }}
            >
              {!compact && <kbd aria-hidden="true">J · </kbd>}
              {label()}
            </button>
          ) : (
            label()
          )}
          {brief && (stage === 'sampleMill' || (stage === 'shiftDone' && receipt)) && (
            <span className="block text-xs text-slate-100">{shiftOrderLine(brief, receipt)}</span>
          )}
          {stage === 'shiftDone' && finding && (
            <span className="block text-xs text-cyan-200">{findingLine(finding)}</span>
          )}
          {line && !reached && <span className="sr-only">, {t(bearing)}</span>}
        </span>
        {line && !reached && (
          <span className="ml-1.5 inline-block tabular-nums text-white">
            {t('distance', { metres: formatFixed(Math.max(1, Math.round(line.metres)), 0) })}
          </span>
        )}
      </div>
      <button
        type="button"
        className="pointer-events-auto grid size-11 place-content-center rounded-lg text-slate-100 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-cyan-300"
        aria-label={t(stage ? 'endWalkShift' : 'endRoute')}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => {
          clear();
          handBack();
        }}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
