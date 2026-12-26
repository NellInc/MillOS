import { useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import type { MachineData } from '../../types';
import { visualTerm } from '../../runtime/visualTerms';
import { packingStroke } from '../../simulation/inspectionSample';
import { clampFrameDelta } from '../../simulation/lineFlow';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { Plumes } from '../trouble/Plumes';
import { FILL_HOOD } from './flouryFillHead';
import { PACKER_SACK_LAYOUT, PACKER_STATION_SHIFT_Z } from './machineFinishGeometry';
import { FILLING_PUFF, sackBreath, sampleBreath, type BreathSource } from './sackBreath';

/** The puffs' own strength: `setVisualTerm('artB4puff', 0)` takes them out alone. */
const strength = visualTerm('artB4puff');
/** Further off than this a puff is smaller than a sack's label. */
const SEEN = 34;

/**
 * THE BREATH OF A SACK (B4) at each hand spout: as the head lifts off a full sack a
 * little flour puffs out of its mouth, and the hood round the spout draws it away
 * within the second. It follows the packer's own stroke, so there is none at a packer
 * that is not filling. Nothing is computed for a packer nobody can see from near.
 */
export function FillingDust({
  packers,
  phases,
  hidden,
}: {
  readonly packers: readonly MachineData[];
  readonly phases: RefObject<readonly (number | null)[]>;
  /** The packer whose spout is not there (the turning one, or the one cut open). */
  readonly hidden: (id: string) => boolean;
}) {
  const sources = useMemo<BreathSource[]>(
    () =>
      packers.map(({ position: [x, , z] }, i) => {
        const source = sackBreath(i * 7.3);
        source.x = x;
        source.y = PACKER_SACK_LAYOUT.scale[1] + 0.01;
        source.z = z + PACKER_STATION_SHIFT_Z + PACKER_SACK_LAYOUT.z;
        source.sample = sampleBreath;
        return source;
      }),
    [packers]
  );
  const last = useRef<(number | null)[]>([]);
  const clock = useRef(0);
  // After the machines have moved (-1) and before the puffs are drawn (0).
  useFrame(({ camera }, delta) => {
    const now = useMaterialFlowStore.getState().simulationTime;
    const held = now === clock.current;
    clock.current = now;
    for (let i = 0; i < sources.length; i++) {
      const source = sources[i];
      const phase = phases.current[i] ?? null;
      const working = phase !== null && phase !== last.current[i];
      last.current[i] = phase;
      const { x, z } = source;
      const near = Math.hypot(camera.position.x - x, camera.position.z - z) < SEEN;
      if (phase === null || !near || strength.value <= 0 || hidden(packers[i].id)) {
        source.strength = 0;
        continue;
      }
      // A stopped packer's last puff is drawn off too; a held picture holds it.
      if (working) source.strength = strength.value;
      else if (!held) source.strength = Math.max(0, source.strength - clampFrameDelta(delta) * 2.5);
      const lift = Math.max(0, packingStroke(phase, i));
      // Seconds since the head last left a sack: the stroke is a sine of 3.2 a second.
      const turn = (phase * 3.2 + i) / (2 * Math.PI);
      source.round = Math.floor(turn);
      source.since = ((turn - source.round) * 2 * Math.PI) / 3.2;
      source.time = 1;
      source.toX = x;
      source.toY = FILL_HOOD.y - 0.02 + lift * 0.14;
      source.toZ = z;
    }
  }, -0.5);
  return (
    <Plumes
      name="sack-filling-dust"
      sources={sources}
      capacity={sources.length * FILLING_PUFF.puffs}
    />
  );
}
