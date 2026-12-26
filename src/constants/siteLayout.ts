import { artOn } from '../runtime/artSwitches';
import { MachineType } from '../types';

export type Vec3Tuple = readonly [number, number, number];

/** Existing station and its at-grade connection to the southern approach road. */
export const GAS_STATION_SITE = {
  position: [-85, 0, 140] as Vec3Tuple,
  signPosition: [10, 0, -8.5] as Vec3Tuple,
  access: {
    forecourtX: -75.2,
    forecourtNeckX: -67,
    roadNeckX: 6,
    roadX: 14,
    centreZ: 140,
    halfWidth: 3.5,
    forecourtHalfWidth: 6.5,
    mouthHalfWidth: 9,
  },
} as const;
/** Where D11 lays the stone dinosaur: on the verge at the way in, its plinth in the station's metres. */
export const STATION_MASCOT = { x: 12, z: 8.8, yaw: 1.9, halfX: 1.21, halfZ: 0.56 } as const;
/** The strip of tarmac by the petrol station where a few cars are parked: its middle and size. */
export const STATION_LAYBY = { x: -70, z: 125.5, width: 17, depth: 7 } as const;

// The west edge line stops at the flared mouth; the east edge stays continuous.
// It also stops where the shuttle turnaround's apron (BUS_TURNAROUND, centre
// (17.5, 125), radius 10.5) meets it at x 12.5: 125 - sqrt(10.5^2 - 5^2) =
// z 115.77. The shuttle swings over the line there, and the apron runs on into
// the gas station mouth, so one gap covers both. A literal, because
// publicRealmLayout imports this file; stationAccessGeometry.test.ts holds them
// equal.
export const STATION_ROAD_TURNAROUND_GAP_START = 115.7;
export const STATION_ROAD_EDGE_SEGMENTS = [
  [110, STATION_ROAD_TURNAROUND_GAP_START],
  [GAS_STATION_SITE.access.centreZ + GAS_STATION_SITE.access.mouthHalfWidth, 280],
] as const;

/** The authored Flourish sits beside the west coping, leaving the navigation
 * channel open. Rope centres sit against measured outboard bollard facets,
 * offset by the actual five-sided end section; eyes are world-space.
 * Working if the delivered hull clears the quay and both rope ends touch metal.
 */
export const CANAL_BOAT_BERTH = {
  position: [-149.3955, 0.1, 15] as Vec3Tuple,
  keelSink: 0.6,
  lines: [
    { cleat: [-0.441381739169, 1.415, -5.862400268744], eye: [-151.1, 1.07, 9] },
    { cleat: [-0.441381802224, 1.415, 5.897599731256], eye: [-151.1, 1.07, 21] },
  ],
} as const;

/** The existing river footbridge deck, shared by rendering and collision. */
export const RIVER_FOOTBRIDGE_DECK = {
  centre: [0, 2, -145] as Vec3Tuple,
  size: [6.375, 0.8, 70] as Vec3Tuple,
} as const;

/** Twelve 20 cm rises join the existing deck to broad, at-grade landings.
 * Working if rendered treads, desktop/mobile walking and Rapier agree on every rise.
 */
export const RIVER_FOOTBRIDGE_ACCESS = { steps: 12, going: 0.48, landing: 3, baseY: -1.6 } as const;
export const RIVER_FOOTBRIDGE_STEPS = [-1, 1].flatMap((side) => {
  const b = RIVER_FOOTBRIDGE_DECK;
  const edge = b.centre[2] + (side * b.size[2]) / 2;
  return Array.from({ length: RIVER_FOOTBRIDGE_ACCESS.steps }, (_, index) => {
    const outer =
      edge + side * (RIVER_FOOTBRIDGE_ACCESS.steps - index) * RIVER_FOOTBRIDGE_ACCESS.going;
    const inner = outer - side * RIVER_FOOTBRIDGE_ACCESS.going;
    return {
      minZ: Math.min(outer, inner),
      maxZ: Math.max(outer, inner),
      top: ((index + 1) / RIVER_FOOTBRIDGE_ACCESS.steps) * (b.centre[1] + b.size[1] / 2),
    };
  });
});
export const RIVER_FOOTBRIDGE_LANDINGS = [-1, 1].map((side) => {
  const edge =
    RIVER_FOOTBRIDGE_DECK.centre[2] +
    side *
      (RIVER_FOOTBRIDGE_DECK.size[2] / 2 +
        RIVER_FOOTBRIDGE_ACCESS.steps * RIVER_FOOTBRIDGE_ACCESS.going);
  const outer = edge + side * RIVER_FOOTBRIDGE_ACCESS.landing;
  return { minZ: Math.min(edge, outer), maxZ: Math.max(edge, outer), top: 0 };
});
export function nearRiverFootbridge(x: number, z: number): boolean {
  const b = RIVER_FOOTBRIDGE_DECK;
  return (
    Math.abs(x - b.centre[0]) < b.size[0] / 2 + 0.5 &&
    Math.abs(z - b.centre[2]) <
      b.size[2] / 2 +
        RIVER_FOOTBRIDGE_ACCESS.steps * RIVER_FOOTBRIDGE_ACCESS.going +
        RIVER_FOOTBRIDGE_ACCESS.landing +
        0.5
  );
}
export function riverFootbridgeWalkingHeight(x: number, z: number): number | null {
  const b = RIVER_FOOTBRIDGE_DECK;
  if (Math.abs(x - b.centre[0]) > b.size[0] / 2) return null;
  if (Math.abs(z - b.centre[2]) <= b.size[2] / 2) return b.centre[1] + b.size[1] / 2;
  return (
    RIVER_FOOTBRIDGE_STEPS.find((step) => z >= step.minZ && z <= step.maxZ)?.top ??
    RIVER_FOOTBRIDGE_LANDINGS.find((step) => z >= step.minZ && z <= step.maxZ)?.top ??
    null
  );
}

export interface SiteBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface SitePortal {
  readonly id: 'shipping-dock' | 'receiving-dock' | 'east-service' | 'west-service';
  readonly label: string;
  readonly centre: Vec3Tuple;
  readonly normal: Vec3Tuple;
  readonly halfWidth: number;
  readonly height: number;
  readonly transitionDepth: number;
}

export interface MachineAnchor {
  readonly id: string;
  readonly position: Vec3Tuple;
}

export interface ServiceAssetAnchor {
  readonly id: string;
  readonly position: Vec3Tuple;
  readonly rotation: number;
  readonly footprint: readonly [number, number];
  readonly height: number;
  readonly clearance: number;
}

export interface VehicleRouteAnchor {
  readonly id: string;
  readonly vehicle: 'forklift' | 'truck';
  readonly points: readonly Vec3Tuple[];
  /** Half of the swept X/Z corridor, including the vehicle body and a safety margin. */
  readonly halfWidth: number;
  readonly closed: boolean;
}

export interface RouteHazardAnchor {
  readonly id: string;
  readonly type: 'conveyor' | 'intersection';
  readonly bounds: Pick<SiteBounds, 'minX' | 'maxX' | 'minZ' | 'maxZ'>;
}

export interface LandmarkAnchor {
  readonly id: string;
  readonly position: Vec3Tuple;
  readonly rotation: Vec3Tuple;
  readonly scale: number;
  /** Conservative X/Z footprint used by placement and regression checks. */
  readonly footprint: readonly [number, number];
  readonly height: number;
}

/** Resolve authored local positions through the same yaw/scale as the landmark group. */
export function landmarkLocalToWorld(anchor: LandmarkAnchor, local: Vec3Tuple): Vec3Tuple {
  const cosine = Math.cos(anchor.rotation[1]);
  const sine = Math.sin(anchor.rotation[1]);
  return [
    anchor.position[0] + anchor.scale * (local[0] * cosine + local[2] * sine),
    anchor.position[1] + anchor.scale * local[1],
    anchor.position[2] + anchor.scale * (-local[0] * sine + local[2] * cosine),
  ];
}

// West of the canal, at grade, as in v0.30.
const VILLAGE_SITE = {
  id: 'village',
  position: [-190, 0, 0],
  rotation: [0, 0, 0],
  scale: 1,
  footprint: [70, 130],
  height: 26,
} as const satisfies LandmarkAnchor;

/** Five authored plots, with street-facing doors and room inside the existing
 * outer hedges. Working if the actual merged geometry leaves the entry lanes
 * open and every plot remains clear of the through streets.
 */
export const VILLAGE_HOME_PLOTS = [
  { name: 'honey-cottage', position: [-25, 0, -35], rotation: Math.PI / 2 },
  { name: 'rose-gable', position: [25, 0, -35], rotation: -Math.PI / 2 },
  { name: 'bluebell-house', position: [25, 0, -50], rotation: -Math.PI / 2 },
  { name: 'brick-and-sage', position: [-25, 0, 45], rotation: Math.PI / 2 },
  { name: 'pearl-cottage', position: [25, 0, 55], rotation: -Math.PI / 2 },
] as const;

export const VILLAGE_GARDEN_FOOTPRINTS = VILLAGE_HOME_PLOTS.map(({ position: [x, , z] }) => ({
  x: x - Math.sign(x) * 1.15,
  z,
  halfX: 6.45,
  halfZ: 5.5,
}));

export const VILLAGE_ALLOTMENT = { x: -25, z: 9, halfX: 6.9, halfZ: 5.65 } as const;

/** Physical plansifter stack, shared by geometry, pipe connections and bounds. */
export const SIFTER_LAYOUT = {
  trayCount: 7,
  trayPitch: 0.82,
  bodyCentreY: 3.05,
  bodyHeight: 5.81,
  capCentreY: 6.14,
  capHeight: 0.38,
  inletCentreY: 6.91,
  inletHeight: 1.3,
} as const;

export const PROCESS_GALLERY_POST_X = [-20, -10, 0, 10, 20] as const;

/** Physical feeder and pipe ports stay independent of the collision envelope. */
export const MILL_FEEDER_LAYOUT = {
  height: 5.78,
  scale: [2.7, 1.62, 2.45] as const,
} as const;
/**
 * Machine base plates, in the machine's AUTHORED metres (installed about the
 * floor anchor with the rest of the assembly). The hall's settled flour is laid
 * as a ring around them, never under them (`hallDressingLayout`).
 */
export const MILL_BASE_PLATE_SCALE = [5.2, 0.64, 4.4] as const;
export const PACKER_BASE_PLATE_SCALE = [4.5, 0.56, 4.25] as const;
/** The finished-product pipe seats on the physical hopper, not its selection bounds. */
export const PACKER_HOPPER_LAYOUT = {
  centreY: 5.72,
  scale: [1.7, 1.5, 1.7] as const,
} as const;

/** Mill ports in the mill's AUTHORED metres; `getMachineAssemblyScale` installs them.
 * The pneumatic take-off leaves the rear shoulder, not the crown under the feeder,
 * so the intake drop and the product lift never share a vertical line.
 */
export const MILL_PROCESS_PORTS = {
  intake: [0, MILL_FEEDER_LAYOUT.height + MILL_FEEDER_LAYOUT.scale[1] / 2, 0],
  pneumatic: [0, 4.7, -1.7],
} as const;

/**
 * Authored size of each process machine, in the local metres its geometry,
 * trim, placards and ports are drawn in.
 *
 * These assemblies were drawn at two to three times real size: the mill stood
 * 6.59 m to its feed inlet with its HMI at 4.3 m, the bagger 6.47 m to its
 * hopper, the plansifter 7.56 m above its deck - against a 1.72 m worker. They
 * are now INSTALLED about their floor anchor by `PROCESS_MACHINE_INSTALL_SCALE`,
 * the way the silos are installed from `SILO_ASSEMBLY_SIZE`, so every part,
 * placard and port keeps its place on the machine while the whole machine
 * comes down to real size. Anchors, conveyors, spout racks and platforms do not
 * move.
 */
export const PROCESS_MACHINE_AUTHORED_SIZE = {
  rollerMill: [7.8, 6.7, 5.7],
  sifter: [7, SIFTER_LAYOUT.inletCentreY + SIFTER_LAYOUT.inletHeight / 2, 7],
  packer: [4, 6, 4],
} as const satisfies Record<string, Vec3Tuple>;

/**
 * Uniform installation scale, authored -> real metres. Chosen against the
 * reference equipment, not to fit the frame:
 *   mill 0.4    feed inlet 2.64 m, HMI centre 1.72 m, load dial 1.58 m
 *   sifter 0.5  casing and lid 3.17 m, inlet 3.78 m above the deck
 *   packer 0.6  cabinet 3.02 m, surge hopper 3.88 m
 * The packer's fill spout, sack, bag guides and guards were already drawn at
 * real size and are NOT scaled; they move back onto the installed cabinet face
 * (`PACKER_STATION_SHIFT_Z` in machineFinishGeometry.ts).
 */
export const PROCESS_MACHINE_INSTALL_SCALE = {
  rollerMill: 0.4,
  sifter: 0.5,
  packer: 0.6,
} as const;

const installedSize = (size: Vec3Tuple, scale: number): Vec3Tuple =>
  size.map((dimension) => dimension * scale) as unknown as Vec3Tuple;

/** Shared belt placement, including the return run along the milling aisle. */
export const CONVEYOR_LAYOUT = {
  main: { id: 'main-conveyor', position: [0, 0, -16], length: 60, width: 3, rotationY: 0 },
  roller: { id: 'roller-conveyor', position: [0, 0, -19], length: 30, width: 3, rotationY: 0 },
  transfer: {
    id: 'transfer-conveyor',
    position: [30, 0, 11],
    length: 54,
    width: 3.6,
    rotationY: -Math.PI / 2,
  },
  shipping: {
    id: 'shipping-conveyor',
    position: [8, 0, 38],
    length: 44,
    width: 3.6,
    rotationY: Math.PI,
  },
} as const;

export function conveyorBounds(conveyor: (typeof CONVEYOR_LAYOUT)[keyof typeof CONVEYOR_LAYOUT]) {
  const [x, , z] = conveyor.position;
  const longitudinal = Math.abs(Math.sin(conveyor.rotationY)) > 0.5;
  const halfX = (longitudinal ? conveyor.width : conveyor.length) / 2;
  const halfZ = (longitudinal ? conveyor.length : conveyor.width) / 2;
  return { minX: x - halfX, maxX: x + halfX, minZ: z - halfZ, maxZ: z + halfZ };
}

export const SITE_LAYOUT = {
  units: 'metres',
  axes: {
    east: '+X',
    up: '+Y',
    shipping: '+Z',
  },
  datum: {
    terrain: -0.02,
    yard: -0.02,
    interiorFloor: 0,
    dockPlatform: 1,
    mezzanine: 9,
    waterBed: 0.01,
    water: 0.08,
    groundOverlay: -0.01,
  },
  // The v0.30 valley: the foothills close in just beyond the walkable disc,
  // so the road tunnels bore into them and the village sits under the ridge.
  world: {
    radius: 255,
    horizonRadius: 260,
  },
  perimeter: {
    minX: -95,
    maxX: 95,
    minY: 0,
    maxY: 4,
    minZ: -85,
    maxZ: 85,
  } satisfies SiteBounds,
  factory: {
    bounds: {
      minX: -40,
      maxX: 40,
      minY: 0,
      maxY: 22,
      minZ: -50,
      maxZ: 50,
    } satisfies SiteBounds,
    floor: {
      width: 80,
      depth: 100,
    },
    zones: {
      silos: 33,
      milling: 30,
      sifting: 20,
      packing: -12,
    },
  },
  portals: {
    shipping: {
      id: 'shipping-dock',
      label: 'Shipping',
      centre: [0, 0, 50],
      normal: [0, 0, 1],
      halfWidth: 15,
      height: 14,
      transitionDepth: 18,
    },
    receiving: {
      id: 'receiving-dock',
      label: 'Receiving',
      centre: [0, 0, -50],
      normal: [0, 0, -1],
      halfWidth: 9,
      height: 14,
      transitionDepth: 18,
    },
    eastService: {
      id: 'east-service',
      label: 'East service exit',
      centre: [40, 0, -20],
      normal: [1, 0, 0],
      halfWidth: 2,
      height: 3,
      transitionDepth: 8,
    },
    westService: {
      id: 'west-service',
      label: 'West service exit',
      centre: [-40, 0, -20],
      normal: [-1, 0, 0],
      halfWidth: 2,
      height: 3,
      transitionDepth: 8,
    },
  } satisfies Record<string, SitePortal>,
  docks: {
    shipping: {
      bayCentre: [0, 0, 61] as Vec3Tuple,
      apron: {
        minX: -36,
        maxX: 36,
        minY: -0.02,
        maxY: 8,
        minZ: 48,
        maxZ: 92,
      } satisfies SiteBounds,
    },
    receiving: {
      bayCentre: [0, 0, -61] as Vec3Tuple,
      apron: {
        minX: -30,
        maxX: 10,
        minY: -0.02,
        maxY: 8,
        minZ: -92,
        maxZ: -48,
      } satisfies SiteBounds,
    },
  },
  bulkStorage: {
    siloPad: { position: [65, 0, 33], size: [16, 0.16, 66] },
    elevator: {
      id: 'grain-elevator',
      position: [65, 0, -46],
      rotation: 0,
      footprint: [18, 12],
      height: 55,
      clearance: 1,
    } satisfies ServiceAssetAnchor,
  },
  serviceYard: {
    maintenanceGarage: {
      id: 'maintenance-garage',
      position: [83.5, 0, 0],
      rotation: -Math.PI / 2,
      footprint: [12.3, 10.8],
      height: 8,
      clearance: 6,
    },
    propaneCompound: {
      id: 'propane-compound',
      position: [83.5, 0, -22],
      rotation: 0,
      footprint: [12, 9],
      height: 5,
      clearance: 4,
    },
    utilityTankFarm: {
      id: 'utility-tank-farm',
      position: [69, 0, -70],
      rotation: Math.PI / 2,
      footprint: [22, 42],
      height: 12,
      clearance: 2,
    },
    trailerDropYard: {
      id: 'trailer-drop-yard',
      position: [-78, 0, 35],
      rotation: 0,
      footprint: [20, 30],
      height: 5,
      clearance: 4,
    },
    fleetTelemetryHub: {
      id: 'fleet-telemetry-hub',
      position: [42, 0, 75],
      rotation: -Math.PI / 2,
      footprint: [12, 10],
      height: 6,
      clearance: 3,
    },
  } satisfies Record<string, ServiceAssetAnchor>,
  routes: {
    forklifts: {
      shipping: {
        id: 'forklift-shipping',
        vehicle: 'forklift',
        // Out to the dock door and back. The dropoff (index 4) stands on the
        // bay centreline facing the docked trailer, its mast at the dock deck's
        // hall edge (z 48.3), and lifts the pallet onto the deck at the
        // trailer's tail (constants/dockLoading). It used to be (22.5, 48),
        // 22.5 m east of the trailer. The forklift pivots in place there and
        // returns down the same lane; waiting for the truck it holds short of
        // the door's pedestrian approach (x +/-1.5).
        // Saves holding older points are migrated in logisticsLayoutStore.
        points: [
          [-16, 0, 42],
          [-10, 0, 42],
          [-5, 0, 42],
          [0, 0, 42],
          [0, 0, 47.56],
          [0, 0, 42],
          [-8, 0, 42],
          [-16, 0, 42],
        ],
        halfWidth: 1.35,
        closed: true,
      },
      receiving: {
        id: 'forklift-receiving',
        vehicle: 'forklift',
        // Out to the receiving dock door to unload the docked trailer, and
        // back to the dropoff at (-28, -22). The pickup (index 4) mirrors the
        // shipping dropoff: on the bay centreline facing the trailer, taking
        // the pallet off the dock deck at its tail. It used to be (-28, -43),
        // 28 m west of the trailer it unloads. The lane is z -42, the mirror of
        // shipping's 42 (at -43 it swept the dock platforms). The start (index
        // 0) is on the x -35 return lane, which no other leg shares, so a
        // layout change can always find which leg the vehicle is on. Saves
        // holding the old points are migrated in logisticsLayoutStore.
        points: [
          [-35, 0, -30],
          [-35, 0, -42],
          [-14, 0, -42],
          [0, 0, -42],
          [0, 0, -47.56],
          [0, 0, -42],
          [-14, 0, -42],
          [-28, 0, -42],
          [-28, 0, -22],
          [-35, 0, -22],
        ],
        halfWidth: 1.35,
        closed: true,
      },
    },
  } satisfies Record<string, Record<string, VehicleRouteAnchor>>,
  routeHazards: {
    mainConveyor: {
      id: 'main-conveyor',
      type: 'conveyor',
      bounds: conveyorBounds(CONVEYOR_LAYOUT.main),
    },
    rollerConveyor: {
      id: 'roller-conveyor',
      type: 'conveyor',
      bounds: conveyorBounds(CONVEYOR_LAYOUT.roller),
    },
    transferConveyor: {
      id: 'transfer-conveyor',
      type: 'conveyor',
      bounds: conveyorBounds(CONVEYOR_LAYOUT.transfer),
    },
    shippingConveyor: {
      id: 'shipping-conveyor',
      type: 'conveyor',
      bounds: conveyorBounds(CONVEYOR_LAYOUT.shipping),
    },
    shippingDock: {
      id: 'shipping-dock',
      type: 'intersection',
      bounds: { minX: -20, maxX: 20, minZ: 40, maxZ: 50 },
    },
    receivingDock: {
      id: 'receiving-dock',
      type: 'intersection',
      bounds: { minX: -20, maxX: 20, minZ: -50, maxZ: -40 },
    },
  } satisfies Record<string, RouteHazardAnchor>,
  /**
   * Truck road tunnels at each end of the valley. Local +Z of each faces the
   * yard; the 90 m bore runs away from it into the foothills. Mounted with the
   * continuous exterior so they exist at every graphics tier.
   */
  roadTunnels: {
    south: { id: 'road-tunnel-south', position: [20, 0, 220] as Vec3Tuple, rotation: Math.PI },
    north: { id: 'road-tunnel-north', position: [-20, 0, -220] as Vec3Tuple, rotation: 0 },
  },
  /**
   * Standing water and huts in the exterior. `FactoryExterior` mounts them from
   * here and the woodland filter keeps its trunks and crowns clear of the same
   * numbers, so a moved canal cannot leave a grove standing in it.
   */
  exteriorFeatures: {
    canal: { position: [-145, 0, -5] as Vec3Tuple, length: 220, width: 12, rotation: 0 },
    canalBranch: {
      // Bounds of the L-shaped overflow. Also used by woodland exclusion.
      position: [-124.75, 0, -116] as Vec3Tuple,
      length: 20,
      width: 29.5,
      rotation: 0,
    },
    lake: { position: [120, 0, 120] as Vec3Tuple, size: [40, 30] as const },
    ponds: [
      { position: [-125, 0, 105] as Vec3Tuple, radius: 10 },
      { position: [115, 0, -80] as Vec3Tuple, radius: 6 },
    ],
    nissenHuts: [
      // Door (local -Z) faces the site uphill, not the river bank 1.2 m down.
      { position: [-75, 0, -100] as Vec3Tuple, length: 14, rotation: Math.PI },
      { position: [85, 0, -100] as Vec3Tuple, length: 10, rotation: Math.PI / 2 },
    ],
  },
  landmarks: {
    castle: {
      id: 'castle',
      // Out on the north-east foothills, 394 m from the mill, so it reads as a
      // landmark in the hills rather than a house across the river. The ground
      // rises outward, so the base sits at the foot of the steps, facing the
      // mill, and the palas takes the rise behind. This is the spot on the
      // ridge where the hill stays under the whole open court; nearer in, it
      // filled the court by up to 7 m. `castleSeat.test.ts` re-derives both
      // from the shipped ridges.
      position: [254.3, 11.46, -301.4],
      rotation: [0, -0.95, 0],
      scale: 1.5,
      // Authored Neuschwanstein-inspired palas, slate roofs and limestone terrace.
      // The original footprint and 42 m landmark height are retained.
      // Rotated exclusions use the half-diagonal to clear the terrace corners.
      footprint: [39, 39],
      height: 42,
    },
    farm: {
      id: 'farm',
      position: [75, 0, 120],
      rotation: [0, Math.PI, 0],
      scale: 1,
      footprint: [82, 78],
      height: 20,
    },
    village: VILLAGE_SITE,
  } satisfies Record<string, LandmarkAnchor>,
  machines: {
    silos: [
      { id: 'silo-0', position: [65, 0, 59] },
      { id: 'silo-1', position: [65, 0, 46] },
      { id: 'silo-2', position: [65, 0, 33] },
      { id: 'silo-3', position: [65, 0, 20] },
      { id: 'silo-4', position: [65, 0, 7] },
    ],
    rollerMills: [
      { id: 'rm-101', position: [-24, 0, 30] },
      { id: 'rm-102', position: [-10, 0, 30] },
      { id: 'rm-103', position: [4, 0, 30] },
      { id: 'rm-104', position: [18, 0, 30] },
    ],
    sifters: [
      { id: 'sifter-a', position: [-14, 9, 20] },
      { id: 'sifter-b', position: [0, 9, 20] },
      { id: 'sifter-c', position: [14, 9, 20] },
    ],
    packers: [
      { id: 'packer-0', position: [-8, 0, -12] },
      { id: 'packer-1', position: [0, 0, -12] },
      { id: 'packer-2', position: [8, 0, -12] },
    ],
  } satisfies Record<string, readonly MachineAnchor[]>,
  machineDimensions: {
    silo: [12, 32, 12],
    rollerMill: installedSize(
      PROCESS_MACHINE_AUTHORED_SIZE.rollerMill,
      PROCESS_MACHINE_INSTALL_SCALE.rollerMill
    ),
    sifter: installedSize(
      PROCESS_MACHINE_AUTHORED_SIZE.sifter,
      PROCESS_MACHINE_INSTALL_SCALE.sifter
    ),
    packer: installedSize(
      PROCESS_MACHINE_AUTHORED_SIZE.packer,
      PROCESS_MACHINE_INSTALL_SCALE.packer
    ),
  } satisfies Record<string, Vec3Tuple>,
  cameras: {
    overview: {
      // The clock tower, the elevator and the castle stand on one line from here.
      // Seen from about the roof's height, the tower hides both and the bell has the
      // sky to itself. Just in front of the small office at [-45, 110]: from further
      // back, or from lower, its roof shows in the foreground.
      position: (artOn('F1view') ? [-55.2, 22.4, 123.3] : [-61, 32, 132]) as Vec3Tuple, // ART F1view: goes
      target: (artOn('F1view') ? [12, 6.4, 0] : [14, 5, 0]) as Vec3Tuple,
      // A little wider, or the lorries on the yard road would be cut at both edges.
      fov: artOn('F1view') ? 51 : 45,
    },
    // In past the last truss and down to the gallery's height, so the mills lead.
    interior: {
      position: (artOn('A6') ? [-34, 10.5, 42] : [-36, 14, 48]) as Vec3Tuple, // ART A6: goes
      target: (artOn('A6') ? [2, 3.5, 25] : [0, 7, 25]) as Vec3Tuple,
      fov: 55,
    },
    silos: { position: [95, 26, 74], target: [65, 13, 33], fov: 55 },
    // Aimed at the real-size mills (inlet 2.64 m), not the mezzanine soffit.
    milling: { position: [-36, 4.5, 42], target: [12, 1.8, 23], fov: 50 },
    sifting: { position: [30, 17, 36], target: [0, 13, 20], fov: 55 },
    packing: { position: [-34, 14, 0], target: [0, 3, -12] },
    processFloor: { position: [-36, 4.5, 42], target: [12, 1.8, 23], fov: 50 },
    tankFarm: { position: [69, 8.5, -97], target: [69, 3.5, -70], fov: 55 },
    logisticsClose: { position: [18, 3.8, 96], target: [14, 1.8, 82], fov: 45 },
    // Inside the hall east of the dock channel, looking WEST along the z = 42
    // forklift lane at the shipping forklift as it drives toward the camera.
    // The capture's motion-start frame has it loading at its route start
    // (-16, 42); the graded still is taken after the motion sample, by which
    // time it has run east to somewhere between x -12 and x -5 depending on the
    // settle time. From the west end (-27, 4.2, 46.5) that put it ~22 m away
    // and ~100 px tall: the scene named for the forklift did not show its
    // subject. This pose was searched for the largest forklift that stays whole
    // in frame anywhere from x -16 to x -5 (a quarter to over half the frame
    // height), 2.5 m clear of the lane's turn to the dock.
    forklift: { position: [2.5, 2.6, 44.2], target: [-10, 1, 41.8], fov: 28 },
    shipping: { position: [34, 9, 104], target: [5, 2.5, 82] },
    receiving: { position: [-34, 9, -104], target: [-5, 2.5, -82] },
    yard: { position: [110, 36, 58], target: [72, 1.5, 12] },
    water: { position: [158, 23, 154], target: [118, 0.08, 116] },
    village: {
      position: landmarkLocalToWorld(VILLAGE_SITE, [48, 28, 64]),
      target: landmarkLocalToWorld(VILLAGE_SITE, [0, 5, 0]),
    },
    farm: { position: [128, 26, 174], target: [75, 4, 120] },
    /**
     * Two close cameras for the generated farm and village assets.
     *
     * `village` and `farm` above frame the whole site, so a 1.3 m cow and a
     * 2.8 m market stall are a handful of pixels in them - the graded art
     * surface could not see the thirty-asset swap at all, which is exactly the
     * hole `cow-integration/REPORT.md` §6 recorded. These two sit at
     * conversational distance instead.
     *
     * Both are stated in world coordinates, so the landmark transform is
     * applied here rather than trusted to memory. That transform cost a full
     * debugging cycle once already (`FINDINGS.md`, "the farm sits at
     * SITE_LAYOUT.landmarks.farm with rotation [0, PI, 0]"):
     *   farm    local (x, z) -> world (75 - x, 120 - z)
     *   village local positions use landmarkLocalToWorld below.
     */
    // Paddock: the three rigged cows at farm-local (0,15) (5,18) (8,13), their
    // fence, the sheep and the hay bales, with the barn behind. Camera at
    // local (16.5, 4.0, 23.5), target the paddock centre at local (3.5, 1.2, 15).
    // The first framing sat 2.5 m further left and put a foreground trunk
    // across the left eighth of the frame, which a grading camera should not
    // spend pixels on.
    paddock: { position: [58.5, 4, 96.5], target: [71.5, 1.2, 105] },
    // Market square: fountain at village-local (0,6), the four stalls at
    // (+/-8, 2) and (+/-8, 10), wishing well at (-10,-5), town hall behind at
    // (0,20). Camera at local (12, 3.6, -4), target the fountain at
    // local (0, 2.0, 8). Near eye height and aimed slightly up: the first
    // framing stood at 5.5 m and gave half a frame of bare cobbles.
    square: {
      position: landmarkLocalToWorld(VILLAGE_SITE, [12, 3.6, -4]),
      target: landmarkLocalToWorld(VILLAGE_SITE, [0, 2, 8]),
    },
    garage: { position: [73, 9, 14], target: [83.5, 3, -2], fov: 55 },
    // Ground safety markings at the receiving apron. KEEP CLEAR sits at
    // (0, 0.09, -59) on its red zone plane and STAGING AREA at (-12, 0.02,
    // -57.5); both are inside `receiving`'s frustum and neither is legible from
    // it - 57 m away, and a parked truck stands in front of the first. This
    // camera looks DOWN on the apron, which is the framing a ground marking
    // needs. Two placements were discarded on the evidence: eye height at
    // (10, 4, -50) read the same paint at a grazing angle through the same
    // parked truck, and (2, 13, -44) put the dock's steel column and its
    // glazing straight down the middle of the frame. This one sits off the
    // dock centreline. At ~22 m a 0.4 m glyph is roughly 15 px tall.
    // 2026-10-20: the dock paint was moved outboard of the platforms and
    // channel slab (`truckbay/dockApronLayout.ts`). KEEP CLEAR now sits at
    // (0, -0.01, -65.6) and reads from the yard, glyph tops toward the dock, so
    // the camera moved to the yard side at a similar ~24 m. Re-aimed from the
    // layout, not yet from a capture.
    markings: { position: [-9, 12, -86], target: [-4, 0.1, -63] },
    // Gas station forecourt at (-85, 0, 140): the Dead Dino pylon sign, the
    // pumps, and the three CuteCars parked at x -75..-65, z 125.
    forecourt: { position: [-64, 9, 116], target: [-84, 4, 136] },
    // Employee parking lot at (120, 0, 50), two rows of six.
    // Near-plan view, deliberately. An oblique camera on a car park cannot
    // answer "is this car inside its bay" - the cars' own length foreshortens
    // and adjacent bays stack behind each other. Straight down does.
    carpark: { position: [120, 30, 51], target: [120, 0, 50] },
    // The river channel: centreline (0, -145), 280 m long, 20 m bed width, cut 4 m
    // into the terrain with 25 m sloped banks.
    river: { position: [34, 16, -118], target: [0, -2, -145] },
    // Exterior sweep cameras, one per feature that had never been framed.
    // Riverside station (constants/railwayLayout.ts), which replaced the
    // Victorian road tunnel at (160, 0, 50): over the car park's north-west
    // corner to the street front, the cross gable and the platform beyond.
    railway: { position: [116, 11, 20], target: [150, 3, 55] },
    // Nissen hut at (-75, 0, -100), 14 m long, with the modern path lamps.
    huts: { position: [-52, 8, -78], target: [-75, 3, -100] },
    // Four-floor office block at (-78, 0, 95).
    offices: { position: [-50, 14, 68], target: [-78, 8, 95] },
    // Canal at x -145 with the boat at z 15 and the lock gate at z 50.
    // Look along the channel, clear of the taller east-bank tree crowns.
    // Working if the lock and boat remain exposed without changing planting.
    canal: { position: [-137, 13, 72], target: [-145, 0, 34] },
    // Lake at (120, 0, 120), 40 x 30 m, with the picnic tables and LAKE sign.
    lake: { position: [86, 14, 86], target: [120, 0, 120] },
    // 3 m over the lake's south-west shallows, looking across the basin.
    // Working if the bed shows its moving caustic network under the surface.
    lakeside: { position: [108, 3.2, 110], target: [118, 0, 120] },
    // Bus stop at (29, 0, 140) beside the front road.
    busstop: { position: [44, 5, 122], target: [29, 2, 140] },
    // South truck road tunnel: portal at (20, 0, 220), bore running out to +Z
    // into the foothills, framed from the approach road's verge.
    roadTunnel: { position: [44, 11, 178], target: [20, 4, 224], fov: 55 },
    // The castle on the north-east foothills, from the valley floor below it.
    castle: { position: [140, 24, -172], target: [254, 36, -301], fov: 55 },
    // Kiosk cafe at (-108, 0, 105) with the pond at (-125, 0, 105).
    kiosk: { position: [-84, 8, 84], target: [-114, 2, 106] },
    celestial: { position: [90, 12, 72], target: [0, 12, 0] },
  },
  renderCells: {
    interior: {
      minX: -64,
      maxX: 64,
      minY: -1,
      maxY: 100,
      minZ: -54,
      maxZ: 54,
    },
    shipping: {
      minX: -48,
      maxX: 48,
      minY: -1,
      maxY: 100,
      minZ: 42,
      maxZ: 110,
    },
    receiving: {
      minX: -48,
      maxX: 48,
      minY: -1,
      maxY: 100,
      minZ: -110,
      maxZ: -42,
    },
    eastYard: {
      minX: 60,
      maxX: 150,
      minY: -4,
      maxY: 100,
      minZ: -100,
      maxZ: 100,
    },
    westYard: {
      minX: -150,
      maxX: -60,
      minY: -4,
      maxY: 100,
      minZ: -100,
      maxZ: 100,
    },
  } satisfies Record<string, SiteBounds>,
} as const;

/**
 * THE VALLEY ROADS KEEP RIGHT. Each truck road is a 10 m two-lane carriageway
 * (the yard road in TruckBay, the tunnel's own road) either side of a yellow
 * centre line on its tunnel's x, and everything that drives it keeps to the
 * middle of the 5 m lane on its right. A vehicle heading -z has +x on its
 * right, so on the south road the southbound lane (toward the yard) is
 * x 22.5 and the northbound lane (out to the tunnel) is x 17.5. The north road
 * is the same layout turned half a revolution about the site origin, as the
 * receiving truck's whole route is. Both trucks used to drive the centre
 * line itself in both directions.
 * Working if no truck or bus straddles a centre line between its tunnel and
 * its checkpoint (`truckController.test.ts`).
 */
export const SOUTH_ROAD_LANES = {
  centre: SITE_LAYOUT.roadTunnels.south.position[0],
  southbound: SITE_LAYOUT.roadTunnels.south.position[0] + 2.5,
  northbound: SITE_LAYOUT.roadTunnels.south.position[0] - 2.5,
} as const;

/** Conveyor ports are derived from the actual elevator and end bins.
 * Working if both rendered spans meet those ports after a site-layout change.
 */
export const BULK_STORAGE_GALLERY = {
  head: [
    SITE_LAYOUT.bulkStorage.elevator.position[0],
    SITE_LAYOUT.bulkStorage.elevator.position[1] + 43,
    SITE_LAYOUT.bulkStorage.elevator.position[2],
  ] as Vec3Tuple,
  nearBin: [
    SITE_LAYOUT.machines.silos[4].position[0],
    34.4,
    SITE_LAYOUT.machines.silos[4].position[2],
  ] as Vec3Tuple,
  farBin: [
    SITE_LAYOUT.machines.silos[0].position[0],
    34.4,
    SITE_LAYOUT.machines.silos[0].position[2],
  ] as Vec3Tuple,
};

export const FACTORY_ZONE_Z = SITE_LAYOUT.factory.zones;
/**
 * Normal-atlas geometry stays in its authored local metres. Instance matrices,
 * placards and ladder access share this scale when the working bins change size.
 * Working if those three surfaces remain coincident at every configured size.
 */
export const SILO_ASSEMBLY_SIZE: Vec3Tuple = [4.5, 16, 4.5];
/** Local assembly metres, shared by the enclosure, ladder and access placards.
 * Working if the 12 m bins have 30 cm rung pitch and a ground-level hatch.
 */
export const SILO_ACCESS_LAYOUT = {
  baseCentreY: 1.27,
  baseHeight: 2.46,
  baseRadius: 2.25,
  supportOffset: 1.59,
  supportWidth: 0.07,
  ladderHalfWidth: 0.135,
  ladderZ: 2.34,
  railCentreY: 7.925,
  railHeight: 15.35,
  railWidth: 0.015,
  firstRungY: 0.25,
  rungPitch: 0.15,
  rungCount: 98,
  rungHeight: 0.015,
  hatchAngle: 0.36,
  hatchRadius: 2.27,
  hatchCentreY: 1,
  hatchSize: [0.4, 0.6, 0.04] as Vec3Tuple,
  nameplateY: 1.55,
} as const;
export function getSiloAssemblyScale(size: Vec3Tuple): [number, number, number] {
  return size.map((dimension, axis) =>
    Number.isFinite(dimension) && dimension > 0 ? dimension / SILO_ASSEMBLY_SIZE[axis] : 1
  ) as [number, number, number];
}

/**
 * Authored -> installed scale of any machine assembly, about its floor anchor.
 * Silos follow their configured size; the process machines use the fixed
 * `PROCESS_MACHINE_INSTALL_SCALE`, so a session saved with the old authored
 * `size` still renders, seats its spouts and places its placards at real size.
 */
export function getMachineAssemblyScale(machine: {
  readonly type: MachineType;
  readonly size: Vec3Tuple;
}): [number, number, number] {
  const uniform = (scale: number): [number, number, number] => [scale, scale, scale];
  switch (machine.type) {
    case MachineType.SILO:
      return getSiloAssemblyScale(machine.size);
    case MachineType.ROLLER_MILL:
      return uniform(PROCESS_MACHINE_INSTALL_SCALE.rollerMill);
    case MachineType.PLANSIFTER:
      return uniform(PROCESS_MACHINE_INSTALL_SCALE.sifter);
    case MachineType.PACKER:
      return uniform(PROCESS_MACHINE_INSTALL_SCALE.packer);
    default:
      return [1, 1, 1];
  }
}

/** A point in a machine's authored metres, installed in world metres. */
export function installMachinePoint(
  machine: { readonly type: MachineType; readonly size: Vec3Tuple; readonly position: Vec3Tuple },
  local: Vec3Tuple
): [number, number, number] {
  const scale = getMachineAssemblyScale(machine);
  return [
    machine.position[0] + local[0] * scale[0],
    machine.position[1] + local[1] * scale[1],
    machine.position[2] + local[2] * scale[2],
  ];
}

export const FACTORY_BOUNDS = SITE_LAYOUT.factory.bounds;
export const WORLD_RADIUS = SITE_LAYOUT.world.radius;

export function containsPoint(
  bounds: SiteBounds,
  x: number,
  y: number,
  z: number,
  inset: number = 0
): boolean {
  return (
    x >= bounds.minX + inset &&
    x <= bounds.maxX - inset &&
    y >= bounds.minY + inset &&
    y <= bounds.maxY - inset &&
    z >= bounds.minZ + inset &&
    z <= bounds.maxZ - inset
  );
}

export function isPointInPortalTransition(portal: SitePortal, x: number, z: number): boolean {
  const [portalX, , portalZ] = portal.centre;
  const alongX = Math.abs(portal.normal[0]) > 0.5;
  const lateralDistance = alongX ? Math.abs(z - portalZ) : Math.abs(x - portalX);
  const normalDistance = alongX ? Math.abs(x - portalX) : Math.abs(z - portalZ);
  return lateralDistance <= portal.halfWidth + 2 && normalDistance <= portal.transitionDepth;
}

export function getVisibleSiteCells(
  x: number,
  y: number,
  z: number,
  preloadMargin: number = 16
): string[] {
  return Object.entries(SITE_LAYOUT.renderCells)
    .filter(([, bounds]) => containsPoint(bounds, x, y, z, -preloadMargin))
    .map(([id]) => id);
}

/**
 * Returns cells intersected by the camera's forward view corridor.
 * Position-only culling can hide the factory from exterior overview cameras, so
 * this samples a bounded ray toward the subject as well as the camera position.
 */
export function getVisibleSiteCellsForView(
  position: Vec3Tuple,
  direction: Vec3Tuple,
  viewDistance: number = 240,
  sampleStep: number = 32
): string[] {
  const length = Math.hypot(direction[0], direction[1], direction[2]);
  const safeDirection =
    length > 0.0001
      ? ([direction[0] / length, direction[1] / length, direction[2] / length] as Vec3Tuple)
      : ([0, 0, -1] as Vec3Tuple);
  const cells = new Set<string>();

  for (let distance = 0; distance <= viewDistance; distance += sampleStep) {
    getVisibleSiteCells(
      position[0] + safeDirection[0] * distance,
      position[1] + safeDirection[1] * distance,
      position[2] + safeDirection[2] * distance
    ).forEach((cell) => cells.add(cell));
  }

  return Object.keys(SITE_LAYOUT.renderCells).filter((cell) => cells.has(cell));
}

export function getServiceAssetBounds(
  anchor: ServiceAssetAnchor,
  includeClearance: boolean = false
): SiteBounds {
  const quarterTurn = Math.abs(Math.sin(anchor.rotation)) > 0.5;
  const width = quarterTurn ? anchor.footprint[1] : anchor.footprint[0];
  const depth = quarterTurn ? anchor.footprint[0] : anchor.footprint[1];
  const clearance = includeClearance ? anchor.clearance : 0;

  return {
    minX: anchor.position[0] - width / 2 - clearance,
    maxX: anchor.position[0] + width / 2 + clearance,
    minY: anchor.position[1],
    maxY: anchor.position[1] + anchor.height,
    minZ: anchor.position[2] - depth / 2 - clearance,
    maxZ: anchor.position[2] + depth / 2 + clearance,
  };
}

export function getLandmarkBounds(anchor: LandmarkAnchor): SiteBounds {
  const quarterTurn = Math.abs(Math.sin(anchor.rotation[1])) > 0.5;
  const scaledWidth = anchor.footprint[0] * anchor.scale;
  const scaledDepth = anchor.footprint[1] * anchor.scale;
  const width = quarterTurn ? scaledDepth : scaledWidth;
  const depth = quarterTurn ? scaledWidth : scaledDepth;

  return {
    minX: anchor.position[0] - width / 2,
    maxX: anchor.position[0] + width / 2,
    minY: anchor.position[1],
    maxY: anchor.position[1] + anchor.height * anchor.scale,
    minZ: anchor.position[2] - depth / 2,
    maxZ: anchor.position[2] + depth / 2,
  };
}

export function boundsOverlapXZ(a: SiteBounds, b: SiteBounds): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

const segmentIntersectsBoundsXZ = (
  start: Vec3Tuple,
  end: Vec3Tuple,
  bounds: Pick<SiteBounds, 'minX' | 'maxX' | 'minZ' | 'maxZ'>
): boolean => {
  const deltaX = end[0] - start[0];
  const deltaZ = end[2] - start[2];
  let minimumT = 0;
  let maximumT = 1;

  const clip = (origin: number, delta: number, minimum: number, maximum: number): boolean => {
    if (Math.abs(delta) < 1e-9) return origin >= minimum && origin <= maximum;
    const first = (minimum - origin) / delta;
    const second = (maximum - origin) / delta;
    const entry = Math.min(first, second);
    const exit = Math.max(first, second);
    minimumT = Math.max(minimumT, entry);
    maximumT = Math.min(maximumT, exit);
    return minimumT <= maximumT;
  };

  return (
    clip(start[0], deltaX, bounds.minX, bounds.maxX) &&
    clip(start[2], deltaZ, bounds.minZ, bounds.maxZ)
  );
};

/**
 * Tests a vehicle's complete swept corridor against an X/Z footprint. The
 * route data is the same data rendered by the vehicle controller, so a passing
 * check protects the visible path rather than a hand-maintained proxy.
 */
export function routeIntersectsBoundsXZ(
  route: VehicleRouteAnchor,
  bounds: Pick<SiteBounds, 'minX' | 'maxX' | 'minZ' | 'maxZ'>,
  additionalMargin: number = 0
): boolean {
  const padding = Math.max(0, route.halfWidth + additionalMargin);
  const expanded = {
    minX: bounds.minX - padding,
    maxX: bounds.maxX + padding,
    minZ: bounds.minZ - padding,
    maxZ: bounds.maxZ + padding,
  };
  const segmentCount = route.closed ? route.points.length : Math.max(0, route.points.length - 1);

  for (let index = 0; index < segmentCount; index += 1) {
    const start = route.points[index];
    const end = route.points[(index + 1) % route.points.length];
    if (segmentIntersectsBoundsXZ(start, end, expanded)) return true;
  }
  return false;
}
