import { useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { millFrontageMaps } from '../../../textures/brick';
import { hallBrickMap } from '../../../textures/hallBrick';
import { useArtSwitch } from '../../../runtime/useArtSwitch';
import { applySeasonGrowth, SEASONS } from '../../../shaders/seasonShade';
import { applyWorldSurface } from '../../../utils/worldSurface';
import { EXTERIOR_LAMP_LENS_MATERIAL, EXTERIOR_LAMP_LEVEL } from '../../exterior/ExteriorLighting';
import { DOORS_OPEN } from '../../../simulation/doorways';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { gloom } from '../../wetDay/indoorLight';
import { WET_DAY } from '../../wetDay/wetDayPlan';
import { LOAF_ON } from '../../../constants/loafPlaces';
import { openedShopRooms } from '../doors/doorCuts';
import { rootLeaves } from './foliage';
import { END_SQUARE } from './endSquare';
import type { HouseMesh, V2 } from './houseMesh';
import { townHallAshlar, townHallStone, TOWN_HALL_BOARD } from './hallAshlar';
import { clearedForFronts } from './squareClearing';
import { DOOR_PAINT, housePlace, squareHouse } from './squareHouses';
import { squareDoorLeaf, type Finishes } from './squareJoinery';
import { squareLettering } from './squareLettering';
import { squareLightSheet } from './squareLight';
import { SQUARE_DOORS, SQUARE_HOUSES, type SquareHouseId } from './squarePlan';
import { squarePrint } from './squarePrint';
import { shopGlass } from './shopGlass';
import { BAYS_GROW, plantBays } from './bayTrees';
import { PotPlants } from '../../garden/potPlants';
import {
  keepShopHours,
  lightShopRoom,
  SHOP_LAMPS,
  shopLampsAt,
  SHOPS_KEEP_HOURS,
  setShopGlow,
} from './shopHours';
import { squareWalls } from './squareWalls';

const IDS = Object.keys(SQUARE_HOUSES) as SquareHouseId[];
/** Eight bricks of 0.24 m across the picture, sixteen courses of 75 mm up it. */
export const BRICK_TILE: V2 = [1.92, 1.2];

/** Where a leaf hangs: the foot of its hinge, in the village. */
export function squareDoorHinge(id: SquareHouseId): THREE.Matrix4 {
  const { x, width, hinge, z } = SQUARE_DOORS[id];
  const side = hinge === 'left' ? -1 : 1;
  return housePlace(id).multiply(
    new THREE.Matrix4().makeTranslation(x + side * (width / 2 - 0.01), 0.018, z)
  );
}

/**
 * Leaves, latches and the like are lost in the shadow map: its texels are several
 * centimetres wide. The pieces under 30 square centimetres go last in the index, and the
 * shadow pass stops before them. What is taken in at night, the corners from `loose` on,
 * goes first, so that both passes can begin behind it.
 */
function smallPiecesLast(g: THREE.BufferGeometry, loose = Infinity) {
  const index = g.index!;
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const goods: number[] = [],
    large: number[] = [],
    small: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const at = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    a.fromBufferAttribute(g.attributes.position, at[0]);
    b.fromBufferAttribute(g.attributes.position, at[1]).sub(a);
    c.fromBufferAttribute(g.attributes.position, at[2]).sub(a);
    const tiny = b.cross(c).length() / 2 < 0.003;
    (at[0] >= loose ? goods : tiny ? small : large).push(...at);
  }
  g.setIndex([...goods, ...large, ...small]);
  g.userData.casting = goods.length + large.length;
  g.userData.goods = goods.length;
  g.userData.from = 0;
  return g;
}
const castLargePieces: THREE.Mesh['onBeforeShadow'] = (_r, _o, _c, _s, geometry) =>
  geometry.setDrawRange(geometry.userData.from, geometry.userData.casting - geometry.userData.from);
const drawAll: THREE.Mesh['onAfterShadow'] = (_r, _o, _c, _s, geometry) =>
  geometry.setDrawRange(geometry.userData.from, Infinity);
/** What a shop puts out in the morning and takes in at night (endSquare). */
export function putOut(g: THREE.BufferGeometry, out: boolean) {
  const from = out ? 0 : (g.userData.goods ?? 0);
  if (from === g.userData.from) return;
  g.userData.from = from;
  g.setDrawRange(from, Infinity);
}

/** The square's paint, for its joinery and, with a season on it, its leaves. Its reasons are at `craft`. */
export const paintedCraft = () =>
  applyWorldSurface(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0 }),
    'painted',
    { streak: 0, snows: true }
  );
function plantedCraft() {
  const leaves = paintedCraft();
  leaves.name = 'square-planted';
  applySeasonGrowth(leaves, 'planted');
  return leaves;
}

function build() {
  const stands: { made: Finishes; place: THREE.Matrix4 }[] = [
    ...IDS.map((id) => ({ made: squareHouse(id), place: housePlace(id) })),
    { made: squareWalls(), place: new THREE.Matrix4() },
  ];
  const together = (pick: (made: Finishes) => HouseMesh, tile?: V2) => {
    const parts = stands.flatMap(({ made, place }) => pick(made).finish(place, tile) ?? []);
    const whole = mergeGeometries(parts)!;
    for (const part of parts) part.dispose();
    whole.computeBoundingSphere();
    return whole;
  };
  /** The rooms with what each corner gets of the shop's light. */
  const kept = () => {
    const parts = stands.map(({ made, place }) =>
      lightShopRoom(made.print.finish(place)!, place, made.shop)
    );
    const whole = mergeGeometries(parts)!;
    for (const part of parts) part.dispose();
    return openedShopRooms(whole);
  };
  // ART endSquare: without it what stands on the pavement is part of the trim.
  const laid = together((house) => house.trim);
  const first = laid.attributes.position.count;
  // Without finShops the crates are part of the trim, and there is nothing loose.
  const loose = END_SQUARE
    ? stands.flatMap(({ made, place }) => made.goods.finish(place) ?? [])
    : [];
  const whole = loose.length ? mergeGeometries([laid, ...loose])! : laid;
  for (const part of loose) part.dispose();
  whole.computeBoundingSphere();
  const trim = smallPiecesLast(whole, END_SQUARE ? first : undefined);
  if (BAYS_GROW) {
    // `PlantedBeds` finds them on the mesh they stand in.
    const plants = new PotPlants();
    for (const { made, place } of stands) plantBays(plants, made.bays, place);
    if (plants.count) trim.userData.garden = plants.pack();
  }
  const { day, night } = squarePrint();
  const pavement = squareLightSheet();
  const letters = squareLettering();
  return {
    pavement,
    /**
     * Joinery, plaster and tiles: the village's painted finish without its rain
     * marks, which begin in mid-wall under nothing and read as smears on plain
     * plaster. A batch would bring them back, so the trim is one mesh of its own.
     */
    craft: paintedCraft(),
    planted: SEASONS
      ? {
          geometry: rootLeaves(together((house) => house.planted!)),
          material: plantedCraft(),
        }
      : null,
    // ART C15: goes when C15 is on for good, and `ValleyDoors` hangs them all.
    doors: (DOORS_OPEN ? [] : IDS).map((id) => ({
      id,
      leaf: squareDoorLeaf(id, ...DOOR_PAINT[id]),
      hinge: squareDoorHinge(id),
    })),
    bricks: together((house) => house.brick, BRICK_TILE),
    trim,
    rooms: SHOPS_KEEP_HOURS ? kept() : openedShopRooms(together((house) => house.print)),
    glass: together((house) => house.glass),
    lettering: together((house) => house.lettering),
    brickwork: applyWorldSurface(
      new THREE.MeshStandardMaterial({
        ...millFrontageMaps(),
        map: hallBrickMap(),
        vertexColors: true,
        roughness: 0.86,
      }),
      'masonry',
      { lichen: 0.1, grime: 0.22, grimeHeight: 0.7, weatherWet: true }
    ),
    room: byTheClock(
      new THREE.MeshStandardMaterial({
        map: day,
        vertexColors: true,
        roughness: 0.55,
        emissive: '#ffffff',
        emissiveMap: night,
        emissiveIntensity: 0,
      })
    ),
    // ART finShops: the plain pane goes when finShops is on for good (milk in low sun).
    pane: SHOPS_KEEP_HOURS
      ? shopGlass()
      : new THREE.MeshStandardMaterial({
          color: '#a9bcc2',
          roughness: 0.06,
          metalness: 0,
          envMapIntensity: 1.6,
          transparent: true,
          opacity: 0.17,
          depthWrite: false,
        }),
    paint: new THREE.MeshStandardMaterial({
      map: letters,
      roughness: 0.42,
      emissive: '#ffdca4',
      emissiveMap: letters,
      emissiveIntensity: 0,
    }),
  };
}

const byTheClock = (material: THREE.MeshStandardMaterial) =>
  SHOPS_KEEP_HOURS ? keepShopHours(material) : material;

let fronts: ReturnType<typeof build> | undefined;

interface SquareFrontsProps {
  /** The street furniture between the two east shops, before the new houses stood there. */
  readonly passage: { readonly body: THREE.BufferGeometry; readonly lens: THREE.BufferGeometry };
  readonly passageFinish: THREE.Material;
}

let cleared: SquareFrontsProps['passage'] | undefined;

/** What the joined fronts replace. ART F2: goes, with all it wraps, when F2 is on for good. */
export function BeforeJoinedFronts({ children }: { children: ReactNode }) {
  return useArtSwitch('F2') ? null : <>{children}</>;
}

/** The hall's name board, lifted clear of the porch gable for somebody on foot (F2). */
export function TownHallBoard({ children }: { children: ReactNode }) {
  const { y, z } = TOWN_HALL_BOARD;
  return useArtSwitch('F2') ? (
    <group position={[0, y, z]}>{children}</group>
  ) : (
    <group position={[0, 6.03, 5.19]}>{children}</group>
  );
}

let ashlar: THREE.BufferGeometry | undefined;

/** Dressed stone over the town hall's flat walls (F2), in the hall's own frame. */
export function TownHallAshlar() {
  return useArtSwitch('F2') ? (
    <mesh
      name="townhall-ashlar"
      geometry={(ashlar ??= townHallAshlar())}
      material={townHallStone()}
      receiveShadow
      dispose={null}
    />
  ) : null;
}

/**
 * The square's joined fronts (F2): a terrace from the butcher to the baker with
 * a way through it, two houses on the open west side, and a front and a roof of
 * its own for each old shop. Nothing is built until F2 is on; the geometry and
 * finishes are then kept, so a remount costs nothing.
 */
export function SquareJoinedFronts(props: SquareFrontsProps) {
  return useArtSwitch('F2') ? <SquareFronts {...props} /> : null;
}

function SquareFronts({ passage, passageFinish }: SquareFrontsProps) {
  const f = (fronts ??= build());
  const street = (cleared ??= {
    body: clearedForFronts(passage.body),
    lens: clearedForFronts(passage.lens),
  });
  const sheet = useRef<THREE.Mesh>(null);
  const trim = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const level = EXTERIOR_LAMP_LEVEL.value;
    f.pavement.material.opacity = level;
    if (sheet.current) sheet.current.visible = level > 0.01;
    // Shops that people walk in and out of have their lamps on by day too (C15).
    // C13 opens the baker's, so its room is lit as well.
    f.room.emissiveIntensity = DOORS_OPEN || LOAF_ON ? 0.4 + level * 0.65 : level * 1.05;
    f.paint.emissiveIntensity = level * 0.5;
    // C11: under a wet sky the lamps indoors do more; those in the street go by the hour (D-044).
    if (WET_DAY) f.room.emissiveIntensity += 0.42 * gloom(level);
    if (!SHOPS_KEEP_HOURS) return;
    setShopGlow(level, WET_DAY ? gloom(level) : 0);
    SHOP_LAMPS.value = shopLampsAt(useGameSimulationStore.getState().gameTime);
    f.pavement.shopsLit?.(SHOP_LAMPS.value);
    // Its own geometry: `streetLampClear.ts` may have given it another list of triangles.
    if (trim.current) putOut(trim.current.geometry, SHOP_LAMPS.value > 0.5);
  });
  return (
    <group name="village-square-fronts" dispose={null}>
      <mesh
        ref={trim}
        name="square-trim"
        geometry={f.trim}
        material={f.craft}
        userData={{ noStaticBatch: true }}
        onBeforeShadow={castLargePieces}
        onAfterShadow={drawAll}
        castShadow
        receiveShadow
      />
      {f.planted && (
        <mesh
          name="square-planted"
          geometry={f.planted.geometry}
          material={f.planted.material}
          userData={{ noStaticBatch: true }}
          receiveShadow
        />
      )}
      <mesh
        name="square-brick"
        geometry={f.bricks}
        material={f.brickwork}
        castShadow
        receiveShadow
      />
      {f.doors.map(({ id, leaf, hinge }) => (
        <mesh
          key={id}
          name={`square-door-${id}`}
          geometry={leaf}
          material={f.craft}
          matrix={hinge}
          matrixAutoUpdate={false}
          // C13 turns the baker's (`loaf/LoafTrail.tsx`): no batch may keep it shut.
          userData={LOAF_ON && id === 'baker' ? { noStaticBatch: true, dynamic: true } : undefined}
          castShadow
          receiveShadow
        />
      ))}
      <mesh
        name="village-east-shop-passage-craft"
        geometry={street.body}
        material={passageFinish}
        castShadow
        receiveShadow
      />
      <mesh
        ref={sheet}
        name="square-window-light"
        geometry={f.pavement.geometry}
        material={f.pavement.material}
        userData={{ noStaticBatch: true }}
        visible={false}
      />
      <mesh
        geometry={street.lens}
        material={EXTERIOR_LAMP_LENS_MATERIAL}
        userData={{ noStaticBatch: true }}
      />
      <mesh
        name="square-rooms"
        geometry={f.rooms}
        material={f.room}
        userData={{ noStaticBatch: true }}
        receiveShadow
      />
      <mesh
        name="square-lettering"
        geometry={f.lettering}
        material={f.paint}
        userData={{ noStaticBatch: true }}
        receiveShadow
      />
      <mesh
        name="square-shop-glass"
        geometry={f.glass}
        material={f.pane}
        userData={{ noStaticBatch: true }}
      />
    </group>
  );
}

/** Triangles in all the fronts and walls, for the test that holds the budget. */
export function squareFrontTriangles(): number {
  const f = (fronts ??= build());
  const count = (g: THREE.BufferGeometry | null) => (g?.index?.count ?? 0) / 3;
  return (
    count(f.trim) +
    count(f.planted?.geometry ?? null) +
    count(f.rooms) +
    count(f.glass) +
    count(f.lettering) +
    count(f.bricks) +
    count(f.pavement.geometry) +
    f.doors.reduce((sum, door) => sum + count(door.leaf), 0)
  );
}
