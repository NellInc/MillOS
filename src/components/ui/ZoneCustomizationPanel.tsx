import React, { useMemo, useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { MapPin, ChevronDown, ChevronUp, Flame, LocateFixed, Plus, Trash2 } from 'lucide-react';
import { speedZoneName, useSafetyStore } from '../../stores/safetyStore';
import { useUIStore } from '../../stores/uiStore';
import { useForkliftDriveStore } from '../../stores/forkliftDriveStore';
import { galleryLift } from '../../stores/galleryLift';
import { useLogisticsLayoutStore } from '../../stores/logisticsLayoutStore';
import { route42 } from '../../stores/route42Ride';
import { useSpeedZoneDraft } from '../../stores/speedZoneDraft';
import { drivenLogisticsRoute } from '../../simulation/logisticsRuntime';
import {
  busiestIncidentSpot,
  zoneFromFields,
  zoneTouchesRoute,
} from '../../simulation/speedZonePlacement';
import { firstPersonPose } from '../../utils/firstPersonPose';
import { formatFixed, formatGrouped, useT } from '../../i18n';
import { zoneCustomizationPanelMessages } from './ZoneCustomizationPanel.messages';

// A typed coordinate, in the active language; English reads as the raw number.
const formatZoneNumber = (value: number): string =>
  formatGrouped(Number.isFinite(value) ? value : 0, {
    maximumFractionDigits: 2,
    useGrouping: false,
  });

const toTenth = (value: number): number => {
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? 0 : rounded;
};

/** On foot at floor level: not driving, on the bus or up on the gallery. */
const standingOnFloor = (): boolean =>
  firstPersonPose.active &&
  !useForkliftDriveStore.getState().drivenId &&
  !route42.riding &&
  !galleryLift.upstairs &&
  !galleryLift.moving;

export const ZoneCustomizationPanel: React.FC = () => {
  const reducedMotion = useReducedMotion();
  const t = useT(zoneCustomizationPanelMessages);
  const [expanded, setExpanded] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  // Numeric fields are held as the raw text typed, and parsed only on submit, so
  // a field can be cleared or start with '-' without snapping back to 0.
  const [newZone, setNewZone] = useState({ name: '', x: '0', z: '0', radius: '4' });
  // Track which zone (if any) is awaiting delete confirmation. Per-zone so a
  // single click only "arms" that row instead of destroying the zone outright.
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speedZones = useSafetyStore((state) => state.speedZones);
  const addSpeedZone = useSafetyStore((state) => state.addSpeedZone);
  const removeSpeedZone = useSafetyStore((state) => state.removeSpeedZone);
  const theme = useUIStore((state) => state.theme);
  const walking = useUIStore((state) => state.fpsMode);
  const driving = useForkliftDriveStore((state) => state.drivenId !== null);
  const busiest = busiestIncidentSpot(useSafetyStore((state) => state.incidentHeatMap));
  const routePoints = useLogisticsLayoutStore((state) => state.layout.routes);
  // The routes as driven, corners rounded, which is where the zone acts.
  const routes = useMemo(
    () =>
      (['shipping', 'receiving'] as const).map(
        (dock) => drivenLogisticsRoute(dock, routePoints[dock]).path
      ),
    [routePoints]
  );
  // What Add would add now. The floor draws it, with the zones already set,
  // for as long as the form is open (ForkliftSystem).
  const formOpen = expanded && showAddForm;
  const { x: fieldX, z: fieldZ, radius: fieldRadius } = newZone;
  const draft = useMemo(
    () => zoneFromFields({ x: fieldX, z: fieldZ, radius: fieldRadius }),
    [fieldX, fieldZ, fieldRadius]
  );
  useEffect(() => {
    useSpeedZoneDraft.setState({ draft: formOpen ? draft : null });
  }, [formOpen, draft]);
  useEffect(() => () => useSpeedZoneDraft.setState({ draft: null }), []);
  const placeAt = (x: number, z: number) =>
    setNewZone((zone) => ({ ...zone, x: String(toTenth(x)), z: String(toTenth(z)) }));
  // Opening and closing the form, and removing a zone, unmount the control
  // that was pressed. Focus follows to its replacement once that has mounted.
  // Working if a keyboard user never lands on <body> while editing zones.
  const toggleRef = useRef<HTMLButtonElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const focusNext = useRef<React.RefObject<HTMLElement | null> | null>(null);
  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current.current?.focus();
    focusNext.current = null;
  });

  // Clear any pending confirm-revert timer on unmount to avoid setState-after-unmount.
  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    };
  }, []);

  const handleRemoveClick = (id: string) => {
    if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    if (confirmingId === id) {
      // Second click: confirmed — delete and reset.
      removeSpeedZone(id);
      setConfirmingId(null);
      focusNext.current = toggleRef;
      return;
    }
    // First click: arm confirmation, auto-revert after ~3s.
    setConfirmingId(id);
    confirmTimerRef.current = setTimeout(() => {
      setConfirmingId(null);
      confirmTimerRef.current = null;
    }, 3000);
  };

  const handleAddZone = () => {
    if (newZone.name.trim()) {
      addSpeedZone({ name: newZone.name.trim(), ...draft });
      setNewZone({ name: '', x: '0', z: '0', radius: '4' });
      setShowAddForm(false);
      focusNext.current = addButtonRef;
    }
  };

  const placeButtonClass = `inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded px-2 text-xs transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
    theme === 'light'
      ? 'bg-slate-200 hover:bg-slate-300 text-slate-700'
      : 'bg-slate-700 hover:bg-slate-600 text-white'
  }`;

  return (
    <div
      className={`border-t pt-2 mt-2 ${theme === 'light' ? 'border-slate-200' : 'border-cyan-200/15'}`}
    >
      <button
        type="button"
        ref={toggleRef}
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        aria-controls="zone-customization-content"
        className={`w-full min-h-11 flex items-center justify-between rounded text-xs font-medium transition-colors motion-reduce:transition-none py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
          theme === 'light'
            ? 'text-slate-600 hover:text-slate-800'
            : 'text-slate-300 hover:text-white'
        }`}
      >
        <span className="flex items-center gap-2 tabular-nums">
          <MapPin className="w-4 h-4 text-amber-500" aria-hidden="true" />
          {t('title', { count: formatFixed(speedZones.length, 0) })}
        </span>
        {expanded ? (
          <ChevronUp className="w-4 h-4" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-4 h-4" aria-hidden="true" />
        )}
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            id="zone-customization-content"
            initial={reducedMotion ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reducedMotion ? undefined : { opacity: 0, height: 0 }}
            transition={reducedMotion ? { duration: 0 } : undefined}
            className="space-y-2 pt-2 overflow-hidden"
          >
            {/* Zone List */}
            <div className="max-h-32 overflow-y-auto overscroll-contain space-y-1">
              {speedZones.map((zone) => {
                // Read now, so a language switch reaches an app-named default zone.
                const zoneName = speedZoneName(zone);
                return (
                  <div
                    key={zone.id}
                    className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs group focus-within:ring-1 focus-within:ring-amber-500 ${
                      theme === 'light' ? 'bg-slate-100' : 'millos-well'
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div
                        className={`truncate ${theme === 'light' ? 'text-slate-600' : 'text-slate-300'}`}
                      >
                        {zoneName}
                      </div>
                      <div
                        className={`text-[0.6875rem] tabular-nums ${theme === 'light' ? 'text-slate-600' : 'text-slate-300'}`}
                      >
                        {t('zoneGeometry', {
                          x: formatZoneNumber(zone.x),
                          z: formatZoneNumber(zone.z),
                          radius: formatZoneNumber(zone.radius),
                        })}
                      </div>
                    </div>
                    {confirmingId === zone.id ? (
                      <button
                        type="button"
                        onClick={() => handleRemoveClick(zone.id)}
                        className="opacity-100 min-h-11 min-w-11 px-2 py-1 rounded text-[0.6875rem] font-semibold bg-red-700 hover:bg-red-600 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 transition-all motion-reduce:transition-none whitespace-nowrap"
                        title={t('confirmRemove', { name: zoneName })}
                        aria-label={t('confirmRemove', { name: zoneName })}
                      >
                        {t('confirm')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRemoveClick(zone.id)}
                        className={`opacity-100 md:opacity-0 md:group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 min-h-11 min-w-11 flex items-center justify-center rounded p-1 transition-all motion-reduce:transition-none ${
                          theme === 'light'
                            ? 'text-red-600 hover:text-red-700'
                            : 'text-red-400 hover:text-red-300'
                        }`}
                        title={t('removeZoneTitle')}
                        aria-label={t('removeZone', { name: zoneName })}
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Add Zone Form */}
            {showAddForm ? (
              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddZone();
                }}
                className={`rounded-xl p-2.5 space-y-2 ${theme === 'light' ? 'bg-slate-100' : 'millos-card'}`}
              >
                <input
                  ref={nameInputRef}
                  type="text"
                  aria-label={t('zoneName')}
                  placeholder={t('zoneName')}
                  value={newZone.name}
                  onChange={(e) => setNewZone({ ...newZone, name: e.target.value })}
                  className={`w-full min-h-8 rounded-lg px-2 py-1 text-xs border outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    theme === 'light'
                      ? 'bg-white text-slate-800 placeholder-slate-500 border-slate-300 focus:border-amber-500'
                      : 'millos-well text-white placeholder-slate-400 focus:border-amber-400'
                  }`}
                />
                <div className="grid grid-cols-3 gap-1">
                  <div>
                    <label
                      htmlFor="zone-x"
                      className={`text-[0.6875rem] ${theme === 'light' ? 'text-slate-600' : 'text-slate-300'}`}
                    >
                      X
                    </label>
                    <input
                      id="zone-x"
                      type="number"
                      value={newZone.x}
                      onChange={(e) => setNewZone({ ...newZone, x: e.target.value })}
                      className={`w-full min-h-8 rounded px-1.5 py-1 text-xs tabular-nums border outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                        theme === 'light'
                          ? 'bg-white text-slate-800 border-slate-300 focus:border-amber-500'
                          : 'bg-slate-900 text-white border-slate-700 focus:border-amber-500'
                      }`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="zone-z"
                      className={`text-[0.6875rem] ${theme === 'light' ? 'text-slate-600' : 'text-slate-300'}`}
                    >
                      Z
                    </label>
                    <input
                      id="zone-z"
                      type="number"
                      value={newZone.z}
                      onChange={(e) => setNewZone({ ...newZone, z: e.target.value })}
                      className={`w-full min-h-8 rounded px-1.5 py-1 text-xs tabular-nums border outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                        theme === 'light'
                          ? 'bg-white text-slate-800 border-slate-300 focus:border-amber-500'
                          : 'bg-slate-900 text-white border-slate-700 focus:border-amber-500'
                      }`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="zone-radius"
                      className={`text-[0.6875rem] ${theme === 'light' ? 'text-slate-600' : 'text-slate-300'}`}
                    >
                      {t('radius')}
                    </label>
                    <input
                      id="zone-radius"
                      type="number"
                      min="0.5"
                      step="0.5"
                      value={newZone.radius}
                      onChange={(e) => setNewZone({ ...newZone, radius: e.target.value })}
                      className={`w-full min-h-8 rounded px-1.5 py-1 text-xs tabular-nums border outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                        theme === 'light'
                          ? 'bg-white text-slate-800 border-slate-300 focus:border-amber-500'
                          : 'bg-slate-900 text-white border-slate-700 focus:border-amber-500'
                      }`}
                    />
                  </div>
                </div>
                {((walking && !driving && standingOnFloor()) || busiest) && (
                  <div className="flex flex-wrap gap-1">
                    {walking && !driving && standingOnFloor() && (
                      <button
                        type="button"
                        onClick={() => {
                          if (standingOnFloor()) placeAt(firstPersonPose.x, firstPersonPose.z);
                        }}
                        className={placeButtonClass}
                      >
                        <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
                        {t('placeHere')}
                      </button>
                    )}
                    {busiest && (
                      <button
                        type="button"
                        onClick={() => placeAt(busiest.x, busiest.z)}
                        className={placeButtonClass}
                      >
                        <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                        {t('placeBusiest')}
                      </button>
                    )}
                  </div>
                )}
                {!newZone.name.trim() && (
                  <p
                    className={`text-[0.6875rem] ${theme === 'light' ? 'text-slate-600' : 'text-slate-300'}`}
                  >
                    {t('enterName')}
                  </p>
                )}
                {/* A fact about the zone, not a refusal: it can still be added. */}
                <p
                  role="status"
                  className={`text-[0.6875rem] ${theme === 'light' ? 'text-amber-800' : 'text-amber-200'}`}
                >
                  {zoneTouchesRoute(draft, routes) ? '' : t('touchesNoRoute')}
                </p>
                <div className="flex gap-1">
                  <button
                    type="submit"
                    disabled={!newZone.name.trim()}
                    className="flex-1 min-h-11 bg-amber-700 hover:bg-amber-600 disabled:bg-amber-700/40 disabled:cursor-not-allowed disabled:hover:bg-amber-700/40 text-white py-1.5 rounded text-xs font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    {t('addZone')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddForm(false);
                      focusNext.current = addButtonRef;
                    }}
                    className={`min-h-11 px-2 py-1.5 rounded text-xs transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                      theme === 'light'
                        ? 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                        : 'bg-slate-700 hover:bg-slate-600 text-white'
                    }`}
                  >
                    {t('cancel')}
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                ref={addButtonRef}
                onClick={() => {
                  setShowAddForm(true);
                  focusNext.current = nameInputRef;
                }}
                className={`w-full min-h-11 flex items-center justify-center gap-1 py-1.5 rounded text-xs transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  theme === 'light'
                    ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                }`}
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                {t('addSpeedZone')}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
