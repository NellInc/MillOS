import { MILL_BANK, MILL_BANKS_ON } from '../../constants/millBank';
import type { SightPort } from './spoutSightGlass';

/**
 * The three glasses over a bank (B11). The plant has one intake pipe to a mill
 * and one reading for it; the bank shares that flow between its machines, so
 * each glass shows the plant's own reading, never a figure of its own. A third
 * of the flow in a machine of a third the capacity fills its glass alike.
 */
export function bankSightPorts(
  ports: readonly SightPort[],
  banked: boolean = MILL_BANKS_ON
): readonly SightPort[] {
  if (!banked) return ports;
  return ports.flatMap((port) =>
    port.route.family !== 'intake'
      ? [port]
      : MILL_BANK.offsets.map((offset) => (offset === 0 ? port : besidePort(port, offset)))
  );
}

/** The same mouth, one machine along: it reads `port` and keeps nothing itself. */
function besidePort(port: SightPort, offset: number): SightPort {
  const position = port.position.clone();
  position.x += offset;
  return {
    route: port.route,
    machineId: port.machineId,
    soundId: port.soundId,
    scale: port.scale,
    position,
    get kgPerSecond() {
      return port.kgPerSecond;
    },
    get maizeFraction() {
      return port.maizeFraction;
    },
  };
}
