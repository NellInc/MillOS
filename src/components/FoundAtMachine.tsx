import React from 'react';
import { Gauge, Phone } from 'lucide-react';
import { formatFixed, useT } from '../i18n';
import { useRoomConsole } from '../hooks/useWalkLesson';
import { OPERATION_TAG_IDS } from '../scada/tagDatabase';
import { roadUnknown } from '../simulation/unsettled';
import { unsettledMessages } from '../simulation/unsettled.messages';
import { knownRoadLine } from '../simulation/unsettledText';
import { useChronicleStore } from '../stores/chronicleStore';
import { useProductionStore } from '../stores/productionStore';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import {
  canReadUnit,
  knownRoad,
  readRoadAtDock,
  readUnit,
  wearOutlook,
} from '../systems/unsettledRuntime';
import type { MachineData } from '../types';
import { plantClock } from './ProposalMissingFact';

const BUTTON =
  'flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-cyan-300/30 bg-cyan-400/[0.08] px-3 py-2 text-xs font-medium text-cyan-50 transition-colors motion-reduce:transition-none hover:border-cyan-300/45 hover:bg-cyan-400/18 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400';

/** A button that finds something out, and the finding that takes its place and its focus. */
function Finding({
  icon: Icon,
  ask,
  onAsk,
  found,
}: {
  icon: typeof Gauge;
  ask: string;
  onAsk: () => void;
  /** Null until it is found out. */
  found: string | null;
}) {
  const line = React.useRef<HTMLParagraphElement>(null);
  const asked = React.useRef(false);
  React.useEffect(() => {
    if (found !== null && asked.current) line.current?.focus();
    asked.current = false;
  }, [found]);
  return found === null ? (
    <button
      type="button"
      className={BUTTON}
      onClick={() => {
        asked.current = true;
        onAsk();
      }}
    >
      <Icon size={14} aria-hidden="true" />
      {ask}
    </button>
  ) : (
    <p
      ref={line}
      tabIndex={-1}
      className="text-xs leading-5 tabular-nums text-cyan-200 focus:outline-none"
    >
      {found}
    </p>
  );
}

const usePlantMill = () =>
  useChronicleStore(
    (state) => state.chronicle.status === 'active' && state.chronicle.charter?.mill === 'unsettled'
  );

/** The wear a unit fails at as its panel prints it: the range in an unsettled mill, null in a settled one. */
export function useFailureRange(machine: MachineData | null | undefined): string | null {
  const unsettled = usePlantMill();
  useChronicleStore((state) => machine && state.chronicle.unsettled?.read?.[machine.id]);
  const outlook = unsettled && machine ? wearOutlook(machine, machine.metrics?.wear ?? 0) : null;
  if (!outlook) return null;
  const [from, to] = [formatFixed(outlook.from, 0), formatFixed(outlook.to, 0)];
  return from === to ? to : `${from}–${to}`;
}

/**
 * A worn unit in an unsettled mill (simulation/unsettled.ts): the reading that
 * narrows the wear it fails at, and what it found. On its panel and at its own
 * screen. Nothing in a settled mill, or before the unit's warning.
 */
export function WearReading({ machineId }: { machineId: string }) {
  const t = useT(unsettledMessages);
  const unsettled = usePlantMill();
  useChronicleStore((state) => state.chronicle.unsettled?.read?.[machineId]);
  const machine = useProductionStore((state) =>
    unsettled ? state.machines.find((unit) => unit.id === machineId) : undefined
  );
  if (!machine) return null;
  const outlook = wearOutlook(machine, machine.metrics?.wear ?? 0);
  if (!outlook || !(outlook.read || canReadUnit(machine))) return null;
  return (
    <Finding
      icon={Gauge}
      ask={t('readWear')}
      onAsk={() => readUnit(machineId)}
      found={
        outlook.read
          ? t('wearBand', { from: formatFixed(outlook.from, 0), to: formatFixed(outlook.to, 0) })
          : null
      }
    />
  );
}

/** The dispatch desk beside the shipping dock: how the road is running, asked there and then. */
function RoadAtDock() {
  const t = useT(unsettledMessages);
  useChronicleStore((state) => state.chronicle.unsettled?.roadTo);
  // A new shift brings a road nobody has asked about.
  useGameSimulationStore((state) => Math.floor(state.gameTime));
  const { road } = knownRoad();
  if (!road) return null;
  return (
    <Finding
      icon={Phone}
      ask={t('readDock')}
      onAsk={readRoadAtDock}
      found={roadUnknown(road) ? null : knownRoadLine(road, plantClock)}
    />
  );
}

/** What somebody on foot can find out at the screen they are reading: its unit's wear, or the road. */
export function FoundAtMachine({
  tagIds,
  tags,
}: {
  tagIds: readonly string[];
  tags: readonly { id: string; machineId: string }[];
}) {
  // The control room shows the same instruments; the walk is to the thing itself.
  const inRoom = useRoomConsole((state) => state.instrumentOrigin === 'room');
  const units = new Set(tags.filter(({ id }) => tagIds.includes(id)).map((tag) => tag.machineId));
  const unit = units.size === 1 ? [...units][0] : undefined;
  // A sample the walk takes at a mill's own screen (walkFinding.ts) reads its wear too.
  const sampled = useRoomConsole(
    ({ open, instrumentOrigin, shiftEvidence }) =>
      open &&
      instrumentOrigin === 'mill' &&
      !!shiftEvidence &&
      shiftEvidence.kind !== 'handover' &&
      tagIds.includes(shiftEvidence.tagId)
  );
  React.useEffect(() => {
    if (sampled && unit) readUnit(unit);
  }, [sampled, unit]);
  if (inRoom) return null;
  if (tagIds.includes(OPERATION_TAG_IDS.lastShipping)) return <RoadAtDock />;
  return unit ? <WearReading machineId={unit} /> : null;
}
