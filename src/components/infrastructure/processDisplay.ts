import { formatFixed, translate } from '../../i18n';
import { peekSCADAService } from '../../scada/SCADAService';
import {
  MILL_FEED_TAG_IDS,
  SILO_LEVEL_TAG_IDS,
  OPERATION_TAG_IDS,
  PACKER_FEED_TAG_IDS,
} from '../../scada/tagDatabase';
import type { Alarm, TagValue } from '../../scada/types';
import { selectRestartPending, useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useProductionStore } from '../../stores/productionStore';
import { displayMessages as msg } from './processDisplay.messages';

export type Device =
  | 'mills'
  | 'drives'
  | 'levels'
  | 'packing'
  | 'scales'
  | 'pressure'
  | 'dispatch'
  | 'moisture'
  | MachineDevice;

export type MachineDevice = `${'mill' | 'sifter' | 'packer'}:${string}`;

type Tone = 'normal' | 'warning' | 'fault';
interface Reading {
  readonly tagId: string;
  readonly label: string;
  readonly value: string;
  /** Fraction of this transmitter's calibrated span. Neither a target nor a running flag. */
  readonly span?: number;
  readonly state: string;
  readonly tone: Tone;
}
export interface Display {
  readonly title: string;
  readonly source: string;
  readonly state: string;
  readonly tone: Tone;
  readonly rows: readonly Reading[];
}

const mills = Object.entries(MILL_FEED_TAG_IDS);
const lines = Object.entries(PACKER_FEED_TAG_IDS);
const bins = Object.values(SILO_LEVEL_TAG_IDS);
const bagWeight = (id: string) => id.replace('.FT001.', '.WT001.');
const moisture = (id: string) => id.split('.')[0] + '.MT001.PV';
const galleryTags = new Map<string, { wing: -1 | 0 | 1; upper: boolean }>();
for (const [, id] of mills) galleryTags.set(id, { wing: 0, upper: false });
for (const [, id] of lines) {
  galleryTags.set(id, { wing: -1, upper: false });
  galleryTags.set(bagWeight(id), { wing: -1, upper: true });
}
for (const id of bins) {
  galleryTags.set(id, { wing: 1, upper: false });
  galleryTags.set(moisture(id), { wing: 1, upper: true });
}
// Preserve the service's consequence ordering. Only react to a live,
// unacknowledged transmitter that is actually on one of the five faces.
export function galleryAlarm(
  alarms: readonly Pick<Alarm, 'id' | 'state' | 'disposition' | 'tagId'>[]
) {
  for (const alarm of alarms) {
    if (alarm.state !== 'UNACK' || (alarm.disposition && alarm.disposition !== 'IN_SERVICE'))
      continue;
    const face = galleryTags.get(alarm.tagId);
    if (face) return { id: alarm.id, ...face };
  }
}
const t = (key: keyof typeof msg.en) => translate(msg, key);

export function validReading(id: string, sample: TagValue | undefined): number | undefined {
  return sample?.tagId === id &&
    sample.quality === 'GOOD' &&
    typeof sample.value === 'number' &&
    Number.isFinite(sample.value)
    ? sample.value
    : undefined;
}

/**
 * Read-only. The operator may disable or replace the service between refreshes.
 * A GOOD measurement is not a running indication, a scale certificate or a QC decision.
 * Only simulation owns the local stop state; hybrid can have either adapter.
 */
export function readDisplay(
  device: Device,
  service = peekSCADAService(),
  alarms?: readonly Alarm[]
): Display {
  const mode =
    useGraphicsStore.getState().graphics.enableSCADA && service
      ? service.getReadingSource()
      : 'disconnected';
  const link = mode === 'disconnected' ? null : service;
  const simulated = mode === 'simulation';
  const game = useGameSimulationStore.getState();
  const stopped = simulated && (game.emergencyActive || selectRestartPending(game));
  const paused = simulated && !game.gameSpeed;
  const status = (id: string) =>
    simulated
      ? useProductionStore.getState().machines.find((machine) => machine.id === id)?.status
      : undefined;
  const unit = device.includes(':') ? device.slice(device.indexOf(':') + 1) : '';
  const unitState = unit ? status(unit) : undefined;
  const state = stopped
    ? t(game.emergencyActive ? 'emergency' : 'restart')
    : paused
      ? t('pause')
      : unitState
        ? t(unitState)
        : '';
  const tone: Tone =
    !link || stopped || unitState === 'critical'
      ? 'fault'
      : unitState === 'warning' || paused
        ? 'warning'
        : 'normal';
  const rows: Reading[] = [];
  const add = (label: string, id: string, digits: number, machine?: string, feed?: string) => {
    const sample = link?.getValue(id);
    const value = validReading(id, sample);
    const definition = link?.getTagDefinition(id);
    const op = machine ? status(machine) : unitState;
    let text: string;
    let span: number | undefined;
    let level: Tone = op === 'critical' ? 'fault' : op === 'warning' ? 'warning' : 'normal';
    if (value === undefined || !definition || definition.id !== id) {
      const quality = sample?.tagId === id ? sample.quality : undefined;
      level = quality === 'UNCERTAIN' ? 'warning' : 'fault';
      text = t(
        quality === 'STALE'
          ? 'stale'
          : quality === 'BAD'
            ? 'bad'
            : quality === 'UNCERTAIN'
              ? 'uncertain'
              : 'missing'
      );
    } else if (
      simulated &&
      (stopped || (op ?? unitState) === 'idle' || (op ?? unitState) === 'critical') &&
      (definition.group === 'CURRENT' || definition.group === 'VIBRATION')
    ) {
      // The simulation samples once a second. Do not carry the pre-stop
      // stroke or current across a trip. The housing thermometer stays valid.
      level = 'warning';
      text = t('stopped');
    } else if (
      simulated &&
      id === OPERATION_TAG_IDS.lastShipping &&
      !useMaterialFlowStore.getState().manifests.some((m) => m.kind === 'shipping')
    ) {
      text = t('noShipment');
    } else {
      // A simulated bag transmitter keeps a nominal weight between filling cycles.
      // Require an active, fed line before presenting a current bag weight.
      const rate = feed && simulated ? validReading(feed, link?.getValue(feed)) : undefined;
      if (feed && simulated && (stopped || op === 'idle' || op === 'critical' || rate === 0)) {
        text = t('noBag');
      } else if (feed && simulated && (!op || rate === undefined || rate < 0)) {
        level = 'warning';
        text = t('missing');
      } else {
        const suffix = id === OPERATION_TAG_IDS.activeQualityHolds ? '' : ' ' + definition.engUnit;
        text = formatFixed(value, digits) + suffix;
        // Keep the value in engineering units through validation. Never parse
        // localised digits, draw a last-known position or invent a scale.
        const { engLow: low, engHigh: high } = definition;
        if (suffix && Number.isFinite(high - low) && high > low && value >= low && value <= high) {
          span = Math.round(((value - low) / (high - low)) * 480) / 480;
        }
      }
    }
    rows.push({
      tagId: id,
      label,
      value: text,
      span,
      state: !unit && op && !stopped && !paused ? t(op) : '',
      tone: level,
    });
  };
  let title: string;
  switch (device) {
    case 'mills':
    case 'drives':
      title = t(simulated && device === 'mills' ? 'millAverage' : device);
      for (const [machine, id] of mills) {
        const prefix = id.split('.')[0];
        if (device === 'drives') add(prefix, prefix + '.IT001.PV', 1, machine);
        else add(prefix, id, 2, machine);
      }
      break;
    case 'packing':
    case 'scales':
      title = t(simulated && device === 'packing' ? 'packingAverage' : device);
      for (const [machine, id] of lines) {
        const label = translate(msg, 'line', { n: id.split('.')[0].slice(7) });
        if (device === 'scales') add(label, bagWeight(id), 2, machine, id);
        else add(label, id, 2, machine);
      }
      break;
    case 'pressure':
      title = t(device);
      add(t('differential'), 'UTILITY.DP001.PV', 1);
      break;
    case 'dispatch':
      title = t(device);
      add(t('lastLoad'), OPERATION_TAG_IDS.lastShipping, 3);
      add(t('finished'), OPERATION_TAG_IDS.finishedGoods, 2);
      add(t('holds'), OPERATION_TAG_IDS.activeQualityHolds, 0);
      break;
    case 'levels':
    case 'moisture':
      title = t(device);
      for (const id of bins) {
        const prefix = id.split('.')[0];
        add(prefix.slice(5), device === 'levels' ? id : moisture(id), 1);
      }
      break;
    default: {
      if (device.startsWith('mill:') || device.startsWith('packer:')) {
        const mill = device.startsWith('mill:');
        const tags = mill ? MILL_FEED_TAG_IDS : PACKER_FEED_TAG_IDS;
        if (!Object.hasOwn(tags, unit))
          return { title: unit, source: t(mode), state: t('missing'), tone: 'fault', rows };
        const feed = tags[unit];
        const prefix = feed.split('.')[0];
        title = mill ? prefix : translate(msg, 'line', { n: prefix.slice(7) });
        add(t(simulated ? 'averageFeed' : 'feed'), feed, 2);
        if (mill) {
          add(t('current'), prefix + '.IT001.PV', 1);
          add(t('bearing'), prefix + '.TT001.PV', 1);
        } else {
          add(t('bag'), prefix + '.WT001.PV', 2, unit, feed);
          add(t('air'), prefix + '.PT001.PV', 1);
        }
        break;
      }
      const prefix = unit.replace('-', '_').toUpperCase();
      title = translate(msg, 'sifter', { letter: prefix.slice(7) });
      add(t('stroke'), prefix + '.VT001.PV', 1);
      add(t('current'), prefix + '.IT001.PV', 1);
      add(t('temperature'), prefix + '.TT001.PV', 1);
    }
  }
  // The service orders alarms by consequence. Keep the stop banner and
  // bad-quality readouts intact, even when a transmitter also has an alarm.
  const standing =
    link &&
    (alarms ?? link.getActiveAlarms()).filter(
      (alarm) =>
        (!alarm.disposition || alarm.disposition === 'IN_SERVICE') &&
        (alarm.state === 'UNACK' || alarm.state === 'ACKED') &&
        rows.some((row) => row.tagId === alarm.tagId)
    );
  if (standing?.length) {
    const first = standing[0];
    const urgent = first.priority === 'CRITICAL' || first.priority === 'HIGH';
    const banner = translate(msg, first.state === 'UNACK' ? 'alarm' : 'acknowledged', {
      tag: rows.find((row) => row.tagId === first.tagId)!.label,
      type: first.type,
    });
    return {
      title,
      source: t(mode),
      state: stopped ? state : state ? state + ' · ' + banner : banner,
      tone: tone === 'fault' || urgent ? 'fault' : 'warning',
      rows: rows.map((row) => {
        const alarm = standing.find((a) => a.tagId === row.tagId);
        if (!alarm) return row;
        return {
          ...row,
          tone:
            row.tone === 'fault' || alarm.priority === 'CRITICAL' || alarm.priority === 'HIGH'
              ? 'fault'
              : 'warning',
        };
      }),
    };
  }
  return { title, state, source: t(mode), tone, rows };
}
