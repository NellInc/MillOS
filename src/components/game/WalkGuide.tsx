import { useEffect, useMemo, useState } from 'react';
import { ArrowUp, Check, BusFront, ArrowUpDown, MapPin, X } from 'lucide-react';
import { formatFixed, useT, getLocale } from '../../i18n';
import { FORKLIFT_FLEET_TAGS, useForkliftDriveStore } from '../../stores/forkliftDriveStore';
import { inStationArea } from '../../constants/stationArea';
import { nearbyStop } from '../../simulation/route42';
import { isMillGoal, millStand, millTagName } from '../../simulation/millRound';
import { galleryLift, useLiftPrompt } from '../../stores/galleryLift';
import { useGraphicsStore } from '../../stores/graphicsStore';
import {
  checkHome,
  endWalkShift,
  resumeWalkShift,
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
import { destinations, walkDirection, type Direction, type WalkGoal } from './walkDirections';
import { useIncidentApproach, useWalkableIncident } from './incidentWalk';
import { type JobPlace, jobActive, jobLine, placeName } from './palletGuide';
import { type PalletWay, palletWay, useFollowedJob } from './followedPallet';
import { palletMessages } from './PalletJob.messages';
import { incidentTitle } from '../../stores/incidentText';
import { isWorkGoal, workApproach, workName, workOfGoal } from '../../chronicle/workSites';
import { useWorkGoals } from '../../stores/finishedWorks';
import { WalkMap } from './WalkMap';
import { boardCarriage, useBoarded } from '../scenery/riverside/boarding';
import { riversideMessages } from '../scenery/riverside/Riverside.messages';

export type ChoosePlace = (p: WalkGoal | null) => void;
const markedPlaces = Object.keys(destinations) as WalkGoal[];

/** A place's name; the live incident goes by its own title. */
function usePlaceName() {
  const t = useT(miniMapMessages);
  const pallet = useT(palletMessages);
  const incident = useWalkableIncident();
  return (place: WalkGoal) => {
    if (isWorkGoal(place)) return workName(workOfGoal(place));
    if (isMillGoal(place)) return millTagName(place.slice('mill:'.length));
    if (place === 'pallet') return pallet('job');
    if (place === 'incident') return incident ? incidentTitle(incident) : '';
    return t(place);
  };
}

/**
 * The marked places, then the finished works, the live incident, the followed
 * pallet and the mill a shift is asked about, while there are any.
 */
function usePlaces(pallet: boolean, goal: WalkGoal | null) {
  const works = useWorkGoals();
  const live = !!useWalkableIncident();
  const mill = goal && isMillGoal(goal) ? goal : null;
  return useMemo<WalkGoal[]>(
    () => [
      ...markedPlaces,
      ...works,
      ...(live ? (['incident'] as const) : []),
      ...(pallet ? (['pallet'] as const) : []),
      ...(mill ? [mill] : []),
    ],
    [works, live, pallet, mill]
  );
}

/** A direction; for the followed pallet, with where that is and whether the player is there. */
type Line = Direction & { place?: JobPlace; met?: boolean };

function useDirection(goal: WalkGoal | null) {
  const beacon = useIncidentApproach(useWalkableIncident());
  const approach = useMemo(() => {
    if (goal && isMillGoal(goal)) return { path: [millStand(goal)], upstairs: false };
    return goal && isWorkGoal(goal) ? workApproach(goal) : beacon;
  }, [goal, beacon]);
  const job = useFollowedJob();
  const stage = useWalkShift((s) => s.stage);
  const desk = stage === 'investigate' || stage === 'handover' || stage === 'followDesk';
  const [sample, set] = useState<{ goal: WalkGoal; line: Line | null } | null>(null);
  useEffect(() => {
    if (!goal) {
      set(null);
      return;
    }
    let previous = '';
    const tick = () => {
      // Its forklift moves, so where the pallet is gets asked at every tick.
      const pallet: PalletWay | null = goal === 'pallet' ? palletWay(job) : null;
      if (firstPersonPose.active && pallet?.drive) {
        const { drive, place } = pallet;
        const key = [place.at, drive.metres.toFixed(1), drive.turn.toFixed(2)].join();
        if (previous === key) return;
        previous = key;
        set({ goal, line: { ...drive, place } });
        return;
      }
      if (
        !firstPersonPose.active ||
        route42.riding ||
        galleryLift.moving ||
        useForkliftDriveStore.getState().drivenId ||
        (goal === 'pallet' && !pallet)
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
      const key = [
        x,
        z,
        yaw,
        upstairs,
        chair,
        grid,
        pallet?.place.at,
        pallet?.stand,
        pallet?.met(Infinity),
      ].join();
      if (previous === key) return;
      previous = key;
      const met = pallet ? { path: [pallet.stand], upstairs: false } : approach;
      const direct = (fromWork: boolean) =>
        walkDirection([x, z], yaw, goal, upstairs, chair, grid, desk, met, fromWork);
      // Off the marked runs, set out from a path beside a lane or to a finished work.
      const line = direct(false) ?? (goal === 'pallet' ? null : direct(true));
      set({
        goal,
        line:
          line && pallet
            ? { ...line, place: pallet.place, met: !line.change && pallet.met(line.metres) }
            : line,
      });
    };
    tick();
    const timer = setInterval(tick, 160);
    return () => clearInterval(timer);
  }, [goal, desk, stage, approach, job]);
  return sample && sample.goal === goal ? sample.line : undefined;
}

/** This close to a path's end there is no way left to point. */
const AT_END_METRES = 0.43;

function Arrow({ turn, size }: { turn: number; size: number }) {
  return (
    <ArrowUp
      size={size}
      aria-hidden="true"
      className="shrink-0"
      style={{ transform: 'rotate(' + turn + 'rad)' }}
    />
  );
}

function Metres({ value }: { value: number }) {
  const t = useT(miniMapMessages);
  return (
    <span className="tabular-nums">
      {t('distance', { metres: formatFixed(Math.max(1, Math.round(value)), 0) })}
    </span>
  );
}

function handBack() {
  document
    .querySelector<HTMLCanvasElement>('canvas[data-millos-fps-entry="true"]')
    ?.focus({ preventScroll: true });
}

/** On foot in the station's grounds, where the dining car can be boarded from the map. */
const atStation = () =>
  firstPersonPose.active &&
  !route42.riding &&
  !useForkliftDriveStore.getState().drivenId &&
  inStationArea(firstPersonPose.x, firstPersonPose.z);

function useAtStation(asked: boolean) {
  const [there, set] = useState(false);
  useEffect(() => {
    if (!asked) return;
    const tick = () => set(atStation());
    tick();
    const timer = setInterval(tick, 160);
    return () => {
      clearInterval(timer);
      set(false);
    };
  }, [asked]);
  return there;
}

/** Within this of the gate's mark, the player can clock in. */
const GATE_REACH_METRES = 1.5;

/** The gate's one action, on the sheet and on the walk's own card alike. */
function ClockInButton({ compact }: { compact: boolean }) {
  const t = useT(miniMapMessages);
  return (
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
      {t('clockIn')}
    </button>
  );
}

export function RouteSheet({
  goal,
  choose,
  compact,
}: {
  goal: WalkGoal | null;
  choose: ChoosePlace;
  compact: boolean;
}) {
  const t = useT(miniMapMessages);
  const carriage = useT(riversideMessages);
  const name = usePlaceName();
  const pallet = useT(palletMessages);
  const job = useFollowedJob();
  const followed = job && (jobActive(job) || goal === 'pallet') ? job : undefined;
  const places = usePlaces(!!followed, goal);
  const boarding = useAtStation(goal === 'railway');
  const line = useDirection(goal);
  const stage = useWalkShift((s) => s.stage);
  const parked = useWalkShift((s) => s.parked);
  const end = () => {
    endWalkShift();
    choose(null);
    handBack();
  };
  const changeShift = () => {
    if (stage) end();
    else if (parked ? resumeWalkShift() : startWalkShift())
      useUIStore.getState().setShowMiniMap(false);
    handBack();
  };
  // With pointer lock the cursor cannot reach a select. Cycle only while
  // this sheet owns the map; a native input always keeps its own keys.
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        useBoarded.getState() ||
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.isComposing ||
        isNavigationBlockedTarget(e.target, e.code === 'Enter' ? undefined : e.code)
      )
        return;
      if (goal === 'railway' && e.code === 'Enter' && atStation()) {
        e.preventDefault();
        boardCarriage();
        return;
      }
      // J starts or takes up a shift. It never ends one: that is the button's.
      if (e.code === 'KeyJ') {
        if (stage) return;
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
  }, [goal, choose, stage, parked, places]);
  const atGate = line?.next === 'gate' && line.metres < GATE_REACH_METRES;
  return (
    <>
      <WalkMap direction={line} />
      {followed && (
        <div className="pointer-events-auto border-b border-cyan-100/20 bg-slate-950 px-2 py-1.5 text-sm text-amber-100">
          <span role="status">{jobLine(followed, FORKLIFT_FLEET_TAGS, pallet)}</span>
          {line?.place && !line.change && (
            <span className="flex items-center gap-1.5 text-white">
              {!line.met && line.metres >= AT_END_METRES && <Arrow turn={line.turn} size={16} />}
              {placeName(line.place, FORKLIFT_FLEET_TAGS, pallet)}
              <Metres value={line.metres} />
            </span>
          )}
        </div>
      )}
      {stage === 'clockIn' && (
        <div className="pointer-events-auto flex min-h-11 items-center justify-center bg-slate-950 px-2 text-sm text-amber-100">
          {atGate ? (
            <ClockInButton compact={compact} />
          ) : (
            <span>
              {t('clockIn')}
              {line?.next === 'gate' && (
                <span className="ml-1.5 tabular-nums text-white">
                  {t('distance', { metres: formatFixed(Math.max(1, Math.round(line.metres)), 0) })}
                </span>
              )}
            </span>
          )}
        </div>
      )}
      <button
        type="button"
        aria-keyshortcuts={stage ? undefined : 'J'}
        onClick={changeShift}
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto w-full min-h-11 px-2 text-sm bg-slate-950 text-cyan-100 focus-visible:outline-2 focus-visible:outline-cyan-200"
      >
        {!compact && !stage && <kbd aria-hidden="true">J · </kbd>}
        {t(stage ? 'endWalkShift' : parked ? 'resume' : 'startWalkShift')}
      </button>
      {parked && (
        <button
          type="button"
          onClick={end}
          className="pointer-events-auto w-full min-h-11 px-2 text-xs bg-slate-950 text-slate-100"
        >
          {t('endWalkShift')}
        </button>
      )}
      <div
        className={`flex items-center pointer-events-auto bg-slate-950/95 border-t border-cyan-100/20 text-amber-100 ${compact ? 'px-1 text-xs' : 'px-2 text-sm'}`}
      >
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
              {p === 'millStop'
                ? t('stopMill')
                : p === 'meadowStop'
                  ? t('stopMeadow')
                  : p === 'lift'
                    ? t('galleryLift')
                    : name(p)}
            </option>
          ))}
        </select>
        {!compact && (
          <kbd className="px-1" aria-hidden="true">
            ]
          </kbd>
        )}
      </div>
      {boarding && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={boardCarriage}
          aria-keyshortcuts="Enter"
          className="pointer-events-auto w-full min-h-11 px-2 py-1 text-sm bg-slate-950 text-amber-100 focus-visible:outline-2 focus-visible:outline-amber-200"
        >
          {!compact && <kbd aria-hidden="true">Enter · </kbd>}
          {carriage('board')}
        </button>
      )}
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
  goal: WalkGoal;
  clear: () => void;
  compact: boolean;
}) {
  const job = useFollowedJob();
  const followed = goal === 'pallet' ? job : undefined;
  // The way there ends as the pallet is set down; the line that says so stays.
  const done = !!followed && !jobActive(followed);
  const line = useDirection(done ? null : goal);
  const t = useT(miniMapMessages);
  const pallet = useT(palletMessages);
  const name = usePlaceName();
  const stage = useWalkShift((s) => s.stage);
  const archived = useWalkShift((s) => s.archived);
  const tag = useWalkShift((s) => s.sample?.tagId);
  const mill = useWalkShift((s) => s.mill);
  const brief = useWalkShift((s) => s.brief);
  const receipt = useWalkShift((s) => s.receipt);
  const finding = useWalkShift((s) => s.finding);
  const lift = useLiftPrompt((s) => s.label);
  if (!done && (line === undefined || (line?.change === 'lift' && lift === 'liftHeld')))
    return null;
  // A circular tolerance around the pad invites boarding from the road,
  // yet walks someone already under the shelter back out into the rain.
  const reached =
    stage === 'shiftDone' ||
    done ||
    line?.met ||
    (line &&
      (!line.place || line.change) &&
      (line.next === 'meadowStop' || line.next === 'millStop'
        ? nearbyStop(...line.path[0]) === (line.next === 'meadowStop' ? 'meadow' : 'mill')
        : line.change === 'lift'
          ? lift === 'liftUp' || lift === 'liftDown'
          : line.metres < (stage === 'clockIn' ? GATE_REACH_METRES : 0.43)));
  // A path that ends short of the forklift: wait there, there is no way left to point.
  const held = !!line?.place && !line.change && line.path.length > 0 && line.metres < AT_END_METRES;
  const pointing = !!line && !reached && !held;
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
    if (done) return jobLine(followed, FORKLIFT_FLEET_TAGS, pallet);
    if (!line) return t('rejoin');
    if (line.change === 'lift')
      return reached ? t(galleryLift.upstairs ? 'down' : 'up') : t('lift');
    if (reached && (line.change === 'bus' || stage === 'outbound' || stage === 'returnBus'))
      return t(line.next === 'millStop' ? 'boardMeadow' : 'boardMill');
    if (stage && stage !== 'clockIn' && !line.change)
      return t(stage, { tag: tag ?? '', mill: millTagName(mill) });
    if (line.place && !line.change) {
      const place = placeName(line.place, FORKLIFT_FLEET_TAGS, pallet);
      return reached ? t('arrived', { place }) : place;
    }
    return reached ? t('arrived', { place: name(goal) }) : name(line.next);
  };
  const Icon = done
    ? followed.phase === 'delivered'
      ? Check
      : MapPin
    : !line || held
      ? MapPin
      : line.change === 'bus'
        ? BusFront
        : line.change === 'lift'
          ? ArrowUpDown
          : Check;
  return (
    <div
      data-walk-guide={goal}
      className={`pointer-events-none fixed z-20 flex min-h-11 items-center gap-2 rounded-xl border border-amber-200/35 bg-slate-950/90 pl-3 text-sm font-medium text-amber-100 shadow-md ${compact ? 'top-[max(4.75rem,env(safe-area-inset-top))] left-3 max-w-[46vw] flex-wrap gap-1 text-xs landscape:left-[calc(168px+max(16px,env(safe-area-inset-left)))] landscape:max-w-[36vw]' : 'left-4 top-5 max-w-[35vw]'}`}
    >
      {pointing ? (
        <Arrow turn={angle} size={20} />
      ) : (
        <Icon size={20} aria-hidden="true" className="shrink-0" />
      )}
      <div className="min-w-0 flex-1 py-1">
        <span role="status">
          {clock ? <ClockInButton compact={compact} /> : label()}
          {archived && (
            <span className="block text-xs text-slate-100">
              {t('archived', {
                tag: archived.tagId,
                value: formatFixed(archived.value, 2),
                unit: archived.unit,
                date: new Intl.DateTimeFormat(getLocale(), {
                  dateStyle: 'short',
                  timeStyle: 'short',
                }).format(archived.timestamp),
              })}
            </span>
          )}
          {brief && (stage === 'sampleMill' || (stage === 'shiftDone' && receipt)) && (
            <span className="block text-xs text-slate-100">{shiftOrderLine(brief, receipt)}</span>
          )}
          {stage === 'shiftDone' && finding && (
            <span className="block text-xs text-cyan-200">{findingLine(finding)}</span>
          )}
          {pointing && <span className="sr-only">, {t(bearing)}</span>}
        </span>
        {pointing && (
          <span className="ml-1.5 inline-block text-white">
            <Metres value={line.metres} />
          </span>
        )}
        {followed && !done && (
          <span role="status" className="block text-xs text-slate-100">
            {jobLine(followed, FORKLIFT_FLEET_TAGS, pallet)}
          </span>
        )}
      </div>
      <button
        type="button"
        className="pointer-events-auto grid size-11 place-content-center rounded-lg text-slate-100 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-cyan-300"
        aria-label={t(stage ? 'endWalkShift' : 'endRoute')}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => {
          if (stage) endWalkShift();
          clear();
          handBack();
        }}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
