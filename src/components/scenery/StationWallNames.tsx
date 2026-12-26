/** F13: the station's name on both of the shop's long walls, where a red and a black bar were. */
import { BusinessBrandMark } from './HeritageSignage';

const WALLS = [
  { at: [-12, 3.12, 5.114], turn: 0 },
  { at: [-11.95, 3.05, -5.114], turn: Math.PI },
] as const;

export function StationWallNames() {
  return WALLS.map(({ at: [x, y, z], turn }) => (
    <group key={turn} name="station-wall-wordmark" position={[x, y, z]} rotation={[0, turn, 0]}>
      <BusinessBrandMark brand="dino" variant="fascia" width={2} height={0.38} />
    </group>
  ));
}
