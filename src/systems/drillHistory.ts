/**
 * The drills behind the current one, read from the safety events (GP5's first
 * step): what each found and which forklifts stood in the way, so the player
 * can see the same one there twice. The events are saved with the plant, so
 * the list survives a reload. A player's prediction is kept on its drill's own
 * event for the same reason.
 */
import {
  SERVICE_EGRESS_POINTS,
  getShiftForHour,
  getShiftWindowKey,
  useGameSimulationStore,
  type DrillClock,
  type DrillZoneRecord,
  type SafetyEventRecord,
} from '../stores/gameSimulationStore';
import { translate } from '../i18n';
import { formatPlantStamp } from '../utils/timeFormatting';
import { drillHistoryMessages } from './drillHistory.messages';

/** The answer "All routes clear"; any other is an egress zone's id. */
export const ALL_ROUTES_CLEAR = 'none';
/** Drills listed. A fifth is history, not a pattern. */
export const LISTED_DRILLS = 4;

export interface DrillSummary {
  id: string;
  clock: DrillClock | undefined;
  /** Zones verified on their own route, on their alternative, held blocked, or never reached. */
  clear: number;
  alternative: number;
  blocked: number;
  unverified: number;
  /** Fleet tags of every forklift that stood on a route, each once, in order. */
  forklifts: string[];
}

const zonesOf = (event: SafetyEventRecord): DrillZoneRecord[] =>
  Array.isArray(event.drillZones) ? event.drillZones : [];

/** The last `limit` finished drills that kept a record, newest first. */
export function pastDrills(
  events: readonly SafetyEventRecord[],
  limit: number = LISTED_DRILLS
): DrillSummary[] {
  return events
    .filter(
      (event) =>
        event.kind === 'fire_drill' && event.stage === 'cleared' && zonesOf(event).length > 0
    )
    .slice(-limit)
    .reverse()
    .map((event) => {
      const zones = zonesOf(event);
      const count = (result: DrillZoneRecord['result']) =>
        zones.filter((zone) => zone.result === result).length;
      const tags = zones.flatMap((zone) => (Array.isArray(zone.blockedBy) ? zone.blockedBy : []));
      return {
        id: event.id,
        clock: event.drillStartClock,
        clear: count('clear'),
        alternative: count('alternative'),
        blocked: count('blocked'),
        unverified: count('unverified'),
        forklifts: [...new Set(tags)].sort(),
      };
    });
}

/** The drills started within the shift that `shiftKey` names (getShiftWindowKey). */
export const drillsOfShift = (
  events: readonly SafetyEventRecord[],
  shiftKey: string
): DrillSummary[] =>
  pastDrills(
    events.filter(({ drillStartClock: at }) => {
      return at && getShiftWindowKey(at.day, at.hour, getShiftForHour(at.hour)) === shiftKey;
    })
  );

/**
 * One line a drill: when, how its zones came out, and which forklifts were in the
 * way. A count of nothing is left out, bar the zones clear.
 */
export function describeDrill(drill: DrillSummary): string {
  const count = (key: 'clear' | 'alternative' | 'blocked' | 'unverified') =>
    translate(drillHistoryMessages, key, { count: drill[key] });
  const forklifts = drill.forklifts.join(', ');
  return [
    formatPlantStamp(drill.clock),
    count('clear'),
    drill.alternative > 0 && count('alternative'),
    drill.blocked > 0 && count('blocked'),
    drill.unverified > 0 && count('unverified'),
    forklifts && translate(drillHistoryMessages, 'inTheWay', { forklifts }),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The route the player named at START, or null: none named, or a save's value this build does not know. */
export function drillPrediction(event: SafetyEventRecord | undefined): string | null {
  const route = event?.predictedRoute;
  return route === ALL_ROUTES_CLEAR || SERVICE_EGRESS_POINTS.some((point) => point.id === route)
    ? (route as string)
    : null;
}

/** Keep the player's prediction on the drill that has just started. */
export function predictDrillRoute(route: string): void {
  useGameSimulationStore.setState((state) =>
    state.emergencyDrillMode
      ? {
          safetyEvents: state.safetyEvents.map((event) =>
            event.id === state.activeSafetyEventId ? { ...event, predictedRoute: route } : event
          ),
        }
      : state
  );
}

/** True once the drill has found a forklift on the very route the player named. */
export function predictedBlockFound(event: SafetyEventRecord | undefined): boolean {
  const route = drillPrediction(event);
  return (
    !!event &&
    route !== null &&
    route !== ALL_ROUTES_CLEAR &&
    zonesOf(event).some(
      (zone) =>
        zone.zoneId === route && (zone.result === 'alternative' || zone.result === 'blocked')
    )
  );
}
