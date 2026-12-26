import { forkliftCargoStation } from '../../stores/forkliftCargoStore';
import { useForkliftDriveStore } from '../../stores/forkliftDriveStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { usePalletJob } from '../../stores/palletJob';
import { firstPersonPose } from '../../utils/firstPersonPose';
import { positionRegistry } from '../../utils/positionRegistry';
import {
  type FollowedJob,
  fromCab,
  type JobPlace,
  jobPlace,
  meetingPoint,
  stationStand,
} from './palletGuide';
import type { Direction } from './walkDirections';

/** The forklift job being followed on this plant; undefined when there is none. */
export function useFollowedJob() {
  const session = useMaterialFlowStore((s) => s.sessionId);
  return usePalletJob((s) => (s.job?.session === session ? s.job : undefined));
}

/** Near enough to a moving forklift to have met it: its own length and the lane beside it. */
const MET_METRES = 4.6;
/** Near enough to a station's stand to have reached it. */
const AT_STAND_METRES = 1.5;

export type PalletWay = {
  place: JobPlace;
  /** Where on the walk it is met. */
  stand: readonly [number, number];
  /** Someone on foot is there. */
  met: (metres: number) => boolean;
  /** From the cab: how far and which way, and no path. */
  drive: Direction | null;
};

/** Where the job is now, read from the live floor. Null when it is nowhere to go to. */
export function palletWay(job: FollowedJob | undefined): PalletWay | null {
  const { drivenId } = useForkliftDriveStore.getState();
  const id = job?.forklift ?? job?.prediction;
  if (!id) return null;
  const truck = positionRegistry.get(id);
  const pickup = forkliftCargoStation(id, 'pickup')?.pose;
  const place = jobPlace(
    job,
    truck && pickup ? Math.hypot(truck.x - pickup.x, truck.z - pickup.z) : undefined,
    !!drivenId
  );
  if (!place) return null;
  if (place.at === 'forklift' && truck) {
    const { x, z } = truck;
    return {
      place,
      stand: meetingPoint(x, z),
      met: () => Math.hypot(firstPersonPose.x - x, firstPersonPose.z - z) < MET_METRES,
      drive: null,
    };
  }
  const at = place.at === 'dropoff' ? 'dropoff' : 'pickup';
  const stand = stationStand(id, at);
  const cab = drivenId ? positionRegistry.get(drivenId) : undefined;
  const pose = forkliftCargoStation(id, at)?.pose;
  return {
    place,
    stand,
    met: (metres) => metres < AT_STAND_METRES,
    drive: cab
      ? {
          path: [],
          next: 'pallet',
          change: null,
          ...fromCab(
            { x: cab.x, z: cab.z, dirX: cab.dirX ?? 0, dirZ: cab.dirZ ?? 1 },
            pose ? [pose.x, pose.z] : stand
          ),
        }
      : null,
  };
}
