/**
 * The lay-by by the petrol station (D9): a low kerb of cast stones on its three grass
 * sides and three bays along the walk for the cars that stand there. The kerb leaves the
 * mouth of the spur from the access road free, and the footpath's end in the west.
 * One mesh. World metres.
 */
import * as THREE from 'three';
import { EXTERIOR_LAYERS, POLYGON_OFFSET } from '../../constants/renderLayers';
import { STATION_LAYBY } from '../../constants/siteLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { applyWorldSurface } from '../../utils/worldSurface';

const { x, z, width, depth } = STATION_LAYBY;
const WEST = x - width / 2;
const EAST = x + width / 2;
const NORTH = z - depth / 2;
const SOUTH = z + depth / 2;

/** Along the walk (z 122.2): the lines between the bays, and the cars' middles in them. */
export const LAYBY_BAYS = {
  lines: [-76.6, -71.5, -66.4, -61.9],
  from: NORTH + 0.32,
  to: NORTH + 2.85,
} as const;
/** The spur from the access road comes in from here to the lay-by's east end. */
const SPUR_WEST = -65.5;
/** The footpath crosses the west end down to here. */
const PATH_SOUTH = 125.5;

const HIGH = 0.1;
const WIDE = 0.15;
const STONE = 0.915;
const PAINT = '#dfe3e4';

export function createLaybyKerb(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const run = (from: readonly [number, number], to: readonly [number, number]) => {
    const alongX = from[1] === to[1];
    const long = alongX ? to[0] - from[0] : to[1] - from[1];
    const count = Math.round(long / STONE);
    const each = long / count;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) * each;
      const at = [from[0] + (alongX ? t : 0), from[1] + (alongX ? 0 : t)] as const;
      // The last stone of a run dips into the ground.
      const high = HIGH - (i === 0 || i === count - 1 ? 0.045 : 0);
      const tone = ['#aaa79c', '#b2aea2', '#a19e94'][(i * 7 + (alongX ? 0 : 1)) % 3];
      const size = alongX ? [each - 0.012, high + 0.06, WIDE] : [WIDE, high + 0.06, each - 0.012];
      g.rolled(
        size as [number, number, number],
        [at[0], EXTERIOR_LAYERS.ground + high / 2 - 0.03, at[1]],
        tone,
        0.016
      );
    }
  };
  const out = WIDE / 2;
  run([WEST, SOUTH + out], [SPUR_WEST, SOUTH + out]);
  run([WEST - out, PATH_SOUTH + 0.1], [WEST - out, SOUTH + WIDE]);
  run([EAST + out, NORTH + 0.25], [EAST + out, SOUTH]);
  const paint = (wide: number, deep: number, px: number, pz: number) =>
    g.add(
      new THREE.PlaneGeometry(wide, deep)
        .rotateX(-Math.PI / 2)
        .translate(px, EXTERIOR_LAYERS.groundOverlay, pz),
      PAINT
    );
  const { lines, from, to } = LAYBY_BAYS;
  for (const line of lines) paint(0.1, to - from, line, (from + to) / 2);
  // Broken along the open side, where the cars pull in.
  for (let dash = lines[0] + 0.55; dash < lines[3] - 0.4; dash += 1.7)
    paint(0.95, 0.1, dash, to - 0.05);
  const made = g.finish({ keepIndices: true });
  made.name = 'layby-kerb';
  return made;
}

let material: THREE.MeshStandardMaterial | undefined;
/** Shared; never dispose. The bias is the road paint's: the kerb needs none and minds none. */
export const laybyKerbMaterial = () =>
  (material ??= applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'layby-kerb',
      vertexColors: true,
      roughness: 0.86,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: POLYGON_OFFSET.exteriorOverlay.factor,
      polygonOffsetUnits: POLYGON_OFFSET.exteriorOverlay.units,
    }),
    'masonry',
    { lichen: 0 }
  ));
