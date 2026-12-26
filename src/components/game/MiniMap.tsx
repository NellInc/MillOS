import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, Map, Truck, X } from 'lucide-react';
import {
  clockIn,
  pauseWalkShift,
  shiftGoal,
  useWalkShift,
  watchWalkShift,
} from '../../stores/walkShift';
import { useBoarded } from '../scenery/riverside/boarding';
import { isNavigationBlockedTarget } from '../../utils/cameraNavigation';
import { useRoutePrompt } from '../../stores/route42Ride';
import { useUIStore } from '../../stores/uiStore';
import { useProductionStore } from '../../stores/productionStore';
import { positionRegistry, type EntityPosition } from '../../utils/positionRegistry';
import { FACTORY_ZONE_Z, SITE_LAYOUT, type Vec3Tuple } from '../../constants/siteLayout';
import { SERVICE_EGRESS_POINTS } from '../../stores/gameSimulationStore';
import { firstPersonPose } from '../../utils/firstPersonPose';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { formatFixed, useT } from '../../i18n';
import { miniMapMessages } from './MiniMap.messages';
import { RouteSheet, WalkGuide, type ChoosePlace } from './WalkGuide';
import { PalletJob } from './PalletJob';
import { useFollowedJob } from './followedPallet';
import { jobActive } from './palletGuide';
import { usePalletJob } from '../../stores/palletJob';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { forkliftCargoStation } from '../../stores/forkliftCargoStore';
import { FORKLIFT_FLEET_TAGS } from '../../stores/forkliftDriveStore';
import { forkliftWorkMessages } from '../../stores/forkliftDriveStore.messages';
import { LoafPrompt } from './LoafPrompt';
import type { WalkGoal } from './walkDirections';
import { useWalkableIncident } from './incidentWalk';
import { focusDockItem } from '../ui-new/dock/focusDockItem';
import { dispatchFocusMachine, MILLOS_NAV_EVENTS } from '../../utils/millosNavigation';
import { isWorkGoal } from '../../chronicle/workSites';
import { useWorkGoals } from '../../stores/finishedWorks';

// True top-down view matching the overview camera: +x right, -z (the far side
// of the site) up. The tick is a bar hanging down from the dot, so rotate()
// must carry screen (0, 1) onto the heading (dirX, dirZ).
const { packers, sifters, rollerMills } = SITE_LAYOUT.machines;
const westmost = (row: ReadonlyArray<{ readonly position: Vec3Tuple }>) =>
  Math.min(...row.map(({ position }) => position[0]));
// Labels are message keys, resolved at render so a language change reaches them.
const ZONE_LABELS = [
  { id: 'packing', labelKey: 'zonePacking', x: westmost(packers), z: FACTORY_ZONE_Z.packing },
  { id: 'sifting', labelKey: 'zoneSifters', x: westmost(sifters), z: FACTORY_ZONE_Z.sifting },
  { id: 'milling', labelKey: 'zoneMills', x: westmost(rollerMills), z: FACTORY_ZONE_Z.milling },
] as const;

/**
 * The map's frame: 1 px a metre, centred on the hall, so the hall (80 by
 * 100 m), all four egress exits and the docked trucks (z about +/-61) fit
 * the 180 by 140 px box. -z is up, as in the overview.
 */
export const MINI_MAP = { width: 180, height: 140, pxPerMetre: 1 } as const;
export function toMap(x: number, z: number): { left: number; top: number } {
  return {
    left: MINI_MAP.width / 2 + x * MINI_MAP.pxPerMetre,
    top: MINI_MAP.height / 2 + z * MINI_MAP.pxPerMetre,
  };
}
const onMap = ({ left, top }: { left: number; top: number }) =>
  left >= 0 && left <= MINI_MAP.width && top >= 0 && top <= MINI_MAP.height;

interface MapPositions {
  forklifts: EntityPosition[];
  trucks: EntityPosition[];
  player: { x: number; z: number; yaw: number } | null;
}
const EMPTY: MapPositions = { forklifts: [], trucks: [], player: null };

function readPositions(): MapPositions {
  const forklifts: EntityPosition[] = [];
  const trucks: EntityPosition[] = [];
  for (const entity of positionRegistry.getAllEntities()) {
    if (entity.kind !== 'truck') forklifts.push({ ...entity });
    // One mark a truck: the tractor, not its trailer.
    else if (!entity.id.endsWith('-trailer')) trucks.push({ ...entity });
  }
  const player = firstPersonPose.active
    ? { x: firstPersonPose.x, z: firstPersonPose.z, yaw: firstPersonPose.yaw }
    : null;
  return { forklifts, trucks, player };
}

const {
  minX: HALL_MIN_X,
  maxX: HALL_MAX_X,
  minZ: HALL_MIN_Z,
  maxZ: HALL_MAX_Z,
} = SITE_LAYOUT.factory.bounds;

export const MiniMap: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const show = useUIStore((s) => s.showMiniMap);
  const fpsMode = useUIStore((s) => s.fpsMode);
  if (fpsMode) return <WalkSession open={show} compact={compact} />;
  return show ? <MapPanel fpsMode={false} compact={compact} /> : null;
};

function WalkSession({ open, compact }: { open: boolean; compact: boolean }) {
  // An explicit destination (including End directions) always takes
  // precedence over the usual walk to the mill floor after the 42.
  const [chosen, choose] = useState<WalkGoal | null>();
  const [inbound, setInbound] = useState(false);
  const [fleet, setFleet] = useState(false);
  useEffect(
    () =>
      useRoutePrompt.subscribe(({ arrival, label }) => {
        if (arrival || label === 'board') setInbound(arrival === 'mill');
      }),
    []
  );
  const stage = useWalkShift((s) => s.stage);
  const shift = useWalkShift(shiftGoal);
  useEffect(() => watchWalkShift(true), []);
  // Directions to an incident end with it.
  const incident = useWalkableIncident();
  useEffect(() => {
    if (chosen === 'incident' && !incident) choose(null);
  }, [chosen, incident]);
  // Directions to a finished work end with the charter.
  const works = useWorkGoals();
  useEffect(() => {
    if (chosen && isWorkGoal(chosen) && !works.includes(chosen)) choose(null);
  }, [chosen, works]);
  // The map opens on the way about; the comma key opens it on the forklifts.
  useEffect(() => {
    if (!open) setFleet(false);
  }, [open]);
  // A captured mouse reaches no button, so both of these have a key. Whichever
  // map is up, or none, J at the gate clocks in and does nothing else.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const comma = e.key === ',' || e.key === '<';
      if (
        (!comma && e.code !== 'KeyJ') ||
        e.defaultPrevented ||
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.isComposing ||
        useBoarded.getState() ||
        isNavigationBlockedTarget(e.target, e.code)
      )
        return;
      if (!comma) {
        if (clockIn()) e.preventDefault();
        return;
      }
      e.preventDefault();
      setFleet(!open || !fleet);
      if (!open) useUIStore.getState().setShowMiniMap(true);
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [open, fleet]);
  // Following a forklift's pallet leads to it, until something else is chosen.
  // A shift being walked keeps its own way, and takes the job's line on its map.
  const job = useFollowedJob();
  const following = jobActive(job);
  useEffect(() => {
    if (following) choose('pallet');
  }, [following]);
  useEffect(() => {
    if (chosen === 'pallet' && !job) choose(null);
  }, [chosen, job]);
  const goal = shift ?? (chosen === undefined ? (inbound ? 'hall' : null) : chosen);
  const select: ChoosePlace = (place) => {
    if (stage) pauseWalkShift();
    choose(place);
  };
  // A press on the HUD's line about a finished work.
  useEffect(() => {
    const walkTo = (e: Event) => {
      const place = works.find((work) => work === (e as CustomEvent<string>).detail);
      if (place) select(place);
    };
    window.addEventListener(MILLOS_NAV_EVENTS.walkTo, walkTo);
    return () => window.removeEventListener(MILLOS_NAV_EVENTS.walkTo, walkTo);
  });
  if (!open)
    return (
      <>
        {goal && <WalkGuide goal={goal} clear={() => select(null)} compact={compact} />}
        <LoafPrompt compact={compact} />
      </>
    );
  return (
    <MapPanel
      fpsMode
      compact={compact}
      route={{ goal, choose: select }}
      fleet={fleet}
      setFleet={setFleet}
    />
  );
}

function MapPanel({
  fpsMode,
  compact,
  route,
  fleet = false,
  setFleet,
}: {
  fpsMode: boolean;
  compact: boolean;
  route?: { goal: WalkGoal | null; choose: ChoosePlace };
  fleet?: boolean;
  setFleet?: (fleet: boolean) => void;
}) {
  const t = useT(miniMapMessages);
  const work = useT(forkliftWorkMessages);
  const session = useMaterialFlowStore((s) => s.sessionId);
  const followed = usePalletJob((s) => (s.job?.session === session ? s.job.forklift : undefined));
  const reducedMotion = useReducedMotion();
  const setShowMiniMap = useUIStore((state) => state.setShowMiniMap);
  const walking = fpsMode && !fleet;
  const machines = useProductionStore((state) => (walking ? null : state.machines)) ?? [];
  const [positions, setPositions] = useState<MapPositions>(EMPTY);

  // Close unmounts the map with focus on its button. Hand focus back to the
  // control that opened it (Overview's Mini-map toggle) rather than <body>,
  // where a keyboard user would lose their place. (The forklift stop is X,
  // not Space, since D-050.)
  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const active = document.activeElement;
    openerRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
  }, []);
  // The toggle goes with the Overview panel when the sidebar closes, and the
  // G shortcut opens the map with none: focus on the close button then lands
  // on the dock instead.
  const handleClose = (event: React.MouseEvent<HTMLButtonElement>) => {
    const opener = openerRef.current;
    const focusOnClose = event.currentTarget === document.activeElement;
    openerRef.current = null;
    setShowMiniMap(false);
    const canvas =
      fpsMode && document.querySelector<HTMLCanvasElement>('canvas[data-millos-fps-entry="true"]');
    if (canvas) canvas.focus({ preventScroll: true });
    else if (opener?.isConnected) opener.focus();
    else if (focusOnClose) focusDockItem('overview');
  };

  useEffect(() => {
    if (walking) return;

    // PERFORMANCE FIX: Reduced from 100ms (10Hz) to 500ms (2Hz)
    // 10Hz was excessive for a mini map - 2Hz is sufficient
    setPositions(readPositions());
    const interval = setInterval(() => setPositions(readPositions()), 500);

    return () => clearInterval(interval);
  }, [walking]);

  const { width: mapWidth, height: mapHeight } = MINI_MAP;
  const hallTopLeft = toMap(HALL_MIN_X, HALL_MIN_Z);
  const hallBottomRight = toMap(HALL_MAX_X, HALL_MAX_Z);
  const silosTopAnchor = toMap(
    SITE_LAYOUT.machines.silos[4].position[0],
    SITE_LAYOUT.machines.silos[4].position[2]
  );

  const alertMachines = machines.filter(
    (machine) => machine.status === 'critical' || machine.status === 'warning'
  );
  const topAlertMachine =
    alertMachines.find((machine) => machine.status === 'critical') ?? alertMachines[0] ?? null;

  const focusMachineOnFloor = (machineId: string) => {
    dispatchFocusMachine(machineId);
  };

  const statusLabelKey = (status: string) => {
    if (status === 'critical') return 'statusCritical' as const;
    if (status === 'warning') return 'statusWarning' as const;
    if (status === 'idle') return 'statusIdle' as const;
    return 'statusRunning' as const;
  };

  const machineDotClass = (status: string) => {
    if (status === 'critical') {
      return 'bg-rose-500 border-rose-200 ring-2 ring-rose-500/60 animate-pulse motion-reduce:animate-none';
    }
    if (status === 'warning') {
      return 'bg-amber-400 border-amber-100 ring-2 ring-amber-400/50';
    }
    if (status === 'idle') {
      return 'bg-slate-400 border-slate-200/80';
    }
    return 'bg-teal-400/85 border-teal-200/80';
  };

  // Bottom-left, above the production target widget (about 17rem tall when
  // expanded): the bottom-right corner is
  // the camera preset readout and the context sidebar's footer, which the map
  // used to cover at z-[100]. z-30 keeps it below the sidebar (z-40) and the
  // emergency and PA overlays (z-[60]). It stays draggable.
  const title = t(walking ? 'stepFree' : 'title');
  const switchTo = t(walking ? 'title' : 'stepFree');
  // Held sideways it stands beside the movement pad, which starts clear of a
  // notch and is 144px wide, between the clock's row and the dock, and scrolls:
  // at 60dvh its last list ended under the dock, out of reach. Working if the
  // pad's right button stays free and Destination scrolls clear of the dock.
  if (walking && compact)
    return (
      <section
        aria-label={title}
        // src/index.css keeps the column under the clock and bell clear of it.
        data-map-on-foot=""
        className="pointer-events-auto max-h-[60dvh] overflow-y-auto fixed left-3 top-[max(4.75rem,env(safe-area-inset-top))] z-30 w-[clamp(8rem,min(54vw,50dvh-7rem,100dvh-24rem),17rem)] rounded-xl border border-cyan-200/25 shadow-xl landscape:top-[3.75rem] landscape:max-h-[calc(100dvh-8.875rem-max(0.5rem,env(safe-area-inset-bottom)))] landscape:left-[calc(168px+max(16px,env(safe-area-inset-left)))] landscape:w-[clamp(5.5rem,min(50vw-180px-max(16px,env(safe-area-inset-left)),100dvh-14rem),17rem)]"
      >
        {route && <RouteSheet {...route} compact />}
        <button
          type="button"
          className="min-h-11 w-full bg-slate-950 text-cyan-100 text-xs"
          aria-keyshortcuts=","
          onClick={() => setFleet?.(true)}
        >
          {switchTo}
        </button>
        {/* Touch has the map toggle by the walk control. Keyboard users
            can close with G or Tab to this button without losing the D-pad. */}
        <button
          type="button"
          onClick={handleClose}
          className="pointer-events-auto sr-only focus:not-sr-only focus:absolute focus:right-0 focus:top-0 focus:size-11 focus:bg-slate-900 focus:text-white"
          aria-label={t('close')}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </section>
    );
  const frame = (contents: React.ReactNode) => (
    <motion.div
      role="region"
      aria-label={title}
      initial={reducedMotion || fpsMode ? false : { opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={reducedMotion ? { duration: 0 } : undefined}
      drag={!fpsMode}
      dragMomentum={false}
      dragElastic={0}
      className={`fixed z-30 pointer-events-auto ${
        !fpsMode
          ? 'bottom-[min(17.5rem,30dvh)] left-4 cursor-move max-h-[65dvh] overflow-y-auto'
          : walking
            ? 'left-4 bottom-24 w-[clamp(11rem,100dvh-17rem,min(18rem,38vw))]'
            : 'left-4 bottom-24 max-h-[70dvh] overflow-y-auto'
      }`}
    >
      <div className="millos-glass rounded-2xl border-cyan-300/25 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-cyan-200/12 bg-gradient-to-b from-cyan-400/[0.08] to-transparent">
          <div className="flex items-center gap-2 min-w-0">
            {!fpsMode && <Map className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />}
            <span className="text-xs font-medium text-white truncate">{title}</span>
            {!walking && topAlertMachine && (
              <button
                type="button"
                data-testid="mini-map-alert-pill"
                onPointerDownCapture={(e) => e.stopPropagation()}
                onClick={() => focusMachineOnFloor(topAlertMachine.id)}
                aria-label={t('focusAlertMachine', { name: topAlertMachine.name })}
                className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[0.6875rem] font-semibold tabular-nums transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  topAlertMachine.status === 'critical'
                    ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40 hover:bg-rose-500/35'
                    : 'bg-amber-500/20 text-amber-200 border border-amber-400/40 hover:bg-amber-500/30'
                }`}
              >
                <AlertTriangle className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                <span>
                  {alertMachines.length === 1
                    ? t('alertCountOne')
                    : t('alertCount', { count: formatFixed(alertMachines.length, 0) })}
                </span>
              </button>
            )}
          </div>
          {fpsMode && (
            <button
              type="button"
              onClick={() => setFleet?.(!fleet)}
              aria-label={switchTo}
              aria-keyshortcuts=","
              className="ml-auto -my-2 flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded text-slate-200 hover:bg-slate-700 focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {walking ? (
                <Truck size={17} aria-hidden="true" />
              ) : (
                <Map size={17} aria-hidden="true" />
              )}
              {!compact && (
                <kbd
                  aria-hidden="true"
                  className="rounded border border-slate-500 px-1.5 text-xs leading-4"
                >
                  ,
                </kbd>
              )}
            </button>
          )}
          <button
            type="button"
            onPointerDownCapture={(e) => e.stopPropagation()}
            onClick={handleClose}
            aria-label={t('close')}
            className="min-h-11 min-w-11 -my-2 -mr-2 rounded flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-700 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <X className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>

        {contents}
      </div>
    </motion.div>
  );
  if (walking && route) return frame(<RouteSheet {...route} compact={false} />);
  // A long title, or larger text, can make the frame wider than the map: the
  // map stands in the middle of its own ground, and only it and the title
  // decide the width (the legend and the pallet's row take what there is).
  return frame(
    <>
      <div className="flex justify-center bg-[#040e17] shadow-[inset_0_2px_10px_rgba(0,0,0,0.65)]">
        {/* Map area */}
        <div className="relative shrink-0" style={{ width: mapWidth, height: mapHeight }}>
          {/* Grid lines */}
          <div className="absolute inset-0 opacity-30">
            {[0, 1, 2, 3].map((i) => (
              <React.Fragment key={i}>
                <div
                  className="absolute w-px bg-cyan-300/35"
                  style={{ left: `${(i + 1) * 25}%`, top: 0, bottom: 0 }}
                />
                <div
                  className="absolute h-px bg-cyan-300/35"
                  style={{ top: `${(i + 1) * 25}%`, left: 0, right: 0 }}
                />
              </React.Fragment>
            ))}
          </div>

          {/* The hall's walls */}
          <div
            data-testid="mini-map-hall"
            className="absolute border border-cyan-300/40 bg-cyan-400/[0.04]"
            style={{
              left: hallTopLeft.left,
              top: hallTopLeft.top,
              width: hallBottomRight.left - hallTopLeft.left,
              height: hallBottomRight.top - hallTopLeft.top,
            }}
          />

          {/* Each zone's name, at its real z, ends short of its row's first machine
              dot; the map's own colour behind it keeps the hall's edge out of the letters. */}
          {ZONE_LABELS.map(({ id, labelKey, x, z }) => (
            <div
              key={id}
              className="absolute -translate-y-1/2 whitespace-nowrap bg-[#040e17] text-[0.6875rem] leading-none text-slate-300 pointer-events-none"
              style={{ right: mapWidth - toMap(x, z).left + 7, top: toMap(x, z).top }}
            >
              {t(labelKey)}
            </div>
          ))}
          <div
            className="absolute -translate-x-1/2 -translate-y-full text-[0.6875rem] leading-none text-slate-300 pointer-events-none"
            style={{ left: silosTopAnchor.left, top: silosTopAnchor.top - 6 }}
          >
            {t('zoneSilos')}
          </div>

          {/* Live machines: clickable status beacons on their floor coordinates */}
          {machines.map((machine) => {
            const x = machine.position?.[0];
            const z = machine.position?.[2];
            if (typeof x !== 'number' || typeof z !== 'number') return null;
            const at = toMap(x, z);
            if (!onMap(at)) return null;
            const statusText = t(statusLabelKey(machine.status));
            return (
              <button
                key={machine.id}
                type="button"
                data-testid="mini-map-machine"
                data-machine-id={machine.id}
                data-machine-status={machine.status}
                onPointerDownCapture={(e) => e.stopPropagation()}
                onClick={() => focusMachineOnFloor(machine.id)}
                aria-label={t('focusMachine', { name: machine.name, status: statusText })}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex h-4 w-4 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                style={at}
              >
                <span
                  aria-hidden="true"
                  className={`block h-2 w-2 rounded-full border transition-transform motion-reduce:transition-none hover:scale-125 ${machineDotClass(machine.status)}`}
                />
              </button>
            );
          })}

          {/* Egress exits (the drill's zones) */}
          {SERVICE_EGRESS_POINTS.map((exit) => {
            const at = toMap(exit.position.x, exit.position.z);
            return (
              <div
                key={exit.id}
                data-testid="mini-map-exit"
                role="img"
                aria-label={exit.label}
                className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-sm bg-emerald-400"
                style={at}
              />
            );
          })}

          {/* Trucks */}
          {positions.trucks.map((truck) => {
            const at = toMap(truck.x, truck.z);
            if (!onMap(at)) return null;
            return (
              <div
                key={truck.id}
                data-testid="mini-map-truck"
                className="absolute h-2 w-3 -translate-x-1/2 -translate-y-1/2 rounded-sm border border-sky-300 bg-sky-500"
                style={at}
              />
            );
          })}

          {followed &&
            (['pickup', 'dropoff'] as const).map((action) => {
              const at = forkliftCargoStation(followed, action)?.pose;
              if (!at) return null;
              return (
                <div
                  key={action}
                  role="img"
                  aria-label={work(action)}
                  title={work(action)}
                  className="absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-200 bg-slate-950 text-center text-xs leading-none text-white"
                  style={toMap(at.x, at.z)}
                >
                  {action === 'pickup' ? 1 : 2}
                </div>
              );
            })}
          {/* Forklifts */}
          {positions.forklifts.map((forklift) => {
            const at = toMap(forklift.x, forklift.z);
            if (!onMap(at)) return null;
            const hasDirection =
              typeof forklift.dirX === 'number' &&
              Number.isFinite(forklift.dirX) &&
              typeof forklift.dirZ === 'number' &&
              Number.isFinite(forklift.dirZ);
            return (
              <div
                key={forklift.id}
                data-testid="mini-map-forklift"
                className="absolute"
                style={{
                  ...at,
                  transform: 'translate(-50%, -50%)',
                }}
              >
                <div className="w-3 h-3 bg-amber-500 rounded-sm border border-amber-300" />
                {forklift.id === followed && (
                  <span className="absolute bottom-full left-1/2 -translate-x-1/2 bg-slate-950 px-1 text-xs font-semibold text-amber-100">
                    {FORKLIFT_FLEET_TAGS[followed]}
                  </span>
                )}
                {/* Direction indicator */}
                {hasDirection && (
                  <div
                    className="absolute w-0.5 h-2 bg-amber-300"
                    style={{
                      left: '50%',
                      top: '50%',
                      transformOrigin: 'center top',
                      transform: `translateX(-50%) rotate(${Math.atan2(-(forklift.dirX as number), forklift.dirZ as number) * (180 / Math.PI)}deg)`,
                    }}
                  />
                )}
              </div>
            );
          })}

          {/* The player, in first person: a dot with a tick toward where they face. */}
          {positions.player && onMap(toMap(positions.player.x, positions.player.z)) && (
            <div
              data-testid="mini-map-player"
              className="absolute"
              style={{
                ...toMap(positions.player.x, positions.player.z),
                transform: 'translate(-50%, -50%)',
              }}
            >
              <div className="h-2.5 w-2.5 rounded-full border border-white bg-cyan-400" />
              <div
                className="absolute h-2 w-0.5 bg-white"
                style={{
                  left: '50%',
                  top: '50%',
                  transformOrigin: 'center top',
                  // Facing yaw 0 looks toward -z, up the map.
                  transform: `translateX(-50%) rotate(${180 - (Number.isFinite(positions.player.yaw) ? positions.player.yaw : 0) * (180 / Math.PI)}deg)`,
                }}
              />
            </div>
          )}
        </div>
      </div>

      <div className="w-0 min-w-full">
        {/* Legend */}
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-3 py-1.5 border-t border-cyan-200/12 bg-[#05121d]/75">
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 bg-teal-400 rounded-full" aria-hidden="true" />
            <span className="text-[0.6875rem] text-slate-300">{t('machines')}</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 bg-amber-500 rounded-sm" aria-hidden="true" />
            <span className="text-[0.6875rem] text-slate-300">{t('forklifts')}</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 bg-sky-500 rounded-sm" aria-hidden="true" />
            <span className="text-[0.6875rem] text-slate-300">{t('trucks')}</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 bg-emerald-400 rounded-sm" aria-hidden="true" />
            <span className="text-[0.6875rem] text-slate-300">{t('exits')}</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 bg-cyan-400 rounded-full" aria-hidden="true" />
            <span className="text-[0.6875rem] text-slate-300">{t('you')}</span>
          </div>
        </div>
        <PalletJob />
      </div>
    </>
  );
}
