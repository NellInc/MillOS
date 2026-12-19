import { memo, useEffect, useState } from 'react';
import { createConveyorObstacles, DOCK_PLATFORM_OBSTACLES } from '../../constants/factoryObstacles';
import { LIFT_WELL, LIFT_X, LIFT_Z } from '../../constants/galleryLayout';
import {
  FARMHOUSE_NORTH_WALK,
  MEADOW_CROSSING,
  MEADOW_WALK,
  type RealmPoint,
} from '../../constants/publicRealmLayout';
import {
  RAILWAY_STATION,
  RAILWAY_STATIONS_S,
  sampleAlignment,
} from '../../constants/railwayLayout';
import { railwayRoadCentreline, RAILWAY_ROAD } from '../../constants/railwayRoadLayout';
import { GAS_STATION_SITE, SITE_LAYOUT, landmarkLocalToWorld } from '../../constants/siteLayout';
import { BOOKING_WALK, HILL_WALK, RIVER_WALK } from '../../constants/stepFreePaths';
import { formatFixed, useT } from '../../i18n';
import { sampleCommunityBus } from '../../simulation/communityLife';
import { HARVEST_LANES } from '../../simulation/farmHarvest';
import { meadowPad, millPad, routeLeg } from '../../simulation/route42';
import { galleryLift } from '../../stores/galleryLift';
import { route42 } from '../../stores/route42Ride';
import { firstPersonPose } from '../../utils/firstPersonPose';
import { WALKING_OBSTACLES } from '../../utils/walkingObstacles';
import { ACCESSIBLE_WC, FACILITY_DOOR_APPROACHES } from '../facilities/facilityLayout';
import { MILLOS_RIVER_CONFIG as river, getRiverCenterZ } from '../terrain/splatMapGenerator';
import type { Direction } from './walkDirections';
import { miniMapMessages } from './MiniMap.messages';

const {
  machines,
  factory,
  exteriorFeatures: { lake, canal },
  landmarks,
} = SITE_LAYOUT;
const [startX, , startZ] = SITE_LAYOUT.cameras.overview.position;
const crossing = MEADOW_CROSSING.x;
const shopZ = MEADOW_WALK[0].start[1];
const booth = BOOKING_WALK[0];
const gate = HILL_WALK[HILL_WALK.length - 1];
const ends = ({ X, Z }: { X: number; Z: number }): RealmPoint => [X, Z];
const roomDoor = (id: 'accessible-wc' | 'first-aid') => {
  const { outside, inside } = FACILITY_DOOR_APPROACHES.find((d) => d.room === id)!;
  return [
    [outside[0], -20],
    [outside[0], outside[2]],
    [inside[0], inside[2]],
  ] as const;
};
const [houseX, , houseZ] = landmarkLocalToWorld(landmarks.farm, [
  FARMHOUSE_NORTH_WALK.start[0],
  0,
  FARMHOUSE_NORTH_WALK.start[1],
]);

// Continuous itineraries in world metres. The tests drive these exact
// polylines in both directions with the production foot and wheel solvers.
export const WALK_ROUTES: Record<string, readonly RealmPoint[]> = {
  meadow: [
    [startX, startZ],
    [startX, shopZ],
    [crossing, shopZ],
    [crossing, 175],
    [9.65, 175],
    [9.65, meadowPad.z],
    [meadowPad.x, meadowPad.z],
  ],
  approach: [
    [crossing, shopZ],
    [crossing, 88],
    [30.8, 88],
  ],
  mill: [
    [millPad.x, millPad.z],
    [27.45, 137.34],
    [30, 137.32],
    [30, 135],
    [34.7, 135],
    [34.7, 96],
    [30.8, 88],
    [30.8, 82],
    [37, 76],
    [37, 42],
    [-17, 42],
    [-17, 33],
    [-24, 33],
  ],
  farm: [
    [houseX, 88],
    [houseX, houseZ],
    [85, 112.5],
  ],
  // Approach the two working displays from the open verge. A line from
  // the north walk goes through the cattle paddock and the closed fence.
  windmill: [
    [34.7, 134],
    [54.2, 134],
  ],
  henhouse: [
    [34.7, 125],
    [59.5, 125],
  ],
  station: [[30.8, 88], [booth.x, 88], [booth.x, booth.z], ...BOOKING_WALK.map(ends)],
  silos: [
    [37, 76],
    [53, 76],
    [53, 59],
    [57, 59],
  ],
  lift: [
    [-21, 33],
    [-21, 10],
    [LIFT_X, 10],
  ],
  packing: [
    [8, 10],
    [8, -9],
    [-8, -9],
  ],
  wc: [
    [-37, -20],
    ...roomDoor('accessible-wc'),
    [ACCESSIBLE_WC.turning.x, ACCESSIBLE_WC.turning.z],
  ],
  firstAid: [[37, -20], ...roomDoor('first-aid')],
  village: [
    [-17, 42],
    [-37, 42],
    [-37, -20],
    [-67, -20],
    [-67, -50],
    [-134.5, -50],
    [-134.5, -88],
    [-155.3, -88],
    [-155.3, -59],
    [-177, -59],
  ],
  castle: [
    [37, 42],
    [37, -76],
    [-6, -76],
    [-6, -94],
    ...RIVER_WALK.map(ends),
    [-6, HILL_WALK[0].z],
    [HILL_WALK[0].x, HILL_WALK[0].z],
    ...HILL_WALK.map(ends),
    [gate.X + 10 * gate.u, gate.Z + 10 * gate.v],
  ],
};
export const GALLERY_ROUTE: readonly RealmPoint[] = [
  [LIFT_X, LIFT_Z + 2.94],
  [18, LIFT_Z + 2.94],
  [18, 23.55],
  [-14, 23.55],
];

// Only sample when a player first opens this sheet. A scheduled coach and
// a requested trip share the swept turn, not the same return leg.
function busCircuit() {
  const bus = sampleCommunityBus(0);
  const stops = ['mill', 'meadow'] as const;
  return stops
    .flatMap((from) =>
      Array.from({ length: 49 }, (_, i) => {
        routeLeg(bus, from, i / 48);
        return [bus.x, bus.z];
      })
    )
    .join(' ');
}

const views = {
  gallery: [-24, 7, 48, 26, 5],
  hall: [-57, -57, 114, 114, 20],
  farm: [26, 78, 86, 86, 10],
  yard: [-99, -47, 265, 265, 50],
  valley: [-346, -388, 708, 708, 100],
} as const;
type View = keyof typeof views;

// One SVG path for the visible walls, fences and fittings. A slanting
// hedge's bounding box would ink over the very path it runs beside.
function footprints(view: View) {
  const [x, z, w, h] = views[view];
  let ink = '';
  for (const { minX, maxX, minZ, maxZ, frame } of WALKING_OBSTACLES) {
    if (maxX < x || maxZ < z || minX > x + w || minZ > z + h) continue;
    if (frame) {
      const { halfX: a, halfZ: b, sin, cos } = frame;
      const dx = a * cos,
        dz = -a * sin,
        ex = b * sin,
        ez = b * cos;
      ink += `M${frame.x - dx - ex} ${frame.z - dz - ez}l${2 * dx} ${2 * dz} ${2 * ex} ${2 * ez} ${-2 * dx} ${-2 * dz}Z`;
    } else ink += `M${minX} ${minZ}H${maxX}V${maxZ}H${minX}Z`;
  }
  return ink;
}

function railAndWater() {
  const { northPortal, southPortal } = RAILWAY_STATIONS_S;
  const railway = [],
    water = [];
  for (let i = 0; i <= 64; i++) {
    const { x, z } = sampleAlignment(northPortal + ((southPortal - northPortal) * i) / 64);
    railway.push([x, z]);
    const bank = river.position[0] + (i / 64 - 0.5) * river.length;
    water.push([bank, getRiverCenterZ(bank, river)]);
  }
  const road = railwayRoadCentreline(1).map((p) => [p.x, p.z]);
  road.push([RAILWAY_ROAD.mouth.roadX, RAILWAY_ROAD.neck[1]]);
  return { rails: railway.join(' '), riverLine: water.join(' '), road: road.join(' ') };
}

function readChart() {
  const { active, x, z, yaw } = firstPersonPose;
  const view: View = galleryLift.upstairs
    ? 'gallery'
    : Math.abs(x) <= 42 && Math.abs(z) <= 52
      ? 'hall'
      : x >= 42 && x <= 105 && z >= 96 && z <= 154
        ? 'farm'
        : x >= -85 && x <= 152 && z >= -30 && z <= 205
          ? 'yard'
          : 'valley';
  const bus = view === 'yard' && route42.active && !route42.riding ? route42.bus : null;
  return { view, active, x, z, yaw, bx: bus?.x, bz: bus?.z };
}

const Chart = memo(function Chart({ view }: { view: View }) {
  const t = useT(miniMapMessages);
  const [left, top, width, height, scale] = views[view];
  const u = width / 256;
  const gallery = view === 'gallery',
    yard = view === 'yard',
    hall = view === 'hall';
  const [busLine] = useState(busCircuit);
  const [{ rails, riverLine, road }] = useState(railAndWater);
  const label = (
    x: number,
    z: number,
    text: string,
    fill = '#def3f7',
    align: 'middle' | 'start' | 'end' = 'middle'
  ) => (
    <text
      x={x}
      y={z}
      fontSize={12 * u}
      fontWeight="600"
      textAnchor={align}
      fill={fill}
      stroke="#091925"
      strokeWidth={3 * u}
      strokeLinejoin="round"
      paintOrder="stroke"
    >
      {text}
    </text>
  );
  const block = (
    b: { minX: number; minZ: number; maxX: number; maxZ: number },
    key: string,
    fill = '#214059'
  ) => (
    <rect
      key={key}
      x={b.minX}
      y={b.minZ}
      width={b.maxX - b.minX}
      height={b.maxZ - b.minZ}
      fill={fill}
      stroke="#60909f"
      strokeWidth={0.7 * u}
    />
  );
  const gold = '#ffce72';
  return (
    <>
      <rect x={left} y={top} width={width} height={height} fill="#081927" />
      {Array.from({ length: 8 }, (_, i) => {
        const v = ((i + 1) * width) / 9;
        return (
          <path
            key={i}
            d={`M${left + v} ${top}v${height} M${left} ${top + v}h${width}`}
            stroke="#193343"
            strokeWidth={0.6 * u}
          />
        );
      })}
      {gallery ? (
        <>
          <rect
            x="-21.28"
            y="14.88"
            width="42.56"
            height="10.32"
            fill="#162f41"
            stroke="#80adbe"
            strokeWidth={u}
          />
          {machines.sifters.map(({ id, position: [x, , z] }, i) => (
            <g key={id}>
              <rect x={x - 2.54} y={z - 2.54} width="5.08" height="5.08" rx=".55" fill="#425f6e" />
              {label(x, z + 0.8, String.fromCharCode(65 + i))}
            </g>
          ))}
          {label(0, 12, t('zoneSifters'))}
        </>
      ) : (
        <>
          <rect
            x={canal.position[0] - canal.width / 2}
            y={canal.position[2] - canal.length / 2}
            width={canal.width}
            height={canal.length}
            fill="#184d6c"
          />
          <ellipse
            cx={lake.position[0]}
            cy={lake.position[2]}
            rx={lake.size[0] / 2}
            ry={lake.size[1] / 2}
            fill="#184d6c"
          />
          {block(factory.bounds, 'hall', '#142e41')}
          <path d={footprints(view)} fill="#436477" stroke="#567d8d" strokeWidth={u * 0.6} />
          {hall ? (
            <>
              {[...createConveyorObstacles(), ...DOCK_PLATFORM_OBSTACLES].map((b) =>
                block(b, b.id)
              )}
              {[...machines.rollerMills, ...machines.packers].map(({ id, position: [x, , z] }) => (
                <rect key={id} x={x - 2} y={z - 1.5} width="4" height="3" rx=".7" fill="#e0b468" />
              ))}
            </>
          ) : (
            <>
              {machines.silos.map(({ id, position: [x, , z] }) => (
                <circle key={id} cx={x} cy={z} r="5.8" fill="#385768" />
              ))}
              {block(RAILWAY_STATION.building, 'station')}
              <g fill="none">
                <polyline
                  points={riverLine}
                  stroke="#184d6c"
                  strokeWidth={river.width}
                  strokeLinecap="round"
                />
                <polyline points={rails} stroke="#4d7281" strokeWidth={u * 2.5} />
                <polyline
                  points={rails}
                  stroke="#081927"
                  strokeWidth={u * 1.3}
                  strokeDasharray={`${u * 3} ${u * 2}`}
                />
                <polyline points={road} stroke="#263e4c" strokeWidth={2 * RAILWAY_ROAD.halfWidth} />
              </g>
              <path
                d={`M${GAS_STATION_SITE.access.forecourtX} 140 H20 M20 87 V220`}
                stroke="#263e4c"
                fill="none"
                strokeWidth="9"
              />
              <polyline
                points={busLine}
                stroke={gold}
                strokeDasharray={`${u * 3} ${u * 3}`}
                strokeWidth={2 * u}
                fill="none"
              />
              {(yard || view === 'farm') && (
                <g fill="#2a493e" stroke="#538876" strokeWidth={0.55}>
                  <rect x="60" y="99" width="20" height="12" />
                  <rect x="84" y="122" width="6" height="6" />
                  {[150.4, 202.4].map((z) => (
                    <g key={z} transform={`translate(0 ${z})`}>
                      <rect
                        x="59"
                        width="33.5"
                        height="24"
                        rx="1.6"
                        stroke="#826039"
                        fill="#3b3429"
                      />
                      <path
                        d={HARVEST_LANES.map(
                          (x) => `M${landmarks.farm.position[0] - x} 4.5v15`
                        ).join('')}
                        stroke="#af8a4c"
                        strokeWidth="1.6"
                      />
                    </g>
                  ))}
                  <g fill="#774f40" stroke="#b78862">
                    <rect x="70" y="115" width="10" height="10" />
                    <rect x="81" y="105" width="8" height="6" />
                    <rect x="61.5" y="123.5" width="3" height="3" />
                    <circle cx="60" cy="135" r="2.5" />
                  </g>
                </g>
              )}
            </>
          )}
        </>
      )}
      {(gallery || hall) && block(LIFT_WELL, 'lift', '#d6ab65')}
      <g
        fill="none"
        stroke="#56e5d2"
        strokeWidth={2.35 * u}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {(gallery ? [GALLERY_ROUTE] : Object.values(WALK_ROUTES)).map((path, i) => (
          <polyline key={i} points={path.join(' ')} />
        ))}
      </g>
      {gallery && label(LIFT_X, 10, t('lift'), gold)}
      {hall && (
        <>
          {label(-20, -39, t('wc'))}
          {label(23, -39, t('firstAid'))}
          {label(0, -18, t('zonePacking'))}
          {label(0, 27, t('zoneMills'))}
          {label(LIFT_X + 3, 16, t('lift'), gold, 'start')}
        </>
      )}
      {view === 'farm' && (
        <>
          {label(85, 103, t('farmhouse'))}
          {label(67, 126, t('henhouse'), '#def3f7', 'start')}
          {label(65, 136, t('windmill'), '#def3f7', 'start')}
        </>
      )}
      {yard && (
        <>
          {label(-3, 23, t('hall'))}
          {label(75, 35, t('zoneSilos'), '#def3f7', 'start')}
          {label(landmarks.farm.position[0], landmarks.farm.position[2] + 4, t('farm'))}
          {label(131, 57, RAILWAY_STATION.name, '#def3f7', 'end')}
          {[millPad, meadowPad].map(({ x, z }, i) => (
            <g key={i}>
              <circle cx={x} cy={z} r={4 * u} stroke={gold} fill="#071725" strokeWidth={2 * u} />
              {label(
                i ? -8 : 42,
                z + 5,
                t(i ? 'meadowStop' : 'millStop'),
                gold,
                i ? 'end' : 'start'
              )}
            </g>
          ))}
        </>
      )}
      {view === 'valley' && (
        <>
          {label(0, 94, t('yard'))}
          {label(landmarks.village.position[0], -16, t('village'))}
          {label(landmarks.castle.position[0], -308, t('castle'))}
          {label(landmarks.farm.position[0], 160, t('farm'), '#def3f7', 'start')}
          {label(139, 38, RAILWAY_STATION.name, '#def3f7', 'start')}
        </>
      )}
      {label(left + 16 * u, top + 16 * u, t('north'))}
      <g transform={`translate(${left + 16 * u} ${top + 16 * u}) scale(${u})`}>
        <path d="M0 3L5 16L0 13L-5 16Z" fill="#e2f5ff" />
      </g>
      <path
        d={`M${left + 12 * u} ${top + height - 12 * u}v${4 * u}h${scale}v${-4 * u}`}
        fill="none"
        stroke="#a4c4d2"
        strokeWidth={u}
      />
      {label(
        left + 12 * u + scale / 2,
        top + height - 16 * u,
        t('distance', { metres: formatFixed(scale) })
      )}
    </>
  );
});

export function WalkMap({ direction }: { direction?: Direction | null }) {
  const t = useT(miniMapMessages);
  const [pose, setPose] = useState(readChart);
  useEffect(() => {
    const timer = setInterval(() => {
      const next = readChart();
      setPose((prev) =>
        prev.x === next.x &&
        prev.z === next.z &&
        prev.yaw === next.yaw &&
        prev.active === next.active &&
        prev.view === next.view &&
        prev.bx === next.bx &&
        prev.bz === next.bz
          ? prev
          : next
      );
    }, 125);
    return () => clearInterval(timer);
  }, []);
  const { view, x, z, yaw, active, bx, bz } = pose;
  const [left, top, width, height] = views[view];
  const degrees = (-yaw * 180) / Math.PI;
  return (
    <svg
      role="img"
      data-walk-map={view}
      className="block w-full"
      viewBox={[left, top, width, height].join(' ')}
      aria-label={
        active
          ? t('bearing', {
              place: t(view),
              degrees: formatFixed(((Math.round(degrees) % 360) + 360) % 360),
            })
          : t(view)
      }
    >
      <Chart view={view} />
      {direction && direction.path.length > 0 && (
        <g strokeLinecap="round" strokeLinejoin="round">
          <polyline
            points={direction.path.join(' ')}
            fill="none"
            stroke="#172635"
            strokeWidth={width / 43}
          />
          <polyline
            points={direction.path.join(' ')}
            fill="none"
            stroke="#ffd36c"
            strokeWidth={width / 81}
          />
          <circle
            cx={direction.path[direction.path.length - 1][0]}
            cy={direction.path[direction.path.length - 1][1]}
            r={width / 49}
            fill="#ffd36c"
            stroke="#172635"
            strokeWidth={width / 150}
          />
        </g>
      )}
      {bx !== undefined && bz !== undefined && (
        <circle cx={bx} cy={bz} r="4.5" fill="#ffce72" stroke="#091925" strokeWidth="2" />
      )}
      {active && (
        <g
          data-testid="mini-map-player"
          transform={`translate(${x} ${z}) rotate(${degrees}) scale(${width / 256})`}
        >
          <path d="M0 0L-19 -29Q0 -39 19 -29Z" fill="#80e5ff" opacity=".19" />
          <path
            d="M0 -11L7 7L0 4L-7 7Z"
            stroke="#021422"
            strokeWidth="2.5"
            strokeLinejoin="round"
            fill="white"
          />
        </g>
      )}
    </svg>
  );
}
